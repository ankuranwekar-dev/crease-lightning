"""Stage 3: one texture atlas for the whole figure (normals and shade baked from the high-poly parts, masks painted
from 3D position), a second, lighter level of detail, and export to a compact binary for the game."""
import sys; sys.path.insert(0, '.')
import bpy, bmesh, math, json, struct, os, numpy as np; from mathutils import Vector
from PIL import Image; from faces import *; from scipy.spatial import cKDTree; from scipy.ndimage import distance_transform_edt, gaussian_filter
SZ = int(os.environ.get('SZ', 2048)); OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../.build3d')); os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath='/home/claude/blend/stage2.blend'); sc = bpy.context.scene
d = np.load('stage1.npz'); names = list(d['names']); Jt = d['J']; TL = d['T']; J = dict(zip(names, Jt))
LO = {o.name[3:]: o for o in bpy.data.objects if o.name.startswith('lo_')}; HI = {o.name[3:]: o for o in bpy.data.objects if o.name.startswith('hi_')}
ORDER = ['head', 'eyes', 'mouth', 'arms', 'hair', 'hairb', 'hairk', 'hairc', 'shirt', 'trousers', 'shoes', 'cap', 'hat', 'helmet', 'grille', 'pads', 'wkpads', 'gloves', 'wkgloves']
DENS = dict(head=2.0, eyes=.6, mouth=.35, arms=1.2, hair=1.1, hairb=1.1, hairk=1.1, hairc=.5, shirt=1.2, trousers=.8, shoes=1.1, cap=1.1, hat=.8, helmet=1.1, grille=.25, pads=.95, wkpads=.6, gloves=1.3, wkgloves=.8)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def only(*obs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[-1]
for k in ORDER:
    o = LO[k]; 
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='UV'); only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=0, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    # same texel density everywhere, times the part's importance
    me = o.data; uv = np.zeros(len(me.loops) * 2, 'f'); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); a3 = sum(p.area for p in me.polygons); a2 = 0
    for p in me.polygons:
        q = uv[list(p.loop_indices)]; x, y = q[:, 0], q[:, 1]; a2 += abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
    uv *= math.sqrt(a3 / a2) * DENS[k]; me.uv_layers[0].data.foreach_set('uv', uv.ravel())
obs = [LO[k] for k in ORDER]; only(*obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0022, rotate=True, scale=True); bpy.ops.object.mode_set(mode='OBJECT')
UV = {}
for k in ORDER: me = LO[k].data; uv = np.zeros(len(me.loops) * 2, 'f'); me.uv_layers[0].data.foreach_get('uv', uv); UV[k] = uv.reshape(-1, 2)
print('uv range', min(u.min() for u in UV.values()), max(u.max() for u in UV.values()))
# --- bake ---
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; b = sc.render.bake; b.use_selected_to_active = True; b.margin = 0; b.use_clear = False; b.normal_space = 'TANGENT'
img = {n: bpy.data.images.new(n, SZ, SZ, float_buffer=True) for n in ('nor', 'ao')}
img['nor'].generated_color = (.5, .5, 1, 1); img['ao'].generated_color = (1, 1, 1, 1)
for i in img.values(): i.colorspace_settings.name = 'Non-Color'
w = bpy.data.worlds.new('w'); sc.world = w
m = bpy.data.materials.new('bk'); m.use_nodes = True; nt = m.node_tree; nd = {n: nt.nodes.new('ShaderNodeTexImage') for n in img}; [setattr(nd[n], 'image', img[n]) for n in img]
CAGE = dict(shirt=.012, trousers=.010, pads=.024, wkpads=.024, gloves=.008, wkgloves=.008, hair=.006, hairb=.010, hairk=.009, mouth=.002, head=.004, arms=.004, eyes=.002, hairc=.004, shoes=.005, cap=.004, hat=.005, helmet=.005, grille=.003)
for o in bpy.data.objects:
    if o.type == 'MESH': o.hide_render = True; o.data.materials.clear(); o.data.materials.append(m)
