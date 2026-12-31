# Dresses a new kid in a garment another kid already wears, in new colours, without refitting anything.
# The garments in models/kids/clothes are shared by every kid of the same body, so a new kid only needs its own
# picture: this takes the donor kid's picture, finds each coloured part of it, and repaints that part in the new
# colour while keeping the folds and shading. It adds the kid to clothes.json, pointing at the donor's garments and
# at the donor's map of covered skin (same garment, same body, so the same skin is covered).
# Run: python3 tools/mh/add_clothes.py   (the kids are listed in NEW below; running it again just repaints them)
import json, os, numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(HERE, '../../models/kids/clothes')
CAST_ORDER = ['Avijit', 'Titun', 'Vombol', 'Lullu', 'Bisu', 'Kanu', 'Munu', 'Suvo', 'Guddu', 'Koli', 'Priyanka', 'Panka', 'Bapi', 'Tumpa']  # js/kids/cast.js order
def rgb(c): return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], float) / 255

# name: donor kid, then the donor's part colours -> the new kid's colours (parts of the cloth picture, by colour)
NEW = {
    # Koli: a sky-blue kurti with little white flowers, navy leggings (Munu's kurta and low sneakers)
    'Koli': dict(donor='Munu', map=[(0x7d43b8, 0x3a9ad9), (0xf6d684, 0xfbfbf6), (0xfaf6ef, 0x26365f)]),
    # Priyanka: a cream cardigan over a white top, dark red shorts under her frock (Kanu's frock and jacket)
    'Priyanka': dict(donor='Kanu', map=[(0x5a86c4, 0xf1e4c8), (0x2f8a76, 0x9e1f2c), (0xfbfaf4, 0xfdfdfd)]),
    # Panka: a red and cream checked shirt, dark navy trousers (Guddu's shirt and trousers)
    'Panka': dict(donor='Guddu', map=[(0xe0812a, 0xc62f2f), (0xf8e6c8, 0xf3dcd2), (0x4a3b30, 0x23283a)]),
    # Bapi: a yellow tee with navy stripes, slate shorts (Vombol's tee and shorts)
    'Bapi': dict(donor='Vombol', map=[(0x2f7fd6, 0xf0c419), (0xf7f7f7, 0x1e3a7a), (0xa58c5e, 0x3a4458)]),
    # Tumpa: a mustard frock with little white flowers, two plaits with green ribbons (Titun's frock)
    'Tumpa': dict(donor='Titun', map=[(0xff6f9c, 0xe8a91c), (0xfff3f7, 0xfffdf4), (0xffc2d6, 0xfbe6a2)]),
}

meta = json.load(open(os.path.join(DIR, 'clothes.json')))
lum = lambda a: a @ np.array([0.3, 0.59, 0.11])
for name, spec in NEW.items():
    d = meta['kids'][spec['donor']]
    src = np.asarray(Image.open(os.path.join(DIR, d['tex'] + '.webp')).convert('RGB'), float) / 255
    H = src.shape[0]; cloth = src[:, :H]                                   # the left square is the cloth, the right strip the shoes
    old = np.array([rgb(a) for a, _ in spec['map']]); new = np.array([rgb(b) for _, b in spec['map']])
    # each pixel belongs to the part whose colour points the same way (shading only scales it)
    px = cloth.reshape(-1, 3); u = px / np.maximum(np.linalg.norm(px, axis=1, keepdims=True), 1e-6)
    ou = old / np.linalg.norm(old, axis=1, keepdims=True)
    sim = u @ ou.T; k = sim.argmax(1)
    # blend at the edges between two parts, so flower petals and seams stay soft
    top2 = np.argsort(-sim, 1)[:, :2]; s1 = np.take_along_axis(sim, top2, 1)
    w = np.clip((s1[:, 0] - s1[:, 1]) * 40, 0, 1)[:, None] * 0.5 + 0.5
    shade = lum(px) / np.maximum(lum(old[k]), 1e-6)
    shade2 = lum(px) / np.maximum(lum(old[top2[:, 1]]), 1e-6)
    out = w * new[k] * shade[:, None] + (1 - w) * new[top2[:, 1]] * shade2[:, None]
    img = src.copy(); img[:, :H] = np.clip(out, 0, 1).reshape(cloth.shape)
    tex = 'kid%d' % CAST_ORDER.index(name)
    pil = Image.fromarray((img * 255).round().astype(np.uint8))
    pil.save(os.path.join(DIR, tex + '.webp'), quality=84, method=6)
    pil.resize((pil.width // 2, pil.height // 2), Image.LANCZOS).save(os.path.join(DIR, tex + '-s.webp'), quality=82, method=6)
    meta['kids'][name] = dict(tex=tex, pieces=d['pieces'], skin=d['skin'], nskin=d['nskin'])
    print(name, 'from', spec['donor'], '->', tex)
json.dump(meta, open(os.path.join(DIR, 'clothes.json'), 'w'), separators=(',', ':'))
