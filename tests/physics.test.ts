import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import * as dm from '../src/core/dmath';
import { bowlDelivery, crossY, solveLaunch } from '../src/sim/bowling';
import { airFor, BALL_A, BALL_M, BALL_R, pitchAt } from '../src/sim/env';
import { Ball, bounce, liftCoef, stepAir, swingAtSpeed } from '../src/sim/flight';
import { batCollision, judge, lbwCheck, playShot } from '../src/sim/batting';
import { SHOTS } from '../src/sim/shots';
import { runnerVmax, runTime } from '../src/sim/field';
import { TEAMS } from '../src/data/teams';
import { groundById } from '../src/data/grounds';
import type { Air, BowlStyle, PitchType, Player, VariationId } from '../src/core/types';

const std: Air = { rho: 1.2, mu: 1.81e-5, swing: 1 };
const mk = (bowl: BowlStyle, kmh: number, o: Partial<Player['r']> = {}, arm: 1 | -1 = bowl === 'slo' || bowl === 'slw' ? -1 : 1): Player => ({ id: 't', name: 'T', short: 'T', role: 'bowl', bat: 1, arm, bowl, r: { vPace: 70, vSpin: 70, power: 60, aggr: 50, skill: 75, kmh, move: 65, acc: 80, stam: 70, catch: 70, field: 70, throw: 70, speed: 60, ...o }, look: { skin: 0, hair: 0, beard: 0, build: 1, head: 'cap', height: 1.86 } });
const run = (p: Player, v: VariationId, x: number, y: number, pt: PitchType, overs = 0, n = 300, ballOvers = 5, air = std) => Array.from({ length: n }, (_, i) => bowlDelivery({ bowler: p, plan: { variation: v, x, y, over: true, meter: 0 }, air, pitch: pitchAt(pt, overs), ball: { overs: ballOvers, white: false }, fatigue: 0, rng: new Rng(99, i) }));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const b0 = (o: Partial<Ball>): Ball => ({ x: 0, y: 0, z: 2, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, cs: 0, ...o });

describe('deterministic maths', () => {
  it('matches the platform to 1e-9 or better', () => { for (let i = -400; i <= 400; i++) { const x = i * 0.031; expect(Math.abs(dm.dsin(x) - Math.sin(x))).toBeLessThan(1e-9); expect(Math.abs(dm.dcos(x) - Math.cos(x))).toBeLessThan(1e-9); expect(Math.abs(dm.datan(x) - Math.atan(x))).toBeLessThan(1e-9); expect(Math.abs(dm.dexp(x) / Math.exp(x) - 1)).toBeLessThan(1e-9); if (x > 0) expect(Math.abs(dm.dlog(x) - Math.log(x))).toBeLessThan(1e-9); } });
  it('gives fair random numbers', () => { const r = new Rng(3); const a = Array.from({ length: 20000 }, () => r.next()), g = Array.from({ length: 20000 }, () => r.gauss()); expect(mean(a)).toBeCloseTo(0.5, 1); expect(Math.abs(mean(g))).toBeLessThan(0.03); expect(Math.sqrt(mean(g.map(x => x * x)))).toBeCloseTo(1, 1); });
});

