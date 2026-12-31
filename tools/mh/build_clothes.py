# Fits MakeHuman's CC0 clothes and shoes (public/models/makehuman/clothes) to the game's kids.
# Each garment is put on MakeHuman's own child, re-posed on to the game's skeleton (every kid shares one), cut to
# short sleeves or shorts where a kid wears them, and painted in that kid's colours from js/shared/cast.js's look.
# It also marks which skin is covered, so the game leaves that skin out and it can never poke through the cloth.
# Writes public/models/clothes/clothes.json, clothes.bin and kid<N>.webp, kid<N>-s.webp.
# Run: MH_DATA=<makehuman>/makehuman/data python3 tools/mh/build_clothes.py kids.json   (kids.json: tools/mh/dump_kids.cjs)
import json, os, sys, base64, numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
from mh import load_obj, apply, macro, weights, skel

HERE = os.path.dirname(os.path.abspath(__file__))
MHA = os.path.join(HERE, '../../public/models/makehuman/clothes')
OUT = os.path.join(HERE, '../../public/models/clothes'); os.makedirs(OUT, exist_ok=True)
GAME = json.load(open(sys.argv[1]))
CLOTH, SHOE = 1024, 512

# ---- what each kid wears. Colours by part of the garment (parts: pieces of cloth, biggest first)
# garment: suit, sleeve (part of the upper arm kept), leg (part of the thigh+shin kept, 0..1), loose (how much wider the leg gets)
GARMENTS = {
    'jacket':     dict(src='male_casualsuit05'),
    'tee-shorts': dict(src='male_casualsuit04', leg=0.40, loose=0.24),
    'tee-knee':   dict(src='male_casualsuit04', leg=0.47, loose=0.20),
    'shirt-shorts': dict(src='male_casualsuit03', sleeve=0.80, leg=0.38, loose=0.24),
    'shirt-long': dict(src='male_casualsuit03', sleeve=0.80),
    # the girls keep the game's own frock and kameez skirts; MakeHuman's plain tee makes the top, tucked into the waist
    'frock-top':  dict(src='male_casualsuit04', leg=0.36, loose=0.06, tuck=[1], below={0: 0.0}),   # with shorts under the skirt
    'kurta':      dict(src='male_casualsuit04', keep=[0, 1], tuck=[1], below={0: -0.2}),
    'frock-jacket': dict(src='male_casualsuit05', leg=0.36, loose=0.06, tuck=[2, 3], over=[0], below={1: 0.0}),
    'sneakers':   dict(src='shoes05', shoe=True),
    'laceups':    dict(src='shoes01', shoe=True),
}
KIDS = {
    'Avijit': dict(wear='jacket', shoes='sneakers', shoetex='shoes05', socks=False,
                   parts=[(0xe2a21c, 'plain'), (0x2c4468, 'denim'), (0x9a9ea4, 'plain'), (0x9a9ea4, 'plain')]),
    'Titun':  dict(wear='frock-top', parts=[(0xe0507f, 'cotton'), (0xffc2d6, 'plain')], shoes='sneakers', shoetex='shoes05'),
    'Vombol': dict(wear='tee-shorts', shoes='sneakers', shoetex='shoes06', parts=[(0xa58c5e, 'denim'), (0x2f7fd6, 'hoops', 0xf7f7f7, 16)]),
    'Bisu':   dict(wear='shirt-shorts', shoes='laceups', shoetex='shoes04', parts=[(0xf6f6f4, 'shirt'), (0x22356a, 'denim')]),
    'Lullu':  dict(wear='kurta', parts=[(0xfff4e0, 'cotton'), (0xf5a22e, 'floral', 0xfff3c4, 17)], dupatta=True),
    'Kanu':   dict(wear='frock-jacket', parts=[(0x5a86c4, 'plain'), (0x2f8a76, 'cotton'), (0xfbfaf4, 'plain'), (0xfbfaf4, 'plain')], shoes='sneakers', shoetex='shoes05'),
    'Munu':   dict(wear='kurta', socks=False, parts=[(0xfaf6ef, 'cotton'), (0x7d43b8, 'floral', 0xf6d684, 15)], shoes='sneakers', shoetex='shoes05'),
    'Suvo':   dict(wear='tee-knee', shoes='sneakers', shoetex='shoes05', parts=[(0x4c4f5a, 'denim'), (0x2f9e57, 'hoops', 0xd8f2e0, 11)]),
    'Guddu':  dict(wear='shirt-long', shoes='laceups', shoetex='shoes01', socks=False, parts=[(0xe0812a, 'check', 0xf8e6c8, 10), (0x4a3b30, 'denim')]),
}

