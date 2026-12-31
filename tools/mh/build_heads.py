# Bakes the nine kids' heads from MakeHuman's CC0 child shapes: one shared mesh (head and neck, with two eyeballs),
# each kid's own shape, and each kid's own face picture (skin, brows, lips, cheeks, eyes) in that mesh's uv.
# Writes models/kids/heads/heads.json, heads.bin and kid0..N.jpg (Sat Guti's copy of Double Take's tool).
# Run: MH_DATA=<makehuman repo>/makehuman/data MH_ASSETS=<double_take>/public/models/makehuman python3 tools/mh/build_heads.py
import json, os, sys, numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
from mh import load_obj, apply, macro, weights

OUT = os.path.join(os.path.dirname(__file__), '../../models/kids/heads')
TEX = 1024                      # face picture size (the old phones' light mode uses it half size)
FACE_V = 0.86                   # the face fills uv v 0..0.86; the eyes' picture sits in the strip above it

# ---- the kids: same order as js/kids/cast.js. To add a kid: add it here (face), to HAIR, HAIRX and BROW, to
# js/kids/cast.js (look), then run this and tools/mh/add_clothes.py (see tools/mh/ADDING_KIDS.md)
def hx(c): return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], float) / 255
SLIM = {'head/head-fat-decr': 0.35, 'cheek/l-cheek-volume-decr': 0.4, 'cheek/r-cheek-volume-decr': 0.4,
        'chin/chin-width-decr': 0.25, 'cheek/l-cheek-bones-incr': 0.15, 'cheek/r-cheek-bones-incr': 0.15}  # slimmer cheeks and jaw