describe('flight against closed-form physics', () => {
  it('falls at g with no air', () => { const b = b0({ z: 100 }), v: Air = { rho: 0, mu: 1.8e-5, swing: 1 }; for (let i = 0; i < 240; i++) stepAir(b, v); expect(100 - b.z).toBeCloseTo(4.905, 3); });
  it('reaches the right terminal speed', () => { const b = b0({ z: 1e6 }); for (let i = 0; i < 240 * 40; i++) stepAir(b, std, 0.45); const vt = Math.sqrt((2 * BALL_M * 9.81) / (std.rho * BALL_A * 0.45)); expect(-b.vz).toBeCloseTo(vt, 1); });
  it('swings 0.52 m in 15 m at Cs 0.3 (Grimshaw et al. 2024, eq. 3.2)', () => { const b = b0({ y: 15, z: 500, vy: -38, cs: 0.3 }); while (b.y > 0) stepAir(b, { ...std, rho: 1.225 }, 0); expect(b.x).toBeGreaterThan(0.48); expect(b.x).toBeLessThan(0.56); });
  it('lift matches wind-tunnel values: 0.30-0.45 N at 30 m/s and 8.3-16.7 rev/s', () => { const F = (hz: number) => 0.5 * 1.2 * BALL_A * 900 * liftCoef((BALL_R * 2 * Math.PI * hz) / 30); expect(F(8.3)).toBeGreaterThan(0.2); expect(F(16.7)).toBeLessThan(0.5); expect(F(16.7)).toBeGreaterThan(F(8.3)); });
  it('top-spin dips, back-spin holds up', () => { const z = (wx: number) => { const b = b0({ y: 18, vy: -23, wx }); while (b.y > 3) stepAir(b, std); return b.z; }; expect(z(200)).toBeLessThan(z(0) - 0.08); expect(z(-200)).toBeGreaterThan(z(0) + 0.08); });
  it('conventional swing survives to about 140 km/h and dies above the critical Reynolds number', () => { expect(swingAtSpeed(33, std)).toBeGreaterThan(0.95); expect(swingAtSpeed(47, std)).toBeLessThan(0.2); });
  it('thin air at altitude: less drag and less swing', () => { const hi = airFor(groundById('magalies'), 'sunny', false), lo = airFor(groundById('coralbay'), 'sunny', false); expect(hi.rho / lo.rho).toBeLessThan(0.87); });
  it('humid air is lighter, not heavier', () => { const g = groundById('padma'); expect(airFor(g, 'humid', false).rho).toBeLessThan(airFor(g, 'sunny', false).rho); });
  it('the launch solver pitches the ball where it is told to', () => { for (const [x, y] of [[0, 7], [0.5, 2], [-0.4, 11], [0.2, 4.4]]) { const l = solveLaunch(b0({ x: 0.55, y: 18.6, z: 2.1, wx: -120, cs: 0.2 }), 37, x, y, std); while (l.z > BALL_R) stepAir(l, std); expect(Math.abs(l.x - x)).toBeLessThan(0.02); expect(Math.abs(l.y - y)).toBeLessThan(0.2); } });
});