# ---- MakeHuman's child, its joints, and its weights renamed to the game's bones
v0, _, FACES = load_obj()
V = apply(v0, macro(gender=1, child=0.94, baby=0.06, race=(0.5, 0.32, 0.18)))
SK = skel()
def mj(bone, end='head'): return V[SK['joints'][SK['bones'][bone][end]]].mean(0)
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'] + [b + s for s in ('_l', '_r') for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball')]
BI = {b: i for i, b in enumerate(BONES)}
def game_bone(n):
    s = '_l' if n.endswith('.L') else '_r' if n.endswith('.R') else ''
    b = n.split('.')[0]
    for pre, g in (('clavicle', 'clavicle'), ('shoulder', 'clavicle'), ('upperarm', 'upperarm'), ('lowerarm', 'lowerarm'), ('wrist', 'hand'), ('finger', 'hand'), ('metacarpal', 'hand'),
                   ('upperleg', 'thigh'), ('lowerleg', 'calf'), ('foot', 'foot'), ('toe', 'ball')):
        if b.startswith(pre): return g + s
    return {'root': 'pelvis', 'pelvis': 'pelvis', 'spine05': 'spine_01', 'spine04': 'spine_01', 'spine03': 'spine_02', 'spine02': 'spine_03', 'spine01': 'spine_03', 'breast': 'spine_03',
            'neck01': 'neck_01', 'neck02': 'neck_01', 'neck03': 'neck_01'}.get(b, 'Head')
WB = np.zeros((len(v0), len(BONES)))
for n, lst in weights().items():
    a = np.array(lst, float)
    if len(a): np.add.at(WB[:, BI[game_bone(n)]], a[:, 0].astype(int), a[:, 1])

# ---- the game's joints and bodies
J = {k: np.array(v[1:]) for k, v in GAME[0]['j'].items()}
def body(kid):
    k = next(x for x in GAME if x['name'] == kid)
    P = np.array(k['pos']).reshape(-1, 3); N = np.array(k['nor']).reshape(-1, 3); pat = np.array(k['pat']).reshape(-1, 2)[:, 0]
    n = int((pat == 10).sum()); I = np.array(k['idx']).reshape(-1, 3); I = I[(I < n).all(1)]
    names = {v[0]: b for b, v in k['j'].items()}
    si = np.array(k['si']).reshape(-1, 4)[:n]; sw = np.array(k['sw']).reshape(-1, 4)[:n]
    dom = np.array([names[int(x)] for x in si[np.arange(n), sw.argmax(1)]])
    return P[:n], N[:n], I, dom
BODY = {'boy': body('Vombol'), 'girl': body('Titun')}

def unit(a): return a / np.linalg.norm(a)
def turn(a, b):  # the smallest turn taking direction a to b
    v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)
def radius(P, a, b):
    u = unit(b - a); t = (P - a) @ u / np.linalg.norm(b - a); m = (t > 0.25) & (t < 0.75)
    return np.median(np.linalg.norm((P[m] - a) - np.outer((P[m] - a) @ u, u), axis=1))

used = np.unique([a[0] for f in FACES['body'] for a in f]); mdom = WB[used].argmax(1)
LIMB = {}
for s, S in (('_l', '.L'), ('_r', '.R')):
    for g, a, b, ga, gb in (('upperarm', 'upperarm01', 'lowerarm01', 'upperarm', 'lowerarm'), ('lowerarm', 'lowerarm01', 'wrist', 'lowerarm', 'hand'),
                            ('thigh', 'upperleg01', 'lowerleg01', 'thigh', 'calf'), ('calf', 'lowerleg01', 'foot', 'calf', 'foot')):
        A, B, A2, B2 = mj(a + S), mj(b + S), J[ga + s], J[gb + s]
        P, N, I, dom = BODY['boy']
        r = radius(P[dom == g + s], A2, B2) / radius(V[used[mdom == BI[g + s]]], A, B)
        if s == '_l': print(f'{g}: length x{np.linalg.norm(B2 - A2) / np.linalg.norm(B - A):.3f} width x{r:.3f}')
        LIMB[g + s] = (A, unit(B - A), np.linalg.norm(B2 - A2) / np.linalg.norm(B - A), r, turn(unit(B - A), unit(B2 - A2)), A2)
    LIMB['hand' + s] = LIMB['lowerarm' + s]
