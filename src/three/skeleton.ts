import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Spec, V3 } from '../art/rig';
// Turns a pose described in world metres (pelvis, trunk, feet, hands, bat) into 53 bone matrices.
// Everything is in the simulation's axes (z up). At rest the figure faces +y with its left along -x.
export type HandPose = 'relax' | 'grip' | 'ball' | 'open' | 'cup' | 'fist' | 'point';
export interface Pose extends Spec {
  /** what the face says: delight, effort (0..1) */ feel?: [number, number];
  handL?: HandPose; handR?: HandPose; /** a direction each palm should face, if it matters */ palmL?: V3; palmR?: V3; /** and where the fingers point */ fingL?: V3; fingR?: V3;
  /** knees apart (radians, + = outwards) */ splay?: number; /** toe-down angle of each foot, overrides the automatic one */ pitchL?: number; pitchR?: number;
  /** hands swapped on the bat (never needed for a mirrored pose) */ curve?: number;
  /** a movement animated in Blender, used in place of the solved limbs: `at` is metres run for a gait, seconds otherwise */ clip?: { name: string; at: number };
}
/** public/3d/motion.json, written by tools/blender/motion.py: pelvis positions and bone turns, sample by sample */
export interface MotionData { bones: string[]; clips: Record<string, { n: number; stride: number; secs: number; p: number[]; q: number[] }> }
export interface FigureData { bones: string[]; par: number[]; head: number[][]; tail: number[][] }

const v = (a?: V3 | number[]) => new Vector3(a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0), cl = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const m4 = new Matrix4(), UP = new Vector3(0, 0, 1);
/** rotation taking orthonormal frame (a0, b0) to (a1, b1); b is made perpendicular to a first */
const fr = (a: Vector3, b: Vector3) => { const x = a.clone().normalize(), y = b.clone().addScaledVector(x, -b.dot(x)); if (y.lengthSq() < 1e-8) y.set(x.y, x.z, x.x).addScaledVector(x, -(x.y * x.x + x.z * x.y + x.x * x.z)); y.normalize(); return new Quaternion().setFromRotationMatrix(m4.makeBasis(x, y, x.clone().cross(y))); };
const frame = (a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3) => fr(a1, b1).multiply(fr(a0, b0).invert());

const CURL: Record<HandPose, { f: [number, number, number]; spread: number; th: [number, number, number] }> = {
  relax: { f: [0.32, 0.45, 0.25], spread: 0, th: [0.1, 0.15, 0.2] }, grip: { f: [1.25, 1.45, 0.75], spread: -0.02, th: [0.55, 0.35, 0.35] }, ball: { f: [0.35, 0.75, 0.45], spread: 0.04, th: [0.5, 0.2, 0.3] },
  open: { f: [0.05, 0.1, 0.05], spread: 0.09, th: [-0.2, 0, 0] }, cup: { f: [0.28, 0.3, 0.2], spread: 0.05, th: [-0.1, 0.1, 0.1] }, fist: { f: [1.4, 1.6, 0.9], spread: 0, th: [0.7, 0.5, 0.5] }, point: { f: [1.35, 1.5, 0.9], spread: 0, th: [0.6, 0.5, 0.4] },
};
const FIN = ['index', 'middle', 'ring', 'pinky'];

export class Skeleton3 {
  readonly rest: Vector3[]; readonly tail: Vector3[]; readonly id: Record<string, number> = {}; readonly n: number;
  constructor(readonly d: FigureData) {
    this.n = d.bones.length; const t = (a: number[]) => new Vector3(-a[0], -a[1], a[2]); this.rest = d.head.map(t); this.tail = d.tail.map(t); d.bones.forEach((b, i) => (this.id[b] = i));
    const R = (b: string) => this.rest[this.id[b]]; this.hand = { l: this.handFrame('l'), r: this.handFrame('r') };
    this.lu = R('lowerarm_l').distanceTo(R('upperarm_l')); this.lf = R('hand_l').distanceTo(R('lowerarm_l')); this.lt = R('calf_l').distanceTo(R('thigh_l')); this.ls = R('foot_l').distanceTo(R('calf_l'));
  }
  /** the Blender clips, once loaded */ motion: MotionData | null = null;
  readonly hand: Record<'l' | 'r', { fwd: Vector3; dors: Vector3; lat: Vector3 }>; readonly lu: number; readonly lf: number; readonly lt: number; readonly ls: number;
  private handFrame(s: 'l' | 'r') { const R = (b: string) => this.rest[this.id[b + '_' + s]], w = R('hand'), fwd = R('middle_01').clone().sub(w).normalize(), i = R('index_01').clone().sub(R('pinky_01')), lat = i.addScaledVector(fwd, -i.dot(fwd)).normalize(), dors = lat.clone().cross(fwd).multiplyScalar(s === 'l' ? 1 : -1).normalize(); return { fwd, dors, lat }; } // lat: little finger → index finger
}