for k in ORDER:
    lo, hi = LO[k], HI[k]; lo.hide_render = hi.hide_render = False; b.cage_extrusion = CAGE[k]; b.max_ray_distance = CAGE[k] * 2.2
    for n, typ, s in (('nor', 'NORMAL', 1), ('ao', 'AO', 40)):
        nt.nodes.active = nd[n]; nd[n].select = True; only(hi, lo); sc.cycles.samples = s
        if typ == 'AO': lo.hide_render = True if False else False
        bpy.ops.object.bake(type=typ)
    lo.hide_render = hi.hide_render = True
def arr(i): a = np.zeros(SZ * SZ * 4, 'f'); i.pixels.foreach_get(a); return a.reshape(SZ, SZ, 4)
nor, ao = arr(img['nor'])[..., :3], arr(img['ao'])[..., 0]
# --- 3D position of every texel (own rasteriser) ---
pos = np.zeros((SZ, SZ, 3), 'f'); pid = np.full((SZ, SZ), -1, 'i2')
tris = {}; tag = np.zeros((SZ, SZ), bool); NSH = LO['shirt']['collar']
for pi, k in enumerate(ORDER):
    me = LO[k].data; me.calc_loop_triangles(); V = np.zeros(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); lt = np.zeros(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', lt); vt = np.zeros(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('vertices', vt); lt, vt = lt.reshape(-1, 3), vt.reshape(-1, 3); tris[k] = (V, vt, lt)
    for a, c in zip(vt, lt):
        q = UV[k][c] * SZ - .5; x0, y0 = np.floor(q.min(0)).astype(int); x1, y1 = np.ceil(q.max(0)).astype(int); x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, SZ - 1), min(y1, SZ - 1)
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); A, B, C = q; den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(den) < 1e-9: continue
        l0 = ((B[1] - C[1]) * (X - C[0]) + (C[0] - B[0]) * (Y - C[1])) / den; l1 = ((C[1] - A[1]) * (X - C[0]) + (A[0] - C[0]) * (Y - C[1])) / den; l2 = 1 - l0 - l1; ins = (l0 > -.02) & (l1 > -.02) & (l2 > -.02)
        if ins.any(): pos[Y[ins], X[ins]] = l0[ins, None] * V[a[0]] + l1[ins, None] * V[a[1]] + l2[ins, None] * V[a[2]]; pid[Y[ins], X[ins]] = pi; tag[Y[ins], X[ins]] = k == 'shirt' and a.min() >= NSH
