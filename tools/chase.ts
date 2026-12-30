// Plays the arena's stages without a picture, with thumbs of different quality. npx tsx tools/chase.ts [games per floor]
import { Rng } from '../src/core/rng';
import { BallSim } from '../src/sim/ball';
import { aggression, aiPlan, bowlersOf, chooseBowler, setupBall, startOver } from '../src/sim/match';
import { isSpin, repertoire } from '../src/sim/bowling';
import { playerById } from '../src/data/teams';
import { applyMut, canBowl, inn, startNextMut } from '../src/sim/rules';
import { gameSpeed } from '../src/engine/store';
import { ASSIST, goHard, MATCH_ASSIST, MATCH_SIGHT, matchStage, SIGHT, attackOf, daily, dayKey, floor, parOver, Stage, stageMatch, sudden } from '../src/play/stages';
export interface Thumb { name: string; ms: number; aim: number; wit: number }
export const THUMBS: Thumb[] = [{ name: 'beginner', ms: 62, aim: 16, wit: 0.35 }, { name: 'regular', ms: 40, aim: 11, wit: 0.7 }, { name: 'sharp', ms: 24, aim: 7, wit: 0.95 }];
/** What a person would try: a direction the ball allows, away from the men he can see on the map. */
export function choose(s: BallSim, need: number, left: number, wkts: number, r: Rng, T: Thumb): { aim: number; btn: 'ground' | 'loft'; pow: number } {
  const rr = need / Math.max(1, left), b = s.path.bounces[0], x = (b?.x ?? 0) * s.hand; let best = { aim: 0, btn: 'ground' as 'ground' | 'loft', pow: 1 }, bv = -1e9;
  for (let a = -90; a <= 90; a += 15) for (const btn of ['ground', 'loft'] as const) { let near = 60, deep = 60; for (const [i, f] of s.fielders.entries()) { if (!i) continue; const d = Math.abs((Math.atan2(f.x * s.hand, f.y - 1.5) * 180) / Math.PI - a), R = Math.hypot(f.x, f.y - 1.5); if (R > 45) deep = Math.min(deep, d); else if (R > 9) near = Math.min(near, d); }
    const fit = x > 0.25 ? (a >= 0 ? 6 : -14) : x < -0.02 ? (a <= 0 ? 6 : -16) : Math.abs(a) < 50 ? 4 : -6; let v = btn === 'loft' ? Math.min(deep, 32) * 1.1 + fit + (rr > 1.7 ? 18 : rr > 1.15 ? 4 : -22) - (wkts < 2 ? 8 : 0) : Math.min(near, 28) + Math.min(deep, 30) * 0.35 + fit + (rr < 1 ? 10 : 0); v += r.gauss(0, 24 * (1 - T.wit)); if (v > bv) { bv = v; best = { aim: a, btn, pow: btn === 'loft' ? 0.85 : 0.9 }; } }
  return best;
}
export function game(st: Stage, T: Thumb, seed: number, team = 'ind') {
  const L = stageMatch({ ...st, seed }, team), r = new Rng(seed, 99); let runs = 0, over = 1, or = 0; const m = L.m, i = inn(m), sd = st.kind === 'sudden';
  for (let g = 0; g < 400; g++) {
    if (!i.bowler) { const A = attackOf(st), n = Math.floor(i.balls / 6), P = A.slice(0, 4); startOver(L, ([...P.slice(n % P.length), ...P, ...A].find(p => p.id !== i.prev && canBowl(m, p.id)) ?? A.find(p => p.id !== i.prev)!).id); }
    const need = sd ? parOver(over) - or : i.target! - i.runs, left = sd ? 6 - (i.balls % 6) : st.balls - i.balls, s0 = setupBall(L, { plan: aiPlan(L, new Rng(m.cfg.seed, m.totalBalls, i.ballNo, 5)), preset: st.field, autoRun: true, aggr: left <= 2 || need <= left ? 0.9 : 0.75 }); s0.maxDeep = st.deep; s0.assist = ASSIST[st.difficulty]; s0.sight = SIGHT[st.difficulty]; if (left === 1) s0.must = need; const s = new BallSim(s0), c = choose(s, need, left, sd ? 1 : st.wkts - i.wkts, r, T), at = s.tPlay - 0.12 + (r.gauss(0, T.ms) / 1000) * gameSpeed(st.difficulty), tick = Math.max(1, Math.round(at * 240));
    s.input({ tick, kind: 'shot', btn: c.btn, aim: Math.round(c.aim + r.gauss(0, T.aim)), pow: c.pow }); const o = s.runToEnd(), tot = o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0); applyMut(m, o); runs += tot; or += tot;
    if (sd) { if (o.wicket) break; if (o.legal && i.balls % 6 === 0) { if (or < parOver(over)) break; over++; or = 0; } } else if (i.wkts >= st.wkts || i.balls >= st.balls || i.runs >= i.target!) break;
  }
  const won = !sd && i.runs >= i.target!; return { won, runs, balls: i.balls, wkts: i.wkts, overs: over - 1, stars: won ? 1 + (i.wkts ? 0 : 1) + (st.balls - i.balls >= st.spare ? 1 : 0) : 0 };
}
/** a whole match: the thumb bats and bowls, the computer does the rest */
export function match(level: 0 | 1 | 2, overs: number, T: Thumb, seed: number, batFirst = true, me = 'ind') {
  const st = matchStage(level, overs, batFirst, seed, me), L = stageMatch(st, me), r = new Rng(seed, 77), m = L.m; let guard = 0;
  while (!m.result && guard++ < 900) {
    const i = inn(m); if (i.done) { startNextMut(m); continue; } const bat = i.bat === 0; if (!i.bowler) { startOver(L, bat ? chooseBowler(L, r) : (bowlersOf(m.xi[0]).filter(p => canBowl(m, p.id))[r.int(0, 2)] ?? bowlersOf(m.xi[0]).find(p => canBowl(m, p.id))!).id); }
    const c = inn(m), chase = c.target !== null, left = st.balls - c.balls, need = chase ? c.target! - c.runs : left * 2.2, bw = playerById(c.bowler!), h = playerById(c.on[0]).bat; let s: BallSim;
    if (bat) { const s0 = setupBall(L, { autoRun: true, aggr: 0.75 }); s0.assist = MATCH_ASSIST[level]; s0.sight = MATCH_SIGHT[level]; if (chase && left === 1) s0.must = need; s = new BallSim(s0); const q = choose(s, need, left, st.wkts - c.wkts, r, T), at = s.tPlay - 0.12 + (r.gauss(0, T.ms) / 1000) * gameSpeed(level); s.input({ tick: Math.max(1, Math.round(at * 240)), kind: 'shot', btn: q.btn, aim: Math.round(q.aim + r.gauss(0, T.aim)), pow: q.pow }); }
    else { const spin = isSpin(bw.bowl), rep = repertoire(bw), k = [1.9, 1.5, 1.2][level], w = (0.026 + 0.03 * (bw.r.acc / 100)) * [1.35, 1.1, 0.9][level] * k, d = (r.gauss(0, T.ms) / 1000) * 0.85, meter = d < -w * 1.15 ? Math.max(-1, (d + w * 1.15) / 0.24) : d > w * 0.85 ? Math.min(1, (d - w * 0.85) / 0.075) : 0; const late = left < 8 && !spin; s = new BallSim(setupBall(L, { preset: 'balanced', aggr: goHard(level, overs, aggression(m)), plan: { variation: rep[r.chance(0.5) ? 0 : r.int(0, rep.length - 1)], x: (spin ? 0.2 : late ? 0.05 : 0.3) * h + r.gauss(0, 0.05), y: (spin ? 4.3 : late && r.chance(0.6) ? 1.3 : 6.9) + r.gauss(0, 0.3), over: true, meter } })); }
    applyMut(m, s.runToEnd());
  }
  const [a, b] = m.innings.map(q => q); return { won: m.result?.winner === 0, tie: m.result?.winner === null, me: (a.bat === 0 ? a : b), them: (a.bat === 0 ? b : a) };
}
if (process.argv[2] === 'match') { const N = Number(process.argv[3] ?? 60); for (const o of [2, 4, 6, 10]) for (const l of [0, 1, 2] as const) console.log(`${o} overs level ${l}`.padEnd(18), THUMBS.map(T => { const G = Array.from({ length: N }, (_, k) => match(l, o, T, 900 + k * 17, k % 2 === 0)), av = (f: (g: (typeof G)[0]) => number) => G.reduce((x, g) => x + f(g), 0) / N; return `${T.name} ${Math.round(av(g => (g.won ? 100 : 0)))}%  ${av(g => g.me.runs).toFixed(0)}/${av(g => g.me.wkts).toFixed(1)} v ${av(g => g.them.runs).toFixed(0)}/${av(g => g.them.wkts).toFixed(1)}`; }).join('   ')); }
else if (process.argv[1]?.includes('chase')) {
  const N = Number(process.argv[2] ?? 60), pc = (x: number) => String(Math.round(x * 100)).padStart(3) + '%';
  console.log('floor  ask            ' + THUMBS.map(t => t.name.padEnd(20)).join('')); for (const n of [1, 2, 3, 4, 5, 7, 10, 14, 15, 18, 20, 25, 28, 30, 34, 35, 40, 45, 48, 50]) { const st = floor(n); console.log(`${String(n).padStart(3)}  ${st.need} from ${st.balls}`.padEnd(18), `d${st.difficulty}`, THUMBS.map(T => { const G = Array.from({ length: N }, (_, k) => game(floor(n, k + 1), T, 70001 + n * 977 + k * 131)); return (pc(G.filter(g => g.won).length / N) + ' ' + (G.reduce((a, g) => a + g.stars, 0) / N).toFixed(1) + '* ' + (G.reduce((a, g) => a + g.runs, 0) / G.reduce((a, g) => a + g.balls, 0)).toFixed(2)).padEnd(20); }).join('')); }
  const d0 = new Date(2026, 11, 28); console.log('daily'); for (let k = 0; k < 14; k++) { const st = daily(dayKey(new Date(2026, 11, d0.getDate() + k))); console.log(st.name.padEnd(18), `${st.need} from ${st.balls} ${st.attack} ${st.pitch} ${st.field}`.padEnd(34), THUMBS.map(T => pc(Array.from({ length: N }, (_, j) => game(st, { ...T }, st.seed + j)).filter(g => g.won).length / N)).join('  ')); }
  for (const T of THUMBS) { const G = Array.from({ length: N * 4 }, (_, k) => game(sudden(k + 1), T, k + 1)); console.log('sudden', T.name, 'runs', (G.reduce((a, g) => a + g.runs, 0) / G.length).toFixed(1), 'overs', (G.reduce((a, g) => a + g.overs, 0) / G.length).toFixed(2), 'best', Math.max(...G.map(g => g.runs))); }
}
