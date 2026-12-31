// Plays the World Tour's thirty jobs without a picture, with thumbs of different quality. npx tsx tools/tour.ts [games per job] [job id]
import { Rng } from '../src/core/rng';
import { BallSim } from '../src/sim/ball';
import { aggression, aiPlan, setupBall, startOver } from '../src/sim/match';
import { isSpin, repertoire } from '../src/sim/bowling';
import { playerById } from '../src/data/teams';
import { applyMut, canBowl, inn } from '../src/sim/rules';
import { gameSpeed } from '../src/engine/store';
import { ASSIST, attackOf, goHard, SIGHT, stageMatch } from '../src/play/stages';
import { bowlAggr, bowling, cleanHit, compass, Entry, judge, Mission, MISSIONS, missionStage, Spot, spotAt, starsWon, through } from '../src/play/tour';
import { choose, THUMBS, Thumb } from './chase';

/** what a person who has read the job would try */
function stroke(m: Mission, s: BallSim, log: Entry[], spots: Spot[], need: number, left: number, wkts: number, r: Rng, T: Thumb): { aim: number; btn: 'ground' | 'loft'; pow: number } {
  const g = m.goal, b = s.path.bounces[0], x = (b?.x ?? 0) * s.hand, line = x > 0.25 ? 30 : x < -0.02 ? -35 : 0;
  if (r.next() > T.wit) return choose(s, need, left, wkts, r, T);
  if (g.k === 'targets') { const q = spots.map(k => ({ k, a: (Math.atan2(k.x, k.y - 1.5) * 180) / Math.PI })).sort((a, b) => Math.abs(a.a - line) - Math.abs(b.a - line))[0]; return { aim: q.a, btn: 'ground', pow: 0.85 }; }
  if (g.k === 'sixes') return { aim: choose(s, 36, 6, 9, r, T).aim, btn: 'loft', pow: 1 };
  if (g.k === 'timing' || g.k === 'survive') return { aim: choose(s, 1, 12, 1, r, T).aim, btn: 'ground', pow: g.k === 'survive' ? 0.35 : 0.6 };
  if (g.k === 'deck') return { aim: choose(s, 6, 12, 1, r, T).aim, btn: 'ground', pow: 1 };
  if (g.k === 'compass') { const c = compass(log), want = [65, 0, -65].filter((_, i) => c[i] < g.n); return { aim: want.sort((a, b) => Math.abs(a - line) - Math.abs(b - line))[0] ?? 0, btn: 'ground', pow: 0.8 }; }
  return choose(s, need, left, wkts, r, T);
}