cov = pid >= 0; idx = distance_transform_edt(~cov, return_distances=False, return_indices=True); fill = lambda a: a[idx[0], idx[1]]
np.savez('/tmp/raw.npz', nor=nor.astype('f2'), ao=ao.astype('f2'), pos=pos, pid=pid)
# --- masks from position ---
x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]; ax = np.abs(x); P = lambda n: pid == ORDER.index(n); rng = np.random.default_rng(4); fine = gaussian_filter(rng.normal(size=(SZ, SZ)), 1.2); fine /= fine.std(); mid = gaussian_filter(rng.normal(size=(SZ, SZ)), 7); mid /= mid.std()
ell = lambda cx, cy, rx, ry, a, b_: ((a - cx) / rx) ** 2 + ((b_ - cy) / ry) ** 2
R = np.clip(ao, 0, 1); Gm = np.zeros((SZ, SZ), 'f'); Bm = np.zeros((SZ, SZ), 'f'); R = np.where(P('head') | P('arms'), .35 + .65 * R, .25 + .75 * R)
H = P('head'); R = np.where(H, R * (1 + .02 * mid + .015 * fine), R); R = np.where(P('arms'), R * (1 + .03 * mid + .02 * fine), R); R = np.where(P('mouth'), .55, R)
M_ = P('mouth'); _a = np.zeros(len(LO['mouth'].data.vertices), 'i'); LO['mouth'].data.attributes['src'].data.foreach_get('value', _a); _v = np.zeros(len(_a) * 3, 'f'); LO['mouth'].data.vertices.foreach_get('co', _v); _g = groups(); _w = _a[cKDTree(_v.reshape(-1, 3)).query(pos[M_])[1]]; Gm[M_] = np.isin(_w, np.concatenate([_g['helper-upper-teeth'], _g['helper-lower-teeth']])); Bm[M_] = np.isin(_w, _g['helper-tongue']); R[M_ & (Gm > .5)] = .95; R[M_ & (Gm < .5)] = .7
R = np.where(P('hairb') | P('hairk'), R * (1 + .16 * np.clip(fine, -2, 2)), R)
R = np.where(P('hair') | P('hairc'), R * (1 + .22 * np.clip(fine, -2, 2)), R)
S = P('shirt'); col = np.array(J['neck_01']); sh, el = J['upperarm_l'], J['lowerarm_l']; a_ = (el - sh) / np.linalg.norm(el - sh); L = np.linalg.norm(el - sh); t = ((ax - sh[0]) * a_[0] + (y - sh[1]) * a_[1] + (z - sh[2]) * a_[2]) / L
np.save('/tmp/t.npy', t)
hem = np.where(S & (ax > .22) & (t > .45), t, 0); top = np.percentile(hem[hem > 0], 98) if (hem > 0).any() else 1; Gm = np.where(S, sm(top - .16, top - .13, hem), Gm)
_c = tag & S; Gm = np.where(_c, 1, Gm)
Bm = np.where(S & (ax < .0035) & (y < -.05) & (z > 1.30) & (z < 1.47), 1, Bm)
T = P('trousers'); hp, kn, an = J['thigh_l'], J['calf_l'], J['foot_l']; k = np.clip((z - an[2]) / (hp[2] - an[2]), 0, 1); cx = an[0] + (hp[0] - an[0]) * k; cy = an[1] + (hp[1] - an[1]) * k; az = np.arctan2(y - cy, ax - cx); stripe = sm(.017, .013, np.abs(y - cy + .004)) * (ax > cx) * sm(1.03, 1.0, z); Gm = np.where(T, stripe, Gm); Bm = np.where(T & (z > J['spine_01'][2] - .056), 1, Bm)
W = P('shoes'); Gm = np.where(W, sm(.022, .018, z), Gm); fs = (y - .01); Bm = np.where(W & (z > .03) & (z < .075) & (y > -.12) & (y < -.03), (np.mod(y - z * .6, .026) < .011).astype('f'), Bm)
K = P('cap'); Gm = np.where(K, np.maximum(sm(-.182, -.186, y - .10 * ax), (z > 1.8175).astype('f')), Gm); Bm = np.where(K, sm(1.0, .8, ell(0, 1.765, .021, .021, x, z)) * (y < -.1), Bm)
E = P('helmet'); Gm = np.where(E, sm(-.201, -.205, y - .1 * ax), Gm); Bm = np.where(E, sm(1.0, .8, ell(0, 1.785, .02, .02, x, z)) * (y < -.1), Bm); vent = ((np.abs(ax - .045) < .005) | (np.abs(ax - .072) < .005)) & (z > 1.755) & (z < 1.795) & (y > -.12) & (y < .06); R = np.where(E & vent, .12, R)
Q = P('hat'); Gm = np.where(Q, sm(.006, .004, np.abs(z - 1.758)) * (np.hypot(ax, (y + .057) * .8) < .125), Gm)
for n in ('pads', 'wkpads'): M = P(n); Gm = np.where(M, sm(-.002, .004, y - cy - .02 + .3 * np.abs(ax - cx)), Gm)
GL = P('gloves') | P('wkgloves'); hb = J['hand_l']; dr = np.cross(J['index_01_l'] - hb, J['pinky_01_l'] - hb); dr /= np.linalg.norm(dr); hh = (ax - hb[0]) * dr[0] + (y - hb[1]) * dr[1] + (z - hb[2]) * dr[2]; fi = J['middle_01_l'] - hb; fi /= np.linalg.norm(fi); along = (ax - hb[0]) * fi[0] + (y - hb[1]) * fi[1] + (z - hb[2]) * fi[2]
Gm = np.where(GL, np.maximum(sm(-.004, -.010, hh) * (along > 0), sm(-.012, -.018, along) * sm(-.044, -.038, along)), Gm)
mask = np.stack([R, Gm, Bm], -1); mask = np.clip(fill(mask), 0, 1); norF = fill(nor); norF[norF[..., 2] < .72] = (.5, .5, 1); bad = norF[..., 2] < .72; norF[bad] = (.5, .5, 1)
norF[..., :2] = (norF[..., :2] - .5) + .5; Image.fromarray((mask[::-1] * 255 + .5).astype('u1')).save(f'{OUT}/figure-mask.webp', quality=88, method=6); Image.fromarray((np.clip(norF[::-1], 0, 1) * 255 + .5).astype('u1')).save(f'{OUT}/figure-normal.webp', quality=90, method=6)
Image.fromarray((mask[::-1] * 255).astype('u1')).resize((1024, 1024)).save('/tmp/mask.png'); Image.fromarray((np.clip(norF[::-1], 0, 1) * 255).astype('u1')).resize((1024, 1024)).save('/tmp/nor.png')
# --- export: three levels of detail. 0 = close-ups (whole face, all expressions), 1 = play, 2 = far away ---
RAT = {1: dict(head=.36, hair=.55, hairb=.5, hairk=.42, mouth=0, arms=.45, shirt=.52, trousers=.50, shoes=.6, helmet=.65, pads=.7, wkpads=.7, gloves=.45, wkgloves=.6, hat=.6), 2: dict(head=.10, eyes=.35, mouth=0, arms=.16, hair=.3, hairb=.24, hairk=.2, hairc=.4, shirt=.22, trousers=.24, shoes=.4, cap=.42, hat=.4, helmet=.4, grille=1, pads=.42, wkpads=.42, gloves=.16, wkgloves=.3)}
NV = len(d['P']); g = groups(); PH = d['P'] + offs(REST, NV, 1.0411997); MORPH = [offs(q, NV, 1.0411997) for q in SHAPES] + [offs(q, NV, 1.0411997) + teeth(k, NV, g) for k, q in FEEL.items()]
MNAME = [f'shape{i}' for i in range(len(SHAPES))] + list(FEEL); scalp = np.arange(13380); scalp = scalp[PH[scalp, 2] > 1.6]; near_scalp = cKDTree(PH[scalp])
def morphs(o, vert, p):  # offsets for each exported corner
    if 'src' in o.data.attributes: a = np.zeros(len(o.data.vertices), 'i'); o.data.attributes['src'].data.foreach_get('value', a); return np.stack([m[a[vert]] for m in MORPH])
    D, I = near_scalp.query(p, k=4); w = 1 / (D + .002) ** 2; w /= w.sum(1, keepdims=True); return np.stack([(m[scalp[I]] * w[..., None]).sum(1) for m in MORPH])
