"""Bat, ball, stumps and the stadium kit: modular stand bays, pavilion, towers, screens and landmarks."""
import sys; sys.path.insert(0, '.')
import bpy, bmesh, math, json, struct, os, numpy as np; from mathutils import Vector
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../.build3d')); rng = np.random.default_rng(7)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; tau = math.tau
KIND = {}  # colours that always mean one material: 11 wood, 13 steel, 14 glass (filled in below)
class M:  # mesh under construction: verts, faces, face colours (r, g, b, class)
    def __init__(s): s.v, s.f, s.c, s.sm = [], [], [], []
    def add(s, v, f, c, smooth=False, k=0): n = len(s.v); k = k or KIND.get(tuple(c), 0); s.v += [tuple(map(float, q)) for q in v]; s.f += [tuple(i + n for i in q) for q in f]; s.c += [(*c, k)] * len(f); s.sm += [smooth] * len(f); return s
    def box(s, a, b, c, k=0): x0, y0, z0 = a; x1, y1, z1 = b; return s.add([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], c, k=k)
    def quad(s, a, b, c, d, col, k=0, n=1):
        a, b, c, d = map(np.array, (a, b, c, d)); 
        for i in range(n): t0, t1 = i / n, (i + 1) / n; s.add([a + (b - a) * t0, a + (b - a) * t1, d + (c - d) * t1, d + (c - d) * t0], [(0, 1, 2, 3)], col, k=k)
        return s
    def cyl(s, p, q, r0, r1, c, n=8, k=0, caps=True, smooth=True):
        p, q = np.array(p, float), np.array(q, float); a = q - p; a /= np.linalg.norm(a); u = np.cross(a, (0, 0, 1) if abs(a[2]) < .9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(a, u); V = [p + (u * math.cos(i / n * tau) + w * math.sin(i / n * tau)) * r0 for i in range(n)] + [q + (u * math.cos(i / n * tau) + w * math.sin(i / n * tau)) * r1 for i in range(n)]
        s.add(V, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], c, smooth, k)
        if caps: s.add(V, [tuple(range(n))[::-1], tuple(range(n, 2 * n))], c, k=k)
        return s
    def lathe(s, prof, c, n=16, at=(0, 0, 0), k=0, smooth=True, sx=1, sy=1):
        V = [(at[0] + math.cos(i / n * tau) * r * sx, at[1] + math.sin(i / n * tau) * r * sy, at[2] + z) for r, z in prof for i in range(n)]; return s.add(V, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)], c, smooth, k)
    def obj(s, name):
        m = bpy.data.meshes.new(name); m.from_pydata(s.v, [], s.f); a = m.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); k = 0; d = np.zeros((len(m.loops), 4), 'f')
        for p, c in zip(m.polygons, s.c): d[list(p.loop_indices)] = c
        a.data.foreach_set('color', d.ravel()); m.polygons.foreach_set('use_smooth', s.sm); m.update(); o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o
def h(x): return tuple(((x >> s & 255) / 255) ** 2.2 for s in (16, 8, 0))
objs = {}; KIND.update({h(0xe6cb98): 11, h(0xe2bd7c): 11, h(0xc9ced4): 13, h(0x33505f): 14})
# --- bat: origin = top of the handle, blade runs to -z, face = +y ---------------------------------------------
b = M(); WIL, GRIP = h(0xe6cb98), h(0x1f2a44)
prof = [(0, .0165), (.004, .0185), (.02, .0185), (.27, .0165), (.30, .0165)]
b.lathe([(r * (1 + .05 * (i % 2)), -z) for i, (z, r) in enumerate([(0, .001), (0, .017), (.006, .0195)] + [(.012 + .0085 * j, .0180 if j % 2 else .0172) for j in range(31)] + [(.285, .0165)])][::-1], GRIP, 14)
def blade(t):  # t 0..1 shoulder → toe : half width, edge depth, spine depth
    w = np.interp(t, [0, .02, .06, .12, .97, 1], [.017, .028, .046, .054, .054, .046]); e = np.interp(t, [0, .08, .3, .72, .95, 1], [.014, .017, .026, .036, .024, .018]); s_ = np.interp(t, [0, .08, .3, .70, .9, 1], [.017, .026, .046, .062, .040, .024]); return w, e, s_