SY = [mj('upperleg01.L')[1], mj('upperarm01.L')[1], mj('neck01')[1]]; GY = [J['thigh_l'][1], J['upperarm_l'][1], J['neck_01'][1]]
SXH, SXS = J['thigh_l'][0] / mj('upperleg01.L')[0], J['upperarm_l'][0] / mj('upperarm01.L')[0]
SZM = [mj('upperleg01.L')[2], mj('upperarm01.L')[2], mj('neck01')[2]]; SZG = [J['thigh_l'][2], J['upperarm_l'][2], J['neck_01'][2]]
TK = (GY[1] - GY[0]) / (SY[1] - SY[0])
print(f'torso: tall x{TK:.3f} hips x{SXH:.3f} shoulders x{SXS:.3f}')
def torso(p):
    y = np.where(p[:, 1] < SY[0], GY[0] + (p[:, 1] - SY[0]) * TK, np.where(p[:, 1] > SY[2], GY[2] + (p[:, 1] - SY[2]) * TK, np.interp(p[:, 1], SY, GY)))
    t = np.clip((p[:, 1] - SY[0]) / (SY[1] - SY[0]), 0, 1)
    depth = TK * 1.0
    wide = SXH + (SXS - SXH) * t; neck = np.clip((p[:, 1] - SY[1]) / (SY[2] - SY[1]), 0, 1)
    wide = wide + (depth - wide) * neck                       # the collar keeps its round shape
    return np.stack([p[:, 0] * wide, y, np.interp(y, GY, SZG) + (p[:, 2] - np.interp(p[:, 1], SY, SZM)) * depth], 1)
def limb(p, b, ease):
    a, u, kl, kr, R, a2 = LIMB[b]
    d = p - a; t = d @ u; rad = d - np.outer(t, u)
    return a2 + (np.outer(t * kl, u) + rad * kr * ease) @ R.T
# the foot: MakeHuman's shoe scaled to cover the game's foot, sole on the ground
gf = {s: BODY['boy'][0][np.isin(BODY['boy'][3], ['foot' + s, 'ball' + s])] for s in ('_l', '_r')}
def foot(p, s):
    S = '.L' if s == '_l' else '.R'; F = V[used[np.isin(mdom, [BI['foot' + s], BI['ball' + s]])]]; G = gf[s]
    k = (G[:, 2].max() - G[:, 2].min()) / (F[:, 2].max() - F[:, 2].min()) * 1.02
    c = (F.min(0) + F.max(0)) / 2; g = (G.min(0) + G.max(0)) / 2
    q = (p - c) * np.array([k * 1.04, k, k]) + g; q[:, 1] = -1.0 + (p[:, 1] - F[:, 1].min()) * k
    return q
def repose(p, w, ease=1.1):
    out = np.zeros_like(p); T = torso(p)
    for b, i in BI.items():
        if not w[:, i].any(): continue
        q = limb(p, b, ease) if b in LIMB else foot(p, b[-2:]) if b[:4] in ('foot', 'ball') else T
        out += q * w[:, i:i + 1]
    return out