def grab(o):
    me = o.data; me.calc_loop_triangles(); n = len(me.loops); uv = np.zeros(n * 2, 'f'); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); vi = np.zeros(n, 'i'); me.loops.foreach_get('vertex_index', vi); V = np.zeros(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); N = np.zeros(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    w = np.zeros((len(V), len(names)), 'f'); gi = {g.index: names.index(g.name) for g in o.vertex_groups if g.name in names}
    for v in me.vertices:
        for g_ in v.groups: w[v.index, gi[g_.group]] = g_.weight
    key = np.concatenate([vi[:, None], np.round(uv * 8192).astype('i')], 1); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); lt = np.zeros(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', lt); ix = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, ix, 1); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-6); v = vi[first]
    return dict(vert=v, p=V[v], n=N[v], uv=uv[first], j=ix[v], w=ww[v], i=inv[lt].reshape(-1, 3))
hand = [names.index(n) for n in names if n.split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')]
parts = []
for lod in (0, 1, 2):
    for k in ORDER:
        o = LO[k]; r = RAT[lod].get(k, 1) if lod else 1
        if lod == 1 and k not in RAT[1] or r == 0: continue
        if r < 1:
            only(o); m_ = o.modifiers.new('d', 'DECIMATE'); m_.ratio = r / (RAT[1].get(k, 1) if lod == 2 else 1); bpy.ops.object.modifier_apply(modifier='d')
        g_ = grab(o)
        if lod == 0 and k in ('head', 'eyes', 'mouth', 'hair', 'hairb', 'hairk'): g_['m'] = morphs(o, g_['vert'], g_['p'])
        if k == 'arms':
            hw = np.zeros(len(g_['p'])); 
            for c in range(4): hw += np.isin(g_['j'][:, c], hand) * g_['w'][:, c]
            f = hw[g_['i']].mean(1) > .55
            for nme, sel in (('arms', ~f), ('hands', f)): u, inv = np.unique(g_['i'][sel], return_inverse=True); parts.append((lod, nme, {**{q: g_[q][u] for q in ('p', 'n', 'uv', 'j', 'w')}, 'i': inv.reshape(-1, 3)}))
        else: parts.append((lod, k, g_))
MS = .04  # metres per full step of an offset
buf = bytearray(); meta = []; lo_, hi_ = np.array([-.75, -.45, -.02]), np.array([.75, .45, 1.9])
def put(a): 
    while len(buf) % 4: buf.append(0)
    o = len(buf); buf.extend(a.tobytes()); return o
for lod, k, g_ in parts:  # Blender (x, y, z up) → game figure space (x, z up → y up): X = x, Y = z, Z = -y (facing +Z)
    p, n = g_['p'], g_['n']; q = np.round((p - lo_) / (hi_ - lo_) * 65535).astype('<u2'); w8 = np.round(g_['w'] * 255).astype('i'); w8[:, 0] += 255 - w8.sum(1)
    meta.append(dict(lod=lod, name=k, nv=len(p), ni=int(g_['i'].size), p=put(np.concatenate([q, np.zeros((len(q), 1), '<u2')], 1)), n=put(np.concatenate([np.round(n * 127).astype('i1'), np.zeros((len(n), 1), 'i1')], 1)), uv=put(np.round(np.clip(g_['uv'], 0, 1) * 65535).astype('<u2')), j=put(g_['j'].astype('u1')), w=put(w8.astype('u1')), i=put(g_['i'].astype('<u2')), **({'m': [put(np.concatenate([np.round(np.clip(q / MS, -1, 1) * 32767).astype('<i2'), np.zeros((len(q), 1), '<i2')], 1)) for q in g_['m']]} if 'm' in g_ else {})))
    print(lod, k, len(p), g_['i'].shape[0])
hd = json.dumps(dict(morphs=MNAME, step=MS, lo=lo_.tolist(), hi=hi_.tolist(), bones=names, par=[names.index(p) if p in names else -1 for p in d['par']], head=Jt.round(5).tolist(), tail=TL.round(5).tolist(), parts=meta)).encode(); hd += b' ' * (-len(hd) % 4)
open(f'{OUT}/figure.bin', 'wb').write(struct.pack('<I', len(hd)) + hd + bytes(buf)); print('bin', len(buf), [(f, os.path.getsize(f'{OUT}/{f}')) for f in os.listdir(OUT)])