rings = []; T = [0, .01, .025, .05, .08, .12, .2, .3, .4, .5, .6, .68, .74, .8, .88, .94, .975, .992, 1]
for t in T:
    w, e, s_ = blade(t); z = -.285 - .565 * t; bow = -.008 * math.sin(math.pi * t); y0 = .013 + bow; edge = [(-w, y0 - .004), (-w * .9, y0 + .0015), (-w * .4, y0 + .003), (0, y0 + .0035), (w * .4, y0 + .003), (w * .9, y0 + .0015), (w, y0 - .004), (w, y0 - e), (w * .72, y0 - e - (s_ - e) * .10), (w * .32, y0 - e - (s_ - e) * .55), (0, y0 - s_), (-w * .32, y0 - e - (s_ - e) * .55), (-w * .72, y0 - e - (s_ - e) * .10), (-w, y0 - e)]; rings.append([(x, y, z) for x, y in edge])
n = len(rings[0]); b.add([p for r in rings for p in r], [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(T) - 1) for i in range(n)], WIL, True); b.add(rings[-1], [tuple(range(n))], WIL); b.add(rings[0], [tuple(range(n))[::-1]], WIL)
def sticker(pts, y, c): [b.add([(x, y(z), z) for x, z in q], [tuple(range(len(q)))], c) for q in (pts, pts[::-1])]
fy = lambda z: .013 + .0042 - .008 * math.sin(math.pi * min(1, max(0, (-z - .285) / .565)))
sticker([(-.047, -.37), (.047, -.37), (.047, -.50), (-.047, -.535)][::-1], fy, h(0xd8262c)); sticker([(-.047, -.545), (.047, -.51), (.047, -.525), (-.047, -.56)][::-1], fy, h(0x14284e)); sticker([(.012, -.375), (-.022, -.45), (.002, -.45), (-.014, -.505), (.026, -.435), (.003, -.435), (.022, -.375)], lambda z: fy(z) + .0008, h(0xffe040))
objs['bat'] = b
# --- ball: unit radius, seam in the x-y plane -----------------------------------------------------------------------
bl = M(); nu, nv = 40, 24
V = [(math.cos(u / nu * tau) * math.cos((v / nv - .5) * math.pi), math.sin(u / nu * tau) * math.cos((v / nv - .5) * math.pi), math.sin((v / nv - .5) * math.pi)) for v in range(nv + 1) for u in range(nu)]
bl.add(V, [(v * nu + u, v * nu + (u + 1) % nu, (v + 1) * nu + (u + 1) % nu, (v + 1) * nu + u) for v in range(nv) for u in range(nu)], (1, 1, 1), True, 12)
for z, hh in ((-.10, .022), (-.055, .022), (.0, .03), (.055, .022), (.10, .022)): r = math.sqrt(1 - z * z); bl.lathe([(r * .99, z - .02), (r + hh, z), (r * .99, z + .02)], h(0xe9e2d0) if z else h(0x8c8574), 40)
for i in range(40): 
    for z in (-.10, .10): a = i / 40 * tau; bl.box((-.01, -.01, -.014), (.01, .01, .014), h(0xf4efe0)); bl.v[-8:] = [(math.cos(a) * 1.0 - math.sin(a) * p[0] * 3.2 + math.cos(a) * p[1] * 2, math.sin(a) * 1.0 + math.cos(a) * p[0] * 3.2 + math.sin(a) * p[1] * 2, z + p[2]) for p in bl.v[-8:]]
