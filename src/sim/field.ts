import { clamp, dexp } from '../core/dmath';
import type { Air, Ground, Player } from '../core/types';
import { Ball, bounce, stepAir, CD_HIT } from './flight';
import { BALL_R, PITCH_LEN } from './env';
import { isSpin } from './bowling';

export const CY = PITCH_LEN / 2;
export type Preset = 'attack' | 'balanced' | 'defend';
type Pos = [string, number, number]; // name, x (+off), y (towards the bowler)
const POS: Record<string, [number, number]> = {
  slip1: [1.75, 0], slip2: [3.35, 0.4], slip3: [4.95, 0.9], gully: [8.2, 6.5], // y relative to the keeper for these
  point: [25, 4], backPoint: [24, -6], cover: [22, 17], extra: [16, 26], midoff: [9.5, 32], midon: [-9.5, 32],
  midwkt: [-22, 17], sqleg: [-25, 1], shortFine: [-16, -13], shortThird: [16, -14], shortLeg: [-2.3, 1.9], sillyPt: [2.3, 2.2], shortMid: [-9, 9],
  fineLeg: [-36, -47], thirdMan: [30, -50], deepPoint: [64, 4], deepCover: [54, 38], longoff: [24, 74], longon: [-24, 74],
  deepMid: [-54, 38], deepSq: [-64, 0], sweeper: [60, 24],
};
export const POS_NAMES: Record<string, string> = {
  slip1: 'FIRST SLIP', slip2: 'SECOND SLIP', slip3: 'THIRD SLIP', gully: 'GULLY', point: 'POINT', backPoint: 'BACKWARD POINT', cover: 'COVER', extra: 'EXTRA COVER',
  midoff: 'MID-OFF', midon: 'MID-ON', midwkt: 'MID-WICKET', sqleg: 'SQUARE LEG', shortFine: 'SHORT FINE LEG', shortThird: 'SHORT THIRD', shortLeg: 'SHORT LEG', sillyPt: 'SILLY POINT',
  shortMid: 'SHORT MID-WICKET', fineLeg: 'FINE LEG', thirdMan: 'THIRD MAN', deepPoint: 'DEEP POINT', deepCover: 'DEEP COVER', longoff: 'LONG-OFF', longon: 'LONG-ON',
  deepMid: 'DEEP MID-WICKET', deepSq: 'DEEP SQUARE LEG', sweeper: 'SWEEPER', keeper: 'KEEPER', bowler: 'BOWLER',
};
const FIELDS: Record<'pace' | 'spin', Record<Preset, string[]>> = {
  pace: {
    attack: ['slip1', 'slip2', 'gully', 'point', 'cover', 'midoff', 'midon', 'midwkt', 'fineLeg'],
    balanced: ['slip1', 'point', 'cover', 'midoff', 'midon', 'midwkt', 'sqleg', 'fineLeg', 'thirdMan'],
    defend: ['point', 'cover', 'longoff', 'longon', 'midwkt', 'deepSq', 'fineLeg', 'thirdMan', 'sweeper'],
  },
  spin: {
    attack: ['slip1', 'shortLeg', 'sillyPt', 'cover', 'midoff', 'midon', 'midwkt', 'sqleg', 'point'],
    balanced: ['slip1', 'point', 'cover', 'midoff', 'midon', 'midwkt', 'deepSq', 'deepMid', 'shortFine'],
    defend: ['point', 'cover', 'longoff', 'longon', 'deepMid', 'deepSq', 'midwkt', 'shortFine', 'sweeper'],
  },
};
/** One-day middle overs: four or five men patrolling the rope. */
const OD_MID: Record<'pace' | 'spin', string[]> = {
  pace: ['point', 'cover', 'midoff', 'midon', 'midwkt', 'thirdMan', 'fineLeg', 'deepSq', 'sweeper'],
  spin: ['shortThird', 'point', 'cover', 'midwkt', 'shortFine', 'longoff', 'longon', 'deepMid', 'deepSq'],
};
const DEEP: Record<string, string> = { fineLeg: 'shortFine', thirdMan: 'shortThird', deepPoint: 'point', sweeper: 'extra', deepCover: 'extra', longoff: 'midoff', longon: 'midon', deepMid: 'shortMid', deepSq: 'sqleg' };
const PULL_IN = ['sweeper', 'longoff', 'thirdMan', 'deepMid', 'longon', 'fineLeg', 'deepSq', 'deepCover', 'deepPoint'];

export const keeperDepth = (b: Player, bounceE: number) => (isSpin(b.bowl) ? 1.0 : clamp(7 + (b.r.kmh - 112) * 0.33, 7, 18) * clamp(bounceE / 0.62, 0.85, 1.1));

/** Eleven positions in the batter's frame. maxDeep = fielders allowed outside the 30-yard circle. */
export function fieldPlaces(preset: Preset, bowler: Player, kd: number, maxDeep: number, od = false): Pos[] {
  const spin = isSpin(bowler.bowl);
  const list = [...(od && preset === 'balanced' && maxDeep >= 4 ? OD_MID : null)?.[spin ? 'spin' : 'pace'] ?? FIELDS[spin ? 'spin' : 'pace'][preset]];
  let deep = list.filter(n => DEEP[n]).length;
  for (const n of PULL_IN) { if (deep <= maxDeep) break; const i = list.indexOf(n); if (i >= 0) { list[i] = DEEP[n]; deep--; } }
  // two men can't stand on the same spot after being pulled in
  const seen = new Set<string>(), spare = ['backPoint', 'shortMid', 'extra', 'cover', 'sqleg', 'midwkt', 'shortThird', 'slip2', 'gully'];
  for (let i = 0; i < list.length; i++) { if (seen.has(list[i])) list[i] = spare.find(s => !seen.has(s) && !list.includes(s)) || list[i]; seen.add(list[i]); }
  const out: Pos[] = [['keeper', spin ? 0.25 : 0.55, -kd], ['bowler', 0, 17]];
  for (const n of list) {
    const p = POS[n];
    if (n.startsWith('slip')) out.push([n, spin ? 1.25 + (p[0] - 1.75) : 0.55 + p[0], spin ? -2.6 : -kd - 0.6 + p[1]]);
    else if (n === 'gully') out.push([n, spin ? 5 : p[0], spin ? -1.5 : -kd + p[1]]);
    else out.push([n, p[0], p[1]]);
  }
  return out;
}

