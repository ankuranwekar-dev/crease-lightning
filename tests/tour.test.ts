import { describe, expect, it } from 'vitest';
import { BallSim } from '../src/sim/ball';
import { Air } from '../src/core/types';
import { Ball, stepAir } from '../src/sim/flight';
import { setupBall, startOver } from '../src/sim/match';
import { groundById, TOUR } from '../src/data/grounds';
import { attackOf, stageMatch } from '../src/play/stages';
import { Entry, judge, MISSIONS, missionStage, spotAt, starsWon, STOPS, through } from '../src/play/tour';
import { play } from '../tools/tour';
import { THUMBS } from '../tools/chase';

const ball = (o: Partial<Entry> = {}): Entry => ({ runs: 0, off: 0, four: false, six: false, wicket: false, legal: true, loft: false, clean: false, zone: false, az: null, ...o });
const job = (id: string) => MISSIONS.find(m => m.id === id)!;

describe('the World Tour', () => {
  it('has ten grounds with three jobs each, and every ground exists', () => {
    expect(STOPS.length).toBe(10); expect(MISSIONS.length).toBe(30);
    for (const [i, s] of STOPS.entries()) { expect(MISSIONS.filter(m => m.stop === i).length).toBe(3); expect(groundById(s.ground).id).toBe(s.ground); expect(s.need).toBeLessThanOrEqual(i * 9 * 0.6); }
  });
  it('asks each job for a whole number of overs', () => { for (const m of MISSIONS) expect(m.balls % 6).toBe(0); });
  it('judges a chase and gives stars for it', () => {
    const m = job('skyline-1'), four = ball({ runs: 4, off: 4, four: true });
    expect(judge(m, [four]).done).toBe(false); expect(judge(m, [four, four]).done).toBe(true);
    expect(starsWon(m, [four, four])).toBe(3); expect(starsWon(m, [ball({ wicket: true }), four, four])).toBe(2); expect(starsWon(m, [four])).toBe(0);
  });
  it('fails a job as soon as it cannot be done', () => {
    const m = job('gully-1'), dots = Array.from({ length: m.balls - 1 }, () => ball());
    expect(judge(m, dots).failed).toBe(true); expect(judge(job('skyline-2'), Array.from({ length: 11 }, () => ball())).failed).toBe(true);
  });
  it('does not count a wide as one of the balls', () => { const m = job('gully-2'); expect(judge(m, Array.from({ length: 6 }, () => ball({ legal: false, runs: 1 }))).done).toBe(false); });
  it('puts circles inside the rope, within reach of the bat, off and leg in turn', () => {
    for (const s of STOPS) { const g = groundById(s.ground); for (let n = 0; n < 12; n++) { const k = spotAt(99, n, g.rx, g.ry); expect(Math.hypot(k.x, k.y - 1.5)).toBeLessThanOrEqual(31); expect(Math.sign(k.x)).toBe([-1, 1][n % 2]); expect(through({ x: k.x, y: k.y, z: 0.1 }, k, 1)).toBe(true); expect(through({ x: k.x, y: k.y, z: 3 }, k, 1)).toBe(false); expect(through({ x: -k.x, y: k.y, z: 0.1 }, k, -1)).toBe(true); } }
  });
  it('lets the wind carry a struck ball', () => {
    const still: Air = { rho: 1.2, mu: 1.8e-5, swing: 1 }, windy: Air = { ...still, wx: 8, wy: -3 }, make = (): Ball => ({ x: 0, y: 0, z: 1, vx: 0, vy: 30, vz: 22, wx: 0, wy: 0, wz: 0, cs: 0 });
    const a = make(), b = make(); while (a.z > 0) stepAir(a, still, 0.38); while (b.z > 0) stepAir(b, windy, 0.38);
    expect(b.x - a.x).toBeGreaterThan(5); expect(b.y).toBeLessThan(a.y);
  });
  it('starts every fielder inside the rope, even on the smallest ground', () => {
    for (const m of MISSIONS) {
      const st = missionStage(m), L = stageMatch(st, 'ind'), g = groundById(st.ground!); startOver(L, attackOf(st)[0].id); const s = new BallSim({ ...setupBall(L, { preset: st.field, autoRun: true }), maxDeep: st.deep });
      for (const f of s.fielders) if (Math.abs(f.x) > 3 || Math.abs(f.y - 10) > 25) expect((f.x / g.rx) ** 2 + ((f.y - 10.06) / g.ry) ** 2).toBeLessThan(1);
    }
    expect(Math.min(...TOUR.map(g => g.rx))).toBeGreaterThanOrEqual(44);
  });
  it('can finish every job', () => {
    for (const m of MISSIONS) { let won = false; for (let k = 1; k <= 60 && !won; k++) won = play(m, THUMBS[2], k).done; expect(won, m.id).toBe(true); }
  }, 120_000);
});