objs['ball'] = bl
# --- one stump and one bail ---------------------------------------------------------------------------------------------
st = M(); WD = h(0xe2bd7c); st.lathe([(.004, -.10), (.0175, -.02), (.018, 0), (.018, .60), (.0185, .66), (.018, .70), (.0175, .705), (.0165, .711), (.001, .711)], WD, 12); 
for z in (.10, .115, .46, .475): st.lathe([(.0184, z - .003), (.0184, z + .003)], h(0x7a2020), 12)
objs['stump'] = st
ba = M(); pf = [(-.0545, .001), (-.0545, .0045), (-.045, .005), (-.036, .0045), (-.033, .0075), (-.012, .0085), (0, .0068), (.012, .0085), (.033, .0075), (.036, .0045), (.0545, .0045), (.0545, .001)]; V = [(x, math.cos(i / 10 * tau) * r, math.sin(i / 10 * tau) * r) for x, r in pf for i in range(10)]; ba.add(V, [(j * 10 + i, j * 10 + (i + 1) % 10, (j + 1) * 10 + (i + 1) % 10, (j + 1) * 10 + i) for j in range(len(pf) - 1) for i in range(10)], WD, True); objs['bail'] = ba
# --- stand bays: x along the boundary, y away from the field, z up --------------------------------------------------------
BW = 12.; CON, CON2, STEEL, WHITE, GLASS, DARK = h(0xb9b6ae), h(0x8f8c86), h(0xc9ced4), h(0xe9e9e6), h(0x33505f), h(0x3a3d44); SEAT = (.9, .9, .9); seats = {}
def tier(m, name, y0, z0, rows, rise, dep, wall=1.0, aisles=(0.,)):
    hw = BW / 2
    if wall: m.box((-hw, y0 - .25, z0 - wall - .2), (hw, y0, z0 + .85), WHITE); 
    for r in range(rows):
        y, z = y0 + r * dep, z0 + r * rise; m.quad((-hw, y, z), (hw, y, z), (hw, y + dep, z), (-hw, y + dep, z), CON, n=6); m.quad((-hw, y + dep, z), (hw, y + dep, z), (hw, y + dep, z + rise), (-hw, y + dep, z + rise), CON2, n=6)
        for a0, a1 in ((-hw + .5, -.6), (.6, hw - .5)):
            m.quad((a0, y + .38, z + .42), (a1, y + .38, z + .42), (a1, y + .74, z + .42), (a0, y + .74, z + .42), SEAT, 1); m.quad((a0, y + .72, z + .40), (a1, y + .72, z + .40), (a1, y + .78, z + .80), (a0, y + .78, z + .80), SEAT, 1); m.quad((a1, y + .79, z + .30), (a0, y + .79, z + .30), (a0, y + .79, z + .80), (a1, y + .79, z + .80), SEAT, 1)
            for k in range(int((a1 - a0) / .5)): seats.setdefault(name, []).append((round(a0 + .25 + k * .5, 3), round(y + .5, 3), round(z + .42, 3)))
def rail(m, y, z, h_=.95, step=2.):  # tube rail in front of a tier
    hw = BW / 2; m.cyl((-hw, y, z + h_), (hw, y, z + h_), .035, .035, STEEL, 5, caps=False); m.cyl((-hw, y, z + h_ * .5), (hw, y, z + h_ * .5), .022, .022, STEEL, 4, caps=False)
    for x in np.arange(-hw + step / 2, hw, step): m.cyl((x, y, z), (x, y, z + h_), .03, .03, STEEL, 4, caps=False)
def gate(m, y0, z0, r, rise, dep, x=0.):  # the opening people come out of, in the middle aisle
    y, z = y0 + r * dep, z0 + r * rise; m.box((x - .72, y - .02, z + rise * .2), (x - .55, y + dep * 3.0, z + 2.35), WHITE); m.box((x + .55, y - .02, z + rise * .2), (x + .72, y + dep * 3.0, z + 2.35), WHITE); m.box((x - .72, y - .02, z + 2.2), (x + .72, y + dep * 3.4, z + 2.42), WHITE); m.quad((x - .55, y + .9, z), (x + .55, y + .9, z), (x + .55, y + .9, z + 2.2), (x - .55, y + .9, z + 2.2), h(0x14161a)); m.quad((x - .5, y + .86, z + 1.85), (x + .5, y + .86, z + 1.85), (x + .5, y + .86, z + 2.1), (x - .5, y + .86, z + 2.1), h(0x2c8a4a), 9)
