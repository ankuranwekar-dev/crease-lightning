import { bowlerAt, bowlerTravel, isSpin, phases, runSpeed } from '../sim/bowling';
import type { Player } from '../core/types';
import { add, ARM, mirror, nrm, shoulders, Spec, V3 } from './rig';
export { mirror }; export { batterPose } from './batting'; export type { BatAnim } from './batting';

const PI = Math.PI;
const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const L = (a: number, b: number, t: number) => a + (b - a) * t;
const lv = (a: V3, b: V3, t: number): V3 => [L(a[0], b[0], t), L(a[1], b[1], t), L(a[2], b[2], t)];
/** piecewise-smooth keyframes: [time, value]... */
const K = (t: number, ks: [number, number][]) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return L(ks[i - 1][1], ks[i][1], ss(ks[i - 1][0], ks[i][0], t)); return ks[ks.length - 1][1]; };
const KL = (t: number, ks: [number, number][]) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return L(ks[i - 1][1], ks[i][1], (t - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0])); return ks[ks.length - 1][1]; };

// --- running -----------------------------------------------------------------------------------------
/** One leg of the running cycle. u in [0,1): stance (foot fixed on the turf) for the first `st`, then swing. */
function leg(u: number, cyc: number, v: number): [number, number] {
  u -= Math.floor(u); const st = L(0.6, 0.36, cl(v / 6)), a = (st * cyc) / 2;
  if (u < st) return [L(a, -a, u / st), 0];
  const w = (u - st) / (1 - st), lift = L(0.05, 0.34, cl(v / 7));
  return [L(-a, a, w * w * (3 - 2 * w)), Math.sin(w * PI) * lift * (w < 0.5 ? 1 : 0.72)];
}
export const cycleLen = (v: number) => 0.75 + 0.45 * v;
/** dist = metres covered so far, so the feet never slide. */
export function runPose(x: number, y: number, face: number, h: number, dist: number, v: number, o: { bat?: boolean; phase?: number; reach?: number } = {}): Spec {
  const cyc = cycleLen(v), u = dist / cyc + (o.phase ?? 0), F: V3 = [Math.sin(face), Math.cos(face), 0], R: V3 = [Math.cos(face), -Math.sin(face), 0];
  const [al, zl] = leg(u, cyc, v), [ar, zr] = leg(u + 0.5, cyc, v), k = cl(v / 6), bob = Math.abs(Math.sin(u * 2 * PI + 0.6)) * 0.035 * k;
  const at = (f: number, r: number, z: number): V3 => [x + F[0] * f + R[0] * r, y + F[1] * f + R[1] * r, z];
  const s: Spec = { x, y, hip: h * L(0.525, 0.495, k) + bob, face, lean: L(0.06, 0.3, k), twist: Math.sin(u * 2 * PI) * 0.35 * k, fl: at(al, -0.09, zl), fr: at(ar, 0.09, zr) };
  const sw = Math.sin(u * 2 * PI + 0.35), sh = shoulders(s, h), arm = (c: V3, p: number): V3 => add(add(add(c, F, L(0.03 + 0.1 * p * Math.min(1, v), 0.13 + 0.26 * p, k)), [0, 0, 1], L(-0.35, -0.167, k) * h + 0.12 * p * k), R, 0);
  s.hl = arm(sh.l, -sw); s.hr = arm(sh.r, sw); s.elbow = add([0, 0, -0.5], F, -1);
  if (o.bat) {
    const g = add(add(sh.r, F, 0.2 + 0.1 * sw), [0, 0, 1], -0.24 * h), r = o.reach ?? 0;
    s.hr = r ? add(add(sh.r, F, 0.5 * r + 0.2), [0, 0, 1], -0.3 * h) : g; if (r) { s.lean = 0.3 + 0.55 * r; s.hip -= 0.12 * r; }
    s.bat = { top: s.hr, dir: r ? nrm(add(add([0, 0, -0.45], F, 1), R, 0.1)) : nrm(add(add([0, 0, -0.35 - 0.2 * sw], F, 0.9), R, 0.15)), face: R };
  }
  return s;
}

