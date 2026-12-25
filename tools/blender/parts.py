"""Stage 2: every wearable part, high-poly and game-ready, skinned to one skeleton. Writes stage2.blend."""
import sys; sys.path.insert(0, '.')
import bpy, bmesh, math, numpy as np; from mathutils import Vector, noise; from mathutils.bvhtree import BVHTree; from scipy.spatial import cKDTree; from mhlib import *; from faces import *
bpy.ops.wm.open_mainfile(filepath='/home/claude/blend/stage1.blend'); sc = bpy.context.scene
d = np.load('stage1.npz'); P = d['P']; names = list(d['names']); J = dict(zip(names, d['J'])); TL = dict(zip(names, d['T'])); g = groups(); _, W = rig()
NB = len(names); WT = np.zeros((len(P), NB))
for b, l in W.items():
    if b in names:
        for i, w in l: WT[i, names.index(b)] = w
WT /= np.maximum(WT.sum(1, keepdims=True), 1e-9)
V, VT, F, FT, G = load_base(); bodyF = [f for f, q in zip(F, G) if q == 'body']; tights = np.array(sorted({i for f, q in zip(F, G) if q == 'helper-tights' for i in f}))
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); L = lambda a, b, t: a + (b - a) * t
wz = J['spine_01'][2] - .02
S_ = 1.0411997; NV = len(P); PH = P + offs(REST, NV, S_) + teeth('rest', NV, g)  # PH: the face every man starts from
def src(o, use): a = o.data.attributes.new('src', 'INT', 'POINT'); a.data.foreach_set('value', np.asarray(use, 'i')); return o
def obj(name, pts, faces, smooth=True):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(p) for p in pts], [], [tuple(f) for f in faces]); m.validate(); m.update(); o = bpy.data.objects.new(name, m); sc.collection.objects.link(o)
    if smooth: m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    return o
def grid(fn, nu, nv, wrap=False, cap=False):
    pts = [fn(u / (nu if wrap else nu - 1), v / (nv - 1)) for v in range(nv) for u in range(nu)]; fs = []
    for v in range(nv - 1):
        for u in range(nu if wrap else nu - 1): a, b = v * nu + u, v * nu + (u + 1) % nu; fs.append((a, b, b + nu, a + nu))
    return np.array(pts, float), fs