/** One figure's live bones. solve() fills pos/rot; write() turns them into skinning matrices. */
export class Rig {
  readonly pos: Vector3[]; readonly rot: Quaternion[]; readonly prev: Quaternion[]; s = 1; readonly root = new Vector3();
  constructor(readonly k: Skeleton3) { this.pos = k.rest.map(p => p.clone()); this.rot = k.rest.map(() => new Quaternion()); this.prev = k.rest.map(() => new Quaternion()); }
  private set(i: number, q: Quaternion) { this.rot[i].copy(q); }
  private place(i: number) { const p = this.k.d.par[i]; if (p < 0) return; this.pos[i].copy(this.k.rest[i]).sub(this.k.rest[p]).multiplyScalar(this.s).applyQuaternion(this.rot[p]).add(this.pos[p]); }
  private limb(a: Vector3, t: Vector3, l1: number, l2: number, pole: Vector3) { // two-bone IK: returns the middle joint, the clamped end, and the hinge axis
    const d = t.clone().sub(a); let L = d.length(); const max = (l1 + l2) * 0.9985; if (L > max) { d.multiplyScalar(max / L); L = max; } const min = Math.abs(l1 - l2) + 0.06; if (L < min) { d.setLength(min); L = min; }
    const n = d.clone().normalize(), c = cl((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), p = pole.clone().addScaledVector(n, -pole.dot(n)); if (p.lengthSq() < 1e-6) p.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z)); p.normalize();
    return { mid: a.clone().addScaledVector(n, l1 * c).addScaledVector(p, l1 * Math.sqrt(1 - c * c)), end: a.clone().add(d), hinge: p.clone().cross(n).normalize() };
  }
  /** the head turns towards a point, on top of whatever the chest is doing */
  private gaze(P: Pose, qc: Quaternion, F: Vector3, s: number) {
    const id = this.k.id, neck = id.neck_01, hd = id.head, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0); this.place(neck);
    let f: Vector3; if (P.look) { const w = v(P.look).sub(this.pos[neck].clone().add(new Vector3(0, 0, 0.12 * s))); f = w.lengthSq() > 1e-4 ? w.normalize() : F.clone(); } else f = F.clone().addScaledVector(UP, -0.05).normalize();
    const cf = Y.clone().applyQuaternion(qc), cr = X.clone().applyQuaternion(qc); let yaw = Math.atan2(f.dot(cr), f.dot(cf)); yaw = cl(yaw, -1.35, 1.35); const pitch = cl(Math.asin(cl(f.dot(UP), -1, 1)), -0.95, 0.75), hf = new Vector3(cf.x, cf.y, 0); if (hf.lengthSq() < 1e-4) hf.copy(F); hf.normalize(); const hr = new Vector3(hf.y, -hf.x, 0), flat = hf.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(hr, Math.sin(yaw)), dir = flat.multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch)), qh = fr(dir, dir.clone().cross(UP)).multiply(fr(Y, Y.clone().cross(UP)).invert());
    this.set(neck, qc.clone().slerp(qh, 0.45)); this.place(hd); this.set(hd, qh);
  }
  private fingers(sd2: 'l' | 'r', kind: HandPose) {
    const k = this.k, id = k.id, L = sd2 === 'l', H = k.hand[sd2], qH = this.rot[id['hand_' + sd2]], C = CURL[kind], lat = H.lat, dir = L ? -1 : 1;
    FIN.forEach((f, fi) => { let a = 0; for (let j = 1; j <= 3; j++) { const i = id[`${f}_0${j}_${sd2}`]; a += kind === 'point' && fi === 0 ? 0.03 : C.f[j - 1] * (1 + (fi - 1) * 0.07); this.place(i); const q = new Quaternion().setFromAxisAngle(lat, a * dir); const spread = new Quaternion().setFromAxisAngle(H.dors, (fi - 1.4) * C.spread * dir); this.set(i, qH.clone().multiply(spread).multiply(q)); } });
    { let a = 0; const ta = H.fwd.clone().multiplyScalar(0.75).addScaledVector(H.dors, 0.5).normalize(); for (let j = 1; j <= 3; j++) { const i = id[`thumb_0${j}_${sd2}`]; a += C.th[j - 1]; this.place(i); this.set(i, qH.clone().multiply(new Quaternion().setFromAxisAngle(ta, a * dir))); } }
  }
  /** a Blender clip, turned to face the way he faces and stood where he stands */
  private play(P: Pose, C: MotionData['clips'][string], names: string[], s: number) {
    const k = this.k, id = k.id, at = P.clip!.at, u = C.stride ? at / (C.stride * s) : at / C.secs, x = (u - Math.floor(u)) * C.n, i0 = Math.floor(x) % C.n, i1 = (i0 + 1) % C.n, a = x - Math.floor(x), nb = names.length;
    const yaw = new Quaternion().setFromAxisAngle(UP, -P.face), pel = id.pelvis, p = (i: number, j: number) => C.p[i * 3 + j], q = new Quaternion();
    this.pos[pel].set(p(i0, 0) + (p(i1, 0) - p(i0, 0)) * a, p(i0, 1) + (p(i1, 1) - p(i0, 1)) * a, p(i0, 2) + (p(i1, 2) - p(i0, 2)) * a).multiplyScalar(s).applyQuaternion(yaw); this.pos[pel].x += P.x; this.pos[pel].y += P.y;
    names.forEach((name, b) => { const i = id[name], o0 = (i0 * nb + b) * 4, o1 = (i1 * nb + b) * 4; q.set(C.q[o1], C.q[o1 + 1], C.q[o1 + 2], C.q[o1 + 3]); this.rot[i].set(C.q[o0], C.q[o0 + 1], C.q[o0 + 2], C.q[o0 + 3]).slerp(q, a).premultiply(yaw); this.place(i); });
    if (P.look) { this.gaze(P, this.rot[id.spine_03], new Vector3(Math.sin(P.face), Math.cos(P.face), 0), s); }
    this.fingers('l', P.handL ?? 'relax'); this.fingers('r', P.handR ?? 'relax');
  }
  solve(P: Pose, height: number, build = 1) {
    const k = this.k, id = k.id, s = (this.s = height / 1.8); void build;
    const C = P.clip && k.motion?.clips[P.clip.name]; if (C) return this.play(P, C, k.motion!.bones, s);
    const F = new Vector3(Math.sin(P.face), Math.cos(P.face), 0), R = new Vector3(Math.cos(P.face), -Math.sin(P.face), 0), ln = P.lean ?? 0, sd = P.side ?? 0, tw = P.twist ?? 0, ht = P.hipTwist ?? tw * 0.35;
    const S = new Vector3(0, 0, Math.cos(ln) * Math.cos(sd)).addScaledVector(F, Math.sin(ln)).addScaledVector(R, Math.sin(sd)).normalize();
    const axis = (t: number) => R.clone().multiplyScalar(Math.cos(t)).addScaledVector(F, Math.sin(t)), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
    // trunk: the pelvis takes a third of the bend, the spine curves through the rest
    const pu = UP.clone().lerp(S, 0.42).normalize(), qp = fr(axis(ht), pu.clone().cross(axis(ht))), qc0 = fr(axis(tw), S.clone().cross(axis(tw)));
    const base = fr(X, Y).invert(); qp.multiply(base); qc0.multiply(base);
    const pel = id.pelvis, hipMid = k.rest[id.thigh_l].clone().add(k.rest[id.thigh_r]).multiplyScalar(0.5), hipOff = k.rest[pel].clone().sub(hipMid).multiplyScalar(s);
    // drop the hips rather than let a planted foot leave the ground
    let hz = P.hip; { const a0 = 0.0735 * s, max = (k.lt + k.ls) * s * 0.995; for (const [f, sgn] of [[P.fl, -1], [P.fr, 1]] as [V3, number][]) { const h = new Vector3(P.x, P.y, 0).addScaledVector(axis(ht), sgn * 0.113 * s), dx = Math.hypot(f[0] - h.x, f[1] - h.y); if (f[2] < 0.03 && dx < max * 0.92) { const lift = dx > 0.45 ? 0.05 : 0.02; hz = Math.min(hz, f[2] + a0 + lift + Math.sqrt(Math.max(0, max * max - dx * dx))); } } }
    const cur = P.curve ?? 0, chain: [string, number][] = [['spine_01', 0.32], ['spine_02', 0.66], ['spine_03', 1]];
    this.set(pel, qp); this.pos[pel].set(P.x, P.y, hz).add(hipOff.applyQuaternion(qp));
    for (const [b, t] of chain) { const i = id[b], q = qp.clone().slerp(qc0, t); if (cur) q.multiply(new Quaternion().setFromAxisAngle(X, -cur * t)); this.set(i, q); this.place(i); }
    const chest = id.spine_03, qc = this.rot[chest];
    this.gaze(P, qc, F, s);
    // legs
    for (const sd2 of ['l', 'r'] as const) {
      const th = id['thigh_' + sd2], ca = id['calf_' + sd2], ft = id['foot_' + sd2], ba = id['ball_' + sd2], L = sd2 === 'l', f = L ? P.fl : P.fr, toe = P.face + (L ? P.toeL ?? -0.12 : P.toeR ?? 0.12), tf = new Vector3(Math.sin(toe), Math.cos(toe), 0); this.place(th);
      const foot = v(f), lift = Math.max(0, f[2]), rel = foot.clone().sub(this.pos[pel]).dot(F), forced = L ? P.pitchL : P.pitchR;
      const down = forced ?? (lift < 0.012 ? 0 : rel < 0 ? cl(lift * 2.9, 0, 1.15) : cl(lift * 0.7, 0, 0.35) - 0.12 * cl(rel * 3)), onToe = forced === undefined && lift > 0 && lift < 0.13;
      const qf0 = frame(X, Y, tf.clone().cross(UP), tf), qf = qf0.clone().premultiply(new Quaternion().setFromAxisAngle(tf.clone().cross(UP).normalize(), -down));
      const ank = foot.clone(); ank.z = f[2] + 0.0735 * s; // ankle joint above the sole
      const kn = L ? P.kneeL : P.kneeR, pole = kn ? v(kn) : tf.clone().multiplyScalar(0.8).addScaledVector(F, 0.5).addScaledVector(axis(ht), (L ? -1 : 1) * (P.splay ?? 0.08)), g = this.limb(this.pos[th], ank, k.lt * s, k.ls * s, pole);
      const rt = k.rest[ca].clone().sub(k.rest[th]), rs = k.rest[ft].clone().sub(k.rest[ca]), h0 = Y.clone().addScaledVector(rt.clone().normalize(), -Y.dot(rt.clone().normalize())).normalize().cross(rt.clone().normalize());
      this.set(th, frame(rt, h0, g.mid.clone().sub(this.pos[th]), g.hinge)); this.place(ca); this.set(ca, frame(rs, h0, g.end.clone().sub(g.mid), g.hinge)); this.place(ft); this.set(ft, qf); this.place(ba); this.set(ba, onToe ? qf.clone().slerp(qf0, 0.9) : qf);
    }
    // arms
    const bat = P.bat;
    for (const sd2 of ['l', 'r'] as const) {
      const L = sd2 === 'l', cv = id['clavicle_' + sd2], ua = id['upperarm_' + sd2], fa = id['lowerarm_' + sd2], ha = id['hand_' + sd2], H = k.hand[sd2], shR = k.rest[ua], tgt = L ? P.hl : P.hr, out = axis(tw).multiplyScalar(L ? -1 : 1);
      this.set(cv, qc); this.place(cv); this.place(ua); const goal = tgt ? v(tgt) : this.pos[ua].clone().addScaledVector(UP, -0.5 * s).addScaledVector(F, 0.1);
      const kind: HandPose = (L ? P.handL : P.handR) ?? (bat && tgt && v(tgt).sub(v(bat.top)).length() < 0.3 ? 'grip' : 'relax'), palm = L ? P.palmL : P.palmR, fing = L ? P.fingL : P.fingR; const onBat = !!bat && kind === 'grip';
      { // the collar-bone follows a raised or reaching arm
        const d = goal.clone().sub(this.pos[ua]).normalize(), up = cl((d.dot(S) + 0.25) / 1.1), fwd = cl(d.dot(F)) * 0.5, c0 = shR.clone().sub(k.rest[cv]).applyQuaternion(qc).normalize(), c1 = c0.clone().addScaledVector(S, up * 0.68 - 0.1).addScaledVector(F, fwd * 0.45); this.set(cv, new Quaternion().setFromUnitVectors(c0, c1.normalize()).multiply(qc)); this.place(ua); }
      // hand orientation first: it decides where the wrist has to be
      let qh: Quaternion | null = null; const wrist = goal.clone(), sg = L ? 1 : -1; void sg;
      if (onBat) {
        const bd = v(bat!.dir).normalize(), toG = goal.clone().sub(this.pos[ua].clone().lerp(goal, 0.35)); let fw = toG.addScaledVector(bd, -toG.dot(bd)); const f2 = v(bat!.face); f2.addScaledVector(bd, -f2.dot(bd)).normalize(); fw.normalize().addScaledVector(f2, 0.35); fw = fw.normalize(); // knuckles across the handle
        qh = frame(H.lat, H.fwd, bd, fw); const dors = H.dors.clone().applyQuaternion(qh); wrist.addScaledVector(fw, -0.075 * s).addScaledVector(dors, 0.026 * s);
      } else if (palm || fing) {
        const fa0 = goal.clone().sub(this.pos[ua]).normalize(), fw = fing ? v(fing).normalize() : fa0.clone(), pn = palm ? v(palm) : S.clone().negate(); let d = pn.clone().negate(); d = d.addScaledVector(fw, -d.dot(fw)); if (d.lengthSq() < 1e-4) d = UP.clone(); d.normalize(); qh = frame(H.fwd, H.dors, fw, d); wrist.addScaledVector(fw, -0.09 * s).addScaledVector(d, 0.012 * s);
      }
      let pole = P.elbow ? v(P.elbow) : UP.clone().multiplyScalar(-0.8).addScaledVector(F, -0.55).addScaledVector(out, 0.35);
      const own = L ? P.elbowL : P.elbowR; if (own) pole = v(own); else if (onBat) pole = UP.clone().multiplyScalar(-0.75).addScaledVector(out, 0.55).addScaledVector(F, 0.05);
      let g = this.limb(this.pos[ua], wrist, k.lu * s, k.lf * s, pole);
      if (!qh) { // hand carries on from the forearm; the target is the middle of the palm
        const dir = g.end.clone().sub(g.mid).normalize(); const w2 = goal.clone().addScaledVector(dir, -0.085 * s); g = this.limb(this.pos[ua], w2, k.lu * s, k.lf * s, pole); }
      const r1 = k.rest[fa].clone().sub(shR), r2 = k.rest[ha].clone().sub(k.rest[fa]), h0 = r1.clone().cross(r2).normalize(); // elbow axis at rest
      this.set(ua, frame(r1, h0, g.mid.clone().sub(this.pos[ua]), g.hinge)); this.place(fa); const qf = frame(r2, h0, g.end.clone().sub(g.mid), g.hinge);
      if (qh) { // share the forearm twist
        const rel = qf.clone().invert().multiply(qh), ax = r2.clone().normalize(), p = ax.dot(new Vector3(rel.x, rel.y, rel.z)); let an = 2 * Math.atan2(p, rel.w); if (an > Math.PI) an -= 2 * Math.PI; if (an < -Math.PI) an += 2 * Math.PI; qf.multiply(new Quaternion().setFromAxisAngle(ax, cl(an, -2.2, 2.2) * 0.62)); this.set(fa, qf); this.place(ha); this.set(ha, qh);
      } else { this.set(fa, qf); this.place(ha); this.set(ha, qf); }
      this.fingers(sd2, kind);
    }
  }
  /** 4x4 column-major matrices, bone space → world, for the skinning texture */
  write(out: Float32Array, o = 0) {
    const s = this.s; for (let i = 0; i < this.k.n; i++) { const q = this.rot[i], r = this.k.rest[i], p = this.pos[i]; const x = q.x, y = q.y, z = q.z, w = q.w, xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
      const a = (1 - yy - zz) * s, b = (xy + wz) * s, c = (xz - wy) * s, d = (xy - wz) * s, e = (1 - xx - zz) * s, f = (yz + wx) * s, g = (xz + wy) * s, h = (yz - wx) * s, j = (1 - xx - yy) * s, k = o + i * 16;
      out[k] = a; out[k + 1] = b; out[k + 2] = c; out[k + 3] = 0; out[k + 4] = d; out[k + 5] = e; out[k + 6] = f; out[k + 7] = 0; out[k + 8] = g; out[k + 9] = h; out[k + 10] = j; out[k + 11] = 0; out[k + 12] = p.x - (a * r.x + d * r.y + g * r.z); out[k + 13] = p.y - (b * r.x + e * r.y + h * r.z); out[k + 14] = p.z - (c * r.x + f * r.y + j * r.z); out[k + 15] = 1; }
  }
}