KIDS = [  # gender 0 girl / 1 boy, age mix, race mix (caucasian, asian, african), face shape targets, colours
  dict(name='Avijit', g=1, baby=0.16, race=(0.5, 0.32, 0.18), skin=0xe6b490, lips=0xb86a5a, iris=0x4a2c18,
       t={'head/head-round': 0.3, 'nose/nose-point-width-incr': 0.2, 'eyebrows/eyebrows-angle-up': 0.2}),
  dict(name='Titun', g=0, baby=0.18, race=(0.55, 0.32, 0.13), skin=0xedbf9f, lips=0xc06a62, iris=0x3d2414,
       t={'head/head-oval': 0.4, 'mouth/mouth-upperlip-volume-incr': 0.2, 'nose/nose-scale-horiz-decr': 0.2}),
  dict(name='Vombol', g=1, baby=0.12, race=(0.45, 0.35, 0.2), skin=0xdfa984, lips=0xae6250, iris=0x3a2312,
       t={'head/head-oval': 0.4, 'nose/nose-scale-horiz-incr': 0.1, **SLIM}),
  dict(name='Lullu', g=0, baby=0.30, race=(0.55, 0.32, 0.13), skin=0xe8b693, lips=0xc46c62, iris=0x452a18,
       t={'head/head-oval': 0.45, 'nose/nose-scale-horiz-decr': 0.2, **SLIM}),
  dict(name='Bisu', g=1, baby=0.13, race=(0.55, 0.3, 0.15), skin=0xeabb99, lips=0xb46858, iris=0x40281a,
       t={'head/head-oval': 0.35, 'nose/nose-scale-vert-incr': 0.15, 'head/head-scale-horiz-decr': 0.15, **SLIM}),
  dict(name='Kanu', g=0, hair=0x3a271d, baby=0.16, race=(0.58, 0.3, 0.12), skin=0xeec2a1, lips=0xc8695a, iris=0x4a2a14,
       t={'head/head-oval': 0.5, 'head/head-invertedtriangular': 0.2, 'mouth/mouth-upperlip-volume-incr': 0.3,
          'mouth/mouth-cupidsbow-incr': 0.4, 'nose/nose-scale-horiz-decr': 0.3, 'nose/nose-point-width-decr': 0.3}),
  dict(name='Munu', g=0, baby=0.22, race=(0.5, 0.35, 0.15), skin=0xebbc9a, lips=0xbd6a5e, iris=0x3b2416,
       t={'head/head-round': 0.4, 'nose/nose-point-up': 0.3, 'mouth/mouth-scale-horiz-decr': 0.15}),
  dict(name='Suvo', g=1, baby=0.15, race=(0.45, 0.33, 0.22), skin=0xdaa27f, lips=0xa85e4e, iris=0x34200f,
       t={'head/head-oval': 0.3, 'head/head-scale-vert-incr': 0.15, 'nose/nose-scale-vert-incr': 0.15}),
  dict(name='Guddu', g=1, baby=0.14, race=(0.5, 0.32, 0.18), skin=0xe2ad89, lips=0xb2645a, iris=0x3e2616,
       t={'head/head-oval': 0.4, 'nose/nose-point-up': 0.2, **SLIM}),
  # Sat Guti's own kids (not in Double Take)
  dict(name='Koli', g=0, baby=0.20, race=(0.52, 0.33, 0.15), skin=0xe4b08c, lips=0xc06660, iris=0x3a2214,
       t={'head/head-oval': 0.45, 'head/head-invertedtriangular': 0.15, 'nose/nose-point-up': 0.15, 'mouth/mouth-scale-horiz-decr': 0.1, **SLIM}),
  dict(name='Priyanka', g=0, baby=0.16, race=(0.56, 0.31, 0.13), skin=0xefc4a4, lips=0xc96f66, iris=0x40261a,
       t={'head/head-oval': 0.5, 'mouth/mouth-cupidsbow-incr': 0.3, 'nose/nose-scale-horiz-decr': 0.25, 'eyebrows/eyebrows-angle-up': 0.15, **SLIM}),  dict(name='Panka', g=1, baby=0.15, race=(0.48, 0.32, 0.2), skin=0xdca580, lips=0xac604f, iris=0x382214,
       t={'head/head-square': 0.25, 'nose/nose-scale-horiz-incr': 0.15, 'eyebrows/eyebrows-angle-down': 0.1, **SLIM}),
  dict(name='Bapi', g=1, baby=0.2, race=(0.53, 0.32, 0.15), skin=0xe9b996, lips=0xb6695a, iris=0x42291a,
       t={'head/head-round': 0.25, 'nose/nose-point-up': 0.2, 'mouth/mouth-scale-horiz-incr': 0.1, **SLIM}),
  dict(name='Tumpa', g=0, baby=0.2, race=(0.54, 0.33, 0.13), skin=0xe6b38f, lips=0xc26a60, iris=0x3c2416,
       t={'head/head-oval': 0.45, 'nose/nose-scale-horiz-decr': 0.2, 'mouth/mouth-upperlip-volume-incr': 0.15, **SLIM}),
]
# MakeHuman's own CC0 hair and eyebrows (public/models/makehuman), fitted to each kid's head
HAIR = ['short02', 'braid01', 'short02', 'braid01', 'short03', 'bob02', 'long01', 'short03', 'short03', 'bob01', 'ponytail01', 'short01', 'short04', 'braid01']
# per kid: extra volume (dm, most on top, so short hair stands off the head instead of looking painted on) and a mirrored parting
HAIRX = [dict(), dict(), dict(vol=0.03, mirror=1), dict(vol=0.05, mirror=1), dict(vol=0.05, mirror=1), dict(), dict(), dict(), dict(vol=0.06), dict(), dict(), dict(vol=0.04), dict(vol=0.05, mirror=1), dict(mirror=1)]
BROW = ['eyebrow010', 'eyebrow008', 'eyebrow004', 'eyebrow008', 'eyebrow010', 'eyebrow002', 'eyebrow008', 'eyebrow004', 'eyebrow011', 'eyebrow006', 'eyebrow003', 'eyebrow001', 'eyebrow005', 'eyebrow007']
MHA = os.environ.get('MH_ASSETS', os.path.join(os.path.dirname(__file__), '../../../double_take/public/models/makehuman'))
COMMON = {  # every kid: a gentle smile, a little bigger eyes, soft cheeks
  'mouth/mouth-angles-up': 0.72, 'mouth/mouth-dimples-in': 0.0, 'mouth/mouth-laugh-lines-out': 0.0,
  'eyes/l-eye-scale-incr': 0.65, 'eyes/r-eye-scale-incr': 0.65, 'eyes/l-eye-height2-incr': 0.4, 'eyes/r-eye-height2-incr': 0.4,
  'eyebrows/eyebrows-trans-up': 0.15,
}