// --- bowling action ------------------------------------------------------------------------------------
/**
 * Side-on action built from published phase timing: gather and jump, back-foot contact, front-foot contact with a
 * braced front leg, straight-armed circumduction (arm level behind at front-foot contact, upright at release),
 * trunk side-on -> square -> flexed, then a follow-through off the pitch. t = seconds from release.
 */
export function bowlerPose(p: Player, relX: number, t: number, ball: boolean): Spec {
  const h = p.look.height, spin = isSpin(p.bowl), q = phases(p), v0 = runSpeed(p), b = bowlerAt({ ...p, arm: 1 }, relX * p.arm, t);
  // built as a right-armer running towards -y: his right is -x
  const X = b.x, Y = b.y, face = PI, travel = bowlerTravel(p, t), cyc = cycleLen(v0), jt = bowlerTravel(p, q.jump);
  const at = (u: number, d: number, z: number): V3 => [relX * p.arm + 0.24 - u, 19.12 - d, z]; // u = to his right, d = metres past the release position of the hips
  const st = L(0.6, 0.36, cl(v0 / 6)), uL = st + (travel - jt) / cyc;
  const foot = (u: number, side: number): V3 => { const [f, z] = leg(u, cyc, v0); return [X - side * 0.09, Y - f, z]; };
  const ffD = 0.14, bfD = ffD - q.stride; // where each foot lands, metres past the hips' release position
  let fl: V3, fr: V3;
  if (t < q.jump) { fl = foot(uL, -1); fr = foot(uL + 0.5, 1); }
  else {
    // left foot: take-off, high knee, lands in front and stays braced, then steps through
    const lo: V3 = [X, 19.12 - (jt - (st * cyc) / 2), 0], land = at(-0.02, ffD, 0);
    const w = ss(q.jump, q.ffc, t); fl = lv([at(-0.07, 0, 0)[0], lo[1], 0], land, w); fl[2] = Math.sin(cl((t - q.jump) / (q.ffc - q.jump)) * PI) * (spin ? 0.3 : 0.52);
    // right foot: comes through under him, lands side-on, then drags and swings past after release
    const r0 = foot(st + 0.5, 1), rb = at(0.05, bfD, 0), w2 = ss(q.jump, q.bfc, t); fr = lv(r0, rb, w2); if (t < q.bfc) fr[2] = Math.max(r0[2] * (1 - w2), Math.sin(w2 * PI) * (spin ? 0.12 : 0.2));
    if (t > -0.03) { const w3 = ss(-0.03, 0.3, t); fr = lv(rb, at(0.16, ffD + (spin ? 0.7 : 1.25), 0), w3); fr[2] = Math.sin(w3 * PI) * (spin ? 0.25 : 0.42); }
    if (t > 0.26) { const c2 = cycleLen(v0 * 0.55), d0 = bowlerTravel(p, 0.3), u = (travel - d0) / c2, go = ss(0.26, 0.46, t), g = (uu: number, sd: number): V3 => { const [f, z] = leg(uu, c2, v0 * 0.55); return [X - sd * 0.12, Y - f, z]; }; fl = lv(fl, g(u + 0.45, -1), go); fr = lv(fr, g(u + 0.02, 1), go); }
  }
  const hip = h * K(t, [[q.jump - 0.2, 0.495], [q.jump, 0.5], [(q.jump + q.bfc) / 2, spin ? 0.53 : 0.555], [q.bfc, 0.5], [q.ffc, spin ? 0.485 : 0.468], [-0.05, 0.508], [0, 0.54], [0.1, 0.524], [0.18, 0.5], [0.4, 0.485], [0.9, 0.51]]);
  const s: Spec = {
    x: X, y: Y, hip, face, fl, fr,
    twist: K(t, [[q.jump - 0.25, 0], [q.bfc - 0.02, -1.35], [q.ffc, -1.05], [0.0, 0.18], [0.14, 0.95], [0.4, 0.6], [0.8, 0]]),
    hipTwist: K(t, [[q.jump - 0.2, 0], [q.bfc, -1.05], [q.ffc, -0.5], [0, 0.12], [0.25, 0.4], [0.7, 0]]),
    lean: K(t, [[q.jump - 0.3, 0.2], [q.bfc - 0.08, -0.12], [q.bfc, -0.2], [q.ffc, -0.1], [0, spin ? 0.5 : 0.41], [0.14, spin ? 0.62 : 0.98], [0.36, spin ? 0.5 : 0.8], [0.9, 0.2]]),
    side: K(t, [[q.jump, 0], [q.bfc, 0.1], [q.ffc, -0.1], [0, -0.25], [0.16, -0.24], [0.5, 0]]),
    toeL: K(t, [[q.jump, 0], [q.ffc, 0.12], [1, 0]]), toeR: K(t, [[q.jump, 0.1], [q.bfc, 1.2], [-0.03, 1.0], [0.3, 0.1]]),
    look: [0, 1, 0.7],
  };
  const sh = shoulders(s, h, p.look.build), A = ARM * h * 0.99;
  // bowling arm: angle from hanging straight down, going back and over the top; 180 = upright
  const th = KL(t, [[q.jump, -40], [q.bfc - 0.07, -8], [q.bfc + 0.04, 22], [q.ffc, 92], [-0.05, 138], [0, spin ? 195 : 190], [0.045, 240], [0.09, 285], [0.15, 330], [0.24, 372], [0.42, 392], [0.8, 360]]) * PI / 180;
  const out = K(t, [[q.bfc, 0.1], [q.ffc, 0.12], [0, 0.19], [0.12, -0.35], [0.25, -0.75], [0.5, -0.4], [0.9, 0.1]]);
  const dir = nrm([-out, Math.sin(th), -Math.cos(th)]); // -x is his right, -y forwards
  const load = 1 - ss(q.bfc - 0.17, q.bfc - 0.02, t);
  if (t < q.jump - 0.12) { const r = runPose(X, Y, face, h, travel - jt + st * cyc, v0); s.hl = r.hl; s.hr = r.hr; s.lean = r.lean; s.twist = r.twist; s.elbow = r.elbow; const w = ss(q.jump - 0.42, q.jump - 0.12, t); const c = add(sh.neck, [0, -0.24, -0.1]); if (w > 0) { s.hr = lv(s.hr!, add(c, [-0.05, 0, 0]), w); s.hl = lv(s.hl!, add(c, [0.07, 0, 0]), w); } }
  else {
    const chin = add(sh.neck, [-0.05, -0.24, -0.1]); s.hr = lv(add(sh.r, dir, A), chin, load);
    // front arm: up and out towards the batter, then pulled hard into the ribs
    const f = KL(t, [[q.jump - 0.1, 150], [q.bfc, 202], [q.ffc + 0.01, 238], [0, 330], [0.12, 420], [0.35, 420], [0.8, 370]]) * PI / 180, tuck = K(t, [[q.jump, 0.55], [q.bfc, 0.94], [q.ffc, 0.9], [0, 0.52], [0.2, 0.75], [0.8, 0.9]]);
    const fd = nrm([0.12, Math.sin(f), -Math.cos(f)]); s.hl = lv(add(sh.l, fd, A * tuck), add(sh.neck, [0.06, -0.24, -0.08]), 1 - ss(q.jump - 0.12, q.bfc - 0.1, t));
    s.elbow = load > 0.5 ? [-0.3, 0.2, -0.8] : [0, 0.6, -0.5];
  }
  if (ball && t < 0) s.ball = add(s.hr!, t < q.jump ? [0, 0, 0] : nrm([dir[0], dir[1], dir[2]]), 0.05);
  return p.arm === 1 ? s : mirror(s, 0);
}

