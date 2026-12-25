"""Stage 1: body shape + draped shirt and trousers (cloth simulation). Saves stage1.npz-style data in a .blend."""
import sys; sys.path.insert(0, '.')
import bpy, bmesh, numpy as np; from mhlib import *; import view
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
V, VT, F, FT, G = load_base()
for r, w in (('caucasian', .45), ('african', .25), ('asian', .3)): target(V, f'macrodetails/{r}-male-young', w)
target(V, 'macrodetails/universal-male-young-maxmuscle-averageweight', .55); target(V, 'macrodetails/universal-male-young-averagemuscle-averageweight', .45)
V[:, 1] -= V[:13380, 1].min(); P = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) * .1
S = 1.8 / P[:13380, 2].max(); P *= S   # exactly 1.80 m tall, feet on the ground, facing -Y
g = groups(); bones, W = rig()
def cube(n): return P[g[n]].mean(0)
J = {}
for b, d in bones.items():
    if b == 'Root': continue
    for e in ('head', 'tail'):
        q = d[e]; J[b, e] = cube(q['cube_name']) if q['strategy'] == 'CUBE' else P[q['vertex_index']] if q['strategy'] == 'VERTEX' else P[q['vertex_indices']].mean(0)
np.savez('stage1.npz', P=P, J=np.array([J[b, 'head'] for b in bones if b != 'Root']), T=np.array([J[b, 'tail'] for b in bones if b != 'Root']), names=np.array([b for b in bones if b != 'Root']), par=np.array([bones[b]['parent'] for b in bones if b != 'Root']))
for b in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thigh_l', 'calf_l', 'foot_l', 'ball_l'): print(b, J[b, 'head'].round(3), J[b, 'tail'].round(3))
def mesh(name, pts, faces, smooth=True):
    m = bpy.data.meshes.new(name); m.from_pydata(pts.tolist(), [], faces); m.validate(); m.update(); o = bpy.data.objects.new(name, m); sc.collection.objects.link(o)
    if smooth: m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    return o
def part(name, faces, pts=P):
    use = sorted({i for f in faces for i in f}); mp = {v: k for k, v in enumerate(use)}; o = mesh(name, pts[use], [[mp[i] for i in f] for f in faces]); a = o.data.attributes.new('src', 'INT', 'POINT'); a.data.foreach_set('value', use); return o
bodyF = [f for f, q in zip(F, G) if q == 'body']; body = part('body', bodyF)
T = [f for f, q in zip(F, G) if q == 'helper-tights']; c = {tuple(f): P[f].mean(0) for f in T}
sh, el, wr = J['upperarm_l', 'head'], J['lowerarm_l', 'head'], J['hand_l', 'head']; ax = (el - sh) / np.linalg.norm(el - sh); L = np.linalg.norm(el - sh)
wz = J['spine_01', 'head'][2] - .02  # waistband height
def armt(p): q = np.array([abs(p[0]), p[1], p[2]]); return np.dot(q - sh, ax) / L
AW = np.zeros(len(P)); 
for b in W:
    if any(b.startswith(q) for q in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')):
        for i, w in W[b]: AW[i] += w
fa = {tuple(f): AW[f].mean() for f in T}
neckcut = lambda p: abs(p[0]) > .098 or p[2] < 1.512 + .5 * p[1]
def isarm(p): q = np.array([abs(p[0]), p[1], p[2]]); return armt(p) > .12 and np.linalg.norm(q - sh - ax * np.dot(q - sh, ax)) < .11 and abs(p[0]) > abs(sh[0]) - .01
SL = .70
shirtF = [f for f in T if (fa[tuple(f)] > .5 and armt(c[tuple(f)]) < SL and abs(c[tuple(f)][0]) < el[0]) or (fa[tuple(f)] <= .5 and wz - .07 < c[tuple(f)][2] and neckcut(c[tuple(f)]))]
trF = [f for f in T if fa[tuple(f)] < .3 and c[tuple(f)][2] < wz + .012 and c[tuple(f)][2] > .075]
Q = P.copy(); nm = mesh('tmp', P, T); N = np.zeros((len(P), 3)); nm.data.vertices.foreach_get('normal', N.ravel()) if False else None
N = np.array([v.normal for v in nm.data.vertices]); bpy.data.objects.remove(nm)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
use = {i for f in shirtF for i in f}
for i in use:  # a loose playing shirt: chest skims, belly and sleeves hang free
    p = P[i]; t = armt(p); a = AW[i] > .5; neck = 1 - sm(.0, .09, J['neck_01', 'head'][2] + .035 - p[2]) if abs(p[0]) < .1 else 0
    d = (.010 + .019 * sm(.1, SL, t)) if a else (.011 + .03 * sm(1.38, 1.1, p[2])) * sm(wz - .005, wz + .06, p[2]) + .003; Q[i] = p + N[i] * d * (1 - .75 * neck)
R = P.copy(); use = {i for f in trF for i in f}; hp, kn, an = J['thigh_l', 'head'], J['calf_l', 'head'], J['foot_l', 'head']
for i in use:
    p = P[i]; s = np.sign(p[0]) or 1; q = np.array([abs(p[0]), p[1], p[2]]); a, b = (hp, kn) if q[2] > kn[2] else (kn, an); k = (q[2] - a[2]) / (b[2] - a[2]); axp = a + (b - a) * k
    if q[2] < hp[2] - .1:
        v = q - axp; v[2] = 0; r = np.linalg.norm(v[:2]); want = np.interp(q[2], [.07, .3, .5, .75, .88], [.068, .078, .09, .11, .12]); fr = sm(hp[2] - .1, hp[2] - .22, q[2]); r2 = r + (max(r * 1.05 + .008, want) - r) * fr; v = v / max(r, 1e-4) * r2; q2 = axp + v; q2[2] = q[2]; q2[0] = max(q2[0], .006); q2[0] *= s; R[i] = q2; 
        if fr < 1: R[i] = q2 * fr + (p + N[i] * .014) * (1 - fr)
    else: R[i] = p + N[i] * (.013 - .006 * sm(wz - .03, wz + .01, p[2]))
shirt, tr = part('shirt', shirtF, Q), part('trousers', trF, R)
def cutring(o):  # subdivide, then find open edges
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2 if o is shirt else 2
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='s'); 
cutring(shirt); cutring(tr)
def relax(o, n, k=.5):  # even out the mesh so the folds come from the cloth and not from the wireframe
    bm = bmesh.new(); bm.from_mesh(o.data); 
    for _ in range(n):
        new = {}
        for v in bm.verts:
            es = [e for e in v.link_edges if e.is_boundary] if v.is_boundary else v.link_edges
            if es: new[v] = sum((e.other_vert(v).co for e in es), Vector()) / len(es)
        for v, c in new.items(): v.co = v.co.lerp(c, k)
        bm.normal_update()
        for v in bm.verts: v.co += v.normal * .00035
    bm.to_mesh(o.data); bm.free()