def roof(m, yb, yf, zb, zf, col, th=.35):
    hw = BW / 2; m.quad((-hw, yf, zf), (-hw, yb, zb), (hw, yb, zb), (hw, yf, zf), h(0xb4babf), n=3)
    for t in (.28, .62): y = yb + (yf - yb) * t; z = zb + (zf - zb) * t; [m.box((x - 1.1, y - .09, z - .34), (x + 1.1, y + .09, z - .25), (1, .97, .9), 9) for x in (-4, 0, 4)]; m.quad((-hw, yb, zb + th), (-hw, yf, zf + th), (hw, yf, zf + th), (hw, yb, zb + th), col); m.box((-hw, yf - .15, zf - .25), (hw, yf + .15, zf + th + .1), WHITE)
    for x in (-hw + .15,): 
        m.cyl((x, yb - .3, 0), (x, yb - .3, zb + 3.2), .22, .18, STEEL, 6); m.cyl((x, yb - .3, zb + 3.2), (x, yf + 1, zf + th), .09, .09, STEEL, 5); m.cyl((x, yb - .3, zb + 3.2), (x, (yb + yf) / 2, (zb + zf) / 2 + th), .08, .08, STEEL, 5)
        m.cyl((x, yb, zb - .2), (x, yf, zf - .2), .13, .10, STEEL, 5); m.cyl((x, yb, zb - 1.6), (x, (yb + yf) / 2, (zb + zf) / 2 - .2), .1, .1, STEEL, 5)
    for t in (.2, .45, .7, .92): y = yb + (yf - yb) * t; z = zb + (zf - zb) * t; m.cyl((-hw, y, z - .12), (hw, y, z - .12), .07, .07, STEEL, 4)
A = M(); tier(A, 'single', 1., 1.2, 15, .40, .80); A.box((-6, 13.0, 0), (6, 13.4, 9.0), WHITE); A.box((-6, 13.0, 9.0), (6, 13.5, 9.25), CON2); rail(A, .9, 2.0); gate(A, 1., 1.2, 6, .40, .80); objs['single'] = A
D = M(); tier(D, 'double', 1., 1.2, 14, .40, .80); rail(D, .9, 2.0); rail(D, 9.3, 9.4); gate(D, 9.6, 9.6, 5, .52, .80); D.box((-6, 9.2, 6.9), (6, 9.6, 9.4), WHITE); D.quad((-6, 12.2, 6.8), (6, 12.2, 6.8), (6, 12.2, 9.3), (-6, 12.2, 9.3), GLASS); D.quad((-6, 12.4, 9.25), (6, 12.4, 9.25), (6, 9.4, 9.25), (-6, 9.4, 9.25), CON2, n=2); tier(D, 'double', 9.6, 9.6, 13, .52, .80, 0); D.box((-6, 20.0, 0), (6, 20.4, 19.8), WHITE); roof(D, 20.2, 4.5, 19.8, 22.6, h(0xdfe3e6)); objs['double'] = D
C = M(); tier(C, 'covered', 1., 1.2, 17, .42, .80); rail(C, .9, 2.0); gate(C, 1., 1.2, 8, .42, .80); C.box((-6, 14.6, 0), (6, 15.0, 12.2), WHITE); roof(C, 14.8, 2.4, 12.0, 14.2, h(0xb84a3c)); objs['covered'] = C
# pavilion: a two-bay members' building with balconies
Pv = M(); BR, RF, TR = h(0xa85c44), h(0x7d3a2e), h(0xf1efe6); tier(Pv, 'pavilion', 1., 1.0, 7, .38, .85); hw = 6
for f in range(3):
    z = 3.8 + f * 3.5; Pv.box((-hw, 7.2, z - .35), (hw, 12, z), TR); Pv.box((-hw, 10.2, z), (hw, 10.6, z + 3.2), BR)
    for x in np.arange(-5, 5.1, 2.0): Pv.quad((x - .65, 10.17, z + .3), (x + .65, 10.17, z + .3), (x + .65, 10.17, z + 2.5), (x - .65, 10.17, z + 2.5), GLASS); Pv.box((x - .75, 10.08, z + 2.5), (x + .75, 10.2, z + 2.68), TR)
    for x in np.arange(-6, 6.1, .5): Pv.cyl((x, 7.35, z), (x, 7.35, z + 1.0), .03, .03, TR, 4, caps=False)
    Pv.box((-hw, 7.28, z + .98), (hw, 7.42, z + 1.08), TR)
    for x in (-6, -2, 2): Pv.cyl((x + .1, 7.5, z), (x + .1, 7.5, z + 3.15), .11, .09, TR, 8)
    if f < 2: 
        for k in range(18): seats.setdefault('pavilion', []).append((round(-5.2 + k * .6, 2), 8.3, round(z + .42, 2)))