def tube(path, r, seg=8, closed=False):
    path = np.array(path, float); n = len(path); pts, fs = [], []
    for i in range(n):
        t = path[(i + 1) % n if closed else min(n - 1, i + 1)] - path[(i - 1) % n if closed else max(0, i - 1)]; t /= np.linalg.norm(t); a = np.cross(t, (0, 0, 1) if abs(t[2]) < .9 else (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(t, a); rr = r(i / (n - 1)) if callable(r) else r
        for k in range(seg): an = k / seg * math.tau; pts.append(path[i] + a * math.cos(an) * rr + b * math.sin(an) * rr)
    for i in range(n if closed else n - 1):
        for k in range(seg): j = (i + 1) % n; fs.append((i * seg + k, i * seg + (k + 1) % seg, j * seg + (k + 1) % seg, j * seg + k))
    if not closed: fs += [tuple(range(seg))[::-1], tuple((n - 1) * seg + k for k in range(seg))]
    return np.array(pts), fs
def capsule(a, b, r, seg=10, squash=None):
    a, b = np.array(a, float), np.array(b, float); ax = b - a; l = np.linalg.norm(ax); ax /= l; ts = [(-.9 * r, .3), (-.6 * r, .75), (0, 1), (l * .5, 1.05), (l, 1), (l + .6 * r, .75), (l + .9 * r, .3)]; pts, fs = [], []; u = np.cross(ax, (0, 0, 1) if abs(ax[2]) < .95 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(ax, u)
    for t, k in ts:
        for q in range(seg): an = q / seg * math.tau; pts.append(a + ax * t + (u * math.cos(an) + w * math.sin(an)) * r * k)
    for i in range(len(ts) - 1):
        for q in range(seg): fs.append((i * seg + q, i * seg + (q + 1) % seg, (i + 1) * seg + (q + 1) % seg, (i + 1) * seg + q))
    fs += [tuple(range(seg))[::-1], tuple((len(ts) - 1) * seg + q for q in range(seg))]; return np.array(pts), fs
def join(ps):
    pts, fs, n = [], [], 0
    for p, f in ps: pts.append(p); fs += [tuple(i + n for i in q) for q in f]; n += len(p)
    return np.concatenate(pts), fs
def mirror(p, f): q = p.copy(); q[:, 0] *= -1; return q, [t[::-1] for t in f]
def fixn(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
def apply(o, kind, **k):
    bpy.context.view_layer.objects.active = o; m = o.modifiers.new('x', kind)
    for a, b in k.items(): setattr(m, a, b)
    bpy.ops.object.modifier_apply(modifier='x')
def co(o): a = np.zeros(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def setw(o, w):  # n x NB → vertex groups through an attribute blob
    w = np.asarray(w, float); ix = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, ix, 1); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9); o.vertex_groups.clear(); vg = [o.vertex_groups.new(name=n) for n in names]
    for i in range(len(w)):
        for k in range(4):
            if ww[i, k] > .004: vg[ix[i, k]].add([i], float(ww[i, k]), 'REPLACE')
def near(pts, src, sw, k=5, side=False):
    out = np.zeros((len(pts), NB)); 
    for s in ((1, -1) if side else (0,)):
        a = np.arange(len(pts)) if s == 0 else np.where(pts[:, 0] * s >= 0)[0]; b = np.arange(len(src)) if s == 0 else np.where(src[:, 0] * s > -.004)[0]; D, I = cKDTree(src[b]).query(pts[a], k=k); w = 1 / (D + .004) ** 2; w /= w.sum(1, keepdims=True); out[a] = (sw[b[I]] * w[..., None]).sum(1)
    return out
def one(n, bone): w = np.zeros((n, NB)); w[:, names.index(bone)] = 1; return w
HI, LO = {}, {}
def keep(name, hi, lo, tris=None):
    if tris: 
        n = sum(len(p.vertices) - 2 for p in lo.data.polygons)
        if n > tris: apply(lo, 'DECIMATE', ratio=tris / n, use_collapse_triangulate=True)
    hi.name = 'hi_' + name; lo.name = 'lo_' + name; HI[name] = hi; LO[name] = lo
def dup(o): q = o.copy(); q.data = o.data.copy(); sc.collection.objects.link(q); return q

# --- skin: head and neck, arms -------------------------------------------------------------------------------
AW = sum(WT[:, names.index(n)] for n in names if n.endswith('_l') or n.endswith('_r') if n[:4] in ('uppe', 'lowe', 'hand', 'thum', 'inde', 'midd', 'ring', 'pink'))
cen = {f: P[list(f)].mean(0) for f in map(tuple, bodyF)}; fw = {f: AW[list(f)].mean() for f in cen}
def sub(faces, pts=P):
    use = sorted({i for f in faces for i in f}); m = {v: k for k, v in enumerate(use)}; return pts[use], [[m[i] for i in f] for f in faces], np.array(use)
headF = [f for f in cen if fw[f] < .3 and cen[f][2] > 1.44 and (abs(cen[f][0]) < .13)]
# the inside of the mouth is its own part: it has its own colour
from PIL import Image as _I; _m = np.asarray(_I.open(f'{D}/textures/mpfb_inside-mouth.jpg').convert('L')) / 255.; _uv = {tuple(f): VT[t].mean(0) for f, t, q in zip(F, FT, G) if q == 'body'}
inside = lambda f: _m[int((1 - _uv[f][1]) * 2047), int(_uv[f][0] * 2047)] > .5
maw = [f for f in headF if inside(f)]; headF_ = [f for f in headF if not inside(f)]; print('maw', len(maw))
p, f, use = sub(headF_, PH); hi = obj('head', p, f); lo = src(dup(hi), use); apply(hi, 'SUBSURF', levels=1); keep('head', hi, lo); setw(LO['head'], WT[use])
eF = [f for f, q in zip(F, G) if q in ('helper-l-eye', 'helper-r-eye')]; p, f, use = sub(eF, PH); hi = obj('eyes', p, f); lo = src(dup(hi), use); apply(hi, 'SUBSURF', levels=1); keep('eyes', hi, lo); setw(LO['eyes'], one(len(co(LO['eyes'])), 'head'))
mF = [f for f, q in zip(F, G) if q in ('helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue')] + maw; p, f, use = sub(mF, PH); hi = obj('mouth', p, f); lo = src(dup(hi), use); apply(hi, 'SUBSURF', levels=2); keep('mouth', hi, lo); setw(LO['mouth'], one(len(co(LO['mouth'])), 'head'))
sh, el = J['upperarm_l'], J['lowerarm_l']; ax = (el - sh) / np.linalg.norm(el - sh)
armF = [f for f in cen if fw[f] > .5 and np.dot(np.array([abs(cen[f][0]), *cen[f][1:]]) - sh, ax) > .11]
p, f, use = sub(armF); hi = obj('arms', p, f); lo = dup(hi); apply(hi, 'SUBSURF', levels=1); keep('arms', hi, lo, 5400); setw(LO['arms'], near(co(LO['arms']), P[:13380], WT[:13380], side=True))

# --- hair: a short crop that follows the scalp ------------------------------------------------------------------
hl = lambda p: np.interp(p[1], [-.17, -.145, -.115, -.095, -.075, -.05, -.02, .01, .04], [1.768, 1.762, 1.752, 1.728, 1.69, 1.705, 1.69, 1.655, 1.628])
hl0 = hl
def hl(p):  # not a ruled line: higher at the temples, a little lower in the middle, ragged
    fr = float(sm(-.09, -.14, p[1])); return hl0(p) + fr * (.0075 * float(sm(.018, .046, abs(p[0]))) - .0035 * math.exp(-(p[0] / .012) ** 2)) + .0022 * noise.noise(Vector((p[0] * 170, p[1] * 170, 3.1)))
hF = [f for f in headF_ if cen[f][2] > hl0(cen[f]) - .004]
def hairdo(name, fn, tris, lift=0):  # fn(position, edge fade, top) = thickness; the styles share one scalp
    p, f, use = sub(hF, PH); hi = obj(name, p, f); apply(hi, 'SUBSURF', levels=2); bm = bmesh.new(); bm.from_mesh(hi.data); bm.normal_update()
    for v in bm.verts: q = v.co.copy(); h_ = q.z - hl(q); e = float(sm(0, .022, h_)); sink = min(0, h_) * .6; top = float(sm(1.72, 1.79, q.z)); r, slide = fn(q, e, top); v.co = q + v.normal * (.0009 + sink + e * r) + Vector(slide) * e
    bm.to_mesh(hi.data); bm.free(); lo = dup(hi); keep(name, hi, lo, tris); setw(LO[name], one(len(co(LO[name])), 'head'))
nz3 = lambda q, a, b, c: noise.noise(Vector((q.x * a, q.y * b, q.z * c)))
hairdo('hair', lambda q, e, t: (.0045 + .008 * t + nz3(q, 90, 40, 60) * .0022 + nz3(q, 30, 14, 22) * .003, (0, 0, 0)), 1500)
# longer on top, parted on his left and combed across, with locks that break the outline
def swept(q, e, t):
    fr = float(sm(.02, -.13, q.y)); part = math.exp(-((q.x - .034) / .010) ** 2) * t; lock = nz3(q + Vector((0, 0, q.x * .6)), 46, 120, 40) * .0055 + nz3(q, 150, 60, 90) * .0020
    return .0055 + t * (.013 + .010 * fr) + lock * (.5 + t) - .010 * part, (-.008 * t * fr, -.007 * fr * t, .002 * t)
hairdo('hairb', swept, 1900)
def curls(q, e, t):
    c = noise.cell_vector(q * 105); d = min((q * 105 - Vector((math.floor(q.x * 105) + i, math.floor(q.y * 105) + j, math.floor(q.z * 105) + k)) - Vector((.5, .5, .5)) - .32 * noise.cell_vector(Vector((math.floor(q.x * 105) + i, math.floor(q.y * 105) + j, math.floor(q.z * 105) + k)))).length for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1))
    return .010 + .009 * t + .0062 * max(0, 1 - d), (0, 0, 0)
hairdo('hairk', curls, 2100)

p, f, use = sub(hF, PH); hc = obj('hairc', p, f); apply(hc, 'SUBSURF', levels=1); bm = bmesh.new(); bm.from_mesh(hc.data); bm.normal_update()
for v in bm.verts: v.co += v.normal * float(.0015 + .004 * sm(0, .02, v.co.z - hl(v.co)) * sm(1.745, 1.72, v.co.z))
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 1.765], context='VERTS'); bm.to_mesh(hc.data); bm.free(); keep('hairc', hc, dup(hc), 420); setw(LO['hairc'], one(len(co(LO['hairc'])), 'head'))
# --- shirt with collar, trousers with waistband ------------------------------------------------------------------
shirt, tr = bpy.data.objects['shirt'], bpy.data.objects['trousers']
def cut(o, keepf):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keepf(v.co)], context='VERTS'); bm.to_mesh(o.data); bm.free()
cut(shirt, lambda q: q.z > wz - .022 or abs(q.x) > .24)
tp, tw = P[tights], WT[tights]
bvS = BVHTree.FromObject(shirt, bpy.context.evaluated_depsgraph_get()); bvB = BVHTree.FromPolygons([tuple(q) for q in P[:13380]], bodyF)
def top(x, y):
    z = [h[0].z for h in (b.ray_cast(Vector((x, y, 1.56)), Vector((0, 0, -1))) for b in (bvS, bvB)) if h[0] is not None]; return max(z) if z else 1.45