# ---- garments
def parse(path):
    refs, w, off, sc, obj, inv = [], [], [], {}, None, False
    for line in open(path):
        a = line.split()
        if not a or a[0][0] == '#': continue
        if a[0] in ('x_scale', 'y_scale', 'z_scale'): sc[a[0][0]] = (int(a[1]), int(a[2]), float(a[3]))
        elif a[0] == 'obj_file': obj = a[1]
        elif a[0] == 'verts': inv = True
        elif inv:
            try: n = [float(x) for x in a]
            except ValueError:
                if refs: inv = False
                continue
            if len(n) == 9: refs.append([int(x) for x in n[:3]]); w.append(n[3:6]); off.append(n[6:])
            elif len(n) == 1: refs.append([int(n[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
    k = np.array([abs(V[sc[a][0]][i] - V[sc[a][1]][i]) / sc[a][2] for i, a in enumerate('xyz')])
    refs, w = np.array(refs), np.array(w)
    W = np.clip((WB[refs] * np.clip(w, 0, None)[..., None]).sum(1), 0, None)
    p = (V[refs] * w[..., None]).sum(1) + np.array(off) * k
    for i in np.where(W.sum(1) < 1e-4)[0]: W[i] = WB[used[np.linalg.norm(V[used] - p[i], axis=1).argmin()]]
    return p, W / W.sum(1, keepdims=True), os.path.join(os.path.dirname(path), obj)

def clip(att, tri, part, field):  # keep where field >= 0, cutting triangles cleanly along the line
    att = list(att); f = list(field); cut = {}; T = []; Q = []
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            t = f[k[0]] / (f[k[0]] - f[k[1]]); cut[k] = len(att); att.append(att[k[0]] * (1 - t) + att[k[1]] * t); f.append(0.0)
        return cut[k]
    for t, q in zip(tri, part):
        poly = []
        for j in range(3):
            a, b = int(t[j]), int(t[(j + 1) % 3])
            if f[a] >= 0: poly.append(a)
            if (f[a] >= 0) != (f[b] >= 0): poly.append(mid(a, b))
        for j in range(1, len(poly) - 1): T.append([poly[0], poly[j], poly[j + 1]]); Q.append(q)
    return np.array(att), np.array(T), np.array(Q)

def smooth01(a, b, x): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def along(p, b):
    a, u, *_ = LIMB[b]; return (p - a) @ u
def make(name, G, socks=True):
    p, W, obj = parse(os.path.join(MHA, G['src'], G['src'] + '.mhclo'))
    ov, vt, F = load_obj(obj); faces = [f for g in F.values() for f in g]
    root = list(range(len(ov)))
    def find(a):
        while root[a] != a: root[a] = root[root[a]]; a = root[a]
        return a
    for f in faces:
        for a in f[1:]: root[find(a[0])] = find(f[0][0])
    comp = np.array([find(f[0][0]) for f in faces]); order = sorted(set(comp), key=lambda c: -(comp == c).sum()); num = {c: i for i, c in enumerate(order)}
    # corners split by uv
    key = {}; vm = []; tm = []; tri = []; part = []
    for f, c in zip(faces, comp):
        r = []
        for a in f:
            if a not in key: key[a] = len(vm); vm.append(a[0]); tm.append(a[1])
            r.append(key[a])
        for j in range(1, len(r) - 1): tri.append([r[0], r[j], r[j + 1]]); part.append(num[c])
    vm = np.array(vm); tri = np.array(tri); part = np.array(part)
    if G.get('shoe'): q = repose(p, W, 1.12)
    else: q = repose(p, W)
    att = np.concatenate([q[vm], vt[tm], W[vm], p[vm]], 1)
    nb = len(BONES); leg = lambda a: a[:, 5 + nb:8 + nb]; wt = lambda a: a[:, 5:5 + nb]
    L1 = np.linalg.norm(mj('lowerleg01.L') - mj('upperleg01.L')); L2 = np.linalg.norm(mj('foot.L') - mj('lowerleg01.L')); LA = np.linalg.norm(mj('lowerarm01.L') - mj('upperarm01.L'))
    if 'leg' in G:
        cut = mj('upperleg01.L')[1] - (mj('upperleg01.L')[1] - mj('foot.L')[1]) * G['leg']
        att, tri, part = clip(att, tri, part, leg(att)[:, 1] - cut)
        # wider towards the hem, like children's shorts
        for s in ('_l', '_r'):
            side = (att[:, 0] > 0) == (s == '_l'); y = att[:, 1]; hem = y.min(); t = np.clip((J['thigh' + s][1] - y) / (J['thigh' + s][1] - hem), 0, 1)
            sel = side & (t > 0) & (wt(att)[:, [BI['thigh' + s], BI['calf' + s]]].sum(1) > 0.4)
            t = np.maximum(t, 0.25 * smooth01(0.0, 0.12, t)); c = np.array([J['thigh' + s][0], (J['thigh' + s][2] + J['calf' + s][2]) / 2]); k = 1 + G['loose'] * t[sel] ** 0.7
            x = c[0] + (att[sel, 0] - c[0]) * k; sg = 1 if s == '_l' else -1
            att[sel, 0] = sg * np.maximum(x * sg, 0.006); att[sel, 2] = c[1] + (att[sel, 2] - c[1]) * k
    if 'sleeve' in G:
        f = np.full(len(att), 9.0)
        for s in ('_l', '_r'):
            m = (wt(att)[:, [BI[b + s] for b in ('upperarm', 'lowerarm', 'hand')]].sum(1) > 0.5)
            f[m] = LA * G['sleeve'] - along(leg(att), 'upperarm' + s)[m]
        att, tri, part = clip(att, tri, part, f)
    if G.get('shoe') and not socks: att, tri, part = clip(att, tri, part, -0.86 - att[:, 1])
    if 'keep' in G: m = np.isin(part, G['keep']); tri = tri[m]; part = part[m]
    def cut(att, tri, part, sel, f):  # cut only some parts (parts never share corners)
        m = np.zeros(len(att), bool); m[tri[np.isin(part, sel)]] = True
        return clip(att, tri, part, np.where(m, f, 9.0))
    if 'tuck' in G or 'over' in G:   # tucked: drawn in to pass inside the skirt's waistband; over: a short jacket just outside it
        for sel, line, lo in ((G.get('tuck', []), 0.05, None), (G.get('over', []), 0.055, 0.212)):
            if not sel: continue
            att, tri, part = cut(att, tri, part, sel, att[:, 1] - line)
            m = np.zeros(len(att), bool); m[tri[np.isin(part, sel)]] = True
            x, y, z = att[:, 0], att[:, 1], att[:, 2] + 0.05; d = np.maximum(np.hypot(x, z), 1e-6)
            want = np.minimum(d, 0.17) if lo is None else np.maximum(d, lo); k = 1 + (want / d - 1) * (1 - smooth01(0.1, 0.24, y)) * m
            att[:, 0] = x * k; att[:, 2] = z * k - 0.05
    for q, line in G.get('below', {}).items(): att, tri, part = cut(att, tri, part, [q], line - att[:, 1])
    use = np.unique(tri); re = np.full(len(att), -1); re[use] = np.arange(len(use)); att = att[use]; tri = re[tri]
    P = att[:, :3]; w = wt(att).copy()
    # normals over the welded surface, so uv seams don't show
    _, weld = np.unique(np.round(P, 5), axis=0, return_inverse=True); weld = weld.ravel()
    fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); n = np.zeros((weld.max() + 1, 3))
    for j in range(3): np.add.at(n, weld[tri[:, j]], fn)
    n = n[weld]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    print(f'{name}: {len(P)} verts {len(tri)} tris, y {P[:, 1].min():.3f}..{P[:, 1].max():.3f}, arms to x {P[:, 0].max():.3f}')
    return dict(P=P, N=n, uv=att[:, 3:5], w=w, tri=tri, part=part, src=G['src'])

GEO = {}
def dupatta(top):
    """A long scarf laid over the left shoulder and across to the right hip, front and back: a band of the top's own
    cloth, lifted a little off it, so it always lies on the top. uv: across and along the scarf."""
    G = GEO[top]; sel = G['part'] == 1; arm = G['w'][:, [BI[b + s] for s in ('_l', '_r') for b in ('upperarm', 'lowerarm', 'hand')]].sum(1)
    a, b = np.array([0.105, 0.50]), np.array([-0.15, 0.05]); u = (b - a) / np.linalg.norm(b - a); nn = np.array([-u[1], u[0]])
    att = np.concatenate([G['P'], G['N'], G['w'], arm[:, None]], 1); tri = G['tri'][sel]; part = np.zeros(len(tri), int)
    across = lambda q: (q[:, :2] - a) @ nn
    W = 0.05
    for f in (lambda q: W - across(q), lambda q: across(q) + W, lambda q: 0.75 - q[:, -1]): att, tri, part = clip(att, tri, part, f(att))
    use = np.unique(tri); re = np.full(len(att), -1); re[use] = np.arange(len(use)); att = att[use]; tri = re[tri]
    d = across(att); al = (att[:, :2] - a) @ u; N = att[:, 3:6] / np.linalg.norm(att[:, 3:6], axis=1, keepdims=True)
    lift = 0.013 + 0.004 * np.cos(d / W * 7)                  # soft lengthwise folds
    uv = np.stack([d / W * 0.5 + 0.5, np.clip(al / 0.62 + 0.12, 0, 1)], 1)
    print(f'dupatta: {len(att)} verts {len(tri)} tris')
    return dict(P=att[:, :3] + N * lift[:, None], N=N, uv=uv, w=att[:, 6:6 + len(BONES)], tri=tri, part=part, src=None)
def scarf():
    x = (np.arange(SHOE) + 0.5) / SHOE; X, Y = np.meshgrid(x, x); c = np.broadcast_to(rgb(0x1f9a62), (SHOE, SHOE, 3)).copy(); g = rgb(0xf3d27a)
    e = np.minimum(X, 1 - X); c[(e < 0.09) | ((e > 0.13) & (e < 0.155))] = g             # a gold border
    q = np.hypot((X * 5 + 0.5 * np.floor(Y * 26)) % 1 - 0.5, (Y * 26) % 1 - 0.5); c[(q < 0.16) & (e > 0.2)] = rgb(0xbff2d8)
    return c * (0.88 + 0.12 * np.cos((X - 0.5) * 14))[..., None]

def geo(name, socks=True):
    k = name if socks or not GARMENTS[name].get('shoe') else name + '-low'
    if k not in GEO: GEO[k] = make(k, GARMENTS[name], socks)
    return k

# ---- which skin is under cloth: 1 = covered (left out), 2 = near an edge (drawn a little further in)
def covered(base, names):
    P, N, I, dom = BODY[base]; hit = np.zeros(len(P), bool)
    for g in names:
        G = GEO[g]; A = G['P'][G['tri'][:, 0]]; E1 = G['P'][G['tri'][:, 1]] - A; E2 = G['P'][G['tri'][:, 2]] - A
        for s in range(0, len(P), 400):
            d = N[s:s + 400]; o = P[s:s + 400] - d * 0.05
            h = np.cross(d[:, None], E2[None]); a = (E1[None] * h).sum(-1); a[np.abs(a) < 1e-12] = 1e-12
            q = o[:, None] - A[None]; u = (q * h).sum(-1) / a; c = np.cross(q, E1[None]); v = (d[:, None] * c).sum(-1) / a; t = (E2[None] * c).sum(-1) / a
            hit[s:s + 400] |= ((u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0) & (t < 0.17)).any(1)
    _, weld = np.unique(np.round(P, 4), axis=0, return_inverse=True); weld = weld.ravel(); T = weld[I]
    h = np.zeros(weld.max() + 1, bool); h[weld] = hit
    full = h.copy()
    for _ in range(1):
        bad = ~full[T].all(1); full[np.unique(T[bad])] = False
    return np.where(full[weld], 1, np.where(h[weld], 2, 0)).astype(np.uint8)

# ---- painting
def rgb(c): return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], float) / 255
def pic(src, kind, size):
    f = os.path.join(MHA, src, f'{src}_{kind}.webp')
    return np.array(Image.open(f).convert('RGB').resize((size, size), Image.LANCZOS), float) / 255 if os.path.exists(f) else None
def raster(size, uv, tri, att):
    out = np.zeros((size, size, att.shape[1])); m = np.zeros((size, size), bool); q = np.stack([uv[:, 0] * size - 0.5, (1 - uv[:, 1]) * size - 0.5], 1)
    for t in tri:
        a, b, c = q[t]; x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size - 1)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9 or x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den; l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den; l3 = 1 - l1 - l2
        i = (l1 >= -0.03) & (l2 >= -0.03) & (l3 >= -0.03)
        out[y0:y1 + 1, x0:x1 + 1][i] = (l1[..., None] * att[t[0]] + l2[..., None] * att[t[1]] + l3[..., None] * att[t[2]])[i]; m[y0:y1 + 1, x0:x1 + 1] |= i
    return out, m
