import { clamp, DEG, dasin, datan2, dcos, dhypot, dsin, lerp, smooth } from '../core/dmath';
import { Rng } from '../core/rng';
import type { BallOutcome, PitchState, Player } from '../core/types';
import { BALL_R, STUMP_H, STUMP_HW } from './env';
import { Ball, bounce } from './flight';
import { crossY, Path, isSpin } from './bowling';
import type { Shot } from './shots';

export const BAT_HW = 0.054;     // half of the 108 mm legal maximum
export const SWEET_TOE = 0.175;  // sweet spot sits 17.5 cm from the toe (Peploe et al.)
export const BLADE = 0.56;

/** What the batter believes will happen, before the ball has done anything unexpected. */
export interface Judged { t: number; x: number; z: number; vx: number; vy: number; vz: number; pitchY: number; pitchX: number; xStumps: number; zStumps: number; read: boolean; sx: number; sz: number; gap: number }

/**
 * Judgement. The batter tracks the ball to the pitch and predicts a normal bounce (and the turn he has read from
 * the hand). Seam, extra bounce, skid or a misread googly are surprises. How much of a surprise he can still
 * correct depends on the time between the bounce and the bat: about 0.13 s nothing, 0.36 s nearly everything.
 * That is why a good length is the hardest ball to play: no rule in this file says so.
 */
export function judge(P: Path, yc: number, hand: number, spinDir: number, pitch: PitchState, spin: boolean, read: boolean): Judged | null {
  const c = crossY(P, yc);
  if (!c) return null;
  const c0 = crossY(P, 0);
  const b0 = P.bounces[0];
  const base = { read, pitchY: b0 ? b0.y : -1, pitchX: (b0 ? b0.x : c.x) * hand };
  if (!b0 || b0.t >= c.t) { // full toss or full ball met before it lands
    return { ...base, t: c.t, x: c.x * hand, z: c.z, vx: c.vx * hand, vy: c.vy, vz: c.vz, xStumps: (c0 ? c0.x : c.x) * hand, zStumps: c0 ? c0.z : 0, sx: 0, sz: 0, gap: 1 };
  }
  const i = Math.max(0, b0.i - 1), w = P.w[i];
  const b: Ball = { x: b0.x, y: b0.y, z: BALL_R, vx: P.vx[i], vy: P.vy[i], vz: P.vz[i], wx: w[0], wy: w[1], wz: w[2], cs: 0 };
  if (spin && !read) b.wy = lerp(b.wy, spinDir * 150, 0.6); // plays for the stock ball
  bounce(b, pitch.e, pitch.mu, 0);
  const ext = (Y: number) => { const t = (Y - b.y) / b.vy; return { t, x: b.x + b.vx * t, z: Math.max(BALL_R, BALL_R + b.vz * t - 5.4 * t * t) }; };
  const p = ext(yc), s = ext(0);
  return { ...base, t: b0.t + p.t, x: p.x * hand, z: p.z, vx: b.vx * hand, vy: b.vy, vz: b.vz - 10.8 * p.t, xStumps: s.x * hand, zStumps: s.z, sx: (c.x - p.x) * hand, sz: c.z - p.z, gap: c.t - b0.t };
}

export type ContactKind = BallOutcome['contact'];
export interface BatResult {
  shot: Shot; t: number; yc: number;
  kind: ContactKind; ball: Ball | null;     // world-frame ball state just after contact
  delta: number;                            // timing error that reached the ball, s (+ early)
  grade: 'perfect' | 'good' | 'early' | 'late' | 'miss';
  bx: number; bz: number;                   // where the bat was (batter frame)
  dx: number; dz: number;
  padX: number; padY: number;
  az: number; el: number; speed: number;    // direction off the bat, batter frame, degrees
}

const dirOf = (az: number, el: number): [number, number, number] => { const c = dcos(el); return [dsin(az) * c, dcos(az) * c, dsin(el)]; };