def collar(u, v):
    gap = .20; an = -math.pi / 2 + gap + u * (math.tau - 2 * gap); c, s = math.cos(an), math.sin(an); front = max(0, -s) ** 6; base = np.array([0, -.012, 0]); zb = 1.507 + .50 * (base[1] + s * .066); dr = Vector((c, s, 0))
    h = bvB.ray_cast(Vector((0, base[1], zb + .012)) + dr * .3, -dr)[0]; rr = (h - Vector((0, base[1], zb + .012))).length + .007; r0 = np.array([rr, rr])
    prof = [(.004, -.014), (.002, .008), (.003, .022), (.009, .026), (.017, .020), (.021 + .008 * front, None), (.027 + .020 * front, None)]
    t = v * (len(prof) - 1); i = min(len(prof) - 2, int(t)); k = t - i
    def pt(q):
        r, z = q; x, y = c * (r0[0] + r), base[1] + s * (r0[1] + r); return np.array([x, y, zb + z if z is not None else top(x, y) + .009])
    return pt(prof[i]) * (1 - k) + pt(prof[i + 1]) * k
cp, cf = grid(collar, 44, 13); col = obj('collar', cp, cf); fixn(col); apply(col, 'SOLIDIFY', thickness=.003, offset=0); clo = obj('collarlo', *grid(collar, 26, 7)); fixn(clo); apply(clo, 'SOLIDIFY', thickness=.003, offset=0)
def joinobj(a, b):
    n = len(a.data.vertices); p = np.concatenate([co(a), co(b)]); f = [tuple(q.vertices) for q in a.data.polygons] + [tuple(i + n for i in q.vertices) for q in b.data.polygons]; o = obj(a.name + 'j', p, f); bpy.data.objects.remove(a); bpy.data.objects.remove(b); return o