v0, vt, F = load_obj()
W = weights()
nv0 = len(v0)
def wsum(names):
    a = np.zeros(nv0)
    for n in names:
        for i, w in W.get(n, []): a[i] += w
    return a
hw = wsum([n for n in W if n == 'head' or n.startswith(('jaw', 'eye', 'tongue', 'oculi', 'levator', 'oris', 'orbicularis', 'temporalis', 'risorius', 'special')) ])
nw = wsum(['neck01', 'neck02', 'neck03'])
sel = hw + nw
faces = []
for f in F['body']:
    if all(sel[a] > 0.5 for a, _ in f):
        for k in range(1, len(f) - 1): faces.append([f[0], f[k], f[k + 1]])
# unique corners (vertex, uv) -> new vertex
key = {}; vmap = []; tmap = []; tri = []
for t in faces:
    row = []
    for vi, ti in t:
        k = (vi, ti)
        if k not in key: key[k] = len(vmap); vmap.append(vi); tmap.append(ti)
        row.append(key[k])
    tri.append(row)
vmap = np.array(vmap); tmap = np.array(tmap); tri = np.array(tri, np.int32)
uv = vt[tmap].copy()
lo, hi = uv.min(0), uv.max(0)
uv = (uv - lo) / (hi - lo).max()                      # keep the aspect
uvscale = 1 / max(uv[:, 0].max(), uv[:, 1].max() / FACE_V)
uv *= uvscale
ULO, USPAN = lo, (hi - lo).max()
def touv(u): return (u - ULO) / USPAN * uvscale
baseuv = np.zeros((nv0, 2))
for f in F['body']:
    for vi, ti in f: baseuv[vi] = vt[ti]
skin_tex = {g: np.array(Image.open(os.path.join(MHA, 'skins', n, f)).convert('RGB'), float) / 255
            for g, n, f in ((0, 'young_asian_female', 'young_lightskinned_female_diffuse3.webp'), (1, 'young_asian_male', 'young_lightskinned_male_diffuse3.webp'))}
hairs = []
headw = np.clip(hw[vmap] / np.maximum(hw[vmap] + nw[vmap], 1e-6), 0, 1)
headw = np.clip((headw - 0.15) / 0.7, 0, 1)           # a short, soft blend into the neck
print('head mesh', len(vmap), 'verts', len(tri), 'tris')

def normals(p, t):
    n = np.zeros_like(p)
    fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

# lip mask from the lip targets: how far each vertex moves when the lips fill out
def tmask(names):
    from mh import target
    m = np.zeros(nv0)
    for n in names:
        i, d = target(n); m[i] = np.maximum(m[i], np.linalg.norm(d, axis=1))
    return m / (m.max() + 1e-9)
lipm = tmask(['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'])

# neighbours by position (seams split vertices, so join them by the original vertex) for the creases' shading
def cavity(p, n):
    acc = np.zeros_like(p); cnt = np.zeros(len(p))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        for x, y in ((a, b), (b, a)):
            np.add.at(acc, tri[:, x], p[tri[:, y]]); np.add.at(cnt, tri[:, x], 1)
    lap = acc / np.maximum(cnt, 1)[:, None] - p
    c = (lap * n).sum(1)                       # > 0 in a crease or a hollow
    c2 = np.zeros(nv0); k2 = np.zeros(nv0); np.add.at(c2, vmap, c); np.add.at(k2, vmap, 1)
    c = (c2 / np.maximum(k2, 1))[vmap]
    for _ in range(3):                          # soften it over the surface
        acc = np.zeros(len(p)); np.add.at(acc, tri[:, 0], c[tri[:, 1]] + c[tri[:, 2]]); np.add.at(acc, tri[:, 1], c[tri[:, 0]] + c[tri[:, 2]]); np.add.at(acc, tri[:, 2], c[tri[:, 0]] + c[tri[:, 1]])
        c = 0.5 * c + 0.5 * acc / np.maximum(cnt, 1)
    return np.clip(c / (np.percentile(np.abs(c), 97) + 1e-9), -1, 1)