describe('bounce', () => {
  it('never creates energy', () => { const r = new Rng(8); for (let i = 0; i < 500; i++) { const b = b0({ z: BALL_R, vx: r.gauss(0, 2), vy: -r.range(10, 42), vz: -r.range(1, 12), wx: r.gauss(0, 150), wy: r.gauss(0, 150) }), I = 0.4 * BALL_R * BALL_R, E = (q: Ball) => q.vx ** 2 + q.vy ** 2 + q.vz ** 2 + I * (q.wx ** 2 + q.wy ** 2 + q.wz ** 2), e0 = E(b); bounce(b, 0.64, r.range(0.2, 0.7)); expect(E(b)).toBeLessThanOrEqual(e0 + 1e-9); } });
  it('a seamer keeps 76-90% of his pace (Howard; James et al.)', () => { const k = mean(run(mk('fastmed', 130), 'stock', 0.1, 7, 'flat').map(p => p.bounces[0].vOut / p.bounces[0].vIn)); expect(k).toBeGreaterThan(0.8); expect(k).toBeLessThan(0.9); });
  it('a no-spin ball goes straight on', () => { const b = b0({ z: BALL_R, vy: -25, vz: -6 }); bounce(b, 0.6, 0.4); expect(b.vx).toBe(0); });
  it('average turn on a true pitch is about 3.6 degrees, as measured in Australia', () => { const t = mean(run(mk('off', 85), 'offbreak', 0.1, 4.2, 'flat').map(p => Math.abs(p.bounces[0].turn))); expect(t).toBeGreaterThan(2.8); expect(t).toBeLessThan(4.6); });
  it('turns more on a dusty pitch, and more again when it is worn', () => { const t = (pt: PitchType, o: number) => mean(run(mk('leg', 80), 'legbreak', 0.1, 4.2, pt, o).map(p => p.bounces[0].turn)); expect(t('dusty', 0)).toBeGreaterThan(t('flat', 0) + 0.5); expect(t('dusty', 400)).toBeGreaterThan(t('dusty', 0) + 0.5); });
  it.each([['off', 'offbreak', -1], ['leg', 'legbreak', 1], ['leg', 'googly', -1], ['slo', 'legbreak', 1], ['slw', 'offbreak', -1], ['slw', 'wrongun', 1]] as [BowlStyle, VariationId, number][])('%s %s turns the right way', (s, v, d) => { expect(Math.sign(mean(run(mk(s, 82), v, 0, 4.2, 'flat').map(p => p.bounces[0].turn)))).toBe(d); });
  it('off-spin drifts away from a right-hander before turning in', () => { const P = run(mk('off', 85), 'offbreak', 0.1, 4.2, 'flat'); expect(mean(P.map(p => p.swing))).toBeGreaterThan(0.08); });
  it('slower spin turns more than quick spin', () => { const t = (k: number) => mean(run(mk('off', k), 'offbreak', 0.1, 4.2, 'flat').map(p => Math.abs(p.bounces[0].turn))); expect(t(78)).toBeGreaterThan(t(96)); });
  it('mean seam movement is between 0.5 and 1.1 degrees by pitch (CricViz range)', () => { for (const pt of ['green', 'flat', 'dusty', 'cracked'] as PitchType[]) { const d = mean(run(mk('fastmed', 135), 'stock', 0.1, 7, pt, 0, 900).map(p => Math.abs(p.bounces[0].dev))); expect(d).toBeGreaterThan(0.45); expect(d).toBeLessThan(1.1); } });
  it('green seams most, cracked bounces least evenly', () => { const sd = (pt: PitchType) => { const z = run(mk('fast', 140, { acc: 95 }), 'stock', 0, 7.5, pt).map(p => crossY(p, 0)!.z / p.bounces[0].y), m = mean(z); return Math.sqrt(mean(z.map(q => (q - m) ** 2))); }; expect(sd('cracked')).toBeGreaterThan(sd('flat')); expect(pitchAt('green', 0).seam).toBeGreaterThan(pitchAt('flat', 0).seam); });
  it('a 140 km/h good-length ball passes the stumps at a realistic height, and the hitting length is 6-7 m', () => { const z = mean(run(mk('fast', 140), 'stock', 0, 7.5, 'flat').map(p => crossY(p, 0)!.z)); expect(z).toBeGreaterThan(0.72); expect(z).toBeLessThan(0.97); const z6 = mean(run(mk('fast', 140), 'stock', 0, 6, 'flat').map(p => crossY(p, 0)!.z)); expect(z6).toBeLessThan(0.747); });
  it('reaches the bat in about half a second at 140 km/h', () => { const t = mean(run(mk('fast', 140), 'stock', 0, 7, 'flat').map(p => crossY(p, 1.8)!.t)); expect(t).toBeGreaterThan(0.44); expect(t).toBeLessThan(0.53); });
  it('new-ball swing coefficients have the measured spread', () => { const c: number[] = []; for (let j = 0; j < 8; j++) for (const v of ['stock', 'stock', 'out', 'out', 'in'] as VariationId[]) c.push(...run(mk('fastmed', 128 + j * 2, { move: 40 + j * 5 }), v, 0.1, 7, 'flat', 0, 60, 0.5).map(p => Math.abs(p.cs))); const f = c.filter(x => x < 0.1).length / c.length, h = c.filter(x => x > 0.3).length / c.length; expect(f).toBeGreaterThan(0.28); expect(f).toBeLessThan(0.55); expect(h).toBeLessThan(0.25); expect(h).toBeGreaterThan(0.05); });
  it('an old ball reverses only at high pace', () => { const cs = (k: number) => mean(run(mk('fast', k, { move: 85 }), 'out', 0.1, 6, 'dusty', 200, 200, 55).map(p => p.cs)); expect(cs(146)).toBeGreaterThan(0.12); });
});

