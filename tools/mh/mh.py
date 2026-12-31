# Reads MakeHuman's CC0 base mesh, targets and rig weights (github.com/makehumancommunity/makehuman, data folder).
import json, os, numpy as np
DATA = os.environ.get('MH_DATA', '/home/claude/makehumancommunity/makehuman/makehuman/data')

def load_obj(path=None):
    path = path or os.path.join(DATA, '3dobjs/base.obj')
    v, vt, faces, group = [], [], {None: []}, None
    for line in open(path):
        if line.startswith('v '): v.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '): group = line.split()[1]; faces.setdefault(group, [])
        elif line.startswith('f '):
            f = [p.split('/') for p in line.split()[1:]]
            faces[group].append([(int(a[0]) - 1, int(a[1]) - 1 if len(a) > 1 and a[1] else -1) for a in f])
    return np.array(v, np.float64), np.array(vt, np.float64), faces

_cache = {}
def target(name):
    if name in _cache: return _cache[name]
    p = os.path.join(DATA, 'targets', name if name.endswith('.target') else name + '.target')
    idx, d = [], []
    for line in open(p):
        if not line.strip() or line[0] == '#': continue
        a = line.split(); idx.append(int(a[0])); d.append([float(x) for x in a[1:4]])
    _cache[name] = (np.array(idx, dtype=np.int64), np.array(d, dtype=np.float64).reshape(-1, 3))
    return _cache[name]

def apply(v, items):
    out = v.copy()
    for name, w in items:
        if abs(w) < 1e-6: continue
        i, d = target(name); out[i] += d * w
    return out

def macro(gender=0.0, child=0.92, baby=0.08, race=(0.55, 0.3, 0.15), weight=0.5, muscle=0.5):
    """MakeHuman's macro targets for a child. gender 0 = girl, 1 = boy; race = caucasian, asian, african;
    weight/muscle 0..1 with 0.5 average (below average blends towards min)."""
    items = []
    G = [('female', 1 - gender), ('male', gender)]
    A = [('baby', baby), ('child', child)]
    for rn, rw in zip(('caucasian', 'asian', 'african'), race):
        for gn, gw in G:
            for an, aw in A: items.append((f'macrodetails/{rn}-{gn}-{an}', rw * gw * aw))
    def lvl(x):  # 0..1 -> [(min|average|max, weight)]
        return [('min', 1 - x * 2), ('average', x * 2)] if x < 0.5 else [('average', 2 - x * 2), ('max', x * 2 - 1)]
    for gn, gw in G:
        for an, aw in A:
            for mn, mw in lvl(muscle):
                for wn, ww in lvl(weight):
                    items.append((f'macrodetails/universal-{gn}-{an}-{mn}muscle-{wn}weight', gw * aw * mw * ww))
    return items

def weights():
    return json.load(open(os.path.join(DATA, 'rigs/default_weights.mhw')))['weights']

def skel():
    return json.load(open(os.path.join(DATA, 'rigs/default.mhskel')))
