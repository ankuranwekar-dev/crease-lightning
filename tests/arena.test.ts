import { describe, expect, it } from 'vitest';
import { BallSim, sectorFor } from '../src/sim/ball';
import { setupBall, startOver } from '../src/sim/match';
import { inn } from '../src/sim/rules';
import { ARENA, GROUNDS } from '../src/data/grounds';
import { TEAMS } from '../src/data/teams';
import { ASSIST, attackOf, daily, dayBefore, dayKey, floor, FLOORS, parOver, stageMatch, sudden } from '../src/play/stages';
import { me, record, streakNow, today, topFloor, type Run } from '../src/play/progress';
import { Chaser, stance } from '../src/play/cam';
import { inPicture } from '../src/game/film';
import { moment } from '../src/three/moment';
import { THUMBS, game } from '../tools/chase';

const ball = (n: number, k: number, more: object = {}) => { const st = floor(n, k), L = stageMatch(st, 'ind'), A = attackOf(st); startOver(L, A[k % 3].id); inn(L.m).ballNo = k; const s = setupBall(L, { preset: st.field, autoRun: true }); s.seed = n * 1000 + k; s.assist = ASSIST[st.difficulty]; Object.assign(s, more); return new BallSim(s); };
const flick = (s: BallSim, aim: number, pow: number, btn: 'ground' | 'loft', off = 0) => s.input({ tick: Math.max(1, Math.round((s.tPlay - 0.12 + off) * 240)), kind: 'shot', aim, pow, btn });