Pv.box((-hw, 10.4, 0), (hw, 16, 14.3), BR); z = 14.0; Pv.quad((-hw, 6.8, z), (hw, 6.8, z), (hw, 11.6, z + 3.6), (-hw, 11.6, z + 3.6), RF, n=2); Pv.quad((hw, 16.4, z), (-hw, 16.4, z), (-hw, 11.6, z + 3.6), (hw, 11.6, z + 3.6), RF); Pv.quad((-hw, 6.8, z - .02), (-hw, 11, z - .02), (hw, 11, z - .02), (hw, 6.8, z - .02), TR); objs['pavilion'] = Pv
G = M(); GR = h(0x5f8f3c); 
for j in range(6): y0, y1 = j * 2.4, (j + 1) * 2.4; f = lambda y: 4.6 * (1 - math.cos(min(1, y / 12) * math.pi)) / 2; G.quad((-6, y0, f(y0)), (6, y0, f(y0)), (6, y1, f(y1)), (-6, y1, f(y1)), GR, k=10, n=6)
for i in range(74): y = rng.uniform(1.5, 11.5); seats.setdefault('bank', []).append((round(rng.uniform(-5.7, 5.7), 2), round(y, 2), round(4.6 * (1 - math.cos(y / 12 * math.pi)) / 2 + .12, 2)))
bz = lambda y: 4.6 * (1 - math.cos(min(1, y / 12) * math.pi)) / 2
for i, (x, y, c, a) in enumerate([(-4.4, 3.0, 0xb23a34, .3), (-1.6, 5.4, 0x2f5f9e, -.2), (1.9, 2.6, 0xd8c08a, .1), (4.3, 6.2, 0x3f7a55, .5), (-3.2, 8.4, 0xc9793a, -.4), (.8, 8.0, 0x7a4a86, .2), (3.6, 9.6, 0xb9b4a6, 0)]):  # picnic rugs
    q = [np.array([x + math.cos(a) * u - math.sin(a) * v, y + math.sin(a) * u + math.cos(a) * v, 0]) for u, v in ((-.95, -.65), (.95, -.65), (.95, .65), (-.95, .65))]
    for p_ in q: p_[2] = bz(p_[1]) + .035
    G.quad(*q, h(c)); 
for x, y, c, c2 in ((-2.6, 7.0, 0xd8443a, 0xf2efe6), (3.0, 4.4, 0x2f7fc0, 0xf2efe6), (5.0, 9.0, 0xe8b83a, 0xf2efe6)):  # parasols
    z = bz(y); G.cyl((x, y, z), (x, y, z + 2.25), .025, .025, WHITE, 5, caps=False)
    for i in range(8): a0, a1 = i / 8 * tau, (i + 1) / 8 * tau; t = [(x, y, z + 2.35), (x + 1.15 * math.cos(a0), y + 1.15 * math.sin(a0), z + 1.95), (x + 1.15 * math.cos(a1), y + 1.15 * math.sin(a1), z + 1.95)]; G.add(t, [(0, 1, 2), (2, 1, 0)], h(c if i % 2 else c2))
objs['bank'] = G
Sg = M(); Sg.box((-9, -.2, 1.0), (9, .15, 7.6), (1, 1, 1), 2); [Sg.cyl((x, .6, 0), (x, .3, 7.4), .1, .1, STEEL, 5) for x in (-8, -3, 3, 8)]; [Sg.lathe([(.01, .0), (.45, .02), (.45, .16), (.01, .18)], DARK, 10, (x, .3, .4)) for x in (-8, 8)]; objs['sightscreen'] = Sg
Fl = M(); Fl.lathe([(1.5, 0), (.95, 3), (.7, 20), (.5, 44)], STEEL, 10); Fl.box((-6, -.5, 42), (6, .2, 51), DARK)
for i in range(9):
    for j in range(6): x, z = -5.3 + i * 1.325, 42.9 + j * 1.45; Fl.add([(x + math.cos(q / 8 * tau) * .52, -.56, z + math.sin(q / 8 * tau) * .52) for q in range(8)], [tuple(range(8))], (1, 1, .94), k=3)