const men = (s: BallSim) => s.fielders.filter((_, i) => i > 1).map(p => ({ x: p.x * s.hand, y: p.y }));
export function play(m: Mission, T: Thumb, salt: number) {
  const st = missionStage(m, salt), L = stageMatch(st, 'ind'), r = new Rng(salt * 31 + 5, 99), M = L.m, i = inn(M), d = st.difficulty, job = bowling(m.goal), log: Entry[] = [];
  let n = 0, spots: Spot[] = [];
  for (let g = 0; g < 200; g++) {
    if (!i.bowler) { const A = attackOf(job ? { ...st, op: 'ind', difficulty: 1 } : st), o = Math.floor(i.balls / 6), P = A.slice(0, 4); startOver(L, ([...P.slice(o % P.length), ...P, ...A].find(p => p.id !== i.prev && canBowl(M, p.id)) ?? A.find(p => p.id !== i.prev)!).id); }
    const used = log.filter(e => e.legal).length, left = m.balls - used, V = judge(m, log), need = Math.max(0, V.of - V.have), h = playerById(i.on[0]).bat;
    let s: BallSim; let loft = false;
    if (!job) {
      const s0 = setupBall(L, { plan: aiPlan(L, new Rng(M.cfg.seed, M.totalBalls, i.ballNo, 5)), preset: st.field, autoRun: true, aggr: m.goal.k === 'chase' && (left <= 2 || need <= left) ? 0.9 : 0.75 });
      s0.maxDeep = st.deep; s0.assist = ASSIST[d]; s0.sight = SIGHT[d]; if (left === 1 && m.goal.k === 'chase') s0.must = need; s = new BallSim(s0);
      if (m.goal.k === 'targets') while (spots.length < 2) spots.push(spotAt(st.seed, n++, s0.ground.rx, s0.ground.ry, men(s)));
      const c = stroke(m, s, log, spots, need, left, m.wkts - i.wkts, r, T), at = s.tPlay - 0.12 + (r.gauss(0, T.ms) / 1000) * gameSpeed(d);
      loft = c.btn === 'loft'; s.input({ tick: Math.max(1, Math.round(at * 240)), kind: 'shot', btn: c.btn, aim: Math.round(c.aim + r.gauss(0, T.aim)), pow: c.pow });
    } else {
      const bw = playerById(i.bowler!), spin = isSpin(bw.bowl), rep = repertoire(bw), k = [1.9, 1.5, 1.2][d], w = (0.026 + 0.03 * (bw.r.acc / 100)) * [1.35, 1.1, 0.9][d] * k, t = (r.gauss(0, T.ms) / 1000) * 0.85;
      const meter = t < -w * 1.15 ? Math.max(-1, (t + w * 1.15) / 0.24) : t > w * 0.85 ? Math.min(1, (t - w * 0.85) / 0.075) : 0, late = m.goal.k !== 'wickets' && left < 8 && !spin, attack = m.goal.k === 'wickets';
      const s0 = setupBall(L, { preset: m.field, aggr: m.goal.k === 'defend' ? goHard(d, st.balls / 6, aggression(M)) : bowlAggr(m.goal, d), plan: { variation: rep[r.chance(0.5) ? 0 : r.int(0, rep.length - 1)], x: (spin ? 0.2 : late ? 0.05 : attack ? 0.12 : 0.3) * h + r.gauss(0, 0.05), y: (spin ? (attack ? 3.6 : 4.3) : late && r.chance(0.6) ? 1.3 : attack ? 5.6 : 6.9) + r.gauss(0, 0.3), over: true, meter } });
      s0.maxDeep = st.deep; s = new BallSim(s0);
    }
    const line: [number, number][] = [], h2 = s.hand; let lit = -1;
    while (!s.done) { s.step(); if (s.liveT >= 0 && s.bat?.ball) { const b = s.ball; if (s.tick % 8 === 0) line.push([b.x, b.y]); if (lit < 0) lit = spots.findIndex(k => through(b, k, h2)); } }
    const o = s.outcome, p = line.find(([x, y]) => Math.hypot(x, y - 1.5) > 18) ?? line[line.length - 1];
    log.push({ runs: o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0), off: o.runsBat, four: o.boundary === 4, six: o.boundary === 6, wicket: !!o.wicket, legal: o.legal, loft, clean: cleanHit(s), zone: lit >= 0, az: s.bat?.ball && p ? (Math.atan2(p[0] * h2, p[1] - 1.5) * 180) / Math.PI : null });
    if (lit >= 0) spots[lit] = spotAt(st.seed, n++, s.s.ground.rx, s.s.ground.ry, men(s));
    applyMut(M, o);
    const now = judge(m, log); if (now.done || now.failed) break;
  }
  const v = judge(m, log); return { done: v.done, stars: starsWon(m, log), balls: log.length };
}

if (process.argv[1]?.includes('tour')) {
  const N = Number(process.argv[2] ?? 40), only = process.argv[3];
  console.log('job'.padEnd(14) + 'goal'.padEnd(16) + THUMBS.map(t => t.name.padEnd(16)).join(''));
  for (const m of MISSIONS.filter(q => !only || q.id.startsWith(only))) {
    const g = `${m.goal.k} ${'n' in m.goal ? m.goal.n : ''}/${m.balls} d${m.difficulty}`;
    console.log(m.id.padEnd(14) + g.padEnd(16) + THUMBS.map(T => { const G = Array.from({ length: N }, (_, k) => play(m, T, k + 1)); return `${String(Math.round((G.filter(x => x.done).length / N) * 100)).padStart(3)}% ${(G.reduce((a, x) => a + x.stars, 0) / Math.max(1, G.filter(x => x.done).length)).toFixed(1)}*`.padEnd(16); }).join(''));
  }
}