def bleed(img, m, r=10):  # spread colours past the edges of each piece, so no dark lines show at the seams
    img = img * m[..., None]; m = m.astype(float)
    for _ in range(r):
        a = np.zeros_like(img); b = np.zeros_like(m)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): a += np.roll(img, (dy, dx), (0, 1)); b += np.roll(m, (dy, dx), (0, 1))
        e = (m == 0) & (b > 0); img[e] = a[e] / b[e][:, None]; m[e] = 1
    img[m == 0] = img[m > 0].mean(0); return img
def paint(G, K):
    S = CLOTH; arm = G['w'][:, [BI[b + s] for s in ('_l', '_r') for b in ('upperarm', 'lowerarm', 'hand')]].sum(1)
    # stripes follow the cloth: up the body, and along the sleeve on the arm
    P = G['P']; up = P[:, 1]
    dif, nrm, ao = (pic(G['src'], k, S) for k in ('diffuse', 'normal', 'ao'))
    fold = np.ones((S, S)) if nrm is None else np.clip(1 - 2.2 * (1 - np.clip(nrm[..., 2] * 2 - 1, 0, 1)), 0.55, 1)
    fold = np.array(Image.fromarray((fold * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5)), float) / 255
    lum = dif @ [0.3, 0.59, 0.11]; a0 = np.ones((S, S)) if ao is None else ao[..., 0]
    img = np.zeros((S, S, 3)); M = np.zeros((S, S), bool)
    for pi, spec in enumerate(K['parts']):
        if spec is None: continue
        t = G['tri'][G['part'] == pi]
        if not len(t): continue
        A, m = raster(S, G['uv'], t, np.concatenate([P, arm[:, None]], 1))
        c = rgb(spec[0]); kind = spec[1]; col = np.broadcast_to(c, (S, S, 3)).copy(); x, y, z, ar = (A[..., i] for i in range(4)); arm_ = ar > 0.5
        soft = 0.3 if c.min() > 0.85 else 0.6                    # white cloth shows its folds only faintly
        shade = (1 - soft * 0.45 + soft * 0.45 * a0) * (1 - soft + soft * fold)
        def step(f): return np.clip((np.abs((f % 1) - 0.5) - 0.25) * 14 + 0.5, 0, 1)
        if kind == 'hoops':
            k = step(np.where(arm_, np.abs(x), y) * spec[3]); col = c + (rgb(spec[2]) - c) * k[..., None]
        elif kind == 'check':
            around = np.where(arm_, np.where(np.abs(ar) > 0.5, y, 0), np.arctan2(x, z + 0.05) * 0.15); k = (step(np.where(arm_, np.abs(x), y) * spec[3]) + step(around * spec[3])) / 2
            col = c + (rgb(spec[2]) - c) * k[..., None]
        elif kind == 'floral':                               # the same little flowers the game draws on the skirt
            n = round(2 * np.pi * 0.2 * spec[3]); rad = np.where(arm_, 0.06, np.hypot(x, z + 0.05)); na = np.where(arm_, round(2 * np.pi * 0.06 * spec[3]), n)
            cx = np.where(arm_, np.arctan2(y - J['upperarm_l'][1], z - J['upperarm_l'][2]), np.arctan2(x, z + 0.05)) / (2 * np.pi) * na; cy = np.where(arm_, np.abs(x), y) * spec[3]; cx = cx + 0.5 * np.floor(cy)
            qx, qy = (cx % 1 - 0.5) * 2 * np.pi * rad * spec[3] / na, cy % 1 - 0.5; rr = np.hypot(qx, qy); petal = 0.27 * (0.55 + 0.45 * np.cos(5 * np.arctan2(qy, qx)))
            k = np.clip((petal - rr) * 20 + 0.5, 0, 1); col = c + (rgb(spec[2]) - c) * k[..., None]; col = np.where((rr < 0.08)[..., None], np.array([1.0, 0.92, 0.54]), col)
        if kind in ('shirt', 'check'):                       # the button strip down the front
            front = (z > 0.0) & ~arm_ & (y < 0.47); d = np.abs(np.abs(x) - 0.018)
            col = np.where((front & (d < 0.0022))[..., None], col * 0.82, col)
            gy = ((0.45 - y) % 0.085) - 0.0425; b = front & (x ** 2 + gy ** 2 < 0.0075 ** 2); rim = b & (x ** 2 + gy ** 2 > 0.0055 ** 2)
            col = np.where(b[..., None], np.where(rim[..., None], 0.55, 0.9), col)
        if kind == 'denim':
            med = np.median(lum[m]); f = np.clip(lum / med, 0.45, 1.22); shade = shade * f ** (0.55 if c.max() < 0.5 else 0.4)
            low = y - P[t].reshape(-1, 3)[:, 1].min()        # a sewn hem
            shade = np.where((low > 0.016) & (low < 0.020), shade * 0.72, shade)
        elif kind in ('plain', 'shirt', 'check', 'hoops'):
            pass
        img[m] = (col * shade[..., None])[m]; M |= m
    return bleed(np.clip(img, 0, 1), M)