// --- everyone else ----------------------------------------------------------------------------------------------
const frame = (x: number, y: number, face: number) => { const F: V3 = [Math.sin(face), Math.cos(face), 0], R: V3 = [Math.cos(face), -Math.sin(face), 0]; return { F, R, at: (f: number, r: number, z: number): V3 => [x + F[0] * f + R[0] * r, y + F[1] * f + R[1] * r, z] }; };
export function standPose(x: number, y: number, face: number, h: number, t = 0): Spec { const { at } = frame(x, y, face), b = Math.sin(t * 2) * 0.006; return { x, y, hip: h * 0.527 + b, face, lean: 0.04, fl: at(0, -0.13, 0), fr: at(0, 0.13, 0), hl: at(0.045, -0.235, h * 0.452), hr: at(0.045, 0.235, h * 0.452) }; }
export function readyPose(x: number, y: number, face: number, h: number, low: number): Spec { const { at } = frame(x, y, face); return { x, y, hip: h * L(0.5, 0.31, low), face, lean: L(0.45, 0.75, low), fl: at(0, -0.24, 0), fr: at(0, 0.24, 0), toeL: -0.3, toeR: 0.3, hl: at(0.42, -0.1, h * L(0.36, 0.26, low)), hr: at(0.42, 0.1, h * L(0.36, 0.26, low)), look: at(9, 0, 0.8) }; }
export function keeperPose(x: number, y: number, face: number, h: number, up: number, hands?: V3): Spec {
  const { at } = frame(x, y, face), g = hands ?? at(0.45, 0, L(0.22, 0.7, up));
  return { x, y, hip: h * L(0.24, 0.45, up), face, lean: L(0.55, 0.5, up), fl: at(0.05, -0.25, 0), fr: at(0.05, 0.25, 0), toeL: -0.35, toeR: 0.35, hl: add(g, frame(0, 0, face).R, -0.07), hr: add(g, frame(0, 0, face).R, 0.07), look: at(9, 0, 0.8) };
}
/** Full-length dive towards (dx, dy); k = 0 take-off, 1 landed. */
export function divePose(x: number, y: number, dx: number, dy: number, h: number, k: number, ball: V3): Spec {
  const f = Math.atan2(dx, dy), { at } = frame(x, y, f), z = L(0.62, 0.17, ss(0, 0.8, k)) + Math.sin(cl(k) * PI) * 0.12;
  return { x, y, hip: z, face: f, lean: L(0.9, 1.5, ss(0, 0.5, k)), fl: at(-0.72, -0.12, z * 0.55), fr: at(-0.78, 0.1, z * 0.75), hl: k > 0.9 ? at(1.05, -0.1, 0.12) : add(ball, [0, 0, 0]), hr: k > 0.9 ? at(1.1, 0.06, 0.12) : ball, look: ball };
}
export function gatherPose(x: number, y: number, face: number, h: number, k: number): Spec { const { at } = frame(x, y, face), d = Math.sin(cl(k) * PI); return { x, y, hip: h * L(0.5, 0.33, d), face, lean: L(0.3, 1.15, d), fl: at(0.25, -0.16, 0), fr: at(-0.25, 0.14, 0.04), hl: at(0.4, -0.05, L(0.9, 0.12, d)), hr: at(0.42, 0.06, L(0.95, 0.1, d)) }; }
/** Overarm throw; release at k = 0.55. */
export function throwPose(x: number, y: number, face: number, h: number, k: number): Spec {
  const { F, at } = frame(x, y, face), s: Spec = { x, y, hip: h * 0.49, face, lean: L(-0.15, 0.4, ss(0.3, 0.8, k)), twist: L(-1.2, 0.7, ss(0.25, 0.7, k)), fl: at(L(0.1, 0.55, ss(0, 0.4, k)), -0.12, 0), fr: at(-0.32, 0.12, L(0, 0.1, k)) }, sh = shoulders(s, h);
  const a = KL(k, [[0, 60], [0.35, 130], [0.55, 200], [0.8, 300], [1, 335]]) * PI / 180; s.hr = add(add(sh.r, F, -Math.sin(a) * ARM * h * 0.95), [0, 0, 1], -Math.cos(a) * ARM * h * 0.95); s.hl = at(L(0.5, 0.05, k), -0.35, h * 0.62); return s;
}
export function catchPose(x: number, y: number, face: number, h: number, ball: V3, held: number): Spec { const { at } = frame(x, y, face), g = held > 0.35 ? at(0.2, 0, h * L(0.7, 1.08, ss(0.35, 0.7, held))) : ball; return { x, y, hip: h * 0.48, face, lean: 0.1, fl: at(0.05, -0.2, 0), fr: at(-0.05, 0.2, 0), hl: add(g, [0.04, 0, 0]), hr: add(g, [-0.04, 0, 0]), look: g }; }
export function cheerPose(x: number, y: number, face: number, h: number, t: number): Spec { const { at } = frame(x, y, face), j = Math.abs(Math.sin(t * 6)) * 0.16; return { x, y, hip: h * 0.52 + j, face, lean: -0.08, fl: at(0, -0.15, j), fr: at(0.05, 0.15, j), hl: at(0.05, -0.32, h * 1.12 + j), hr: at(0.1, 0.3, h * 1.15 + j) }; }
/** An appeal: knees bent, both arms thrown up, turned back to the umpire. */
export function appealPose(x: number, y: number, face: number, h: number, t: number): Spec { const { at } = frame(x, y, face), b = Math.sin(t * 14) * 0.02; return { x, y, hip: h * 0.41, face, lean: -0.16, fl: at(0.12, -0.26, 0), fr: at(-0.08, 0.26, 0), hl: at(0.22, -0.3, h * 0.98 + b), hr: at(0.22, 0.3, h * 0.98 + b) }; }