slo = dup(shirt); apply(slo, 'SMOOTH', factor=.5, iterations=7); n = sum(len(p.vertices) - 2 for p in slo.data.polygons); apply(slo, 'DECIMATE', ratio=4600 / n, use_collapse_triangulate=True); nsh = len(slo.data.vertices); keep('shirt', joinobj(shirt, col), joinobj(slo, clo)); LO['shirt']['collar'] = nsh; 
w = near(co(LO['shirt']), tp, tw, 6); q = co(LO['shirt']); arm = [names.index(n) for n in names if n.startswith('lowerarm') or n.startswith('hand')]; w[:, arm] *= .35; m = (abs(q[:, 0]) < .13) & (q[:, 2] > 1.46); w[m, names.index('head')] = 0; w[m, names.index('neck_01')] *= .25; w[m, names.index('spine_03')] += .3; setw(LO['shirt'], w)
def ring(z, off, n=64):  # outline of the trousers at height z
    out = []; bv = BVHTree.FromObject(tr, bpy.context.evaluated_depsgraph_get())
    for k in range(n): a = k / n * math.tau; dr = Vector((math.cos(a), math.sin(a), 0)); h = bv.ray_cast(Vector((0, .01, z)) + dr * .5, -dr); out.append((h[0] or Vector((0, .01, z)) + dr * .15) + dr * off)
    return out
