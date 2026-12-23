// Where do clean strokes go and who stops them?
import { Rng } from '../src/core/rng';
import { createMatch, autoStep, setupBall } from '../src/sim/match';
import { BallSim } from '../src/sim/ball';
import { inn, applyMut } from '../src/sim/rules';
const want = process.argv[2] ?? 'DRIVE', S = +(process.argv[3] ?? 5); const T: Record<string, number> = {}; let n = 0, lines: string[] = [];
for (let k = 0; k < S; k++) {
  const M = createMatch({ format: process.argv[4] === 'test' ? 'test' : 'od', overs: process.argv[4] === 'test' ? 90 : 50, days: 5, teams: ['ind', 'aus'], ground: 'jacaranda', night: false, difficulty: 1, human: null, freeHit: true, seed: 50 + k }); const r = new Rng(k);
  while (!M.m.result) {
    const i = inn(M.m); if (!i.bowler || i.done) { autoStep(M, r); continue; }
    const s = setupBall(M), sim = new BallSim(s), o = sim.runToEnd(), b = sim.bat;
    if (b && b.shot.name.includes(want)) { n++; const st = sim.events.find(e => e.type === 'stop' || e.type === 'catch' || e.type === 'four' || e.type === 'six' || e.type === 'misfield'); const key = `${b.kind === 'middle' || b.kind === 'off-centre' ? 'hit' : b.kind} ${st ? st.type + ':' + (st.who !== undefined ? sim.fielders[st.who].pos : '') : '-'}`; T[key] = (T[key] ?? 0) + 1;
      lines.push(`${s.bowler.r.kmh | 0} sc${b.speed.toFixed(0)} az${b.az.toFixed(0)} el${b.el.toFixed(0)} ${st ? st.type + ':' + (st.who !== undefined ? sim.fielders[st.who].pos : '') + ' @' + (st.t - b.t).toFixed(1) + 's d' + Math.hypot(st.x!, st.y! - 1.5).toFixed(0) : ''} len${o.length.toFixed(1)} ${o.contact} saf ${sim.safety.toFixed(1)} runs ${o.runsBat} F[${s.preset} ${s.maxDeep}]`); }
    applyMut(M.m, o);
  }
}
console.log(n, Object.entries(T).sort((a, b) => b[1] - a[1]).slice(0, 14)); console.log(lines.filter((_, i) => i % Math.ceil(n / +(process.argv[5] ?? 30)) === 0).join('\n'));
