import { clamp, DEG, dexp, lerp, smooth, TAU } from '../core/dmath';
import { Rng } from '../core/rng';
import type { Air, BallState, BowlStyle, DeliveryPlan, Hand, PitchState, Player, VariationId } from '../core/types';
import { BALL_R, DT } from './env';
import { Ball, bounce, stepAir, swingAtSpeed, CD_BOWLED } from './flight';

export const isSpin = (s: BowlStyle | null) => s === 'off' || s === 'leg' || s === 'slo' || s === 'slw';
export const isPace = (s: BowlStyle | null) => s === 'fast' || s === 'fastmed' || s === 'med';
/** Direction a finger/wrist spinner's stock ball turns, in world x (+ = away from a right-hander). */
export const turnDir = (s: BowlStyle) => (s === 'leg' || s === 'slo' ? 1 : -1);

interface VarDef {
  name: string; dk: number;            // speed change, km/h
  top: number; side: number; vert: number; // spin-axis shares; side is multiplied by turnDir for spinners
  revs: number;                        // multiple of the bowler's revs
  cs: number;                          // swing demand -1..1 in world x (pace); arm ball uses it too
  seam: number;                        // how upright the seam lands 0..1
  min: number;                         // skill needed
}
export const VARS: Record<VariationId, VarDef> = {
  stock:    { name: 'SEAM UP',   dk: 0,   top: -1,   side: 0,    vert: 0,   revs: 1,    cs: 0,  seam: 1,    min: 0 },
  out:      { name: 'OUTSWING',  dk: -2,  top: -1,   side: 0,    vert: 0,   revs: 1,    cs: 1,  seam: 0.55, min: 0 },
  in:       { name: 'INSWING',   dk: -2,  top: -1,   side: 0,    vert: 0,   revs: 1,    cs: -1, seam: 0.55, min: 0 },
  offcut:   { name: 'OFF-CUTTER', dk: -9, top: -0.2, side: -0.95, vert: 0.2, revs: 1.25, cs: 0, seam: 0.5,  min: 45 },
  legcut:   { name: 'LEG-CUTTER', dk: -9, top: -0.2, side: 0.95, vert: -0.2, revs: 1.25, cs: 0, seam: 0.5,  min: 60 },
  slower:   { name: 'SLOWER',    dk: -26, top: 0.55, side: -0.75, vert: 0.2, revs: 1.5,  cs: 0, seam: 0.3,  min: 35 },
  effort:   { name: 'EFFORT',    dk: 5,   top: -1,   side: 0,    vert: 0,   revs: 1.15, cs: 0,  seam: 1,    min: 0 },
  offbreak: { name: 'OFF-BREAK', dk: 0,   top: 0.46, side: 0.8,  vert: 0.38, revs: 1,   cs: 0,  seam: 0, min: 0 },
  legbreak: { name: 'LEG-BREAK', dk: 0,   top: 0.42, side: 0.84, vert: 0.34, revs: 1,   cs: 0,  seam: 0, min: 0 },
  flight:   { name: 'FLIGHTED',  dk: -8,  top: 0.62, side: 0.72, vert: 0.3, revs: 1.08, cs: 0,  seam: 0, min: 30 },
  quick:    { name: 'QUICKER',   dk: 10,  top: 0.3,  side: 0.75, vert: 0.5, revs: 0.9,  cs: 0,  seam: 0, min: 30 },
  top:      { name: 'TOP-SPIN',  dk: -1,  top: 0.97, side: 0.14, vert: 0.1, revs: 1,    cs: 0,  seam: 0, min: 45 },
  arm:      { name: 'ARM BALL',  dk: 5,   top: -0.9, side: 0,    vert: 0.1, revs: 0.45, cs: 1,  seam: 0.5, min: 40 },
  googly:   { name: 'GOOGLY',    dk: -2,  top: 0.62, side: -0.74, vert: -0.2, revs: 0.9, cs: 0, seam: 0, min: 50 },
  wrongun:  { name: "WRONG'UN",  dk: -2,  top: 0.62, side: -0.74, vert: -0.2, revs: 0.9, cs: 0, seam: 0, min: 50 },
  slider:   { name: 'SLIDER',    dk: 5,   top: -0.45, side: 0.22, vert: 0.85, revs: 0.85, cs: 0, seam: 0, min: 60 },
};
const REP: Record<BowlStyle, VariationId[]> = {
  fast: ['stock', 'out', 'in', 'effort', 'slower', 'offcut'],
  fastmed: ['stock', 'out', 'in', 'offcut', 'legcut', 'slower'],
  med: ['stock', 'out', 'in', 'offcut', 'legcut', 'slower'],
  off: ['offbreak', 'flight', 'quick', 'arm', 'top'],
  leg: ['legbreak', 'flight', 'googly', 'top', 'slider'],
  slo: ['legbreak', 'flight', 'quick', 'arm'],
  slw: ['offbreak', 'flight', 'wrongun', 'top'],
};
export const repertoire = (p: Player): VariationId[] => (p.bowl ? REP[p.bowl].filter(v => p.r.skill >= VARS[v].min) : ['stock']);
/** Name as this batter sees it: a ball swinging away from a right-hander swings in to a left-hander. */
export function variationName(v: VariationId, style: BowlStyle | null, bat: Hand): string {
  if (style === 'slo' && v === 'legbreak') return 'STOCK SPIN';
  if (style === 'slw' && v === 'offbreak') return 'STOCK SPIN';
  if (bat === -1 && v === 'out') return VARS.in.name;
  if (bat === -1 && v === 'in') return VARS.out.name;
  return VARS[v].name;
}