export type Signal = 'none' | 'out' | 'four' | 'six' | 'wide' | 'noball' | 'bye' | 'legbye' | 'notout' | 'dead';
export function umpirePose(x: number, y: number, face: number, h: number, sig: Signal, t: number): Spec {
  const s = standPose(x, y, face, h), { at } = frame(x, y, face), r = ss(0, 0.3, t), S = h * 0.8; let hr = at(0.045, 0.235, h * 0.452), hl = at(0.045, -0.235, h * 0.452);
  const hr0 = hr, hl0 = hl;
  switch (sig) {
    case 'out': hr = at(0.12, 0.2, h * 1.14); break;
    case 'six': hr = at(0.05, 0.24, h * 1.15); hl = at(0.05, -0.24, h * 1.15); break;
    case 'wide': hr = at(0, 0.78, S); hl = at(0, -0.78, S); break;
    case 'noball': hr = at(0, 0.78, S); break;
    case 'bye': hr = at(0.04, 0.16, h * 1.16); break;
    case 'four': { const w = Math.sin(t * 8) * 0.5; hr = at(0.42, 0.1 + w, h * 0.68); break; }
    case 'legbye': s.fr = at(0.22, 0.12, 0.32 * r); hr = at(0.26, 0.12, h * 0.36 + Math.abs(Math.sin(t * 9)) * 0.08); break;
    case 'dead': { const w = Math.sin(t * 10) * 0.28; hr = at(0.25, 0.1 + w, h * 0.32); hl = at(0.25, -0.1 - w, h * 0.32); break; }
    case 'notout': { const w = Math.sin(t * 7) * 0.1; s.look = at(2, w * 8, h * 0.9); break; }
  }
  s.hr = lv(hr0, hr, r); s.hl = lv(hl0, hl, r); return s;
}