from mathutils import Vector
relax(shirt, 14); relax(tr, 8); print(len(shirt.data.vertices), len(tr.data.vertices))
def pin(o, fn):
    vg = o.vertex_groups.new(name='pin')
    for v in o.data.vertices:
        w = float(fn(np.array(v.co)))
        if w > 0: vg.add([v.index], min(1, w), 'REPLACE')
nz = J['neck_01', 'head'][2]
pin(shirt, lambda p: max(sm(-.03, -.006, p[2] - 1.512 - .5 * p[1]) if abs(p[0]) < .13 else 0, sm(wz - .02, wz - .05, p[2]) if not isarm(p) else 0, .9 * sm(.1,.0,abs(armt(p)-.1)) if isarm(p) and p[2] > 1.44 else 0))
pin(tr, lambda p: sm(wz - .035, wz - .005, p[2]))
body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = .004; body.collision.cloth_friction = 12
for o, shrink in ((shirt, -.02), (tr, -.012)):
    m = o.modifiers.new('cl', 'CLOTH'); st = m.settings; st.quality = 7; st.mass = .25; st.tension_stiffness = st.compression_stiffness = 18; st.shear_stiffness = 6; st.bending_stiffness = .35; st.vertex_group_mass = 'pin'; st.shrink_min = shrink; st.air_damping = 2.5
    m.collision_settings.distance_min = .004; m.collision_settings.use_self_collision = False; m.collision_settings.self_distance_min = .003; m.point_cache.frame_start = 1; m.point_cache.frame_end = 34
import time; t0 = time.time()
for f in range(1, 35): sc.frame_set(f)
print('sim', time.time() - t0)
dg = bpy.context.evaluated_depsgraph_get()
for o in (shirt, tr):
    e = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg); o.modifiers.clear(); o.data = me
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/blend/stage1.blend')
def mat(o, col):
    m = bpy.data.materials.new('m'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = .8; o.data.materials.clear(); o.data.materials.append(m)
mat(body, (.45, .27, .18)); mat(shirt, (.75, .74, .68)); mat(tr, (.1, .16, .4))
cam = view.setup((800, 1000), 24); view.shot(cam, '/tmp/c1.png', (1.6, -4.2, 1.2), (0, 0, .95), 75); view.shot(cam, '/tmp/c2.png', (-1.3, 4.2, 1.3), (0, 0, .95), 75)