export function releasePoint(p: Player, over: boolean) {
  const spin = isSpin(p.bowl);
  const side = p.arm * (over ? 1 : -1);
  const off = spin ? (over ? 0.45 : 0.85) : (over ? 0.55 : 1.1);
  return { x: side * off, y: spin ? 18.5 : 18.62, z: p.look.height * (spin ? 1.13 : 1.155) };
}
export const revsRpm = (p: Player) => {
  const m = p.r.move / 100;
  switch (p.bowl) {
    case 'off': return 1350 + 800 * m;
    case 'leg': return 1500 + 850 * m;
    case 'slo': return 1400 + 800 * m;
    case 'slw': return 1500 + 800 * m;
    default: return 900 + 500 * m; // back-spin on a seamer
  }
};

export interface Bounce { t: number; i: number; x: number; y: number; vIn: number; vOut: number; turn: number; dev: number }
export interface Path {
  n: number; x: Float64Array; y: Float64Array; z: Float64Array; vx: Float64Array; vy: Float64Array; vz: Float64Array;
  w: [number, number, number][]; bounces: Bounce[];
  release: Ball; kmh: number; swing: number; cs: number; noball: boolean; spinDir: number; aimX: number; aimY: number;
}

/** Find launch angles so the ball, with every aerodynamic force acting, pitches on (tx, ty). Newton shooting. */
export function solveLaunch(b0: Ball, speed: number, tx: number, ty: number, air: Air): Ball {
  let az = (tx - b0.x) / (b0.y - ty), el = 0;
  { // first guess without air
    const d = b0.y - ty, t = d / (speed * 0.94);
    el = (-(b0.z - BALL_R) + 4.905 * t * t) / d;
  }
  const land = (a: number, e: number, o: number[]) => {
    const b: Ball = { ...b0 };
    const ch = 1 / Math.sqrt(1 + a * a + e * e);
    b.vy = -speed * ch; b.vx = speed * a * ch; b.vz = speed * e * ch;
    for (let i = 0; i < 480; i++) {
      const px = b.x, py = b.y, pz = b.z;
      stepAir(b, air);
      if (b.z <= BALL_R) { const f = (pz - BALL_R) / (pz - b.z); o[0] = px + (b.x - px) * f; o[1] = py + (b.y - py) * f; return; }
      if (b.y < -1) break;
    }
    // passed the stumps on the full: extrapolate where it would land
    o[0] = b.x; o[1] = b.y - (b.z - BALL_R) * 2.2;
  };
  const p = [0, 0], q = [0, 0];
  for (let k = 0; k < 7; k++) {
    land(az, el, p);
    const ex = p[0] - tx, ey = p[1] - ty;
    if (Math.abs(ex) < 0.002 && Math.abs(ey) < 0.01) break;
    land(az, el + 0.002, q);
    const de = (q[1] - p[1]) / 0.002;
    el = clamp(el - clamp(ey / (de || -100), -0.06, 0.06), -0.35, 0.5);
    az -= ex / (b0.y - ty);
  }
  const ch = 1 / Math.sqrt(1 + az * az + el * el);
  return { ...b0, vy: -speed * ch, vx: speed * az * ch, vz: speed * el * ch };
}

export interface BowlCtx { bowler: Player; plan: DeliveryPlan; air: Air; pitch: PitchState; ball: BallState; fatigue: number; rng: Rng }

