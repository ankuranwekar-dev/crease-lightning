"""Packs what Blender made into standard glTF 2.0 files (art/*.glb: open them in any 3D program) and wraps them as base64 in JSON for the
game, because every web host serves JSON but some refuse binary files. web.py [folder with the .bin files]"""
import base64, json, os, struct, sys, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(R, '.build3d')
def read(n): b = open(f'{SRC}/{n}.bin', 'rb').read(); k = struct.unpack('<I', b[:4])[0]; return json.loads(b[4:4 + k]), b[4 + k:]
class Glb:
    def __init__(s, gen): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator=gen), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[dict(name='game', pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.8))])
    def acc(s, a, typ, ct, norm=False, target=34962, mm=False):  # a: one row per element, already padded to 4 bytes
        while len(s.b) % 4: s.b.append(0)
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[typ]; v = dict(buffer=0, byteOffset=len(s.b), byteLength=a.nbytes); st = a.nbytes // len(a)
        if target: v['target'] = target
        if target == 34962: v['byteStride'] = st
        s.b += a.tobytes(); s.j['bufferViews'].append(v); d = dict(bufferView=len(s.j['bufferViews']) - 1, componentType=ct, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if mm: q = a.reshape(len(a), -1)[:, :n]; d['min'], d['max'] = q.min(0).tolist(), q.max(0).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1
    def node(s, **k): s.j['nodes'].append(k); return len(s.j['nodes']) - 1
    def save(s, name):
        s.b += b'\0' * (-len(s.b) % 4); s.j['buffers'] = [dict(byteLength=len(s.b))]; h = json.dumps(s.j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); g = struct.pack('<III', 0x46546C67, 2, 28 + len(h) + len(s.b)) + struct.pack('<II', len(h), 0x4E4F534A) + h + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b)
        open(f'{R}/art/{name}.glb', 'wb').write(g); json.dump(base64.b64encode(g).decode(), open(f'{R}/public/3d/{name}.json', 'w')); print(name, 'glb', len(g), 'json', os.path.getsize(f'{R}/public/3d/{name}.json'))
def tri_ok(ix): t = ix.reshape(-1, 3); return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel()
unit = lambda n: (lambda q: np.concatenate([np.round(q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) * 127).astype('i1'), np.zeros((len(q), 1), 'i1')], 1))(n[:, :3].astype(float) + (np.abs(n[:, :3]).sum(1, keepdims=True) == 0) * np.array([0, 0, 1.]))
# Blender: z up, facing -y.  glTF: y up, facing +z.
TURN = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
# --- the cricketer ---
h, b = read('figure'); G = Glb('Crease Lightning tools/blender'); lo, hi = np.array(h['lo']), np.array(h['hi']); lo2, hi2 = np.array([lo[0], lo[2], -hi[1]]), np.array([hi[0], hi[2], -lo[1]]); size = hi2 - lo2; bones, par, head = h['bones'], h['par'], TURN(np.array(h['head']))
nb = [G.node(name=n) for n in bones]
for i, p in enumerate(par): G.j['nodes'][i]['translation'] = (head[i] - (head[p] if p >= 0 else 0)).round(6).tolist(); (G.j['nodes'][p].setdefault('children', []).append(i) if p >= 0 else G.j['scenes'][0]['nodes'].append(i))
ib = np.zeros((len(bones), 16), '<f4')
for i in range(len(bones)): m = np.eye(4); m[:3, :3] = np.diag(size); m[:3, 3] = lo2 - head[i]; ib[i] = m.T.ravel()
G.j['skins'] = [dict(name='cricketer', joints=nb, inverseBindMatrices=G.acc(ib, 'MAT4', 5126, target=None))]
UNUSED = {'head', 'eyes', 'mouth', 'hair', 'hairb', 'hairk', 'hairc'}  # the game draws its own big heads (src/three/heads.ts)
for m in [m for m in h['parts'] if m['name'] not in UNUSED]:
    A = lambda o, t, w: np.frombuffer(b, t, m['nv'] * w, o).reshape(-1, w); p = A(m['p'], '<u2', 4); q = np.stack([p[:, 0], p[:, 2], 65535 - p[:, 1], p[:, 3]], 1).astype('<u2'); n = TURN(A(m['n'], 'i1', 4)[:, :3].astype(float)); w = A(m['w'], 'u1', 4).copy(); jn = A(m['j'], 'u1', 4).copy(); jn[w == 0] = 0
    at = dict(POSITION=G.acc(q, 'VEC3', 5123, True, mm=True), NORMAL=G.acc(unit(n), 'VEC3', 5120, True), TEXCOORD_0=G.acc(A(m['uv'], '<u2', 2), 'VEC2', 5123, True), JOINTS_0=G.acc(jn, 'VEC4', 5121), WEIGHTS_0=G.acc(w, 'VEC4', 5121, True)); pr = dict(attributes=at, indices=G.acc(tri_ok(np.frombuffer(b, '<u2', m['ni'], m['i'])), 'SCALAR', 5123, target=34963), material=0); me = dict(name=f"{m['name']}.{m['lod']}", primitives=[pr])
    if 'm' in m: # offsets, as standard morph targets
        T = [TURN(A(o, '<i2', 4)[:, :3] / 32767 * h['step']) / size for o in m['m']]; pr['targets'] = [dict(POSITION=G.acc(np.concatenate([np.round(t * 32767).astype('<i2'), np.zeros((len(t), 1), '<i2')], 1), 'VEC3', 5122, True, mm=True)) for t in T]; me['extras'] = dict(targetNames=h['morphs']); me['weights'] = [0] * len(T)
    G.j['meshes'].append(me); G.j['scenes'][0]['nodes'].append(G.node(name=me['name'], mesh=len(G.j['meshes']) - 1, skin=0))
G.j['extras'] = dict(lo=lo2.tolist(), hi=hi2.tolist(), par=par, head=h['head'], tail=h['tail'], bones=bones); G.save('figure')
# --- the ground ---
h, b = read('world'); G = Glb('Crease Lightning tools/blender')
for m in h['parts']:
    V = TURN(np.frombuffer(b, '<f4', m['nv'] * 3, m['p']).reshape(-1, 3).astype(float)); a, z = V.min(0), V.max(0); s = np.maximum(z - a, 1e-4); q = np.concatenate([np.round((V - a) / s * 65535).astype('<u2'), np.zeros((len(V), 1), '<u2')], 1); n = TURN(np.frombuffer(b, 'i1', m['nv'] * 4, m['n']).reshape(-1, 4)[:, :3].astype(float)); c = np.frombuffer(b, 'u1', m['nv'] * 4, m['c']).reshape(-1, 4)
    ix = tri_ok(np.frombuffer(b, '<u4' if m['big'] else '<u2', m['ni'], m['i'])); at = dict(POSITION=G.acc(q, 'VEC3', 5123, True, mm=True), NORMAL=G.acc(unit(n), 'VEC3', 5120, True), COLOR_0=G.acc(c, 'VEC4', 5121, True))
    if 'uv' in m: at['TEXCOORD_0'] = G.acc(np.frombuffer(b, '<f4', m['nv'] * 2, m['uv']).reshape(-1, 2), 'VEC2', 5126)
    G.j['meshes'].append(dict(name=m['name'], primitives=[dict(attributes=at, indices=G.acc(ix, 'SCALAR', 5125 if m['big'] else 5123, target=34963), material=0)])); G.j['scenes'][0]['nodes'].append(G.node(name=m['name'], mesh=len(G.j['meshes']) - 1, translation=a.tolist(), scale=s.tolist()))
G.j['extras'] = dict(seats=h['seats']); G.save('world')