describe('the stages', () => {
  it('has fifty floors that can be played', () => { for (let n = 1; n <= FLOORS; n++) { const f = floor(n); expect(f.need / f.balls).toBeLessThan(2.8); expect(f.need).toBeGreaterThan(3); const L = stageMatch(f, 'ind'), i = inn(L.m); expect(i.target).toBe(f.need); expect(L.m.cfg.overs * 6).toBe(f.balls); expect(attackOf(f).length).toBeGreaterThan(2); } expect(floor(FLOORS).need / floor(FLOORS).balls).toBeGreaterThan(floor(1).need / floor(1).balls); });
  it('gives everybody the same chase on the same day, and another one the next day', () => { expect(daily('2027-01-04')).toEqual(daily('2027-01-04')); const D = Array.from({ length: 60 }, (_, i) => daily(dayKey(new Date(2027, 0, 1 + i)))); expect(new Set(D.map(d => `${d.need}/${d.balls}/${d.op}/${d.attack}/${d.pitch}`)).size).toBeGreaterThan(40); expect(D.every(d => d.seed > 0 && d.need / d.balls < 2.6)).toBe(true); });
  it('knows yesterday across a new year', () => { expect(dayBefore('2027-01-01')).toBe('2026-12-31'); expect(dayBefore('2027-03-01')).toBe('2027-02-28'); });
  it('asks for more in every sudden-death over', () => { for (let n = 2; n < 12; n++) expect(parOver(n)).toBeGreaterThan(parOver(n - 1)); expect(sudden(4).wkts).toBe(1); });
  it('keeps the arena off the tour, so older matches do not change', () => { expect(GROUNDS.some(g => g.id === ARENA.id)).toBe(false); });
  it('works with every team, also when it would meet itself', () => { for (const t of TEAMS) expect(stageMatch(floor(7), t.id).m.cfg.teams[0]).not.toBe(t.id); });
  it('rewards a better thumb', () => { const win = (t: number) => { let w = 0; for (const n of [8, 16, 25, 36, 47]) for (let k = 0; k < 14; k++) if (game(floor(n, k), THUMBS[t], 500 + n * 77 + k).won) w++; return w / 70; }, a = win(0), b = win(2); expect(b).toBeGreaterThan(a + 0.1); expect(a).toBeGreaterThan(0.2); }, 60000);
});
describe('a flick', () => {
  it('names the right part of the field', () => { expect([0, 45, 90, 135, 180, -45, -90, -135, -180].map(sectorFor)).toEqual([1, 8, 7, 6, 5, 2, 3, 4, 5]); });
  it('that is made when the rings meet is well timed for every stroke', () => { let bad = 0, n = 0; for (let f = 1; f <= FLOORS; f += 3) for (const a of [-120, -75, -40, 0, 40, 75, 120, 170]) for (const btn of ['ground', 'loft'] as const) { const s = ball(f, 1 + (n % 9)); flick(s, a, 0.8, btn); while (!s.bat && !s.done) s.step(); n++; if (!s.bat || (s.bat.grade !== 'perfect' && s.bat.grade !== 'good')) bad++; } expect(bad / n).toBeLessThan(0.02); });
  it('sends the ball where it points, when it meets the middle', () => { let off = 0, n = 0; for (let k = 0; k < 160; k++) { const a = [-50, -25, 0, 25, 50, 70][k % 6], s = ball(1 + (k % 14), k); flick(s, a, 1, 'ground'); while (s.liveT < 0 && !s.done) s.step(); if (!s.bat?.ball || s.bat.speed < 14) continue; off += Math.abs(s.bat!.az - a); n++; } expect(n).toBeGreaterThan(60); expect(off / n).toBeLessThan(16); });
  it('goes further when it is harder', () => { let soft = 0, hard = 0; for (let k = 0; k < 40; k++) for (const p of [0, 1]) { const s = ball(3, k); flick(s, 20, p, 'ground'); while (s.liveT < 0 && !s.done) s.step(); if (p) hard += s.bat?.speed ?? 0; else soft += s.bat?.speed ?? 0; } expect(hard).toBeGreaterThan(soft * 1.4); });
  it('that is late misses more', () => { const miss = (off: number) => { let m = 0; for (let k = 0; k < 60; k++) { const s = ball(20, k); flick(s, 20, 1, 'ground', off); if (s.runToEnd().contact === 'none') m++; } return m; }; expect(miss(0.085)).toBeGreaterThan(miss(0) + 20); });
});
describe('moving across the crease', () => {
  it('brings a wide ball within reach', () => { const reach = (shift: number) => { let hit = 0, n = 0; for (let k = 0; k < 400; k++) { const s = ball(10, k, { shift }), x = (s.path.bounces[0]?.x ?? 0) * s.hand; if (x < 0.45 || x > 0.95) continue; n++; flick(s, 0, 1, 'ground'); while (s.liveT < 0 && !s.done && s.phase === 'flight') s.step(); if (s.bat?.ball) hit++; } return hit / n; }; expect(reach(0.3)).toBeGreaterThan(reach(0)); });
  it('moves the man in the picture too', () => { const a = moment(ball(5, 3), { t: -1 }).find(q => q.id === 11)!, s = ball(5, 3, { shift: 0.3 }), b = moment(s, { t: -1 }).find(q => q.id === 11)!; expect((b.pose.x - a.pose.x) * s.hand).toBeCloseTo(0.3, 1); });
});
describe('the arena camera', () => { it('shows the ball from the hand to the bat, on a tall and on a wide screen', () => { for (const tall of [true, false]) for (let k = 0; k < 40; k++) { const s = ball(1 + k, k), c = stance(s.hand, tall), asp = tall ? 393 / 852 : 852 / 393; while (s.t < s.tPlay - 0.02 && !s.done) { const p = inPicture(c, [s.ball.x, s.ball.y, s.ball.z], asp)!; if (Math.abs(s.ball.x) < 1) { expect(Math.abs(p[0])).toBeLessThan(0.98); expect(p[1]).toBeGreaterThan(-0.95); expect(p[1]).toBeLessThan(0.75); } s.step(); } } }); });
describe('the flying camera', () => { it('never loses the ball', () => { let out = 0, n = 0; for (const tall of [true, false]) for (let k = 0; k < 90; k++) { const s = ball(1 + (k % 40), k), asp = tall ? 393 / 852 : 852 / 393; flick(s, ((k * 53) % 300) - 150, 0.8, k % 2 ? 'loft' : 'ground'); let c: Chaser | null = null; while (!s.done) { s.step(); if (s.liveT >= 0 && s.bat?.ball && !c && Math.hypot(s.ball.x, s.ball.y - 1.5) > 2.2) c = new Chaser(stance(s.hand, tall), tall); if (c && s.tick % 4 === 0) { c.update(s, 1 / 60); if (s.phase !== 'dead') { const p = inPicture(c.shot, [s.ball.x, s.ball.y, s.ball.z], asp); n++; if (!p || Math.abs(p[0]) > 0.97 || Math.abs(p[1]) > 0.97) out++; } } } } expect(n).toBeGreaterThan(5000); expect(out / n).toBeLessThan(0.002); }); });
describe('what the player keeps', () => {
  const run = (o: Partial<Run>): Run => ({ won: true, runs: 20, wkts: 0, used: 9, left: 3, stars: 3, volts: 700, marks: ['6', '4'], ...o });
  it('opens the next floor only after a win, and keeps the best stars', () => { expect(topFloor()).toBe(1); record('tower', run({ won: false, stars: 0 }), { floor: 1 }); expect(topFloor()).toBe(1); record('tower', run({}), { floor: 1 }); record('tower', run({ stars: 1 }), { floor: 1 }); expect(topFloor()).toBe(2); expect(me.floors[1].s).toBe(3); });
  it('counts days in a row, once a day', () => { record('daily', run({}), { day: '2027-01-01' }); record('daily', run({ won: false }), { day: '2027-01-01' }); expect(me.streak.n).toBe(1); expect(today('2027-01-01').tries).toBe(2); expect(today('2027-01-01').best!.won).toBe(true); record('daily', run({}), { day: '2027-01-02' }); expect(me.streak.n).toBe(2); expect(streakNow('2027-01-03')).toBe(2); expect(streakNow('2027-01-04')).toBe(0); record('daily', run({}), { day: '2027-01-09' }); expect(me.streak.n).toBe(1); expect(me.streak.max).toBe(2); });
  it('unlocks a bat when there are enough volts', () => { me.volts = 1400; expect(record('sudden', run({ volts: 200 })).bat?.name).toBe('Volt'); });
});
