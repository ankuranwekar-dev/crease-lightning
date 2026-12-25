"""MakeHuman (CC0) base mesh → numpy, with body-shape targets and joints."""
import json, gzip, os, numpy as np
D = os.environ.get('MPFB', '/home/claude/src3p/mpfb2/src/mpfb/data')
def load_base():
    V, VT, F, FT, G, g = [], [], [], [], [], None
    for l in open(f'{D}/3dobjs/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(a) for a in p[1:4]])
        elif p[0] == 'vt': VT.append([float(a) for a in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            q = [a.split('/') for a in p[1:]]; F.append([int(a[0]) - 1 for a in q]); FT.append([int(a[1]) - 1 for a in q]); G.append(g)
    return np.array(V), np.array(VT), F, FT, G
def target(V, path, w):
    if not w: return
    p = f'{D}/targets/{path}.target.gz'
    for l in gzip.open(p, 'rt'):
        if l[0] == '#': continue
        q = l.split()
        if len(q) == 4: V[int(q[0])] += w * np.array([float(a) for a in q[1:]])
def groups(): 
    g = json.load(open(f'{D}/mesh_metadata/basemesh_vertex_groups.json')); return {k: np.concatenate([np.arange(a, b + 1) for a, b in v]) for k, v in g.items()}
def rig(name='game_engine'): 
    r = json.load(open(f'{D}/rigs/standard/rig.{name}.json')); w = json.load(open(f'{D}/rigs/standard/weights.{name}.json')); return r.get('bones', r), w.get('weights', w)
