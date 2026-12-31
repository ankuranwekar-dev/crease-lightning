"""Character motion, animated in Blender.

Builds an armature on the game figure's own joints, keys the targets (ankles, wrists, knees, elbows,
hips, chest) with Blender's F-curves, lets Blender's IK solve the limbs, and writes the solved bone
rotations to public/3d/motion.json. The game plays those back for every movement that does not have to
meet the ball: running, walking, waiting, standing, celebrating, appealing.

Run:  python3 tools/blender/motion.py            (needs the `bpy` module)
      python3 tools/blender/motion.py out.blend  (also keeps the scene, to open and edit in Blender)

Axes: the figure faces +y, +z up, his left is -x, metres, a 1.80 m man.
"""
import base64, json, math, struct, sys
from pathlib import Path
import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
FPS = 120

# ---- the joints ----------------------------------------------------------------------------------------------
raw = base64.b64decode(json.load(open(ROOT / 'public/3d/figure.json')))
meta = json.loads(raw[20:20 + struct.unpack('<I', raw[12:16])[0]])['extras']
NAMES = meta['bones']
REST = {b: Vector((-h[0], -h[1], h[2])) for b, h in zip(NAMES, meta['head'])}
TAIL = {b: Vector((-h[0], -h[1], h[2])) for b, h in zip(NAMES, meta['tail'])}
PAR = {b: (NAMES[p] if p >= 0 else None) for b, p in zip(NAMES, meta['par'])}

SIDES = ('l', 'r')
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head']
for s in SIDES:
    BONES += [f'clavicle_{s}', f'upperarm_{s}', f'lowerarm_{s}', f'hand_{s}', f'thigh_{s}', f'calf_{s}', f'foot_{s}', f'ball_{s}']