/** Normal-impulse collision between the ball and a heavy moving bat. eA is the apparent coefficient of restitution. */
export function batCollision(vin: number[], n: number[], V: number[], eA: number, L: number, tang = 0.82): number[] {
  const rx = vin[0] - V[0], ry = vin[1] - V[1], rz = vin[2] - V[2];
  const vn = rx * n[0] + ry * n[1] + rz * n[2];
  if (vn >= 0) return [...vin];
  const j = (1 + eA) * L * vn;
  // tangential slip across the face is reduced by friction
  const tx = rx - vn * n[0], ty = ry - vn * n[1], tz = rz - vn * n[2];
  const k = 1 - tang;
  return [vin[0] - j * n[0] - k * tx, vin[1] - j * n[1] - k * ty, vin[2] - j * n[2] - k * tz];
}

export interface BatCtx {
  path: Path; striker: Player; shot: Shot; delta: number; // timing error after any assist
  pitch: PitchState; spin: boolean; read: boolean; spinDir: number; settled: number; rng: Rng; pressure: number;
  sight?: number; // 0..1: how much better than his skill he sees the line
  shift?: number; // how far he has moved across, + = off
}
export const batSkill = (p: Player, spin: boolean) => (spin ? p.r.vSpin : p.r.vPace) / 100;