a, b, c_ = ring(wz - .03, .0035), ring(wz - .012, .005), ring(wz - .012, .005)
band = lambda n: (lambda R: grid(lambda u, v: np.array([*(R[int(round(u * n)) * (64 // n) % 64])[:2], wz - .034 + .036 * v]) + np.array([0, 0, 0]), n, 4, wrap=True))(b)
bh, bl = obj('bandh', *band(64)), obj('bandl', *band(32)); [(fixn(o), apply(o, 'SOLIDIFY', thickness=.004, offset=-1)) for o in (bh, bl)]
tlo = dup(tr); apply(tlo, 'SMOOTH', factor=.5, iterations=4); n = sum(len(p.vertices) - 2 for p in tlo.data.polygons); apply(tlo, 'DECIMATE', ratio=3600 / n, use_collapse_triangulate=True); keep('trousers', joinobj(tr, bh), joinobj(tlo, bl)); setw(LO['trousers'], near(co(LO['trousers']), tp, tw, 6, side=True))
q = co(LO['trousers']); w = near(q, tp, tw, 6, side=True); m = abs(q[:, 0]) < .03; w[m] = near(q[m], tp, tw, 8); foot = [names.index(n) for n in names if n.startswith('foot') or n.startswith('ball')]; calf = {1: names.index('calf_l'), -1: names.index('calf_r')}
for s in (1, -1): k = q[:, 0] * s > 0; w[k, calf[s]] += w[np.ix_(k, foot)].sum(1); 
w[:, foot] = 0; setw(LO['trousers'], w)

# --- shoes ------------------------------------------------------------------------------------------------------
fp = P[:13380]; fp = fp[(fp[:, 2] < .092) & (fp[:, 0] > 0)]; bm = bmesh.new(); [bm.verts.new(q) for q in fp]; bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); me = bpy.data.meshes.new('sh'); bm.to_mesh(me); bm.free(); so = bpy.data.objects.new('shoe', me); sc.collection.objects.link(so)
apply(so, 'REMESH', mode='VOXEL', voxel_size=.007); apply(so, 'SMOOTH', factor=.5, iterations=14)
q = co(so); bm = bmesh.new(); bm.from_mesh(so.data); bm.normal_update()
for v in bm.verts: z = v.co.z; n = v.normal; v.co += Vector((n.x, n.y, n.z * .4)) * (.012 if z < .03 else .009); v.co.z = max(0, v.co.z); v.co.z += 0
for v in bm.verts:
    if v.co.z < .024: v.co.z = 0 if v.co.z < .010 else v.co.z; v.co.x += v.normal.x * .002; v.co.y += v.normal.y * .003
bm.to_mesh(so.data); bm.free(); so.data.polygons.foreach_set('use_smooth', [True] * len(so.data.polygons)); lo = dup(so); n = sum(len(p.vertices) - 2 for p in lo.data.polygons); apply(lo, 'DECIMATE', ratio=520 / n, use_collapse_triangulate=True)
def both(o): p, f = co(o), [tuple(q.vertices) for q in o.data.polygons]; r = obj(o.name + 'b', *join([(p, f), mirror(p, f)])); bpy.data.objects.remove(o); return r
keep('shoes', both(so), both(lo)); q = co(LO['shoes']); w = np.zeros((len(q), NB))
for s, l in ((1, 'l'), (-1, 'r')): k = q[:, 0] * s > 0; t = sm(-.125, -.165, q[:, 1]); w[k, names.index('ball_' + l)] = t[k]; w[k, names.index('foot_' + l)] = 1 - t[k]
setw(LO['shoes'], w)

# --- headgear ---------------------------------------------------------------------------------------------------
HC = np.array([0, -.057, 1.706])
def dome(r, rim, nu, nv, bulge=0): # rim(az) = lowest height; az 0 = front
    def f(u, v):
        a = u * math.tau; x, y = math.sin(a), -math.cos(a); zr = rim(a) - HC[2]; e0 = math.asin(np.clip(zr / r[2], -.95, .95)); e = e0 + (math.pi / 2 - e0) * v; k = math.cos(e); return HC + np.array([x * r[0] * k, y * r[1] * k, math.sin(e) * r[2]])
    return grid(f, nu, nv, wrap=True)
def peak(r, rim, ln, drop, span, nu, nv, th=.004, curve=.018):
    def f(u, v): a = (u * 2 - 1) * span; x, y = math.sin(a), -math.cos(a); ed = max(0, 1 - (abs(a) / span) ** 2.6); zr = rim(a) - HC[2]; k = math.cos(math.asin(np.clip(zr / r[2], -.95, .95))); b = HC + np.array([x * r[0] * k, y * r[1] * k, zr]); return b + np.array([x * .35, -1, 0]) / math.hypot(x * .35, 1) * ln * v * ed * .98 + np.array([0, 0, -drop * v ** 1.5 * ed - curve * (abs(a) / span) ** 2 * v])
    p, fs = grid(f, nu, nv); o = obj('pk', p, fs); fixn(o); apply(o, 'SOLIDIFY', thickness=th, offset=0); p, fs = co(o), [tuple(q.vertices) for q in o.data.polygons]; bpy.data.objects.remove(o); return p, fs
hd = lambda o: setw(o, one(len(o.data.vertices), 'head'))
def gear(name, hi, lo): h, l = obj(name, *hi), obj(name + 'l', *lo); fixn(h); fixn(l); keep(name, h, l); hd(l)
cr = (.0985, .1275, .1185); crim = lambda a: 1.733 + .012 * math.cos(a) - .012 * (1 - math.cos(a)) / 2
btn = capsule(HC + [0, .002, .1165], HC + [0, .002, .1195], .006, 8)
gear('cap', join([dome(cr, crim, 64, 22), peak(cr, crim, .080, .024, 1.02, 34, 10), btn, *[tube([HC + np.array([math.sin(a) * cr[0] * math.cos(e), -math.cos(a) * cr[1] * math.cos(e), math.sin(e) * cr[2]]) * 1.004 for e in np.linspace(.30, 1.5, 12)], .0011, 5) for a in np.arange(6) * math.tau / 6 + .52]]), join([dome(cr, crim, 26, 8), peak(cr, crim, .080, .024, 1.02, 15, 4)]))
hr = (.099, .127, .1)
def hat(nu, nv): 
    pf = [(1.86, .010), (1.72, -.004), (1.5, -.004), (1.28, .002), (1.08, .009), (1.0, .012), (1.0, .028), (.985, .05), (.93, .069), (.78, .084), (.4, .093), (.0, .095)]
    def f(u, v): t = v * (len(pf) - 1); i = min(len(pf) - 2, int(t)); k = t - i; r, z = L(pf[i][0], pf[i + 1][0], k), L(pf[i][1], pf[i + 1][1], k); a = u * math.tau; w = max(0, r - 1) * (.016 * math.sin(a * 2 + .6) + .006 * math.sin(a * 5)); ex = max(0, r - 1) * .085; r1 = min(r, 1); return np.array([math.sin(a) * (hr[0] * r1 + ex), HC[1] - math.cos(a) * (hr[1] * r1 + ex), 1.728 + z + w])
    return grid(f, nu, nv, wrap=True)
h, l = obj('hat', *hat(72, 45)), obj('hatl', *hat(28, 12)); [(fixn(o), apply(o, 'SOLIDIFY', thickness=.003, offset=0)) for o in (h,)]; fixn(l); apply(l, 'SOLIDIFY', thickness=.003, offset=0); keep('hat', h, l); hd(l)
er = (.110, .142, .122)
def hrim(a): a = abs((a + math.pi) % math.tau - math.pi); return float(np.interp(a, [0, .55, .95, 1.25, 1.7, 2.1, 2.6, 3.15], [1.742, 1.735, 1.70, 1.632, 1.628, 1.64, 1.632, 1.628]))
def shell(nu, nv, t):
    o = obj('s', *dome(er, hrim, nu, nv)); fixn(o); apply(o, 'SOLIDIFY', thickness=t, offset=-1); p, f = co(o), [tuple(q.vertices) for q in o.data.polygons]; bpy.data.objects.remove(o); return p, f
def rimtrim(nu): return tube([dome(er, hrim, nu, 2)[0][i] for i in range(nu)], .0035, 6, closed=True)
gear('helmet', join([shell(80, 26, .006), peak(er, hrim, .05, .012, .98, 34, 8, .005, .01), rimtrim(80)]), join([shell(30, 9, .006), peak(er, hrim, .05, .012, .98, 13, 3, .005, .01)]))
def bars(seg, n):
    out = []
    for i, z in enumerate((1.696, 1.674, 1.652, 1.630, 1.608, 1.588)):
        A = 1.22 - .02 * i; rx, ry = .116 - .004 * i, .158 - .003 * i; out.append(tube([(math.sin(a) * rx, HC[1] - math.cos(a) * ry, z + .022 * (abs(a) / A) ** 2) for a in np.linspace(-A, A, n)], .0026, seg))
    for a in (-1.2, -.5, .5, 1.2): out.append(tube([(math.sin(a) * (.116 - .004 * t * 5), HC[1] - math.cos(a) * (.158 - .003 * t * 5), 1.70 - .114 * t + .022 * (abs(a) / 1.2) ** 2) for t in np.linspace(0, 1, 4)], .0028, seg))
    return join(out)
gear('grille', bars(8, 24), bars(4, 11))

# --- batting pads -------------------------------------------------------------------------------------------------
kn, an = J['calf_l'], J['foot_l']; lg = kn - an; lg /= np.linalg.norm(lg); fwd = np.array([.0, -1, 0]); fwd = fwd - lg * np.dot(fwd, lg); fwd /= np.linalg.norm(fwd); sd = np.cross(lg, fwd); sd *= np.sign(sd[0])
def pad(nu, nv, det, wk=False):
    Lh = np.linalg.norm(kn - an)
    def f(u, v):
        s = u * 2 - 1; tp_ = 1.30 if not wk else 1.16; h = L(-.02, tp_ + .035 * (s > 0) * s - .05 * abs(s) ** 3, v) * Lh; span = L(1.18, 1.32, v) * (1 - .22 * sm(.93, 1, v)); a = s * span; c = an + (kn - an) * (h / Lh)
        r = np.interp(h / Lh, [0, .3, .62, .9, 1.02, 1.3], [.090, .098, .105, .111, .114, .108]); r += .004 * math.cos(s * 1.5); y = .010 * sm(1.02, 1.3, h / Lh)
        if det:
            kz = h / Lh; rib = .0055 * abs(math.sin(s * math.pi * 3.5)) ** .6 if kz < .80 else 0; r += rib * (1 - .3 * abs(s)) * sm(.80, .77, kz) * sm(0.0, .03, kz)
            for z0 in (.84, .925, 1.01): r += .012 * max(0, 1 - ((kz - z0) / .042) ** 2) ** .5 * (1 - abs(s) ** 6)
        else: r += .003 + (.007 if .80 < h / Lh < 1.05 else 0)
        return c + (fwd * math.cos(a) + sd * math.sin(a)) * (r + y)
    p, fs = grid(f, nu, nv); o = obj('p', p, fs); fixn(o)
    if np.dot(np.array(o.data.polygons[len(o.data.polygons) // 2].normal), fwd) < 0: o.data.flip_normals()
    apply(o, 'SOLIDIFY', thickness=.022, offset=-1); p, fs = co(o), [tuple(q.vertices) for q in o.data.polygons]; bpy.data.objects.remove(o); return p, fs
def straps(n, seg):
    out = []; Lh = np.linalg.norm(kn - an)
    for h in (.18, .60, .98): c = an + (kn - an) * h; r = np.interp(h, [0, .3, .62, 1], [.074, .082, .092, .102]); out.append(grid(lambda u, v: c + lg * (v - .5) * .034 + (fwd * math.cos(1.1 + u * 4.08) + sd * math.sin(1.1 + u * 4.08)) * (r + .001), n, seg))
    return join(out)
def two(a): return join([a, mirror(*a)])
def legw(o):
    q = co(o); w = np.zeros((len(q), NB))
    for s, l in ((1, 'l'), (-1, 'r')): k = q[:, 0] * s > 0; t = .4 * sm(kn[2] + .03, kn[2] + .14, q[:, 2]); w[k, names.index('thigh_' + l)] = t[k]; w[k, names.index('calf_' + l)] = 1 - t[k]
    setw(o, w)
for nme, wk in (('pads', False), ('wkpads', True)):
    h = obj(nme, *two(join([pad(100, 110, True, wk), straps(24, 3)]))); l = obj(nme + 'l', *two(join([pad(11, 13, False, wk), straps(7, 2)]))); keep(nme, h, l); legw(l)

# --- gloves -----------------------------------------------------------------------------------------------------------
hb = J['hand_l']; dors = np.cross(J['index_01_l'] - hb, J['pinky_01_l'] - hb); dors /= np.linalg.norm(dors); fin = J['middle_01_l'] - hb; fin /= np.linalg.norm(fin); lat = np.cross(fin, dors)
handF = [f for f in armF if cen[f][0] > 0 and np.dot(cen[f] - hb, fin) > -.045]
def inflate(d, it, ratio):
    p, f, use = sub(handF); o = obj('gl', p, f); apply(o, 'SUBSURF', levels=1) if ratio > .9 else None; apply(o, 'SMOOTH', factor=.5, iterations=it) if it else None; bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    for v in bm.verts: v.co += v.normal * d
    bm.to_mesh(o.data); bm.free()
    if ratio < .9: apply(o, 'DECIMATE', ratio=ratio, use_collapse_triangulate=True)
    r = co(o), [tuple(q.vertices) for q in o.data.polygons]; bpy.data.objects.remove(o); return r
FN = ('index', 'middle', 'ring', 'pinky')
def sausages(seg):
    out, ws = [], []
    for fi, n in enumerate(FN):
        for k in (1, 2, 3):
            b = f'{n}_0{k}_l'; a, c = J[b], TL[b] if k < 3 else TL[b]; o = dors * .0085; p, f = capsule(a + (c - a) * .16 + o, a + (c - a) * .86 + o, .0125 if n != 'pinky' else .011, seg); out.append((p, f)); ws.append(one(len(p), b))
    for k in (2, 3): b = f'thumb_0{k}_l'; a, c = J[b], TL[b]; o = dors * .006 + lat * .004; p, f = capsule(a + (c - a) * .1 + o, a + (c - a) * .9 + o, .0125, seg); out.append((p, f)); ws.append(one(len(p), b))
    for i, n in enumerate(FN): a = hb + (J[n + '_01_l'] - hb) * .22; c = J[n + '_01_l'] - fin * .006; p, f = capsule(a + dors * .016, c + dors * .014, .0125, seg); out.append((p, f)); ws.append(one(len(p), 'hand_l'))
    return join(out), np.concatenate(ws)
def cuff(nu, nv, r0, r1, ln):
    ax_ = hb - J['lowerarm_l']; ax_ /= np.linalg.norm(ax_); u1 = np.cross(ax_, dors); u1 /= np.linalg.norm(u1); d1 = np.cross(u1, ax_)
    p, f = grid(lambda u, v: hb + ax_ * (.012 - ln * v) + (u1 * math.cos(u * math.tau) * 1.12 + d1 * math.sin(u * math.tau) * .92) * (L(r0, r1, v) + .003 * math.sin(v * math.pi)), nu, nv, wrap=True); w = one(len(p), 'hand_l') * .6 + one(len(p), 'lowerarm_l') * .4; return (p, f), w
def both2(p, w):
    q, f = mirror(*p); sw = w.copy()
    for i, n in enumerate(names):
        if n.endswith('_l'): j = names.index(n[:-2] + '_r'); sw[:, j] = w[:, i]; sw[:, i] = w[:, j]
    return join([p, (q, f)]), np.concatenate([w, sw])
def glove(name, d, it, hi, saus, cu):
    pal = inflate(d, it, 1. if hi else .26); ps, ws = [pal], [near(pal[0], P[:13380], WT[:13380], 4)]
    if saus: s, w = sausages(12 if hi else 5); ps.append(s); ws.append(w)
    c, w = cuff(*((40, 8) if hi else (12, 2)), *cu); ps.append(c); ws.append(w); p, w = both2(join(ps), np.concatenate(ws)); o = obj(name, *p); 
    if not hi: setw(o, w)
    return o
keep('gloves', glove('gloves', .0045, 0, True, True, (.037, .044, .075)), glove('glovesl', .0045, 0, False, True, (.037, .044, .075)))
keep('wkgloves', glove('wkg', .0135, 6, True, False, (.043, .056, .10)), glove('wkgl', .0135, 6, False, False, (.043, .056, .10)))
for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.name.startswith(('hi_', 'lo_')): bpy.data.objects.remove(o)
for k, o in LO.items(): print(k, 'hi', len(HI[k].data.vertices), 'lo tris', sum(len(p.vertices) - 2 for p in o.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/blend/stage2.blend')