objs['tower'] = Fl
Sb = M(); Sb.box((-11, 0, 9), (11, 1.2, 20), DARK); Sb.add([(-10.4, -.05, 9.6), (10.4, -.05, 9.6), (10.4, -.05, 19.4), (-10.4, -.05, 19.4)], [(0, 1, 2, 3)], (1, 1, 1), k=4); [Sb.box((x - .4, .3, 0), (x + .4, 1.1, 9), STEEL) for x in (-8, 8)]; objs['screen'] = Sb
Du = M(); Du.box((-3.2, 0, 0), (3.2, 2, .12), CON2); Du.box((-3.2, 1.8, 0), (3.2, 2, 2.3), GLASS); Du.quad((-3.3, -.2, 2.2), (-3.3, 2.1, 2.5), (3.3, 2.1, 2.5), (3.3, -.2, 2.2), WHITE); Du.quad((3.3, -.2, 2.22), (3.3, 2.1, 2.52), (-3.3, 2.1, 2.52), (-3.3, -.2, 2.22), WHITE); Du.box((-3, 1.0, .1), (3, 1.4, .5), WHITE); objs['dugout'] = Du
Cu = M(); Cu.add([(-1, -.25, 0), (1, -.25, 0), (1, .02, .32), (-1, .02, .32), (1, .3, 0), (-1, .3, 0)], [(0, 1, 2, 3), (3, 2, 4, 5)], (1, 1, 1), k=5); objs['cushion'] = Cu
# --- landmarks and trees ----------------------------------------------------------------------------------------------------
def tree(kind):
    t = M(); r = np.random.default_rng(3); t.cyl((0, 0, 0), (.1, .1, 4), .28, .16, h(0x5b4632), 6)
    if kind == 'palm':
        t = M(); P0 = [np.array([math.sin(i / 8 * 1.1) * 1.6, 0, i * 1.35]) for i in range(9)]; [t.cyl(P0[i], P0[i + 1], .22 - .012 * i, .21 - .012 * i, h(0x8a7252), 6, caps=False) for i in range(8)]; top = P0[-1]
        return t
    for a in np.arange(5) * tau / 5 + .3: t.cyl((0, 0, 2.2 + .3 * math.sin(a * 3)), (math.cos(a) * 1.7, math.sin(a) * 1.7, 5.2), .12, .05, h(0x5b4632), 5, caps=False)
    return t
for k in ('round', 'jac', 'tall', 'palm'): objs['tree_' + k] = tree(k)
St, SA = h(0xb8a684), h(0xcaa06a)
def lm(f): m = M(); f(m); return m
def dome(m, r, z, c, at=(0, 0), n=20): m.lathe([(r * math.cos(a) * (1.06 if .2 < a < .8 else 1), z + r * 1.15 * math.sin(a)) for a in np.linspace(0, math.pi / 2, 9)] , c, n, (*at, 0)); m.cyl((*at, z + r * 1.1), (*at, z + r * 1.6), r * .05, r * .01, h(0xd8b040), 6)
def f_dome(m): m.box((-16, -10, 0), (16, 10, 16), h(0xe8ded0)); dome(m, 9, 18, h(0xf2ece0)); m.lathe([(9.2, 15), (9.2, 18.4)], h(0xe8ded0), 20); [(m.cyl((x, y, 0), (x, y, 24), 1.4, 1.2, h(0xefe6da), 10), dome(m, 1.9, 24, h(0xf2ece0), (x, y), 12)) for x in (-16, 16) for y in (-10, 10)]; [m.box((x - 1.6, -10.1, 1), (x + 1.6, -9.9, 9), h(0x8a7a68)) for x in (-11, -5.5, 0, 5.5, 11)]
def f_min(m): m.lathe([(4, 0), (3.2, 14), (3.6, 15), (3.6, 16.5), (2.7, 17), (2.4, 32), (3, 33), (3, 34.5), (2, 35), (1.7, 44), (2.3, 45), (2.3, 46), (1.2, 46.5), (1.1, 50)], h(0xc98a60), 14); dome(m, 1.7, 50, h(0xf0ece0), n=12)
def f_steeple(m): m.box((-4, -4, 0), (4, 4, 22), h(0x9a9690)); m.lathe([(5.4, 22), (.05, 46)], h(0x4a5560), 4, smooth=False); m.box((-4.5, 4, 0), (4.5, 30, 11), h(0x9a9690)); m.quad((-5, 4, 11), (-5, 30, 11), (0, 30, 18), (0, 4, 18), h(0x4a5560)); m.quad((5, 30, 11), (5, 4, 11), (0, 4, 18), (0, 30, 18), h(0x4a5560)); [m.box((x - .8, -4.1, 13), (x + .8, -3.9, 18), DARK) for x in (-1.8, 1.8)]
def f_tow(m):
    r = np.random.default_rng(5)
    for i in range(16): x = (i - 8) * 13 + r.uniform(-3, 3); w = r.uniform(4, 7); H = r.uniform(24, 74); y = r.uniform(-14, 24); c = [h(0x8fa3b4), h(0xa9adb0), h(0x6f8596), h(0xc0b8aa)][i % 4]; m.box((x - w, y - w, 0), (x + w, y + w, H), c); [m.quad((x - w, y - w - .05, z), (x + w, y - w - .05, z), (x + w, y - w - .05, z + 1.5), (x - w, y - w - .05, z + 1.5), h(0x3c5468), 7) for z in np.arange(3, H - 3, 4.2)]