export function playShot(c: BatCtx): BatResult | null {
  const { path: P, striker: S, shot, rng, spin } = c;
  const hand = S.bat, sk = batSkill(S, spin), pow = S.r.power / 100;
  const j = judge(P, shot.yc, hand, c.spinDir, c.pitch, spin, c.read);
  const tr = crossY(P, shot.yc);
  if (!j || !tr) return null;
  const vin = [tr.vx * hand, tr.vy, tr.vz];
  const vmag = dhypot(vin[0], vin[1], vin[2]);

  // --- where the bat goes -------------------------------------------------------------------------
  const eye = 1 - (c.sight ?? 0);
  const corr = 1 - eye * (1 - clamp(0.94 * smooth(0.12, 0.36, j.gap) + (spin ? 0.42 : 0.26) * sk * smooth(0.04, 0.2, j.gap), 0, 0.97));
  const nz = lerp(0.0385, 0.0106, sk) * (spin ? 0.58 : 0.78 + vmag / 110) * c.settled * (shot.soft ? 0.72 : 1) * (1 + shot.V * 0.009) * (c.sight ? 0.5 + 0.5 * eye : 1);
  const lateSwing = P.swing * hand * (0.2 - 0.13 * sk) * eye;
  let bx = tr.x * hand - (1 - corr) * j.sx - lateSwing + rng.gauss(0, nz);
  let bz = tr.z - (1 - corr) * j.sz + rng.gauss(0, nz * 0.9);
  const reach = (v: number, lo: number, hi: number) => (v < lo ? lo - (lo - v) * 0.35 : v > hi ? hi + (v - hi) * 0.35 : v);
  const bx0 = bx, bz0 = bz;
  const sh = c.shift ?? 0;
  bx = reach(bx, shot.x[0] + sh, shot.x[1] + sh);
  bz = shot.face === 'v' ? Math.max(bz, SWEET_TOE + 0.01) : reach(bz, shot.z[0], shot.z[1]);
  if (shot.face === 'v') bz = Math.min(bz, shot.z[1] + 0.1);
  const cramped = Math.abs(bx - bx0) + (shot.face === 'h' ? Math.abs(bz - bz0) : 0);

  // --- timing: the bat is moving, so a timing error is also a position and angle error ---------------
  const d = c.delta, az0 = shot.az * DEG;
  const V = shot.V * (shot.V > 8 ? lerp(0.86, 1.12, pow) : 1) * clamp(1 - (d / 0.085) * (d / 0.085), 0.35, 1) * (1 - 0.6 * clamp(cramped, 0, 0.5));
  if (shot.face === 'v') {
    bx += dsin(az0) * V * d * 0.2;
    bz += ((V * d) * (V * d)) * 0.2;
  } else bz += (shot.el > 10 ? 0.45 : 0.28) * V * d * 0.5;
  const tol = shot.soft ? 0.11 : 0.041;
  const grade: BatResult['grade'] = Math.abs(d) > tol ? 'miss' : Math.abs(d) < 0.0085 ? 'perfect' : Math.abs(d) < 0.019 ? 'good' : d > 0 ? 'early' : 'late';

  const dx = tr.x * hand - bx, dz = tr.z - bz;
  // --- pads ---------------------------------------------------------------------------------------
  // the front leg is planted on an earlier look at the ball than the hands, so late movement beats it more
  const xl = tr.x * hand - (1 - corr * 0.5) * j.sx - lateSwing * 1.5 + (bx0 - (tr.x * hand - (1 - corr) * j.sx - lateSwing)) * 0.8;
  let padX = clamp(xl - 0.112, -0.42 + sh, 0.42 + sh), padY = shot.yc - 0.12;
  if (shot.foot === 'k') padX = clamp(bx0 - 0.02, -0.4 + sh, 0.35 + sh);
  if (shot.foot === 'b' && shot.face === 'h') padX = clamp(bx0 - 0.4, -0.35 + sh, 0.12 + sh);
  if (shot.foot === 'd') padX = clamp(xl - 0.15, -0.4 + sh, 0.4 + sh);
  const res: BatResult = { shot, t: tr.t, yc: shot.yc, kind: 'none', ball: null, delta: d, grade, bx, bz, dx, dz, padX, padY, az: 0, el: 0, speed: 0 };
  if (grade === 'miss') return res;

  const across = shot.face === 'v' ? dx : dz;            // across the 108 mm face
  const along = shot.face === 'v' ? -dz : dx;            // + towards the toe
  const a = Math.abs(across);
  if (a > BAT_HW + BALL_R * 0.985) return res;
  if (along > SWEET_TOE + 0.02) return res;               // under / beyond the toe
  if (along < -(BLADE - SWEET_TOE) - 0.13) return res;    // over the handle

  const emit = (v: number[], kind: ContactKind): BatResult => {
    const sp = dhypot(v[0], v[1], v[2]);
    res.kind = kind; res.speed = sp; res.az = datan2(v[0], v[1]) / DEG; res.el = dasin(v[2] / (sp || 1)) / DEG;
    res.ball = { x: tr.x, y: shot.yc, z: Math.max(tr.z, BALL_R), vx: v[0] * hand, vy: v[1], vz: v[2], wx: 0, wy: 0, wz: 0, cs: 0 };
    return res;
  };
  if (along < -(BLADE - SWEET_TOE)) { // gloves
    const k = rng.range(0.18, 0.5);
    return emit([vin[0] * k + rng.gauss(0, 2.5), vin[1] * k * rng.range(-0.2, 1.1), rng.range(0.5, 5)], 'glove');
  }

  // --- face angle: the batter opens or closes the face to send the ball where he wants it -----------
  const Vd = dirOf(az0, clamp(shot.el, -12, 30) * DEG * 0.8);
  const Vv = [Vd[0] * V, Vd[1] * V, Vd[2] * V];
  const eA = shot.soft ? 0.075 : 0.21;
  const seen = [j.vx, j.vy, j.vz];
  let fa = az0, fe = shot.el * DEG;
  if (shot.soft) { fa = 3 * DEG; fe = -9 * DEG; } // dead bat: straight, angled down over the ball
  else for (let k = 0; k < 10; k++) {
    const o = batCollision(seen, dirOf(fa, fe), Vv, eA, 1);
    const oaz = datan2(o[0], o[1]), oel = dasin(o[2] / dhypot(o[0], o[1], o[2]));
    let ea = az0 - oaz; if (ea > 3.14159) ea -= 6.28318; if (ea < -3.14159) ea += 6.28318;
    fa += clamp(ea * 0.55, -0.6, 0.6); fe += clamp((shot.el * DEG - oel) * 0.55, -0.4, 0.4);
  }
  const dd = shot.soft ? d * 0.12 : d;
  fa -= dd * (shot.face === 'v' ? 4.2 : 9.5);              // early closes, late opens
  fe += dd * (shot.face === 'v' ? 8.5 : 2.5);              // early lifts, late jams it down
  const loose = lerp(1.6, 0.8, sk) * (0.8 + 0.2 * c.settled) * (1 + 0.7 * cramped / 0.3);
  fa += rng.gauss(0, 3.0 * DEG * loose);
  fe += rng.gauss(0, (shot.soft ? 3.6 : 3.5) * DEG * loose);
  const n0 = dirOf(fa, fe);
  // across axis: horizontal (toward off) for a vertical bat, vertical for a horizontal bat
  const sgn = across >= 0 ? 1 : -1;
  let ux: number[];
  if (shot.face === 'v') { const h = dhypot(n0[0], n0[1]) || 1; ux = [n0[1] / h, -n0[0] / h, 0]; if (ux[0] < 0 && Math.abs(shot.az) < 90) ux = [-ux[0], -ux[1], 0]; }
  else ux = [-n0[0] * n0[2], -n0[1] * n0[2], 1 - n0[2] * n0[2]];

  if (a <= BAT_HW) {
    const q = a / BAT_HW, phi = sgn * (q * q * q * 0.2 + q * 0.03); // bat twists in the hands, cubic in the offset
    const n = [n0[0] * dcos(phi) + ux[0] * dsin(phi), n0[1] * dcos(phi) + ux[1] * dsin(phi), n0[2] * dcos(phi) + ux[2] * dsin(phi)];
    const loss = clamp(0.06 * (a / 0.02) * (a / 0.02) + 0.06 * (along / 0.045) * (along / 0.045) * 0.6, 0, 0.8);
    let v = batCollision(vin, n, Vv, eA, 1 - 0.5 * loss, shot.soft ? 0.62 : 0.82);
    const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    if (vn < 0.8) v = [v[0] + (0.8 - vn) * n[0], v[1] + (0.8 - vn) * n[1], v[2] + (0.8 - vn) * n[2]];
    return emit(v, a < 0.031 && Math.abs(along) < 0.1 ? 'middle' : 'off-centre');
  }
  // --- edges: the ball meets the rounded corner of the bat ---------------------------------------------
  const phi = sgn * dasin(clamp((a - BAT_HW) / (BALL_R + 0.006), 0, 0.999)) * 1.0;
  const cf = dcos(phi), sf = dsin(phi);
  const lift = shot.face === 'v' ? rng.gauss(0.02, 0.1) : 0;
  const n = [n0[0] * cf + ux[0] * sf, n0[1] * cf + ux[1] * sf, n0[2] * cf + ux[2] * sf + lift];
  const nl = dhypot(n[0], n[1], n[2]); n[0] /= nl; n[1] /= nl; n[2] /= nl;
  const v = batCollision(vin, n, Vv.map(q => q * 0.8), 0.12, 0.72, 0.95);
  return emit(v, shot.face === 'h' ? (sgn > 0 ? 'top-edge' : 'edge') : sgn > 0 ? 'edge' : 'inside-edge');
}