eyeg = {s: np.array(sorted({a for f in F[f'helper-{s}-eye'] for a, _ in f})) for s in 'lr'}

# an eyeball: a uv sphere looking forward, its front mapped onto the eyes' picture (left half: one eye picture)
ELAT, ELON = 10, 16
def eyeball(c, r):
    P, U, T = [], [], []
    for i in range(ELAT + 1):
        th = np.pi * i / ELAT
        for j in range(ELON + 1):
            ph = 2 * np.pi * j / ELON
            d = np.array([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)])  # z forward
            P.append(c + d * r)
            # front: planar, iris in the middle; back: the white
            q = (d[:2] * 0.5 + 0.5) if d[2] > -0.2 else np.array([0.97, 0.5])
            U.append([0.02 + q[0] * 0.12, FACE_V + 0.01 + q[1] * 0.12])
    for i in range(ELAT):
        for j in range(ELON):
            a = i * (ELON + 1) + j; b = a + ELON + 1
            T += [[a, b, a + 1], [a + 1, b, b + 1]]
    P = np.array(P); T = np.array(T)
    # face outward
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    if (fn * (P[T[:, 0]] - c)).sum() < 0: T = T[:, [0, 2, 1]]
    return P, np.array(U), T

def raster(img_shape, uvs, tris, attrs):
    """Rasterise per-vertex attributes into uv space: returns an (H, W, k) array and a coverage mask."""
    Hh, Ww = img_shape
    out = np.zeros((Hh, Ww, attrs.shape[1])); m = np.zeros((Hh, Ww), bool)
    px = np.stack([uvs[:, 0] * Ww, (1 - uvs[:, 1]) * Hh], 1)
    for t in tris:
        a, b, c = px[t]
        x0, x1 = int(max(0, np.floor(min(a[0], b[0], c[0])))), int(min(Ww - 1, np.ceil(max(a[0], b[0], c[0]))))
        y0, y1 = int(max(0, np.floor(min(a[1], b[1], c[1])))), int(min(Hh - 1, np.ceil(max(a[1], b[1], c[1]))))
        if x1 < x0 or y1 < y0: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12: continue
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
        if not inside.any(): continue
        val = l1[..., None] * attrs[t[0]] + l2[..., None] * attrs[t[1]] + l3[..., None] * attrs[t[2]]
        sub = out[y0:y1 + 1, x0:x1 + 1]; sm = m[y0:y1 + 1, x0:x1 + 1]
        sub[inside] = val[inside]; sm[inside] = True
    return out, m