def f_fort(m): m.box((-34, 0, 0), (34, 6, 15), SA); [m.box((x, -.3, 15), (x + 2, .9, 17), SA) for x in range(-34, 34, 4)]; [(m.lathe([(5.4, 0), (4.8, 21), (5.4, 21.5), (5.4, 23)], SA, 14, (x, 2, 0))) for x in (-34, -12, 12, 34)]
def f_kopje(m):
    r = np.random.default_rng(8)
    for i in range(26): bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r.uniform(4, 9)); c = np.array([r.uniform(-34, 34), r.uniform(0, 20), 0]); c[2] = max(0, 16 - abs(c[0]) * .5) * r.uniform(.3, 1); m.add([np.array(v.co) * r.uniform(.8, 1.2, 3) + c for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], tuple(np.array(h(0x9c7f60)) * r.uniform(.8, 1.2))); bm.free()
# the sea side of a ground: a paved quay with a stone wall (15 = stone and hulls close to the water, where light dances), and two kinds of yacht
Q = M(); Q.quad((-6, -7, .0), (6, -7, .0), (6, 0, .0), (-6, 0, .0), h(0xb7b0a0), n=6); Q.box((-6, -8.2, -3.2), (6, -7, .42), h(0xcabfa8), k=15); Q.box((-6.02, -8.4, .42), (6.02, -6.85, .60), h(0xd8cfbb)); [Q.cyl((x, -7.6, .6), (x, -7.6, 1.55), .035, .035, STEEL, 5) for x in (-5, -3, -1, 1, 3, 5)]; [Q.cyl((-6, -7.6, z), (6, -7.6, z), .025, .025, STEEL, 5, caps=False) for z in (1.05, 1.52)]; Q.lathe([(.16, .6), (.13, .85), (.22, .95), (.18, 1.02), (.01, 1.04)], DARK, 8, (4, -8.15, 0)); objs['quay'] = Q
def yacht(hull, stripe, sail):
    m = M(); X = [-5.2, -4.2, -2, 0.5, 3, 4.8, 5.9]; B = [1.25, 1.5, 1.75, 1.75, 1.25, .55, .03]; Z = [1.05, 1.0, .95, 1.0, 1.15, 1.35, 1.5]; R_ = [[(x, -b, z), (x, -b * .97, z * .62), (x, -b * .80, .05), (x, 0, -.35), (x, b * .80, .05), (x, b * .97, z * .62), (x, b, z)] for x, b, z in zip(X, B, Z)]
    for i in range(len(X) - 1):
        for j in range(6): m.add([R_[i][j], R_[i + 1][j], R_[i + 1][j + 1], R_[i][j + 1]], [(0, 1, 2, 3)], stripe if j in (0, 5) else hull, True, 15)
        m.add([R_[i][0], R_[i][6], R_[i + 1][6], R_[i + 1][0]], [(3, 2, 1, 0)], h(0xc9a878))
    m.add(R_[0], [tuple(range(7))], hull, k=15); m.box((-2.6, -.95, .95), (1.4, .95, 1.55), WHITE); m.box((-2.3, -.97, 1.15), (1.1, .97, 1.4), GLASS); m.cyl((.8, 0, .9), (.8, 0, 13.6), .075, .05, STEEL, 6); m.cyl((.75, 0, 2.2), (-4.4, 0, 2.3), .06, .05, STEEL, 6)
    for a, b in (((.8, 0, 13.4), (5.7, 0, 1.5)), ((.8, 0, 13.4), (-5.1, 0, 1.1))): m.cyl(a, b, .012, .012, DARK, 3, caps=False)
    if sail:
        n = 8; main = [[(.7 - (4.9 * (1 - t) ** .85) * u, .55 * math.sin(math.pi * u) * math.sin(math.pi * min(1, t + .15)), 2.45 + 10.7 * t) for u in np.linspace(0, 1, 5)] for t in np.linspace(0, 1, n)]; jib = [[(5.5 - 4.6 * t - (3.6 * (1 - t)) * u, .5 * math.sin(math.pi * u) * math.sin(math.pi * min(1, t + .2)), 1.7 + 9.8 * t) for u in np.linspace(0, 1, 5)] for t in np.linspace(0, 1, n)]
        for S in (main, jib):
            for i in range(n - 1):
                for j in range(4): q = [S[i][j], S[i][j + 1], S[i + 1][j + 1], S[i + 1][j]]; m.add(q, [(0, 1, 2, 3)], h(0xf4f1e6), True); m.add(q, [(3, 2, 1, 0)], h(0xe6e2d4), True)
    else: m.lathe([(.02, 0), (.17, .1), (.15, 4.4), (.02, 4.6)], h(0x2c4f86), 8); m.v[-32:] = [(.6 - z, y, 2.45 + x) for x, y, z in m.v[-32:]]
    return m
