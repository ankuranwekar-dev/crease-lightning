// How hard is it for a person? Simulated players with different finger-timing error, on each difficulty.
import { Rng } from '../src/core/rng'; import { BallSim } from '../src/sim/ball'; import { autoStep, createMatch, setupBall } from '../src/sim/match'; import { applyMut, inn } from '../src/sim/rules'; import { DT } from '../src/sim/env'; import { crossY } from '../src/sim/bowling';
const SP = [0.6, 0.7, 0.8];
for (const d of [0, 1, 2] as const) for (const [lab, j, wild] of [['skilled 20ms', 20, 0], ['decent 35ms', 35, 0], ['casual 60ms', 60, 0.15], ['beginner 100ms', 100, 0.35]] as [string, number, number][]) {
  let runs = 0, balls = 0, w = 0, f4 = 0, f6 = 0, win = 0, N = 10, cpu = 0, cb = 0, cw = 0; const how: Record<string, number> = {};
  for (let k = 0; k < N; k++) {
    const M = createMatch({ format: 'od', overs: 10, days: 1, teams: k % 2 ? ['ind', 'aus'] : ['eng', 'pak'], ground: ['jacaranda', 'wetherby', 'saraswati'][k % 3], night: false, difficulty: d, human: 0, freeHit: true, seed: 900 + k }, 0, k % 2 === 0), r = new Rng(k, d);
    while (!M.m.result) {
      const i = inn(M.m); if (!i.bowler || i.done) { autoStep(M, r); continue; } const s = setupBall(M), sim = new BallSim(s);
      if (s.humanBat) {
        const S = sim, b = S.path.bounces[0], y = b?.y ?? 0, x = (b?.x ?? 0) * S.hand, sh = S.isShort(), good = !sh && y > (S.spin ? 3.6 : 5.6); let sec = sh ? (x > 0.45 ? 7 : x > 0 ? 8 : 3) : x > 0.3 ? 8 : x > 0 ? 1 : 2; if (r.chance(wild)) sec = r.int(1, 8);
        const btn = good && r.chance(0.3) ? 'defend' : !good && r.chance(0.35) ? 'loft' : 'ground', shot = S.chooseShot(sec, btn), c = crossY(S.path, shot.yc); if (c) { const at = c.t - shot.tsw + r.gauss(0, j / 1000) * SP[d]; S.input({ tick: Math.max(0, Math.round(at / DT)), kind: 'shot', sector: sec, btn }); }
        let last = -1; while (!S.done) { if (S.liveT >= 0 && S.safety > 0.35 && S.tick - last > 50 && S.t - S.liveT > 0.3 && (S.runs < 3)) { S.input({ tick: S.tick, kind: 'run' }); last = S.tick; } S.step(); }
        const o = S.outcome; balls++; runs += o.runsBat; if (o.boundary === 4) f4++; if (o.boundary === 6) f6++; if (o.wicket) { w++; how[o.wicket.how] = (how[o.wicket.how] ?? 0) + 1; } applyMut(M.m, o);
      } else { s.plan.meter = r.gauss(0, 0.25); const o = sim.runToEnd(); cb++; cpu += o.runsBat; if (o.wicket) cw++; applyMut(M.m, o); }
    }
    if (M.m.result.winner === 0) win++;
  }
  console.log(['CLUB', 'FIRST-CLASS', 'INTERNATIONAL'][d].padEnd(14), lab.padEnd(15), `SR ${(100 * runs / balls).toFixed(0)} avg ${(runs / Math.max(1, w)).toFixed(0)} 4s ${(100 * f4 / balls).toFixed(0)}% 6s ${(100 * f6 / balls).toFixed(0)}% out/ball 1:${(balls / Math.max(1, w)).toFixed(0)} | CPU SR ${(100 * cpu / cb).toFixed(0)} wkt 1:${(cb / Math.max(1, cw)).toFixed(0)} | wins ${win}/${N}`, JSON.stringify(how));
}