/** Does a ball at (x, z) on the stump line break the wicket? */
export const hitsStumps = (x: number, z: number) => Math.abs(x) < STUMP_HW + BALL_R - 0.006 && z < STUMP_H + BALL_R - 0.004;

export interface Lbw { pitch: string; impact: string; hitting: string; out: boolean; x0: number; z0: number }
/** Law 36, using the path the ball would have followed. `noise` is the umpire's eye (metres). */
export function lbwCheck(P: Path, hand: number, xImp: number, yImp: number, offered: boolean, noise: number): Lbw {
  const c0 = crossY(P, 0), b0 = P.bounces[0];
  const x0 = (c0 ? c0.x : 9) * hand, z0 = c0 ? c0.z : 9;
  const pitched = !b0 || b0.y < yImp ? 'FULL' : b0.x * hand < -(STUMP_HW + 0.018) ? 'OUTSIDE LEG' : b0.x * hand > STUMP_HW + 0.018 ? 'OUTSIDE OFF' : 'IN LINE';
  const impact = xImp > STUMP_HW + 0.018 ? 'OUTSIDE OFF' : xImp < -(STUMP_HW + 0.018) ? 'OUTSIDE LEG' : 'IN LINE';
  const mx = STUMP_HW + BALL_R - Math.abs(x0), mz = STUMP_H + BALL_R - z0; // depth of overlap
  const m = Math.min(mx, mz);
  const hitting = m <= 0 ? 'MISSING' : m < BALL_R ? 'CLIPPING' : 'HITTING';
  const doubt = BALL_R * 0.75 + 0.03 * smooth(1.6, 2.1, yImp) + noise;
  const out = pitched !== 'OUTSIDE LEG' && (impact === 'IN LINE' || (impact === 'OUTSIDE OFF' && !offered)) && m > doubt;
  return { pitch: pitched, impact, hitting, out, x0, z0 };
}
export { isSpin };