/** Run one delivery from the hand to well past the stumps. Everything random is drawn here, once. */
export function bowlDelivery(c: BowlCtx): Path {
  const { bowler: p, plan, air, pitch, ball, rng } = c;
  const v = VARS[plan.variation], spin = isSpin(p.bowl), m = clamp(plan.meter, -1, 1), am = Math.abs(m);
  const rp = releasePoint(p, plan.over);
  const acc = p.r.acc / 100, mv = p.r.move / 100;

  // --- execution error -------------------------------------------------------------------------
  const err = (1 + 1.5 * am * am) * (1 + 0.35 * c.fatigue);
  const sdLen = (spin ? lerp(0.62, 0.3, acc) : lerp(0.95, 0.42, acc)) * err;
  const sdLine = (spin ? lerp(0.16, 0.075, acc) : lerp(0.17, 0.08, acc)) * err;
  let tx = plan.x + rng.gauss(0, sdLine), ty = plan.y + rng.gauss(0, sdLen);
  if (rng.chance((ball.white ? 0.05 : 0.012) * (1.5 - acc) * err)) tx += rng.range(0.42, 0.95) * (rng.chance(0.62) ? -1 : 1) * Math.sign(plan.x || 1); // the odd one gets away from every bowler
  if (m < -0.55) { const k = (-m - 0.55) / 0.45; tx += p.arm * k * rng.range(0.2, 1.0) * (rng.chance(0.65) ? 1 : -1); ty -= k * rng.range(0, 2.5); } // let go too early: full and wide
  if (m > 0.55) ty += ((m - 0.55) / 0.45) * rng.range(0.5, 2.8); // held on too long: dragged down
  const noball = m > 0.88 || rng.chance(spin ? 0.0006 : 0.0035);
  ty = clamp(ty, -3.5, 15);
  let kmh = p.r.kmh + v.dk * (spin ? 0.8 : 1) + rng.gauss(0, spin ? 1.6 : 1.9) - 5 * am - c.fatigue * (spin ? 2 : 7);
  kmh = Math.max(45, kmh);
  const speed = kmh / 3.6;

  // --- swing and spin ---------------------------------------------------------------------------
  let csAim = 0, cs = 0;
  const old = ball.white ? smooth(3, 22, ball.overs) : smooth(8, 62, ball.overs);
  if (v.cs !== 0 || (!spin && v.top < 0)) {
    const reCrit = lerp(1.97e5, 1.82e5, old);
    let amp = 0.36 * (0.6 + 0.5 * mv) * (1 - (ball.white ? 0.65 : 0.32) * old) * swingAtSpeed(speed * 0.95, air, reCrit) * air.swing;
    if (!ball.white && ball.overs > 38 && speed > 36.5) amp = Math.max(amp, 0.27 * mv * smooth(36.5, 40, speed) * clamp(0.4 + pitch.wear + (pitch.mu - 0.3) * 3, 0.4, 1)); // reverse swing: old, scuffed ball, high pace
    if (spin) amp *= 0.5;
    csAim = v.cs * amp * 0.72 * (spin ? -turnDir(p.bowl!) : 1);
    cs = v.cs !== 0 ? csAim / 0.72 * clamp(rng.gauss(0.72, 0.3), 0, 1.15) : amp * rng.gauss(0, 0.26);
  }
  const rev = revsRpm(p) * v.revs * clamp(rng.gauss(1, 0.06), 0.8, 1.2) * (1 - 0.12 * am) * (TAU / 60);
  const d = spin ? turnDir(p.bowl!) : 1;
  const wob = rng.gauss(0, spin ? 0.09 : 0.03);
  const b0: Ball = {
    x: rp.x, y: rp.y, z: rp.z, vx: 0, vy: 0, vz: 0,
    wx: rev * v.top,
    wy: rev * (spin ? v.side * d : v.side) + rev * wob,
    wz: rev * (spin ? -v.vert * d : v.vert),
    cs: csAim,
  };
  const b = solveLaunch(b0, speed, tx, ty, air);
  b.cs = cs;

  // --- pitch response for this ball -------------------------------------------------------------
  const seamAge = 1 - 0.3 * smooth(5, 60, ball.overs) * 1;
  const dev = v.seam * pitch.seam * DEG * seamAge * (0.62 + 0.55 * mv) * rng.gauss() * (spin ? 0.6 : 1);
  let eMul = 1 + rng.gauss(0, pitch.vary);
  let grip = spin ? (rng.chance(0.045) ? 0.68 : clamp(rng.gauss(1.015, 0.075), 0.75, 1.3)) : clamp(rng.gauss(1, 0.07), 0.8, 1.2);
  const roughN = rng.gauss(), roughG = rng.next();

  const N = 420;
  const P: Path = {
    n: 0, x: new Float64Array(N), y: new Float64Array(N), z: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N), vz: new Float64Array(N),
    w: [], bounces: [], release: { ...b }, kmh, swing: 0, cs, noball, spinDir: d * Math.sign(b0.wy * d || 0), aimX: tx, aimY: ty,
  };
  const x0 = b.x, y0 = b.y, dx0 = b.vx / b.vy;
  for (let i = 0; i < N; i++) {
    P.x[i] = b.x; P.y[i] = b.y; P.z[i] = b.z; P.vx[i] = b.vx; P.vy[i] = b.vy; P.vz[i] = b.vz; P.w.push([b.wx, b.wy, b.wz]);
    P.n = i + 1;
    if (b.y < -26 || (b.y < 0 && -b.vy < 2)) break;
    const px = b.x, py = b.y, pz = b.z;
    stepAir(b, air, CD_BOWLED);
    if (b.z < BALL_R && b.vz < 0) {
      const f = clamp((pz - BALL_R) / (pz - b.z), 0, 1);
      b.x = px + (b.x - px) * f; b.y = py + (b.y - py) * f; b.z = BALL_R;
      const first = P.bounces.length === 0;
      const vIn = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      const az0 = b.vx / -b.vy;
      let mu = pitch.mu * grip, em = eMul, sd = first ? dev : 0;
      if (first && spin && pitch.rough > 0.05 && b.x < -0.28 && b.x > -0.95 && b.y > 1.3 && b.y < 4.8) { // the footmarks
        mu *= 1 + 0.4 * pitch.rough * roughG; em *= 1 + 0.1 * pitch.rough * roughN;
      }
      if (first) P.swing = (b.x - (x0 + dx0 * (b.y - y0)));
      if (!first) { em = 0.85; }
      bounce(b, pitch.e * clamp(em, 0.45, 1.4), clamp(mu, 0.1, 0.95), sd);
      const vOut = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      P.bounces.push({ t: (i + f) * DT, i: i + 1, x: b.x, y: b.y, vIn, vOut, turn: (b.vx / -b.vy - az0) / DEG, dev: sd / DEG });
      const rem = DT * (1 - f);
      b.x += b.vx * rem; b.y += b.vy * rem; b.z += Math.max(0, b.vz * rem);
      eMul = 1; grip = 1;
    }
  }
  return P;
}