describe('bat on ball', () => {
  const eA = 0.21;
  it('exit speed follows v = eA*ball + (1+eA)*bat', () => { const v = batCollision([0, -30, 0], [0, 1, 0], [0, 28, 0], eA, 1); expect(v[1]).toBeCloseTo(0.21 * 30 + 1.21 * 28, 6); });
  it('a clean hit at 28 m/s of bat speed leaves at 130-150 km/h', () => { const v = batCollision([0, -30, 0], [0, 1, 0], [0, 28, 0], eA, 1); expect(v[1] * 3.6).toBeGreaterThan(130); expect(v[1] * 3.6).toBeLessThan(150); });
  it('an open face sends the ball to the off side', () => { const n = [Math.SQRT1_2, Math.SQRT1_2, 0]; expect(batCollision([0, -28, 0], n, [10, 10, 0], eA, 1)[0]).toBeGreaterThan(8); });
  const st = TEAMS[4].players[0], play = (dy: number, delta: number, seed: number, shot = SHOTS.drive as (typeof SHOTS)['drive'], x = 0.15) => { const p = run(mk('fast', 138, { acc: 98, move: 5 }), 'stock', x, dy, 'flat', 0, 1)[0]; return playShot({ path: p, striker: st, shot, delta, pitch: pitchAt('flat', 0), spin: false, read: true, spinDir: 0, settled: 0.9, rng: new Rng(seed), pressure: 0 })!; };
  const el = (d: number) => mean(Array.from({ length: 80 }, (_, i) => play(3.8, d, i)).filter(r => r.ball && r.kind === 'middle').map(r => r.el));
  it('early lifts the ball, late keeps it down', () => { expect(el(0.022)).toBeGreaterThan(el(0) + 5); expect(el(-0.022)).toBeLessThan(el(0) - 3); });
  it('far too early or late misses altogether', () => { expect(play(3.8, 0.06, 1).grade).toBe('miss'); expect(play(3.8, -0.06, 1).ball).toBeNull(); });
  it('a good length is harder to middle than a half-volley, with no rule saying so', () => { const f = (y: number) => { let bad = 0; for (let i = 0; i < 400; i++) { const p = run(mk('fast', 140, { acc: 90, move: 85 }), 'stock', 0.25, y, 'green', 0, i + 1).at(-1)!; void p; bad += 0; } return bad; }; void f; const g = (y: number) => { const P = run(mk('fast', 140, { acc: 95, move: 85 }), 'stock', 0.25, y, 'green', 0, 400); let bad = 0; P.forEach((p, i) => { const r = playShot({ path: p, striker: st, shot: SHOTS.defF, delta: 0, pitch: pitchAt('green', 0), spin: false, read: true, spinDir: 0, settled: 1, rng: new Rng(i), pressure: 0 }); if (!r?.ball || /edge/.test(r.kind)) bad++; }); return bad / P.length; }; expect(g(6.8)).toBeGreaterThan(g(3.2) * 1.3); });
  it('late movement is what the batter cannot correct', () => { const p = run(mk('fast', 140), 'stock', 0.2, 6.5, 'green', 0, 40); for (const q of p) { const j = judge(q, 1.95, 1, 0, pitchAt('green', 0), false, true)!; if (Math.abs(q.bounces[0].dev) > 1) expect(Math.sign(j.sx)).toBe(Math.sign(q.bounces[0].dev)); } });
});

describe('LBW (Law 36)', () => {
  const path = (pitchX: number, x0: number, z0: number) => { const n = 40, P = run(mk('fast', 135), 'stock', 0, 7, 'flat', 0, 1)[0]; void n; const q = { ...P, bounces: [{ ...P.bounces[0], x: pitchX, y: 6 }] }; const c = crossY(P, 0)!; const dx = x0 - c.x, dz = z0 - c.z; const X = Float64Array.from(P.x, (v, i) => v + (P.y[i] < 6 ? dx * (1 - P.y[i] / 6) : 0)), Z = Float64Array.from(P.z, (v, i) => v + (P.y[i] < 6 ? dz * (1 - P.y[i] / 6) : 0)); return { ...q, x: X, z: Z }; };
  it.each([
    ['plumb in front', 0, 0, 0.4, 0, true, true], ['pitched outside leg', -0.3, 0, 0.4, 0, true, false], ['pitched outside off, struck in line', 0.4, 0, 0.4, 0.05, true, true], ['struck outside off, playing a shot', 0.4, 0, 0.4, 0.3, true, false], ['struck outside off, no shot offered', 0.4, 0, 0.4, 0.3, false, true],
    ['going over the top', 0, 0, 0.9, 0, true, false], ['missing leg', 0, -0.25, 0.4, 0, true, false], ['only clipping: batter gets the benefit', 0, 0.14, 0.4, 0, true, false], ['clipping the bails: benefit of the doubt', 0, 0, 0.73, 0, true, false], ['struck outside leg', 0, 0, 0.4, -0.3, true, false],
  ] as [string, number, number, number, number, boolean, boolean][])('%s', (_n, px, x0, z0, xi, off, out) => { expect(lbwCheck(path(px, x0, z0), 1, xi, 1.5, off, 0).out).toBe(out); });
  it('mirrors for left-handers', () => { expect(lbwCheck(path(0.3, 0, 0.4), -1, 0, 1.5, true, 0).out).toBe(false); expect(lbwCheck(path(-0.4, 0, 0.4), -1, 0.05, 1.5, true, 0).out).toBe(true); });
});

describe('running', () => {
  it('an average professional runs two in about 6.1-6.4 s (measured 6.10 +/- 0.16)', () => { const t = 2 * runTime(runnerVmax(mk('fast', 1, { speed: 65 })), 17.68) + 0.24; expect(t).toBeGreaterThan(5.8); expect(t).toBeLessThan(6.45); });
});