export const inRope = (g: Ground, x: number, y: number, margin = 0) => {
  const a = x / (g.rx - margin), b = (y - CY) / (g.ry - margin);
  return a * a + b * b < 1;
};
export function clampRope(g: Ground, x: number, y: number, margin: number): [number, number] {
  const a = x / (g.rx - margin), b = (y - CY) / (g.ry - margin), r = Math.sqrt(a * a + b * b);
  return r <= 1 ? [x, y] : [x / r, CY + (y - CY) / r];
}

// --- running ---------------------------------------------------------------------------------------
/** Sprint kinematics: speed approaches vmax with time constant tau. */
export const TAU_RUN = 0.62;
export const fielderVmax = (p: Player) => 6.7 + 1.9 * (p.r.speed / 100);
export const runnerVmax = (p: Player) => 6.6 + 1.35 * (p.r.speed / 100); // carrying a bat, in pads
export const runDist = (vmax: number, t: number, tau = TAU_RUN) => (t <= 0 ? 0 : vmax * (t - tau * (1 - dexp(-t / tau))));
export function runTime(vmax: number, d: number, tau = TAU_RUN): number {
  if (d <= 0) return 0;
  let t = d / vmax + tau * 0.6;
  for (let i = 0; i < 5; i++) t -= (runDist(vmax, t, tau) - d) / Math.max(0.6, vmax * (1 - dexp(-t / tau)));
  return Math.max(0, t);
}

/** Time a fielder needs to get hands to a point d metres away, and whether he must dive. */
export function reachTime(p: Player, d: number, react: number, v0 = 0): { t: number; dive: boolean } {
  const vm = fielderVmax(p);
  let best = 99, dive = false;
  if (d < 0.8) best = 0.15 + 0.13 * (d / 0.8);
  else if (d < 2.1) { best = 0.29 + 0.3 * ((d - 0.8) / 1.3); dive = true; }
  const head = v0 > 1 ? 0.25 : 0; // already moving
  const a = react + runTime(vm, d - 0.7) - head;
  if (d > 0.7 && a < best + (dive ? 0.12 : 0)) { best = Math.max(0.15, a); dive = false; }
  const b = react + runTime(vm, d - 1.9) - head + 0.12;
  if (d > 1.9 && b < best - 0.12) { best = b; dive = true; }
  return { t: best, dive };
}

// --- where the ball will go -------------------------------------------------------------------------
export interface Pred { n: number; dt: number; x: Float64Array; y: Float64Array; z: Float64Array; air: number; out: number; sixAt: number }
/** One tick of a live ball over turf: flight, bounces, then rolling with grass resistance. */
export function stepTurf(b: Ball, air: Air, g: Ground, dt: number, onPitchE: number): boolean {
  const v2 = b.vx * b.vx + b.vy * b.vy;
  if (b.z <= BALL_R + 0.002 && Math.abs(b.vz) < 0.35) { // rolling
    const v = Math.sqrt(v2);
    b.z = BALL_R; b.vz = 0;
    if (v < 0.05) { b.vx = b.vy = 0; return false; }
    const dec = g.outfield * 0.8 + 0.0066 * v2 * 0.7;
    const k = Math.max(0, 1 - (dec * dt) / v);
    b.vx *= k; b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt;
    return false;
  }
  stepAir(b, air, CD_HIT, dt);
  if (b.z < BALL_R && b.vz < 0) {
    const onStrip = Math.abs(b.x) < 1.5 && b.y > -1.5 && b.y < 21.6;
    const vn = -b.vz;
    bounce(b, onStrip ? onPitchE : clamp(0.52 - 0.012 * vn, 0.2, 0.5) + 0.0, onStrip ? 0.35 : 0.38);
    if (b.vz < 0.45) b.vz = 0;
    return true;
  }
  return false;
}
export function predict(b0: Ball, air: Air, g: Ground, onPitchE: number, secs = 9): Pred {
  const sub = 2, dt = 1 / 120, step = 1 / 60, N = Math.floor(secs / step);
  const P: Pred = { n: 0, dt: step, x: new Float64Array(N), y: new Float64Array(N), z: new Float64Array(N), air: N, out: -1, sixAt: -1 };
  const b = { ...b0 };
  let bounced = false;
  for (let i = 0; i < N; i++) {
    P.x[i] = b.x; P.y[i] = b.y; P.z[i] = b.z; P.n = i + 1;
    if (!inRope(g, b.x, b.y)) { P.out = i; if (!bounced) P.sixAt = i; break; }
    for (let s = 0; s < sub; s++) if (stepTurf(b, air, g, dt, onPitchE) && !bounced) { bounced = true; P.air = i + 1; }
    if (b.z <= BALL_R + 0.003 && !bounced) { bounced = true; P.air = i; }
  }
  return P;
}