/** Ball state where the path crosses the plane y = Y. */
export interface Cross { t: number; x: number; z: number; vx: number; vy: number; vz: number; w: [number, number, number]; i: number }
export function crossY(P: Path, Y: number): Cross | null {
  for (let i = 1; i < P.n; i++) {
    if (P.y[i] <= Y && P.y[i - 1] > Y) {
      const f = (P.y[i - 1] - Y) / (P.y[i - 1] - P.y[i]);
      const L = (a: Float64Array) => a[i - 1] + (a[i] - a[i - 1]) * f;
      return { t: (i - 1 + f) * DT, x: L(P.x), z: L(P.z), vx: L(P.vx), vy: L(P.vy), vz: L(P.vz), w: P.w[i - 1], i };
    }
  }
  return null;
}

// --- the bowler's body, t seconds from release (negative = run-up). Shared by the simulation and the animation. ---
export const runSpeed = (p: Player) => (p.bowl === 'fast' ? 6.2 : p.bowl === 'fastmed' ? 5.7 : p.bowl === 'med' ? 4.9 : p.bowl === 'leg' || p.bowl === 'slw' ? 2.7 : 2.5);
export interface Phases { jump: number; bfc: number; ffc: number; run: number; stride: number; ramp: number }
/** Key moments of the action: take-off, back-foot contact, front-foot contact. Elite quicks: about 0.2 s and 0.1 s before release. */
export const phases = (p: Player): Phases => (isSpin(p.bowl) ? { jump: -0.62, bfc: -0.34, ffc: -0.13, run: 1.9, stride: 1.05, ramp: 0.6 } : { jump: -0.6, bfc: -0.3, ffc: -0.1, run: 2.9, stride: 1.55, ramp: 0.9 });
/** Distance of the pelvis beyond its position at release, along the run (negative before release). */
export function bowlerTravel(p: Player, t: number): number {
  const v = runSpeed(p), q = phases(p);
  if (t >= 0) { const v1 = v * (isSpin(p.bowl) ? 0.6 : 0.8), T = isSpin(p.bowl) ? 0.6 : 1.15; return v1 * T * (1 - dexp(-t / T)); }
  let d = 0; const seg = (a: number, b: number, va: number, vb: number) => { if (t >= b) return; const s = Math.max(t, a), k = (s - a) / (b - a), vs = va + (vb - va) * k; d -= ((vs + vb) / 2) * (b - s); };
  seg(q.ffc, 0, v * 0.92, v * 0.72); seg(q.bfc, q.ffc, v, v * 0.92);
  if (t < q.bfc) { const s0 = q.bfc - q.run, tt = Math.max(t, s0), e = s0 + q.ramp; d -= v * (q.bfc - Math.max(tt, e)); if (tt < e) { const k = (tt - s0) / q.ramp; d -= (v * (1 + k)) / 2 * (e - tt); } }
  return d;
}
export const BODY_Y = 19.12; // pelvis at release
export function bowlerAt(p: Player, relX: number, t: number): { x: number; y: number } {
  const d = bowlerTravel(p, t); return { x: relX + p.arm * (0.24 + (t > 0 ? 0.24 * d : 0)), y: BODY_Y - d };
}