NEXT = {'pelvis': 'spine_01', 'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'head'}
for s in SIDES:
    NEXT.update({f'clavicle_{s}': f'upperarm_{s}', f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}',
                 f'hand_{s}': f'middle_01_{s}', f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}', f'foot_{s}': f'ball_{s}'})


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    arm = bpy.data.armatures.new('figure')
    ob = bpy.data.objects.new('figure', arm)
    sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for b in BONES:
        e = arm.edit_bones.new(b)
        e.head = REST[b]
        e.tail = REST[NEXT[b]] if b in NEXT else TAIL[b]
        if (e.tail - e.head).length < 0.01:
            e.tail = e.head + Vector((0, 0.05, 0))
        e.align_roll(Vector((0, 0, 1)) if abs((e.tail - e.head).normalized().z) < 0.7 else Vector((0, 1, 0)))
    for b in BONES:
        p = PAR[b]
        while p and p not in BONES:
            p = PAR[p]
        if p:
            arm.edit_bones[b].parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return sc, ob


def empty(sc, name):
    e = bpy.data.objects.new(name, None)
    sc.collection.objects.link(e)
    e.rotation_mode = 'QUATERNION'
    return e


def rest_q(ob, b):
    return ob.data.bones[b].matrix_local.to_quaternion()


def delta_q(ob, b):
    """how far a bone has turned from the rest pose, in the figure's own axes"""
    return ob.pose.bones[b].matrix.to_quaternion() @ rest_q(ob, b).inverted()


def rig(sc, ob):
    T = {}
    for s in SIDES:
        for limb, end, root, mid in (('leg', f'foot_{s}', f'thigh_{s}', f'calf_{s}'), ('arm', f'hand_{s}', f'upperarm_{s}', f'lowerarm_{s}')):
            goal, pole = empty(sc, f'{limb}_{s}'), empty(sc, f'{limb}_pole_{s}')
            goal.location = REST[end]
            # the pole that describes the rest pose: straight out of the bend the limb already has
            a, m, c = REST[root], REST[mid], REST[end]
            out = m - (a + (c - a) * ((m - a).dot(c - a) / (c - a).length_squared))
            out = out.normalized() if out.length > 1e-4 else Vector((0, 1 if limb == 'leg' else -1, 0))
            pole.location = m + out * 0.6
            con = ob.pose.bones[mid].constraints.new('IK')
            con.target, con.pole_target, con.chain_count, con.use_stretch = goal, pole, 2, False
            # find the twist that leaves the rest pose alone
            best = None
            for deg in range(-180, 180, 1):
                con.pole_angle = math.radians(deg)
                bpy.context.view_layer.update()
                err = sum(2 * math.acos(min(1.0, abs(delta_q(ob, x).w))) for x in (root, mid))
                if best is None or err < best[0]:
                    best = (err, deg)
            con.pole_angle = math.radians(best[1])
            bpy.context.view_layer.update()
            assert best[0] < math.radians(6), (limb, s, math.degrees(best[0]))
            T[f'{limb}_{s}'], T[f'{limb}_pole_{s}'] = goal, pole
        # the foot is held at its own angle to the ground, whatever the shin does
        f = empty(sc, f'sole_{s}')
        f.rotation_quaternion = rest_q(ob, f'foot_{s}')
        c = ob.pose.bones[f'foot_{s}'].constraints.new('COPY_ROTATION')
        c.target = f
        T[f'sole_{s}'] = f
    return T


RX = lambda a: Quaternion((1, 0, 0), a)  # pitch: +a tips the top backwards (the figure faces +y)
RY = lambda a: Quaternion((0, 1, 0), a)  # sway
RZ = lambda a: Quaternion((0, 0, 1), a)  # turn: +a to his left


def turn(ob, b, q):
    """turn a bone by q, given in the figure's axes, on top of what its parent does"""
    r = rest_q(ob, b)
    ob.pose.bones[b].rotation_quaternion = r.inverted() @ q @ r


def place_hips(ob, pos, q):
    b = ob.data.bones['pelvis']
    want = Matrix.Translation(pos) @ (q @ b.matrix_local.to_quaternion()).to_matrix().to_4x4()
    ob.pose.bones['pelvis'].matrix_basis = b.matrix_local.inverted() @ want


# ---- curves ---------------------------------------------------------------------------------------------------
class Curve:
    """One animated number: keys on a Blender F-curve, repeating. keys = [(phase 0..1, value, 'B'|'L')]"""
    bank = None
    n = 0

    def __init__(self, keys, length=240):
        if Curve.bank is None:
            o = bpy.data.objects.new('curves', None)
            bpy.context.scene.collection.objects.link(o)
            Curve.bank = o
        o, name = Curve.bank, f'c{Curve.n}'
        Curve.n += 1
        o[name] = 0.0
        span = [(u + k, v, i) for k in (-1, 0, 1) for u, v, i in keys]
        for u, v, _ in span:
            o[name] = float(v)
            o.keyframe_insert(data_path=f'["{name}"]', frame=u * length)
        fc = next(f for layer in o.animation_data.action.layers for strip in layer.strips
                  for bag in strip.channelbags for f in bag.fcurves if f.data_path == f'["{name}"]')
        pts = sorted(fc.keyframe_points, key=lambda k: k.co.x)
        for kp, (_, _, interp) in zip(pts, sorted(span, key=lambda k: k[0])):
            kp.interpolation = 'LINEAR' if interp == 'L' else 'BEZIER'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
        fc.update()
        self.fc, self.length = fc, length

    def __call__(self, u):
        return self.fc.evaluate((u % 1.0) * self.length)


K = lambda *pts: Curve([(p[0], p[1], p[2] if len(p) > 2 else 'B') for p in pts])

# ---- the clips -------------------------------------------------------------------------------------------------
ANKLE = REST['foot_l'].z
HIP = REST['pelvis'].z
SH = {s: REST[f'upperarm_{s}'] for s in SIDES}
X = {'l': -1, 'r': 1}


def gait(stride, stance, foot_keys, lift_keys, pitch_keys, hips, lean, twist, swing, spread, elbow_out):
    """A walking or running cycle, two steps. The planted foot travels back exactly as fast as the man goes forward."""
    a = stance * stride / 2
    y = K((0, a, 'L'), (stance, -a), *foot_keys(a))
    z = K((0, ANKLE), (stance * 0.55, ANKLE), *lift_keys)
    pitch = K(*pitch_keys)
    hz = K(*hips)
    arm_y = K((0, -swing[1]), (0.25, (swing[0] - swing[1]) * 0.35), (0.5, swing[0]), (0.75, (swing[0] - swing[1]) * 0.35))
    arm_z = K((0, swing[3]), (0.25, swing[4]), (0.5, swing[2]), (0.75, swing[4]))
    tw = K((0, twist), (0.25, 0), (0.5, -twist), (0.75, 0))
    sway = K((0, 0), (stance / 2, -0.022), (0.5, 0), (0.5 + stance / 2, 0.022))

    def pose(u, ob, T):
        place_hips(ob, Vector((sway(u), 0, hz(u))), RZ(-tw(u) * 0.6) @ RX(-lean * 0.45))
        for i, b in enumerate(('spine_01', 'spine_02', 'spine_03')):
            turn(ob, b, RZ(tw(u) * 0.55) @ RX(-lean * 0.2))
        turn(ob, 'neck_01', RZ(-tw(u) * 0.55) @ RX(lean * 0.5))
        turn(ob, 'head', RX(lean * 0.45))
        for s in SIDES:
            v = u + (0 if s == 'l' else 0.5)
            foot = Vector((X[s] * spread, y(v), z(v)))
            T[f'leg_{s}'].location = foot
            T[f'leg_pole_{s}'].location = Vector((X[s] * (spread + 0.02), foot.y * 0.5 + 0.9, 0.55))
            T[f'sole_{s}'].rotation_quaternion = RX(-pitch(v)) @ rest_q(ob, f'foot_{s}')
            turn(ob, f'ball_{s}', RX(pitch(v) * (0.85 if v % 1 < stance else 0.1)))
            # the arm goes back as the leg on its own side goes forward
            w = SH[s] + Vector((X[s] * elbow_out, arm_y(v), arm_z(v)))
            T[f'arm_{s}'].location = w
            T[f'arm_pole_{s}'].location = SH[s] + Vector((X[s] * 0.35, -0.8, -0.25))
    return pose


def run():
    return gait(
        stride=2.9, stance=0.34, spread=0.085, elbow_out=0.02, lean=0.24, twist=0.17,
        foot_keys=lambda a: [(0.45, -a - 0.2), (0.58, -0.3), (0.72, 0.2), (0.86, a + 0.16), (0.95, a + 0.09)],
        lift_keys=[(0.34, ANKLE + 0.11), (0.45, 0.40), (0.58, 0.55), (0.72, 0.42), (0.86, 0.24), (0.95, 0.11)],
        pitch_keys=[(0, -0.12), (0.08, 0), (0.22, 0.12), (0.34, 0.75), (0.45, 1.05), (0.58, 0.7), (0.72, 0.15), (0.86, -0.22)],
        hips=[(0, HIP - 0.05), (0.16, HIP - 0.1), (0.42, HIP + 0.01), (0.5, HIP - 0.05), (0.66, HIP - 0.1), (0.92, HIP + 0.01)],
        swing=(0.30, 0.24, -0.16, -0.40, -0.44))


def walk():
    return gait(
        stride=1.45, stance=0.62, spread=0.095, elbow_out=0.075, lean=0.05, twist=0.08,
        foot_keys=lambda a: [(0.70, -a * 0.8), (0.81, 0.0), (0.92, a * 0.92)],
        lift_keys=[(0.62, ANKLE + 0.075), (0.70, ANKLE + 0.13), (0.81, ANKLE + 0.075), (0.92, ANKLE + 0.035)],
        pitch_keys=[(0, -0.28), (0.1, 0), (0.45, 0.02), (0.62, 0.7), (0.72, 0.42), (0.84, -0.05), (0.93, -0.3)],
        hips=[(0, HIP - 0.035), (0.31, HIP - 0.008), (0.5, HIP - 0.035), (0.81, HIP - 0.008)],
        swing=(0.20, 0.17, -0.535, -0.555, -0.575))


def stance_pose(feet, toe, knee_out, hips, lean, hands, elbows, head_up, sway=None, lift=None, roll=None):
    """Standing still and doing something: every argument is a number or a curve of the phase."""
    val = lambda c, u: c(u) if callable(c) else c

    def pose(u, ob, T):
        h, ln, sw = val(hips, u), val(lean, u), val(sway, u) if sway else 0.0
        lf = val(lift, u) if lift else 0.0
        place_hips(ob, Vector((sw, -ln * 0.10, h)), RX(-ln * 0.45))
        for b in ('spine_01', 'spine_02', 'spine_03'):
            turn(ob, b, RX(-ln * 0.185) @ RY(-sw * 0.25))
        turn(ob, 'neck_01', RX(ln * 0.45 * head_up))
        turn(ob, 'head', RX(ln * 0.45 * head_up))
        for s in SIDES:
            x = X[s]
            T[f'leg_{s}'].location = Vector((x * val(feet, u), 0, ANKLE + lf))
            T[f'leg_pole_{s}'].location = Vector((x * (val(feet, u) + knee_out), 0.9, 0.5))
            T[f'sole_{s}'].rotation_quaternion = RZ(-x * toe) @ RX(-lf * 2.2) @ rest_q(ob, f'foot_{s}')
            turn(ob, f'ball_{s}', RX(lf * 1.5))
            hx, hy, hz = (val(c, u) for c in hands)
            T[f'arm_{s}'].location = Vector((x * hx, hy, hz))
            T[f'arm_pole_{s}'].location = SH[s] + Vector((x * elbows[0], elbows[1], elbows[2]))
    return pose


def ready():
    bounce = K((0, 0), (0.12, -0.035), (0.25, 0), (0.5, 0.008), (0.62, -0.025), (0.78, 0))
    return stance_pose(
        feet=0.27, toe=0.3, knee_out=0.16, head_up=0.85,
        hips=lambda u: 0.775 + bounce(u), lean=K((0, 0.60), (0.12, 0.66), (0.3, 0.60), (0.62, 0.64)),
        hands=(0.12, K((0, 0.40), (0.5, 0.42)), lambda u: 0.66 + bounce(u) * 0.7), elbows=(0.6, -0.5, -0.3),
        sway=K((0, 0), (0.25, 0.028), (0.5, 0), (0.75, -0.028)))


def stand():
    breathe = K((0, 0), (0.5, 1))
    return stance_pose(
        feet=0.14, toe=0.14, knee_out=0.02, head_up=1.0,
        hips=lambda u: HIP - 0.012 - 0.006 * breathe(u * 2), lean=lambda u: 0.03 + 0.025 * breathe(u * 2),
        hands=(0.29, K((0, 0.02), (0.5, 0.06)), lambda u: 0.845 + 0.012 * breathe(u * 2)), elbows=(0.45, -0.8, -0.2),
        sway=K((0, 0), (0.22, 0.04), (0.42, 0.04), (0.72, -0.035), (0.9, -0.035)))


def stand_back():
    """waiting with the hands held behind the back"""
    breathe = K((0, 0), (0.5, 1))
    return stance_pose(
        feet=0.16, toe=0.18, knee_out=0.02, head_up=1.0,
        hips=lambda u: HIP - 0.014 - 0.006 * breathe(u * 2), lean=lambda u: 0.05 + 0.025 * breathe(u * 2),
        hands=(0.09, -0.19, lambda u: 0.99 + 0.008 * breathe(u * 2)), elbows=(0.75, -0.45, -0.1),
        sway=K((0, 0), (0.25, -0.035), (0.45, -0.035), (0.75, 0.03), (0.92, 0.03)))


def low():
    """the close catchers: down on their haunches, hands cupped, hardly moving"""
    settle = K((0, 0), (0.5, -0.018))
    return stance_pose(
        feet=0.30, toe=0.3, knee_out=0.2, head_up=0.95,
        hips=lambda u: 0.585 + settle(u), lean=K((0, 0.74), (0.5, 0.79)),
        hands=(0.09, 0.42, lambda u: 0.49 + settle(u)), elbows=(0.6, -0.4, -0.3))


def cheer():
    hop = K((0, -0.09), (0.2, 0.03), (0.5, 0.15), (0.8, 0.03))
    lift = K((0, 0, 'L'), (0.2, 0), (0.5, 0.13), (0.8, 0, 'L'))
    return stance_pose(
        feet=0.17, toe=0.18, knee_out=0.08, head_up=0.3,
        hips=lambda u: HIP - 0.01 + hop(u), lean=K((0, 0.10), (0.5, -0.14)), lift=lift,
        hands=(K((0, 0.33), (0.5, 0.38)), 0.08, lambda u: K_cheer(u)), elbows=(0.9, 0.1, -0.2))


def appeal():
    b = K((0, 0), (0.5, 0.035))
    return stance_pose(
        feet=0.29, toe=0.28, knee_out=0.14, head_up=0.2,
        hips=lambda u: 0.79 + b(u), lean=-0.20,
        hands=(0.34, 0.20, lambda u: 1.79 + b(u) * 1.6), elbows=(0.9, 0.2, -0.3))


K_cheer = None
CLIPS = {
    # name: (maker, samples, metres per cycle or 0, seconds per cycle or 0)
    'run': (run, 32, 2.9, 0), 'walk': (walk, 32, 1.45, 0), 'ready': (ready, 40, 0, 2.2), 'low': (low, 24, 0, 3.0),
    'stand': (stand, 48, 0, 4.6), 'standBack': (stand_back, 48, 0, 5.2),
    'cheer': (cheer, 24, 0, 0.56), 'appeal': (appeal, 16, 0, 0.46),
}


def bake(sc, ob, T, pose, n):
    """pose -> Blender's IK -> solved rotations, sample by sample; keys the result so the .blend plays"""
    P, Q = [], []
    for i in range(n):
        pose(i / n, ob, T)
        bpy.context.view_layer.update()
        h = ob.pose.bones['pelvis'].matrix.translation
        P += [round(v, 4) for v in h]
        for b in BONES:
            q = delta_q(ob, b)
            Q += [round(v, 4) for v in (q.x, q.y, q.z, q.w)]
    return P, Q


def main():
    global K_cheer
    sc, ob = build()
    T = rig(sc, ob)
    K_cheer = K((0, 1.83), (0.2, 1.90), (0.5, 2.02), (0.8, 1.90))
    out = {'bones': BONES, 'clips': {}}
    for name, (maker, n, stride, secs) in CLIPS.items():
        for pb in ob.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
        P, Q = bake(sc, ob, T, maker(), n)
        out['clips'][name] = {'n': n, 'stride': stride, 'secs': secs, 'p': P, 'q': Q}
    path = ROOT / 'public/3d/motion.json'
    path.write_text(json.dumps(out, separators=(',', ':')))
    print('wrote', path, path.stat().st_size, 'bytes')
    if len(sys.argv) > 1 and sys.argv[1].endswith('.blend'):
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[1]).resolve()))


main()