def parse_mhclo(path):
    refs, w, off, sc, obj, inv = [], [], [], {}, None, False
    for line in open(path):
        a = line.split()
        if not a or a[0].startswith('#'): continue
        if a[0] in ('x_scale', 'y_scale', 'z_scale'): sc[a[0][0]] = (int(a[1]), int(a[2]), float(a[3])); continue
        if a[0] == 'obj_file': obj = a[1]; continue
        if a[0] == 'verts': inv = True; continue
        if inv:
            try: nums = [float(x) for x in a]
            except ValueError:
                if refs: inv = False
                continue
            if len(nums) == 9: refs.append([int(x) for x in nums[:3]]); w.append(nums[3:6]); off.append(nums[6:9])
            elif len(nums) == 1: refs.append([int(nums[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
            elif refs: inv = False
    return dict(refs=np.array(refs), w=np.array(w), off=np.array(off), sc=sc, obj=os.path.join(os.path.dirname(path), obj))

def fit(C, V):
    p = (V[C['refs']] * C['w'][..., None]).sum(1)
    k = np.array([abs(V[C['sc'][a][0]][i] - V[C['sc'][a][1]][i]) / C['sc'][a][2] for i, a in enumerate('xyz')])
    return p + C['off'] * k

_proxy = {}
def proxy(kind, name):
    """A MakeHuman proxy (hair or eyebrow): its fitting data, its mesh split by (vertex, uv) and its picture."""
    if name in _proxy: return _proxy[name]
    d = os.path.join(MHA, kind, name)
    C = parse_mhclo(os.path.join(d, name + '.mhclo'))
    pv, pvt, pf = load_obj(C['obj'])
    assert len(pv) == len(C['refs']), (name, len(pv), len(C['refs']))
    key = {}; vm = []; tm = []; tri = []
    for g in pf.values():
        for f in g:
            row = []
            for vi, ti in f:
                k = (vi, ti)
                if k not in key: key[k] = len(vm); vm.append(vi); tm.append(max(ti, 0))
                row.append(key[k])
            for j in range(1, len(row) - 1): tri.append([row[0], row[j], row[j + 1]])
    mat = open(os.path.join(d, name + '.mhmat')).read()
    texname = [l.split()[1] for l in mat.splitlines() if l.startswith('diffuseTexture')][0]
    tex = Image.open(os.path.join(d, texname)).convert('RGBA')
    _proxy[name] = dict(C=C, vm=np.array(vm), uv=pvt[np.array(tm)], tri=np.array(tri, np.int32), tex=tex)
    return _proxy[name]

def hair_picture(name):
    """The hair's picture turned grey (the game colours it), its strands' alpha kept, at full and half size."""
    P = proxy('hair', name); a = np.array(P['tex'], float) / 255
    lum = a[..., :3] @ [0.3, 0.59, 0.11]; al = a[..., 3]
    m = lum[al > 0.5].mean() if (al > 0.5).any() else 0.5
    g = np.clip(0.5 * (lum / max(m, 1e-3)) ** 0.8, 0, 1)
    out = np.dstack([g, g, g, al]); im = Image.fromarray((out * 255).astype(np.uint8), 'RGBA')
    im.save(os.path.join(OUT, f'hair-{name}.webp'), quality=85)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(os.path.join(OUT, f'hair-{name}-s.webp'), quality=82)

def smooth01(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
rng = np.random.default_rng(7)
grain = np.array(Image.fromarray((rng.random((TEX, TEX)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), float) / 255

for n in sorted(set(HAIR)): hair_picture(n)
meta = dict(nv=0, ni=0, kids=[], uvScale=float(uvscale), faceV=FACE_V, units='dm')
pos_all = []; nor_all = []
for ki, K in enumerate(KIDS):
    items = macro(gender=K['g'], child=1 - K['baby'], baby=K['baby'], race=K['race'])
    items += list(COMMON.items()) + list(K['t'].items())
    V = apply(v0, items)
    p = V[vmap]; n = normals(p, tri)
    # eyes
    ec = {}; er = {}
    for s in 'lr':
        q = V[eyeg[s]]; ec[s] = q.mean(0); er[s] = (q[:, 0].max() - q[:, 0].min()) / 2 * 0.98
    # one shared mesh: head, then the two eyeballs
    EP, EU, ET = [], [], []
    off = len(p)
    for s in 'lr':
        P, U, T = eyeball(ec[s], er[s]); ET.append(T + off + sum(len(x) for x in EP)); EP.append(P); EU.append(U)
    EPa = np.concatenate(EP); EUa = np.concatenate(EU); ETa = np.concatenate(ET)
    allp = np.concatenate([p, EPa]); alln = np.concatenate([n, (EPa - np.repeat([ec['l'], ec['r']], len(EP[0]), 0)) / np.repeat([er['l'], er['r']], len(EP[0]))[:, None]])
    if ki == 0:
        alluv = np.concatenate([uv, EUa]); allt = np.concatenate([tri, ETa]); allw = np.concatenate([headw, np.ones(len(EPa))])
        meta['nv'] = len(allp); meta['ni'] = int(allt.size); meta['nHead'] = int(len(p))
    pos_all.append(allp.astype(np.float32)); nor_all.append(alln.astype(np.float32))

    # ---- the hair, fitted to this kid's head
    HPx = proxy('hair', HAIR[ki]); hp = fit(HPx['C'], V)[HPx['vm']]; hc0 = p.mean(0)
    # a fringe never comes down over the eyes: strands in front of the face are lifted to sit just above the brows
    eyY = (ec['l'][1] + ec['r'][1]) / 2; R0e = (er['l'] + er['r']) / 2; ez = max(ec['l'][2], ec['r'][2]); ex = (ec['l'][0] + ec['r'][0]) / 2
    lim = eyY + R0e * 1.45; half = abs(ec['l'][0] - ec['r'][0]) / 2 + R0e * (1.7 + HAIRX[ki].get('wide', 0))
    wx = np.clip(1 - (np.abs(hp[:, 0] - ex) - half) / (R0e * 0.8), 0, 1); wz = np.clip((hp[:, 2] - (ez - R0e * 3.5)) / (R0e * 1.0), 0, 1)
    w = wx * wz
    front = (w > 0.5) & (hp[:, 1] > eyY - R0e * 2.5); top = hp[:, 1].max()
    low = hp[front, 1].min() if front.any() else lim
    covers = sum(int(((np.abs(hp[:, 0] - e[0]) < R0e * 1.3) & (hp[:, 1] < e[1] + R0e * 1.0) & (hp[:, 1] > e[1] - R0e * 1.5) & (hp[:, 2] > e[2] - R0e * 0.5)).sum()) for e in (ec['l'], ec['r']))
    if (covers or HAIRX[ki].get('wide')) and low < lim:  # shorten the front of the hair, keeping its shape, so its lowest strand ends just above the brows
        k = (top - lim) / (top - low)
        hp = hp.copy(); hp[:, 1] = hp[:, 1] * (1 - w) + (top - (top - hp[:, 1]) * k) * w
    X = HAIRX[ki]; htri = HPx['tri']
    if X.get('mirror'):
        hp = hp.copy(); hp[:, 0] = 2 * hc0[0] - hp[:, 0]; htri = htri[:, ::-1].copy()
    if X.get('vol'):
        d = hp - hc0; r = np.linalg.norm(d, axis=1)[:, None]
        up = smooth01(lim + R0e * 1.5, top, hp[:, 1])[:, None]   # the hairline stays where it is; the crown gets the volume
        hp = hp + d / r * X['vol'] * up
    if X.get('wide'):  # trim any strand that still hangs in front of the face below the brows, like a fresh-cut fringe
        zone = (np.abs(hp[:, 0] - ex) < abs(ec['l'][0] - ec['r'][0]) / 2 + R0e * 1.0) & (hp[:, 1] < lim) & (hp[:, 2] > ez - R0e * 0.5)
        htri = htri[~zone[htri].any(1)]
    hn = normals(hp, htri)
    hairs.append(dict(style=HAIR[ki], pos=hp.astype(np.float32), nor=hn, uv=HPx['uv'].astype(np.float32), tri=htri))
    # ---- the face picture
    skin = hx(K['skin'])
    # how far each head vertex is from the hair, so the scalp under the strands can be coloured like the hair
    hd = np.full(len(p), 9.0)
    for j in range(0, len(hp), 1500):
        hd = np.minimum(hd, np.linalg.norm(p[:, None, :] - hp[None, j:j + 1500, :], axis=-1).min(1))
    attrs = np.concatenate([p, n, lipm[vmap][:, None], cavity(p, n)[:, None], vt[tmap], hd[:, None]], 1)
    A, cov = raster((TEX, TEX), uv, tri, attrs)
    P3, N3, LIP, CAV, OUV, HD = A[..., :3], A[..., 3:6], A[..., 6], A[..., 7], A[..., 8:10], A[..., 10]
    # MakeHuman's own skin picture gives the fine detail (pores, a little colour in the lips and round the eyes)
    ST = skin_tex[K['g']]; sh, sw_ = ST.shape[:2]
    sx = np.clip((OUV[..., 0] * (sw_ - 1)).astype(int), 0, sw_ - 1); sy = np.clip(((1 - OUV[..., 1]) * (sh - 1)).astype(int), 0, sh - 1)
    S = ST[sy, sx]; fm = cov & (N3[..., 2] > 0.55); mS = np.median(S[fm], 0)
    detail = np.clip(S / mS, 0.7, 1.25) ** 0.7
    col = np.ones((TEX, TEX, 3)) * skin * detail
    # soft shading in the skin itself: a touch warmer and darker in the creases, lighter on the cheeks and nose
    hc = p.mean(0)
    col *= (0.97 + 0.04 * grain[..., None])
    col *= (1 - 0.3 * np.clip(CAV, 0, 1) + 0.06 * np.clip(-CAV, 0, 1))[..., None]      # darker in the creases
    col *= (0.9 + 0.1 * np.clip(N3[..., 1] * 0.5 + 0.6, 0, 1))[..., None]               # a touch darker under the chin
    col = col * np.array([1.0, 0.97, 0.95])                                                # a little warmer
    # rosy-peach cheeks
    for s, sx in (('l', 1), ('r', -1)):
        cc = ec[s] + np.array([0.04 * sx, -0.30, 0.0])
        d = np.linalg.norm((P3 - cc)[..., :2] / [0.26, 0.2], axis=-1)
        b = (1 - smooth01(0.0, 1.0, d)) * 0.32 * (N3[..., 2] > 0.2)
        col = col * (1 - b[..., None]) + np.array([0.93, 0.6, 0.48]) * b[..., None]
    # lips
    lm = smooth01(0.35, 0.8, LIP)
    col = col * (1 - lm[..., None] * 0.85) + hx(K['lips']) * lm[..., None] * 0.85
    # brows: MakeHuman's eyebrow, laid onto the face picture where it sits on the face
    BP = proxy('eyebrows', BROW[ki]); C = BP['C']
    buv = touv((baseuv[C['refs']] * C['w'][..., None]).sum(1))[BP['vm']]
    BA, bcov = raster((TEX, TEX), buv, BP['tri'], BP['uv'])
    bt = np.array(BP['tex'], float) / 255; bh, bw = bt.shape[:2]
    bx = np.clip((BA[..., 0] * (bw - 1)).astype(int), 0, bw - 1); by = np.clip(((1 - BA[..., 1]) * (bh - 1)).astype(int), 0, bh - 1)
    ba = bt[by, bx, 3] * bcov * (0.8 if K['g'] == 0 else 0.92)
    browc = np.array([0.2, 0.13, 0.1])
    col = col * (1 - ba[..., None]) + browc * ba[..., None]
    # the scalp under the hair: hair coloured, fading out at the hairline, never on the face below the brows
    em_y = (ec['l'][1] + ec['r'][1]) / 2; R0 = (er['l'] + er['r']) / 2
    above = smooth01(em_y + 1.9 * R0, em_y + 2.6 * R0, P3[..., 1])
    behind = smooth01(hc[2] - 0.05, hc[2] - 0.35, P3[..., 2])
    cap = (1 - smooth01(0.12, 0.3, HD)) * np.maximum(above, behind)
    hcol = hx(K.get('hair', 0x2a1c15))
    col = col * (1 - cap[..., None] * 0.92) + hcol * cap[..., None] * 0.92
    # lash line: where the lids meet the eyeball, darkest along the top
    for s in 'lr':
        e = ec[s]; R = er[s]
        dd = np.linalg.norm(P3 - e, axis=-1) / R
        up = smooth01(-0.25, 0.25, (P3[..., 1] - e[1]) / R)
        lm2 = (1 - smooth01(0.0, 0.12, np.abs(dd - 1.04))) * (0.35 + 0.55 * up)
        col = col * (1 - lm2[..., None]) + np.array([0.12, 0.08, 0.07]) * lm2[..., None]
        # inside the lids (facing back into the head): darker, so the eye looks set in
        inner = (dd < 1.25) & (np.einsum('...k,...k', N3, (P3 - e)) < 0)
        col[inner] *= 0.55
    # fill the gaps round each uv island so the seams don't show, then the eye
    img = (np.clip(col, 0, 1) * 255).astype(np.uint8)
    img[~cov] = 0
    im = Image.fromarray(img); mk = Image.fromarray((cov * 255).astype(np.uint8))
    for _ in range(6):
        grow = im.filter(ImageFilter.MaxFilter(3)); gm = mk.filter(ImageFilter.MaxFilter(3))
        im = Image.composite(im, grow, mk); mk = gm
    a = np.array(im)
    a[(np.array(mk) == 0)] = (skin * 255).astype(np.uint8)
    # the eye picture: white, a brown iris with darker rim and lighter middle, the pupil and two shines
    ey0 = int((1 - FACE_V - 0.01 - 0.12) * TEX); ex0 = int(0.02 * TEX); es = int(0.12 * TEX)
    yy, xx = np.mgrid[0:es, 0:es]; r = np.hypot(xx - es / 2 + 0.5, yy - es / 2 + 0.5) / (es / 2)
    iris = hx(K['iris']); eye = np.ones((es, es, 3)) * np.array([0.93, 0.9, 0.88])
    ir = 0.58
    ring = smooth01(ir * 0.6, ir, r)
    ic = iris * (1.35 - 0.6 * ring)[..., None] + 0.04 * np.sin(np.arctan2(yy - es / 2, xx - es / 2) * 20)[..., None]
    m_i = 1 - smooth01(ir - 0.03, ir + 0.01, r)
    eye = eye * (1 - m_i[..., None]) + ic * m_i[..., None]
    m_p = 1 - smooth01(0.17, 0.2, r)
    eye = eye * (1 - m_p[..., None]) + np.array([0.04, 0.03, 0.03]) * m_p[..., None]
    eye *= (1 - 0.12 * smooth01(0.6, 1.0, r))[..., None]
    for sx, sy, sr, sa in ((-0.2, -0.22, 0.11, 0.95), (0.18, 0.2, 0.05, 0.7)):  # two little shines in the eye
        rs = np.hypot(xx - es / 2 - sx * es / 2, yy - es / 2 - sy * es / 2) / (es / 2)
        m_s = (1 - smooth01(sr * 0.6, sr, rs)) * sa
        eye = eye * (1 - m_s[..., None]) + m_s[..., None]
    a[ey0:ey0 + es, ex0:ex0 + es] = (np.clip(eye, 0, 1) * 255).astype(np.uint8)
    a[int((1 - FACE_V - 0.005) * TEX) - 2:int((1 - FACE_V) * TEX) + 1, :] = a[int((1 - FACE_V) * TEX) + 2]
    Image.fromarray(a).save(os.path.join(OUT, f'kid{ki}.jpg'), quality=88)
    Image.fromarray(a).resize((TEX // 2, TEX // 2), Image.LANCZOS).save(os.path.join(OUT, f'kid{ki}-s.jpg'), quality=85)
    meta['kids'].append(dict(name=K['name'], eyes=[ec['l'].round(4).tolist(), ec['r'].round(4).tolist()], eyeR=[float(er['l']), float(er['r'])],
                             centre=hc.round(4).tolist(), lo=p.min(0).round(4).tolist(), hi=p.max(0).round(4).tolist()))
    print(K['name'], 'done')

# binary: uv (f32 x2), head weight (f32), index (u16), then per kid pos (f32 x3) and normal (i8 x3, padded to 4)
nv = meta['nv']
with open(os.path.join(OUT, 'heads.bin'), 'wb') as f:
    f.write(alluv.astype(np.float32).tobytes()); f.write(allw.astype(np.float32).tobytes())
    f.write(allt.astype(np.uint16).tobytes())
    if allt.size % 2: f.write(b'\0\0')
    for P, N in zip(pos_all, nor_all):
        f.write(P.tobytes())
        q = np.zeros((nv, 4), np.int8); q[:, :3] = np.clip(np.round(N * 127), -127, 127); f.write(q.tobytes())
# hairs.bin: per kid pos (f32 x3), normal (i8 x4), uv (f32 x2), index (u32)
with open(os.path.join(OUT, 'hairs.bin'), 'wb') as f:
    for k, h in enumerate(hairs):
        o = f.tell(); nvh = len(h['pos'])
        f.write(h['pos'].tobytes())
        q = np.zeros((nvh, 4), np.int8); q[:, :3] = np.clip(np.round(h['nor'] * 127), -127, 127); f.write(q.tobytes())
        f.write(h['uv'].tobytes()); f.write(h['tri'].astype(np.uint32).tobytes())
        meta['kids'][k]['hair'] = dict(style=h['style'], off=o, nv=nvh, ni=int(h['tri'].size))
json.dump(meta, open(os.path.join(OUT, 'heads.json'), 'w'))
print('bytes', os.path.getsize(os.path.join(OUT, 'heads.bin')))