def shoe(G, tex):  # the shoe's own picture, with clean white socks
    a = np.array(Image.open(os.path.join(MHA, tex, tex + '_diffuse.webp')).convert('RGB').resize((SHOE, SHOE), Image.LANCZOS), float) / 255
    if tex == 'shoes05': a = np.clip(a * 1.3, 0, 0.97)   # white canvas shoes, a little brighter
    for q in (2, 3):  # the two biggest parts are the shoes, the other two the socks
        _, m = raster(SHOE, G['uv'], G['tri'][G['part'] == q], G['P']); l = a[m] @ [0.3, 0.59, 0.11]
        a[m] = np.clip((l / np.median(l))[:, None] ** 0.8 * np.array([0.93, 0.93, 0.92]), 0, 1)
    return a

# ---- write it all
kids = {}
for k in GAME:
    K = KIDS.get(k['name'])
    if not K: continue
    ps = ([geo(K['wear'])] if 'wear' in K else []) + ([geo(K['shoes'], K.get('socks', True))] if 'shoes' in K else [])
    if K.get('dupatta'): GEO['dupatta'] = GEO.get('dupatta') or dupatta(ps[0]); ps.append('dupatta')
    cv = covered(k['base'], ps)
    im = np.zeros((CLOTH, CLOTH + SHOE, 3)); im[:, :CLOTH] = paint(GEO[ps[0]], K)
    if len(ps) > 1: im[:SHOE, CLOTH:] = scarf() if K.get('dupatta') else shoe(GEO[ps[1]], K['shoetex'])
    im[SHOE:, CLOTH:] = im[SHOE - 1, CLOTH:][None]
    W_ = CLOTH + SHOE; rect = [[0, 0, CLOTH / W_, 1], [CLOTH / W_, 0.5, SHOE / W_, 0.5]]; name = 'kid%d' % GAME.index(k)
    pil = Image.fromarray((im * 255).round().astype(np.uint8)); pil.save(os.path.join(OUT, name + '.webp'), quality=84, method=6)
    pil.resize((pil.width // 2, pil.height // 2), Image.LANCZOS).save(os.path.join(OUT, name + '-s.webp'), quality=82, method=6)
    print(k['name'], ps, 'skin covered', int((cv == 1).sum()), 'edge', int((cv == 2).sum()), 'of', len(cv))
    kids[k['name']] = dict(tex=name, pieces=[dict(g=p, rect=r) for p, r in zip(ps, rect)], _cv=cv)
buf = bytearray(); meta = dict(bones=BONES, garments={}, kids={})
def put(a):
    while len(buf) % 4: buf.append(0)
    o = len(buf); buf.extend(a.tobytes()); return o
for g, G in GEO.items():
    top = np.argsort(-G['w'], 1)[:, :4]; w = np.take_along_axis(G['w'], top, 1); w = w / w.sum(1, keepdims=True)
    wi = np.round(w * 255).astype(int); wi[:, 0] += 255 - wi.sum(1)
    meta['garments'][g] = dict(nv=len(G['P']), ni=int(G['tri'].size), pos=put(np.round(G['P'] * 30000).astype(np.int16)), nor=put(np.round(G['N'] * 127).astype(np.int8)),
        uv=put(np.round(np.clip(G['uv'], 0, 1) * 65535).astype(np.uint16)), si=put(top.astype(np.uint8)), sw=put(wi.astype(np.uint8)), idx=put(G['tri'].astype(np.uint16)))
for n, k in kids.items():
    cv = k.pop('_cv'); k['skin'] = put(cv); k['nskin'] = len(cv); meta['kids'][n] = k
open(os.path.join(OUT, 'clothes.bin'), 'wb').write(buf); json.dump(meta, open(os.path.join(OUT, 'clothes.json'), 'w'), separators=(',', ':'))
print(len(buf), 'bytes')