objs['yacht'] = yacht(h(0xf2f0ea), h(0x1d3f78), True); objs['moored'] = yacht(h(0xe9e4d6), h(0xa8322c), False)
for k, f in dict(dome=f_dome, minaret=f_min, steeple=f_steeple, towers=f_tow, fort=f_fort, kopje=f_kopje).items(): objs['lm_' + k] = lm(f)
# --- shade: bake ambient occlusion into the vertex colours of the buildings ----------------------------------------------------
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48; sc.world = bpy.data.worlds.new('w'); mt = bpy.data.materials.new('m'); mt.use_nodes = True
buf = bytearray(); meta = []
def put(a):
    while len(buf) % 4: buf.append(0)
    o = len(buf); buf.extend(a.tobytes()); return o
for name, m in objs.items():
    o = m.obj(name); me = o.data; col = np.zeros(len(me.loops) * 4, 'f'); me.color_attributes['Col'].data.foreach_get('color', col); col = col.reshape(-1, 4)
    if name not in ('bat', 'ball', 'stump', 'bail', 'cushion', 'quay', 'yacht', 'moored'):
        bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); bm.free(); ao = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = ao; o.data.materials.append(mt); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        nb = []
        if name in ('single', 'double', 'covered', 'pavilion', 'bank'):
            for dx in (-BW, BW): q = o.copy(); sc.collection.objects.link(q); q.location.x = dx; nb.append(q)
            bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.01)); nb.append(bpy.context.object); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        sc.render.bake.target = 'VERTEX_COLORS'; sc.render.bake.use_selected_to_active = False; bpy.ops.object.bake(type='AO'); a = np.zeros(len(me.loops) * 4, 'f'); me.color_attributes['AO'].data.foreach_get('color', a); a = np.clip(a.reshape(-1, 4)[:, :1], 0, 1); keep = np.isin(col[:, 3], (3, 4, 2, 8, 9)); col[:, :3] = np.where(keep[:, None], col[:, :3], col[:, :3] * (.30 + .70 * a))
        for q in nb: bpy.data.objects.remove(q)
    me.calc_loop_triangles(); vi = np.zeros(len(me.loops), 'i'); me.loops.foreach_get('vertex_index', vi); V = np.zeros(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)[vi]; N = np.array([c.vector[:] for c in me.corner_normals], 'f'); lt = np.zeros(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', lt)
    c8 = np.concatenate([np.clip(col[:, :3], 0, 1) ** (1 / 2.2) * 255, col[:, 3:]], 1).round().astype('u1'); n8 = np.round(N * 127).astype('i1'); key = np.concatenate([np.round(V * 2000).astype('i'), n8.astype('i'), c8.astype('i')], 1); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    ix = inv[lt]; big = len(first) > 65535; meta.append(dict(name=name, nv=len(first), ni=len(ix), p=put(V[first].astype('<f4')), n=put(np.concatenate([n8[first], np.zeros((len(first), 1), 'i1')], 1)), c=put(c8[first]), i=put(ix.astype('<u4' if big else '<u2')), big=big)); print(name, len(first), len(ix) // 3)
    bpy.data.objects.remove(o)
hd = json.dumps(dict(parts=meta, seats=seats)).encode(); hd += b' ' * (-len(hd) % 4); open(f'{OUT}/world.bin', 'wb').write(struct.pack('<I', len(hd)) + hd + bytes(buf)); print('bytes', len(hd), len(buf))
