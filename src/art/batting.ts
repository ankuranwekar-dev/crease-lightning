import type { Player } from '../core/types';
import type { Shot } from '../sim/shots';
import { add, ARM, cross, dot, len, mirror, nrm, shoulders, Spec, sub, V3 } from './rig';
// How a batter moves. Built as a right-hander in the batter's own frame (x = off side, y = towards the bowler, z = up)
// and mirrored for a left-hander.
//
// The stroke is a chain, slowest and heaviest part first: front foot, hips, shoulders, front arm, wrists, bat.
//  - The backlift goes up as the bowler's arm comes over; the stride starts 0.38 s before contact and lands 0.07 s before it.
//  - The shoulders stay closed while the hips start to open. That stretch is what gives bat speed.
//  - The bat turns about the hands on a plane, still speeding up at contact, where the sweet spot moves at the speed the
//    simulation used and along the line of the stroke. After contact it runs on and slows down.
// Stride timing and bat speed follow measurements of batsmen facing a bowler; see docs/batting-technique.md.

const PI = Math.PI, D = PI / 180;
const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v), L = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lv = (a: V3, b: V3, t: number): V3 => [L(a[0], b[0], t), L(a[1], b[1], t), L(a[2], b[2], t)];

// --- smooth motion through key moments --------------------------------------------------------------------------------
/** time, value, and the speed at that moment when it matters */
type Key = [number, number, number?];
/** Passes through every key without stopping at it and without overshooting. */
function curve(t: number, k: Key[]): number {
  const n = k.length; if (t <= k[0][0]) return k[0][1]; if (t >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (t > k[i + 1][0]) i++;
  const d = (j: number) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]), m = (j: number) => { if (k[j][2] !== undefined) return k[j][2]!; if (j === 0 || j === n - 1) return 0; const a = d(j - 1), b = d(j); if (a * b <= 0) return 0; const h0 = k[j][0] - k[j - 1][0], h1 = k[j + 1][0] - k[j][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; return (w1 + w2) / (w1 / a + w2 / b); };
  const h = k[i + 1][0] - k[i][0], u = (t - k[i][0]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * k[i][1] + (u3 - 2 * u2 + u) * h * m(i) + (3 * u2 - 2 * u3) * k[i + 1][1] + (u3 - u2) * h * m(i + 1);
}
const curve3 = (t: number, k: [number, V3, V3?][]): V3 => [0, 1, 2].map(c => curve(t, k.map(q => [q[0], q[1][c], q[2]?.[c]] as Key))) as V3;

// --- turning --------------------------------------------------------------------------------------------------------------
const spin = (v: V3, a: V3, g: number): V3 => { const c = Math.cos(g), s = Math.sin(g), x = cross(a, v), k = dot(a, v) * (1 - c); return [v[0] * c + x[0] * s + a[0] * k, v[1] * c + x[1] * s + a[1] * k, v[2] * c + x[2] * s + a[2] * k]; };
/** which way the blade points and which way its face looks */ interface Blade { d: V3; f: V3 }
const blade = (d: V3, f: V3): Blade => { d = nrm(d); return { d, f: nrm(add(f, d, -dot(f, d))) }; };
/** the turn that takes one blade to another: axis times angle */
function turn(a: Blade, b: Blade): { x: V3; g: number } {
  const A = [a.d, a.f, cross(a.d, a.f)], B = [b.d, b.f, cross(b.d, b.f)], M = (i: number, j: number) => B[0][i] * A[0][j] + B[1][i] * A[1][j] + B[2][i] * A[2][j], g = Math.acos(cl((M(0, 0) + M(1, 1) + M(2, 2) - 1) / 2, -1, 1));
  if (g < 1e-4) return { x: [0, 0, 1], g: 0 }; let x: V3 = [M(2, 1) - M(1, 2), M(0, 2) - M(2, 0), M(1, 0) - M(0, 1)]; if (len(x) < 1e-4) { x = nrm(add(a.d, b.d)); if (len(add(a.d, b.d)) < 1e-3) x = a.f; } return { x: nrm(x), g };
}

// --- what the batter is doing ------------------------------------------------------------------------------------------------
export interface BatAnim {
  shot: Shot | null; tc: number;       // contact time
  bx: number; bz: number; yc: number;  // where the sweet spot goes (batter frame)
  go: number;                          // from here he knows which stroke he is playing
  tp: number;                          // when he expects the ball, before any stroke is chosen
  az: number; hit: boolean; short: boolean; lineX: number;
  duck?: boolean;
}
/** top of the handle to the sweet spot */ const SW = 0.67;
const UP0 = -0.2, UP1 = 0.08;
/** Everything that moves. pv = turn of the hips, tw = turn of the shoulders: 0 is side-on, 90 degrees faces the bowler. */
interface State { hx: number; hy: number; hip: number; lean: number; side: number; pv: number; tw: number; heel: number; tl: number; tr: number; ff: V3; bf: V3; top: V3; b: Blade; eL: V3; eR: V3 }
const NUM = ['hx', 'hy', 'hip', 'lean', 'side', 'pv', 'tw', 'heel', 'tl', 'tr'] as const, VEC = ['ff', 'bf', 'top', 'eL', 'eR'] as const;
/** a state between key states */
function between(t: number, k: [number, State][]): State {
  const o = {} as State; for (const n of NUM) o[n] = curve(t, k.map(q => [q[0], q[1][n]] as Key)); for (const n of VEC) o[n] = curve3(t, k.map(q => [q[0], q[1][n]])); o.b = blade(curve3(t, k.map(q => [q[0], q[1].b.d])), curve3(t, k.map(q => [q[0], q[1].b.f]))); return o;
}

/** Side-on, feet either side of the crease, knees soft, eyes level, hands by the front thigh, bat sloping down to the back toe. */
const stance = (h: number): State => ({ hx: -0.47, hy: 1.25, hip: 0.448, lean: 0.62, side: -0.05, pv: -0.02, tw: -0.04, heel: 0, tl: -0.32, tr: 0.06, ff: [-0.28, 1.49, 0], bf: [-0.3, 1.01, 0], top: [0.0, 1.37, h * 0.445], b: blade([0.05, -0.4, -0.8], [0, 0.9, -0.45]), eL: [0.5, 0.65, -0.45], eR: [0.1, -0.7, -0.6] });
/** Waiting for the ball: before he knows the stroke he has already read the length, so the feet have begun to move. */
function waiting(t: number, a: BatAnim, h: number): State {
  const S = stance(h), tp = a.tp, t0 = Math.min(UP0, tp - 0.62), t1 = Math.min(UP1, tp - 0.4), t2 = Math.max(t1 + 0.02, tp - 0.383), t3 = tp - 0.13;
  // the backlift: hands back beside the rear armpit, bat towards second slip with an open face, front shoulder turned in
  const lift: State = { ...S, hx: -0.43, hip: 0.456, lean: 0.5, pv: -0.06, tw: -0.24, top: [-0.04, 1.02, h * 0.56], b: blade([0.16, -0.62, 0.68], [0.75, -0.4, -0.5]), eL: [0.75, 0.55, -0.1], eR: [-0.25, -0.8, -0.45] };
  const fx = cl(a.lineX - 0.18, -0.42, 0.4);
  const set: State = a.short
    ? { ...lift, hx: -0.4, hy: 1.02, hip: 0.482, lean: 0.36, tw: -0.4, ff: [-0.29, 1.3, 0], bf: [L(-0.3, cl(a.lineX - 0.4, -0.4, 0.2), 0.6), 0.66, 0], top: [-0.08, 0.72, h * 0.64], b: blade([0.2, -0.45, 0.86], [0.75, -0.5, -0.4]) }
    : { ...lift, hx: L(-0.43, fx - 0.12, 0.55), hy: 1.4, hip: 0.445, lean: 0.52, side: -0.12, tw: -0.4, heel: 0.02, tl: -0.5, ff: [L(-0.28, fx, 0.7), 1.8, 0], top: [-0.08, 1.02, h * 0.6], b: blade([0.18, -0.55, 0.8], [0.75, -0.45, -0.45]) };
  // nothing played: inside the line with the bat out of the way, or down under it
  const x = Math.min(0.02, a.lineX - 0.42), none: State = a.duck ? { ...lift, hip: 0.27, lean: 0.95, side: 0.1, tw: 0.1, ff: [-0.28, 1.6, 0], bf: [-0.32, 0.85, 0], top: [-0.25, 1.25, 0.62], b: blade([-0.2, -0.5, -0.3], [0, 0.6, -0.8]) }
    : a.short ? { ...set, hx: x - 0.15, hy: 0.95, hip: 0.5, lean: 0.12, ff: [x - 0.05, 1.1, 0], bf: [x - 0.1, 0.62, 0], top: [x - 0.12, 0.95, h * 0.72], b: blade([-0.12, -0.3, 0.95], [0.6, 0.7, 0.3]) }
      : { ...set, hx: x - 0.12, hy: 1.5, hip: 0.44, lean: 0.3, side: -0.14, tw: -0.1, heel: 0.05, ff: [x, 1.86, 0], bf: [-0.3, 0.98, 0], top: [x - 0.12, 1.55, h * 0.7], b: blade([-0.1, -0.1, 0.99], [0.6, 0.75, 0.1]), eL: [0.4, 0.8, 0.2] };
  return between(t, [[t0, S], [t1, lift], [t2, lift], [t3, set], [tp - 0.09, set], [tp + 0.05, none], [tp + 0.5, none], [tp + 1.05, S]]);
}

/** How the face must point so that the ball leaves at `az`: it comes in at 28 m/s, the bat meets it at V. */
function faceFor(az: number, V: number): number {
  let best = 0, err = 1e9; const s = Math.sign(az) || 1, w = Math.abs(az); for (let g = 0; g <= 100; g++) { const n = [Math.sin(g * D), Math.cos(g * D)], out = V * 1.2 + 28 * 0.2 * Math.max(0, n[1]), along = 28 * 0.65 * n[0], q = Math.atan2(out * n[0] + along * n[1], out * n[1] - along * n[0]) / D, e = Math.abs(q - w); if (e < err) { err = e; best = g; } } return best * s;
}
/** Bring body and bat within arm's length of each other. share = how much of the gap the body closes; the hands do the rest. */
function reach(s: Spec, top: V3, d: V3, h: number, build: number, share: number): V3 {
  for (let n = 0; n < 7; n++) {
    const q = shoulders(s, h, build), m = ARM * h * 0.975; let ex: V3 = [0, 0, 0], most = 0; for (const [a0, d0] of [[q.l, 0.05], [q.r, 0.17]] as [V3, number][]) { const e = sub(add(top, d, d0), a0), E = len(e), gap = E - m; if (gap > most) { most = gap; ex = [e[0] / E * gap, e[1] / E * gap, e[2] / E * gap]; } } if (most < 0.002) break;
    s.x += ex[0] * share; s.y += ex[1] * share; s.hip += cl(ex[2] * share * 0.6, -0.04, 0.02); top = add(top, ex, -(1 - share));
  } return top;
}
const specOf = (k: State, h: number): Spec => ({ x: k.hx, y: k.hy, hip: k.hip * h, face: PI / 2, lean: k.lean, side: k.side, twist: k.tw, hipTwist: k.pv, fl: k.ff, fr: k.bf });
type Kind = 'drive' | 'loft' | 'punch' | 'block' | 'deflect' | 'flick' | 'cut' | 'pull' | 'sweep' | 'slog' | 'ramp';
export function kindOf(sh: Shot): Kind {
  if (sh.soft) return 'block'; if (sh.id === 'ramp') return 'ramp'; if (sh.id === 'loftM') return 'slog'; if (sh.foot === 'k') return 'sweep'; if (sh.face === 'h') return sh.az > 0 ? 'cut' : 'pull';
  if (sh.V < 9) return 'deflect'; if (sh.az < -45) return 'flick'; if (sh.foot === 'b') return sh.el > 10 ? 'loft' : 'punch'; return sh.el > 10 ? 'loft' : 'drive';
}
/** Contact, and where everything finishes. */
interface Plan { c: State; run: State; end: State; /** along which the sweet spot travels at contact */ v: V3; dt: number; roll: number }
function plan(sh: Shot, a: BatAnim, h: number, build: number): Plan {
  const C: V3 = [a.bx, a.yc, Math.max(0.16, a.bz)], k = kindOf(sh), off = sh.az > 0, sg = off ? 1 : -1, sq = Math.min(1, Math.abs(sh.az) / 90), loft = sh.el > 10, S = stance(h), upright = sh.face === 'v';
  const g = faceFor(sh.az, Math.max(3, sh.V)) * D, n: V3 = [Math.sin(g), Math.cos(g), 0], swing = (upright ? 0.75 : 0.9) * g, v = nrm([Math.sin(swing), Math.cos(swing), k === 'cut' && !loft ? -0.16 : k === 'ramp' ? 1.6 : loft ? 0.36 : upright ? 0.1 : -0.04]);
  // --- the bat at contact: handle ahead of the blade along the ground, behind it to go over the top
  let d: V3; if (upright) d = [(off ? 0.24 : -0.08) * sq + 0.02, loft ? 0.2 : k === 'block' ? -0.2 : -0.1, -1]; else { const q = (k === 'cut' ? (sh.id === 'cut' || sh.id === 'slash' ? 0.12 : 0.4) : sh.id === 'revSweep' ? 1 : 0.85) * g, m: V3 = [Math.cos(q), -Math.sin(q), 0]; d = sh.id === 'revSweep' ? [-m[0], -m[1] + 0.35, -0.3] : [m[0], m[1], k === 'sweep' ? -0.34 : sh.id === 'upper' ? 0.12 : k === 'cut' ? -0.16 : -0.2]; }
  if (k === 'slog') d = [0.62, 0.3, -0.72]; if (k === 'ramp') d = [0.12, 0.85, -0.2];
  const f: V3 = k === 'ramp' ? [0, -0.35, 0.95] : [n[0], n[1], loft ? 0.42 : k === 'cut' && sh.id !== 'upper' ? 0.1 : -0.12], b = blade(d, f), top = add(C, b.d, -SW);
  const base: State = { ...S, top, b, heel: 0.07 }; let c: State, e: State, dt = 0.3, roll = 0;
  const eDrive: V3 = [0.3, 0.8, 0.36], eTuck: V3 = [0.2, -0.3, -0.93];
  if (sh.foot === 'f' || sh.foot === 'd') {
    // weight on to the front foot, front knee over the toes, head over the ball, back heel up
    const adv = sh.foot === 'd' ? a.yc - 1.95 : 0, fx = cl(C[0] - (off ? 0.2 : 0.14), -0.42, 0.42), fy = a.yc - 0.07;
    c = { ...base, hx: L(-0.28, fx, 0.6) - 0.03, hy: L(1.0 + adv, fy, k === 'block' ? 0.62 : loft ? 0.62 : 0.68), hip: k === 'block' ? 0.425 : loft ? 0.445 : 0.428, lean: loft ? 0.24 : 0.31, side: loft ? -0.14 : -0.33, pv: 0.5, tw: 0.32, tl: off ? -0.55 - 0.35 * (1 - sq) : -1.05, tr: -0.12, ff: [fx, fy, 0], bf: [-0.28, 1.04 + adv, 0], eL: eDrive, eR: eTuck };
    if (k === 'block') Object.assign(c, { pv: 0.18, tw: 0.06, heel: 0.04, tr: 0.02 }); else if (k === 'drive') Object.assign(c, { pv: 0.5 - 0.25 * sq * sg, tw: 0.32 - 0.28 * sq * sg }); else if (k === 'flick') Object.assign(c, { pv: 0.62, tw: 0.55, eL: [0.1, 0.8, 0.45] }); else if (k === 'deflect') Object.assign(c, { pv: off ? 0.05 : 0.4, tw: off ? -0.1 : 0.32, heel: 0.04 });
    else if (k === 'loft') Object.assign(c, { pv: 0.85 - 0.3 * sq * (off ? 1 : -0.4), tw: 0.6 - 0.35 * sq * (off ? 1 : -0.4), heel: 0.09, tr: -0.35 }); else if (k === 'slog') Object.assign(c, { hx: C[0] - 0.5, pv: 1.05, tw: 0.92, heel: 0.1, tr: -0.5, lean: 0.36, side: -0.02, ff: [Math.max(-0.5, C[0] - 0.5), fy - 0.05, 0], eL: [-0.35, 0.7, 0.3] }); else if (k === 'ramp') Object.assign(c, { hx: C[0] - 0.42, hip: 0.37, lean: 0.62, side: -0.18, pv: 0.75, tw: 0.7, ff: [C[0] - 0.42, fy + 0.05, 0], eL: [-0.7, 0.4, -0.3], eR: [0.4, -0.5, -0.6] });
  } else if (sh.foot === 'k') {
    // front leg bent beside the line, back knee down, head over the front knee
    const rev = sh.id === 'revSweep'; c = { ...base, hx: C[0] - 0.44, hy: a.yc - 0.78, hip: 0.272, lean: 0.46, side: -0.2, pv: rev ? 0.35 : 0.8, tw: rev ? 0.0 : 0.72, tl: -0.95, tr: -0.35, ff: [cl(C[0] - 0.26, -0.6, 0.35), a.yc - 0.3, 0], bf: [cl(C[0] - 0.42, -0.62, 0.1), a.yc - 1.36, 0.0], heel: 0.07, eL: rev ? [0.3, 0.7, -0.2] : [-0.45, 0.75, 0.1], eR: rev ? [0.2, -0.7, -0.4] : [0.35, -0.6, -0.6] };
  } else if (k === 'cut') {
    // back and across: the back foot parallel to the crease beside the line, shoulders closed, arms at full stretch
    const bx = cl(top[0] - 0.36, -0.5, 0.2), hd: V3 = top; c = { ...base, hx: bx - 0.02, hy: L(0.72, hd[1] - 0.3, 0.4), hip: 0.468, lean: 0.38, side: 0, pv: 0.12, tw: sh.id === 'lateCut' ? 0 : 0.2, tl: -0.25, tr: 0.02, ff: [bx + 0.04, 1.16, 0.0], bf: [bx + 0.16, 0.54, 0], heel: 0, eL: [0.1, 0.75, 0.15], eR: [-0.15, -0.65, -0.6] };
  } else if (k === 'pull') {
    // back foot back, hips and chest square to the ball, arms out in front, weight on the back leg
    c = { ...base, hx: cl(C[0] - 0.7, -0.8, -0.12), hy: 0.56, hip: 0.485, lean: 0.2, side: -0.1, pv: 1.12, tw: 1.0, tl: -1.35, tr: -0.75, ff: [cl(C[0] - 0.95, -0.95, -0.4), 0.98, 0.0], bf: [cl(C[0] - 0.55, -0.55, 0.05), 0.42, 0], heel: 0.03, eL: [-0.6, 0.6, 0.25], eR: [0.55, -0.35, -0.6] };
  } else {
    // back foot, straight bat: tall on the toes, front elbow high, bat close to the body
    const bx = cl(C[0] - 0.3, -0.42, 0.35); c = { ...base, hx: bx - 0.1, hy: 0.74, hip: 0.498, lean: 0.27, side: -0.07, pv: 0.18, tw: 0.12, tl: off ? -0.45 : -0.9, tr: 0.02, ff: [bx - 0.02, 0.94, 0.03], bf: [bx, 0.44, 0], heel: k === 'block' ? 0.02 : 0.045, eL: [0.35, 0.8, 0.4], eR: eTuck };
    if (k === 'block') Object.assign(c, { pv: 0.06, tw: 0 }); else if (off) Object.assign(c, { pv: 0.2 - 0.15 * sq, tw: 0.14 - 0.2 * sq }); else Object.assign(c, { pv: 0.35 + 0.3 * sq, tw: 0.3 + 0.35 * sq, ff: [bx - 0.12, 0.92, 0.02] }); if (k === 'loft') Object.assign(c, { pv: 0.5, tw: 0.4, lean: 0.18, side: 0.02 });
  }
  { const q = specOf(c, h); reach(q, c.top, c.b.d, h, build, 1); c.hx = q.x; c.hy = q.y; c.hip = q.hip / h; }
  // --- just after contact the arms run out along the line of the stroke
  const far = Math.min(1, sh.V / 21), out: V3 = [v[0], v[1], 0], run: State = { ...c, pv: c.pv + 0.1 * far, tw: c.tw + 0.26 * far, top: add(add(c.top, nrm(out), 0.24 * far), [0, 0, upright ? 0.17 : k === 'cut' ? 0.03 : 0.07], far), b: c.b };
  // --- and the bat goes on over the front shoulder
  const fin = (p: Partial<State>): State => ({ ...run, ...p });
  if (k === 'block') { e = { ...c }; dt = 0.3; } else if (k === 'deflect') { dt = 0.22; roll = off ? 0.3 : -0.7; e = fin({ tw: c.tw + (off ? 0.12 : 0.25), top: add(c.top, [v[0] * 0.1, 0.06, 0.08]), b: blade(off ? [0.55, -0.1, -0.75] : [-0.5, 0.35, -0.7], add(c.b.f, [0, 0, 0.2])) }); }
  else if (k === 'drive' || k === 'loft') { const cv = sq * sg; e = fin({ hy: c.hy + 0.05, hip: c.hip + 0.016, lean: c.lean - 0.12, side: loft ? 0.06 : -0.14, pv: c.pv + (loft ? 0.5 : 0.35), tw: c.tw + (loft ? 1.0 : 0.72), heel: 0.12, tr: c.tr - 0.35, top: [c.hx + 0.16 + 0.16 * cv, c.hy + 0.4, h * 0.86], b: blade([-0.42 + 0.3 * cv, loft ? -0.72 : -0.5, loft ? 0.3 : 0.62], [0.5, 0.2, 0.9]), eL: [-0.1, 0.8, 0.55], eR: [0.65, 0.35, -0.4] }); dt = loft ? 0.27 : 0.3; }
  else if (k === 'punch') { e = fin({ pv: c.pv + 0.15, tw: c.tw + 0.32, top: add(c.top, [0.1 * sg * sq, 0.3, 0.3]), b: blade([(off ? 0.35 : -0.35) * sq, 0.62, 0.62], [0, -0.7, 0.7]), eL: [0.1, 0.65, 0.65], eR: [0.35, -0.2, -0.8] }); dt = 0.22; }
  else if (k === 'flick') { roll = -0.6; e = fin({ hip: c.hip + 0.012, pv: c.pv + 0.35, tw: c.tw + 0.6, heel: 0.1, top: [c.hx - 0.02, c.hy + 0.42, h * (loft ? 0.8 : 0.68)], b: blade([-0.78, loft ? 0.05 : 0.28, 0.55], [-0.4, -0.5, 0.7]), eL: [-0.5, 0.65, 0.2], eR: [0.55, 0.45, -0.45] }); dt = 0.26; }
  else if (k === 'cut') { e = fin({ hip: c.hip + 0.012, lean: 0.3, pv: c.pv + 0.2, tw: c.tw + 0.75, top: [c.hx + 0.3, c.hy + 0.5, h * (loft ? 0.86 : 0.74)], b: blade(sh.V < 13 ? [0.75, 0.35, 0.3] : [-0.25, 0.72, 0.62], [0.3, -0.5, 0.7]), eL: [0.1, 0.85, 0.2], eR: [0.55, 0.0, -0.65] }); if (sh.V < 13) { e.tw = c.tw + 0.2; e.top = add(c.top, [0.12, 0.05, 0.12]); } dt = 0.27; }
  else if (k === 'pull') { roll = loft ? 0 : -0.6; e = fin({ hip: c.hip + 0.012, lean: 0.12, side: 0.04, pv: c.pv + 0.4, tw: c.tw + 0.85, tr: c.tr - 0.35, heel: 0.07, top: [c.hx - 0.08, c.hy + 0.34, h * (loft ? 0.87 : 0.77)], b: blade([-0.62, -0.62, loft ? 0.5 : 0.28], [0.3, -0.6, 0.6]), eL: [-0.55, 0.55, 0.35], eR: [0.35, 0.85, -0.1] }); dt = 0.28; }
  else if (k === 'sweep') { const rev = sh.id === 'revSweep'; e = rev ? fin({ tw: -0.45, top: [c.hx + 0.48, c.hy + 0.28, h * 0.5], b: blade([0.55, -0.6, 0.45], [0, 0.4, 0.8]), eL: [0.6, 0.5, 0.2], eR: [0.4, -0.6, -0.4] }) : fin({ pv: c.pv + 0.25, tw: c.tw + 0.72, side: -0.1, top: [c.hx - 0.02, c.hy + 0.42, h * (loft ? 0.66 : 0.53)], b: blade([-0.75, -0.42, loft ? 0.55 : 0.32], [0.2, -0.5, 0.7]), eL: [-0.6, 0.6, 0.2], eR: [0.45, 0.75, -0.2] }); dt = 0.27; }
  else if (k === 'slog') { e = fin({ hip: 0.47, lean: 0.18, side: 0.1, pv: 1.5, tw: 1.85, heel: 0.13, tr: -1.0, top: [c.hx - 0.1, c.hy + 0.34, h * 0.88], b: blade([-0.55, -0.74, 0.3], [0.3, 0, 0.9]), eL: [-0.6, 0.6, 0.4], eR: [0.35, 0.85, 0.05] }); dt = 0.27; }
  else { e = fin({ tw: c.tw + 0.15, top: add(c.top, [0.02, -0.12, 0.25]), b: blade([0.05, 0.3, 0.95], [0, -0.95, 0.3]) }); dt = 0.24; }
  return { c, run, end: e, v, dt, roll };
}

/** The batter at time t (seconds from release). */
export function batterPose(p: Player, t: number, a: BatAnim, ballPos: V3 | null, idle?: number): Spec {
  const h = p.look.height, sh = a.shot, tc = a.tc; let k: State, look: V3 = ballPos ?? [0.4, 19, 1.8];
  if (!sh || t < a.go) k = waiting(t, a, h);
  else {
    const P = plan(sh, a, h, p.look.build), { c, run, end } = P, soft = kindOf(sh) === 'block', go = a.go, W = waiting(go, a, h), hold = tc + (soft ? 0.5 : 0.8), rest = hold + 0.5, S = stance(h), T = tc - go;
    const f1 = tc + P.dt * 0.24, f2 = tc + P.dt, plant = Math.max(go + T * 0.6, tc - 0.07);
    // --- body: feet, then hips, then shoulders
    const N = (n: typeof NUM[number], mid?: Key[]): number => curve(t, [[go, W[n]], ...(mid ?? []), [tc, c[n]], [f1, run[n]], [f2, end[n]], [hold, end[n]], [rest, S[n]]]);
    k = { ...c, hx: N('hx'), hy: N('hy'), hip: N('hip'), lean: N('lean'), side: N('side'), heel: N('heel'), tl: N('tl'), tr: N('tr') };
    k.pv = N('pv', [[go + T * 0.62, L(W.pv, c.pv, 0.72)]]); k.tw = N('tw', soft ? undefined : [[go + T * 0.3, W.tw - 0.05], [go + T * 0.7, L(W.tw, c.tw, 0.42)]]);
    const step = (from: V3, to: V3, last: V3, s0: number, s1: number): V3 => { const q = curve3(t, [[s0, from], [s1, to], [hold, last], [rest, last === c.ff || last === end.ff ? S.ff : S.bf]]), far = Math.hypot(to[0] - from[0], to[1] - from[1]), u = cl((t - s0) / (s1 - s0)); return [q[0], q[1], q[2] + Math.sin(u * PI) * Math.min(0.07, far * 0.2)]; };
    const dance = sh.foot === 'd' && T > 0.3; // two steps down the pitch: the back foot crosses behind the front
    k.ff = dance && t < go + T * 0.45 ? step(W.ff, [L(W.ff[0], c.ff[0], 0.5), L(W.ff[1], c.ff[1], 0.35), 0], c.ff, go, go + T * 0.35) : dance ? step([L(W.ff[0], c.ff[0], 0.5), L(W.ff[1], c.ff[1], 0.35), 0], c.ff, end.ff, go + T * 0.45, plant) : step(W.ff, c.ff, end.ff, go, sh.foot === 'b' ? tc - 0.015 : plant);
    k.bf = dance ? step(W.bf, c.bf, end.bf, go + T * 0.25, go + T * 0.7) : step(W.bf, c.bf, end.bf, go, sh.foot === 'b' ? Math.max(go + T * 0.5, tc - 0.09) : plant);
    k.eL = curve3(t, [[go, W.eL], [go + T * 0.55, lv(W.eL, c.eL, 0.75)], [tc, c.eL], [f2, end.eL], [hold, end.eL], [rest, S.eL]]); k.eR = curve3(t, [[go, W.eR], [go + T * 0.6, lv(W.eR, c.eR, 0.8)], [tc, c.eR], [f2, end.eR], [hold, end.eR], [rest, S.eR]]);
    // --- bat: a turn about the hands on the plane of the stroke, plus what is left over from the backlift, fading out
    const V = soft ? 1.2 : sh.V, axis = nrm(cross(c.b.d, P.v)), ang = (d: V3) => Math.atan2(dot(d, cross(axis, c.b.d)), dot(d, c.b.d)), back = (d: V3) => { const g = ang(d); return g > 0.35 ? g - 2 * PI : g; };
    // long enough for the bat to go on gaining speed until it meets the ball
    const far = Math.abs(back(waiting(Math.max(go, a.tp - 0.13), a, h).b.d)), st = Math.max(go, tc - cl((1.7 * far * SW) / (0.74 * V), 0.15, 0.29)), TT = tc - st, B0 = go >= st ? W.b : waiting(Math.min(st, a.tp - 0.09), a, h).b, from: V3 = go >= st ? W.top : [W.top[0] + curve(st, [[go, 0], [tc, c.hx - W.hx]]), W.top[1] + curve(st, [[go, 0], [tc, c.hy - W.hy]]), W.top[2]], spun = cross(axis, c.b.d), hv = [0, 1, 2].map(i => { const v = P.v[i] * V * 0.28, d = c.top[i] - from[i]; return v * d > 0 ? Math.sign(v) * Math.min(Math.abs(v), (2.8 * Math.abs(d)) / TT) : cl(v, -0.6, 0.6); }) as V3, hs = dot(hv, spun), w = (Math.sqrt(Math.max(0, hs * hs + V * V - dot(hv, hv))) - hs) / SW, plane = (g: number): Blade => ({ d: spin(c.b.d, axis, g), f: spin(c.b.f, axis, g) });
    let g0 = back(B0.d); g0 = Math.min(g0, -w * TT / 2.6); if (g0 < -4.4) g0 = -4.4;
    if (t <= tc) { const g = curve(t, [[st, g0, 0], [tc, 0, w]]), R = turn(plane(g0), B0), m = 1 - ss(st, tc - TT * 0.12, t), q = plane(g); k.b = { d: spin(q.d, R.x, R.g * m), f: spin(q.f, R.x, R.g * m) }; }
    else {
      let g1 = ang(end.b.d); if (soft) g1 = 0; else if (g1 < 0.25) g1 += 2 * PI; if (g1 > 5.4) g1 = 5.4; const w1 = Math.min(w * 0.84, (g1 / P.dt) * 2.7), E = soft ? c.b : blade(end.b.d, spin(plane(g1).f, end.b.d, 0)), g = curve(Math.min(t, f2), [[tc, 0, soft ? 0 : w1], [f2, g1, 0]]), pl = plane(g1);
      // finish with the least extra turn that brings the blade to where it stops, then the roll of the wrists
      const xa = cross(pl.d, E.d), R = { x: len(xa) > 1e-4 ? nrm(xa) : axis, g: Math.acos(cl(dot(pl.d, E.d), -1, 1)) }, m = ss(tc + 0.015, f2, t), q = plane(g); let b: Blade = { d: spin(q.d, R.x, R.g * m), f: spin(q.f, R.x, R.g * m) }; b = { d: b.d, f: spin(b.f, b.d, P.roll * ss(tc, tc + 0.1, t)) };
      if (t > hold) { const u = ss(hold, rest, t); b = blade(lv(b.d, S.b.d, u), lv(b.f, S.b.f, u)); } k.b = b;
    }
    // hands: they go down and through; at contact they and the turn of the bat together give the speed and line of the stroke
    if (t < st) { k.top = [W.top[0] + k.hx - W.hx, W.top[1] + k.hy - W.hy, W.top[2]]; k.b = waiting(Math.min(t, a.tp - 0.09), a, h).b; }
    else k.top = curve3(t, [[st, from, [0, 0, 0]], [tc, c.top, hv], [f1, run.top], [f2, end.top], [hold, end.top], [rest, S.top]]);
    // eyes on the ball until it is hit, still for a moment, then after it
    if (t > tc - 0.02) { const C: V3 = [a.bx, a.yc, a.bz], away: V3 = [Math.sin(sh.az * D) * 30, 1 + Math.cos(sh.az * D) * 30, sh.el > 10 ? 9 : 0.6]; look = lv(C, a.hit ? away : [C[0], -8, 0.8], ss(tc + 0.09, tc + 0.42, t) * 0.96 + 0.0); if (p.bat === -1) look = [-look[0], look[1], look[2]]; }
  }
  if (t < Math.min(UP0, a.tp - 0.62)) { const q = idle ?? t, t0 = Math.min(UP0, a.tp - 0.62), tap = Math.max(0, Math.sin(q * 5.5)) ** 2 * (Math.sin(q * 0.9) > -0.3 ? 0.07 : 0) * cl((t0 - t) * 4); k = { ...k, top: add(k.top, [0, 0, tap]), hip: k.hip + 0.003 * Math.sin(q * 1.8) }; } // tapping the crease
  const s: Spec = { ...specOf(k, h), fr: [k.bf[0], k.bf[1], k.bf[2] + k.heel], toeL: k.tl, toeR: k.tr, elbowL: k.eL, elbowR: k.eR, look: p.bat === 1 ? look : [-look[0], look[1], look[2]] };
  if (sh?.foot === 'k' && t > a.go) { const u = ss(a.go, tc - 0.06, t) * (1 - ss(tc + 0.75, tc + 1.15, t)); if (u > 0) s.kneeR = lv([0.9, 0.15, 0], [0.15, 0.55, -0.85], u); } // the back knee goes down
  const top = reach(s, k.top, k.b.d, h, p.look.build, sh && t >= a.go ? L(0.7, 0.2, ss(a.go, a.go + 0.08, t)) : 0.7);
  s.bat = { top, dir: k.b.d, face: k.b.f }; s.hl = add(top, k.b.d, 0.05); s.hr = add(top, k.b.d, 0.17);
  return p.bat === 1 ? s : mirror(s, 0);
}
