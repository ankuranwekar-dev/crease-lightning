// Plays CPU-v-CPU cricket through the full physics engine and compares the statistics with real cricket.
import { Rng } from '../src/core/rng';
import { TEAMS } from '../src/data/teams';
import { GROUNDS } from '../src/data/grounds';
import { autoStep, createMatch } from '../src/sim/match';
import type { BallOutcome, MatchConfig } from '../src/core/types';

const args = process.argv.slice(2), N = +(args[1] ?? 24), fmt = args[0] ?? 'od50';
const over = fmt === 'test' ? 90 : +(fmt.slice(2) || 50);
const r = new Rng(+(args[2] ?? 5));
const how: Record<string, number> = {}, first: number[] = [], inns: { r: number; w: number; b: number }[] = [], results: Record<string, number> = {}, wins: Record<string, number> = {}, cnt: Record<string, number> = {};
let balls = 0, runs = 0, dots = 0, f4 = 0, f6 = 0, ex = 0, wd = 0, nb = 0, false_ = 0, drops = 0, catches = 0; const t0 = Date.now();
const L: Record<string, { b: number; r: number; w: number; m: number }> = {}; const region: Record<string, number> = {}; const cont: Record<string, number> = {}; const shot: Record<string, [number, number, number]> = {};
const typ: Record<string, number> = {}; const caughtBy: Record<string, number> = {}; let r1 = 0, r2 = 0, r3 = 0; let hitSt = 0, pc = 0;
const bucket = (o: BallOutcome, spin: boolean) => (spin ? 'spin' : o.length < 5 ? '1 <5m half-volley' : o.length < 6 ? '2 5-6m full' : o.length < 8 ? '3 6-8m good' : o.length < 9 ? '4 8-9m back of' : '5 >9m short');
for (let k = 0; k < N; k++) {
  const [a, b] = r.shuffle(TEAMS.map(t => t.id)).slice(0, 2), g = GROUNDS[k % GROUNDS.length];
  const cfg: MatchConfig = { format: fmt === 'test' ? 'test' : 'od', overs: over, days: 5, teams: [a, b], ground: g.id, night: false, difficulty: 1, human: null, freeHit: true, seed: 1000 + k * 17 + +(args[2] ?? 5) };
  const M = createMatch(cfg), rg = new Rng(cfg.seed, 3);
  let guard = 0;
  while (!M.m.result && guard++ < 9000) {
    const spin = (() => { const i = M.m.innings[M.m.cur]; return i.bowler ? i.bowler : ''; })();
    const o = autoStep(M, rg); if (!o) continue;
    const p = TEAMS.flatMap(t => t.players).find(q => q.id === spin)!; const sp = p.r.kmh < 105;
    balls++; const tot = o.runsBat + o.extras.reduce((s, e) => s + e.runs, 0); runs += tot; if (!tot) dots++; if (o.boundary === 4) f4++; if (o.boundary === 6) f6++; ex += tot - o.runsBat;
    if (o.runsBat === 1) r1++; if (o.runsBat === 2) r2++; if (o.runsBat === 3) r3++;
    if (o.extras.some(e => e.kind === 'wide')) wd++; if (o.extras.some(e => e.kind === 'noball')) nb++;
    if (!sp) { pc++; if (Math.abs(o.xStumps) < 0.15 && o.zStumps < 0.747) hitSt++; }
    const isF = o.contact === 'edge' || o.contact === 'inside-edge' || o.contact === 'top-edge' || o.contact === 'glove' || (o.shot && (o.contact === 'none' || o.contact === 'pad')); if (isF) false_++;
    cont[o.contact] = (cont[o.contact] ?? 0) + 1; if (o.dropped) drops++;
    const q = (L[bucket(o, sp)] ??= { b: 0, r: 0, w: 0, m: 0 }); q.b++; q.r += o.runsBat; if (isF) q.m++;
    const sh = (shot[o.shot ?? 'LEAVE'] ??= [0, 0, 0]); sh[0]++; sh[1] += o.runsBat;
    if (o.wicket) { how[o.wicket.how] = (how[o.wicket.how] ?? 0) + 1; if (o.wicket.bowlerCredit) q.w++; { const kk = (sp ? 'S ' : 'P ') + o.wicket.how + (o.wicket.how === 'caught' ? ' ' + (/DOWN|LOFT|OVER|SLOG|AIR|PICK|HOOK|UPPER|RAMP/.test(o.shot ?? '') ? 'loft' : /DEF/.test(o.shot ?? '') ? 'def' : 'ground') : ''); typ[kk] = (typ[kk] ?? 0) + 1; } sh[2]++; if (o.wicket.how === 'caught') { catches++; const key = o.contact; caughtBy[key] = (caughtBy[key] ?? 0) + 1; } }
    if (o.region && o.runsBat) region[o.region] = (region[o.region] ?? 0) + o.runsBat;
  }
  M.m.innings.forEach((i, n) => { if (n === 0) first.push(i.runs); if (i.done !== 'target' && i.done !== 'time' || i.wkts === 10) inns.push({ r: i.runs, w: i.wkts, b: i.balls }); });
  const R = M.m.result!; results[R ? R.type : 'none'] = (results[R ? R.type : 'none'] ?? 0) + 1; for (const t of [a, b]) cnt[t] = (cnt[t] ?? 0) + 1; if (R?.winner != null) { const w = [a, b][R.winner]; wins[w] = (wins[w] ?? 0) + 1; }
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1), pct = (v: number, t = balls) => (100 * v / t).toFixed(1) + '%';
const W = Object.values(how).reduce((a, b) => a + b, 0);
console.log(`${fmt} x${N}: ${balls} balls in ${((Date.now() - t0) / 1000).toFixed(1)}s (${((Date.now() - t0) / balls).toFixed(2)} ms/ball)`);
console.log('first innings mean', mean(first).toFixed(0), 'sd', Math.sqrt(mean(first.map(x => (x - mean(first)) ** 2))).toFixed(0), first.join(' '));
console.log('completed innings mean', mean(inns.map(i => i.r)).toFixed(0), 'wkts', mean(inns.map(i => i.w)).toFixed(1), 'overs', mean(inns.map(i => i.b / 6)).toFixed(0));
console.log('run rate', (runs / balls * 6).toFixed(2), 'runs/wkt', (runs / W).toFixed(1), 'balls/wkt', (balls / W).toFixed(0), 'dots', pct(dots), '1s', pct(r1), '2s', pct(r2), '3s', pct(r3), '4s', pct(f4), '6s', pct(f6), 'extras', pct(ex, runs), 'wides', pct(wd), 'nb', pct(nb));
console.log('dismissals', Object.entries(how).map(([k, v]) => `${k} ${pct(v, W)}`).join('  '), '| catches off', JSON.stringify(caughtBy), 'dropped', pct(drops, drops + catches));
console.log('types', Object.entries(typ).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' | '));
console.log('false shots', pct(false_), 'contact', Object.entries(cont).map(([k, v]) => `${k} ${pct(v)}`).join(' '), '| pace hitting stumps', pct(hitSt, pc));
for (const k of Object.keys(L).sort()) { const q = L[k]; console.log(k.padEnd(20), pct(q.b).padStart(6), 'ER', (q.r / q.b * 6).toFixed(2), 'avg', (q.r / q.w).toFixed(1), 'SR', (q.b / q.w).toFixed(0), 'false', pct(q.m, q.b)); }
console.log('regions', Object.entries(region).map(([k, v]) => `${k} ${pct(v, Object.values(region).reduce((a, b) => a + b, 0))}`).join('  '));
if (args.includes('-s')) for (const [k, v] of Object.entries(shot).sort((a, b) => b[1][0] - a[1][0])) console.log(k.padEnd(28), pct(v[0]), 'rpb', (v[1] / v[0]).toFixed(2), 'w%', (100 * v[2] / v[0]).toFixed(1));
console.log('results', JSON.stringify(results), 'win%', Object.keys(cnt).sort().map(t => `${t} ${wins[t] ?? 0}/${cnt[t]}`).join(' '));
