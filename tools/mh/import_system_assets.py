# Turns MakeHuman's official system assets pack (CC0) into the small web copies in public/models/makehuman.
# Keeps skins, hair, eyebrows and clothes; textures become WebP; previews are left out. The skins are pictures of
# undressed adults, so chest to thighs is painted over with plain skin before anything is written.
# Run: python3 tools/mh/import_system_assets.py <unzipped pack> public/models/makehuman [skins-preview.png]
import sys,os,re,shutil
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
src,out=sys.argv[1:3]
# chest to thighs plus the separate anatomy islands, in 330ths of the texture
BODY=[(60,78),(190,78),(196,140),(216,158),(216,200),(207,270),(140,277),(80,277),(48,268),(36,200),(36,166),(54,140)]
ISLES=[(118,208),(132,208),(142,235),(142,274),(84,274),(84,250),(100,232)]
def clean(im,name):
    im=im.convert('RGB'); W=im.width; k=W/330
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).polygon([(x*k,y*k) for x,y in (ISLES if 'special_suit' in name else BODY)],fill=255)
    a=np.asarray(im)
    # plain skin: the usual colour of the upper chest / shoulders (suits: the bare background beside the legs)
    x0,x1,y0,y1=(4,30,200,260) if 'special_suit' in name else (80,170,60,85)
    c=tuple(int(v) for v in np.median(a[int(y0*k):int(y1*k),int(x0*k):int(x1*k)].reshape(-1,3),axis=0))
    m=m.filter(ImageFilter.GaussianBlur(2.5*k))
    # solid inside, soft only at the rim
    m=m.point(lambda v:min(255,int(v*1.6)))
    return Image.composite(Image.new('RGB',im.size,c),im,m)
def tex(job):
    f,o,name,kind=job
    im=Image.open(f); im.load()
    if kind=='skins': im=clean(im,name)
    b=os.path.basename(f)
    small='_normal' in b or '_ao' in b
    if im.mode not in('RGB','RGBA'): im=im.convert('RGBA' if 'transparency' in im.info or 'A' in im.mode else 'RGB')
    if im.mode=='RGBA' and im.getchannel('A').getextrema()[0]==255: im=im.convert('RGB')
    im.thumbnail((512,512) if small or kind=='eyebrows' else (1024,1024),Image.LANCZOS)
    im.save(o,'WEBP',quality=88 if '_normal' in b else 80,method=5)
jobs=[]
for kind in('skins','hair','eyebrows','clothes'):
    for name in sorted(os.listdir(f'{src}/{kind}')):
        d=f'{src}/{kind}/{name}'; e=f'{out}/{kind}/{name}'; os.makedirs(e,exist_ok=True)
        for f in sorted(os.listdir(d)):
            p=f'{d}/{f}'
            if f.endswith('.thumb'): continue
            if f.endswith('.png'): jobs.append((p,f'{e}/{f[:-4]}.webp',name,kind))
            elif f.endswith('.mhmat'):
                t=open(p,encoding='utf-8',newline='').read()
                # only the asset's own textures (not data/litspheres/... which belong to MakeHuman's shader)
                t=re.sub(r'(?m)^(\w+Texture\s+)([^/\r\n]+)\.png',r'\1\2.webp',t)
                # the pack names a displacement picture for the fedora that it does not contain
                t=re.sub(r'(?m)^displacementmapTexture fedora_displacement\.webp\r?\n','',t)
                open(f'{e}/{f}','w',encoding='utf-8',newline='').write(t)
            elif f.endswith(('.obj','.mhclo','.mhw')): shutil.copyfile(p,f'{e}/{f}')
            else: print('skipped',p)
with ThreadPoolExecutor(os.cpu_count()) as ex: list(ex.map(tex,jobs))
# every texture a material names must exist
for r,_,fs in os.walk(out):
    for f in fs:
        if f.endswith('.mhmat'):
            for t in re.findall(r'(?m)^(?!shaderParam)\w+Texture\s+(\S+)',open(f'{r}/{f}',encoding='utf-8').read()):
                if not os.path.exists(f'{r}/{t}'): print('MISSING',r,t)
if len(sys.argv)>3:
    fs=sorted(j[1] for j in jobs if j[3]=='skins'); W=480
    im=Image.new('RGB',(W*6,W*4))
    for i,f in enumerate(fs): im.paste(Image.open(f).resize((W,W)),(i%6*W,i//6*W))
    im.save(sys.argv[3])
