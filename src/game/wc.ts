// World Cup: seeded draw, two groups of six, net run rate, knock-outs, player statistics.
import { Rng } from '../core/rng';
import { TEAMS } from '../data/teams';
import { GROUNDS } from '../data/grounds';
import type { MatchConfig } from '../core/types';
import type { MatchState } from '../sim/rules';

export interface Fixture { a: string; b: string; round: number; stage: 'group' | 'semi' | 'final'; ground: string; seed: number; res: null | { ar: number; aw: number; ab: number; br: number; bw: number; bb: number; win: string | null; so?: boolean } }
export interface Stat { id: string; r: number; b: number; w: number; c: number; hs: number; bb: [number, number] }
export interface Cup { seed: number; user: string; overs: number; difficulty: 0 | 1 | 2; groups: [string[], string[]]; fx: Fixture[]; round: number; stats: Record<string, Stat>; champion: string | null }
export interface Row { t: string; p: number; w: number; l: number; tie: number; pts: number; nrr: number }

const strength = (id: string) => { const t = TEAMS.find(q => q.id === id)!; return t.players.slice(0, 13).reduce((s, p) => s + Math.max(p.r.vPace, p.r.skill), 0); };
export function newCup(user: string, overs: number, difficulty: 0 | 1 | 2, seed: number): Cup {
  const r = new Rng(seed, 500), rank = TEAMS.map(t => t.id).sort((a, b) => strength(b) - strength(a)), g: [string[], string[]] = [[], []];
  for (let i = 0; i < 12; i += 2) { const p = r.shuffle([rank[i], rank[i + 1]]); g[0].push(p[0]); g[1].push(p[1]); }
  const fx: Fixture[] = []; const gs = r.shuffle(GROUNDS.filter(q => q.id !== 'meridian').map(q => q.id)); let k = 0;
  g.forEach(t => { const l = [...t]; for (let rd = 0; rd < 5; rd++) { for (let i = 0; i < 3; i++) fx.push({ a: l[i], b: l[5 - i], round: rd, stage: 'group', ground: gs[k++ % gs.length], seed: r.int(1, 1e9), res: null }); l.splice(1, 0, l.pop()!); } }); // circle method: everyone plays everyone once
  return { seed, user, overs, difficulty, groups: g, fx, round: 0, stats: {}, champion: null };
}
/** Net run rate: runs per over scored minus conceded. A side bowled out is charged its full quota of overs. */
export function nrr(f: { r: number; b: number; w: number }[], a: { r: number; b: number; w: number }[], overs: number): number {
  const rt = (x: { r: number; b: number; w: number }[]) => { let r = 0, b = 0; for (const q of x) { r += q.r; b += q.w >= 10 ? overs * 6 : q.b; } return b ? r / (b / 6) : 0; }; return rt(f) - rt(a);
}
export function table(c: Cup, g: 0 | 1): Row[] {
  return c.groups[g].map((t): Row => { const F: { r: number; b: number; w: number }[] = [], A: typeof F = []; let p = 0, w = 0, l = 0, tie = 0; for (const f of c.fx) { if (f.stage !== 'group' || !f.res || (f.a !== t && f.b !== t)) continue; p++; const R = f.res, me = f.a === t; F.push(me ? { r: R.ar, b: R.ab, w: R.aw } : { r: R.br, b: R.bb, w: R.bw }); A.push(me ? { r: R.br, b: R.bb, w: R.bw } : { r: R.ar, b: R.ab, w: R.aw }); if (R.win === t) w++; else if (R.win === null) tie++; else l++; } return { t, p, w, l, tie, pts: w * 2 + tie, nrr: nrr(F, A, c.overs) }; })
    .sort((x, y) => y.pts - x.pts || y.nrr - x.nrr || y.w - x.w);
}
export const roundFx = (c: Cup) => c.fx.filter(f => f.round === c.round);
export const userFx = (c: Cup) => roundFx(c).find(f => !f.res && (f.a === c.user || f.b === c.user)) ?? null;
export function cfgFor(c: Cup, f: Fixture, human: boolean): MatchConfig {
  const lab = f.stage === 'group' ? `WORLD CUP  GROUP ${c.groups[0].includes(f.a) ? 'A' : 'B'}` : f.stage === 'semi' ? 'WORLD CUP SEMI-FINAL' : 'WORLD CUP FINAL';
  return { format: 'od', overs: c.overs, days: 1, teams: [f.a, f.b], ground: f.ground, night: f.stage !== 'group' || f.seed % 3 === 0, difficulty: c.difficulty, human: human ? (f.a === c.user ? 0 : 1) : null, freeHit: true, seed: f.seed, label: lab, knockout: f.stage !== 'group' };
}
/** Record a finished match (result and player statistics). `so` = winner decided by a Super Over. */
export function record(c: Cup, f: Fixture, m: MatchState, so: string | null = null) {
  const get = (t: 0 | 1) => m.innings.find(i => i.bat === t)!, a = get(0), b = get(1), w = so ?? (m.result!.winner === null ? null : m.cfg.teams[m.result!.winner]);
  f.res = { ar: a.runs, aw: a.wkts, ab: a.balls, br: b.runs, bw: b.wkts, bb: b.balls, win: w, so: !!so };
  for (const i of m.innings) { for (const k of Object.values(i.bats)) { if (!k.in) continue; const s = (c.stats[k.id] ??= { id: k.id, r: 0, b: 0, w: 0, c: 0, hs: 0, bb: [0, 0] }); s.r += k.r; s.b += k.b; s.hs = Math.max(s.hs, k.r); } for (const k of Object.values(i.bowls)) { const s = (c.stats[k.id] ??= { id: k.id, r: 0, b: 0, w: 0, c: 0, hs: 0, bb: [0, 0] }); s.w += k.w; s.c += k.r; if (k.w > s.bb[0] || (k.w === s.bb[0] && k.r < s.bb[1])) s.bb = [k.w, k.r]; } }
}
/** When a round is complete, move on and create the next knock-out fixtures. */
export function advance(c: Cup) {
  if (roundFx(c).some(f => !f.res)) return; const r = new Rng(c.seed, c.round, 9);
  if (c.round === 4) { const A = table(c, 0), B = table(c, 1); c.fx.push({ a: A[0].t, b: B[1].t, round: 5, stage: 'semi', ground: 'jacaranda', seed: r.int(1, 1e9), res: null }, { a: B[0].t, b: A[1].t, round: 5, stage: 'semi', ground: 'saraswati', seed: r.int(1, 1e9), res: null }); }
  if (c.round === 5) { const s = c.fx.filter(f => f.stage === 'semi'); c.fx.push({ a: s[0].res!.win!, b: s[1].res!.win!, round: 6, stage: 'final', ground: 'meridian', seed: r.int(1, 1e9), res: null }); }
  if (c.round === 6) { c.champion = c.fx.find(f => f.stage === 'final')!.res!.win; }
  if (c.round < 6) c.round++;
}
/** One over a side, two wickets, best hitters first. */
export function superOverCfg(cfg: MatchConfig, xi: [string[], string[]], n: number, order: (ids: string[]) => string[]): MatchConfig { return { ...cfg, overs: 1, superOver: true, xi: [order(xi[0]), order(xi[1])], seed: cfg.seed + 101 * (n + 1), label: 'SUPER OVER' }; }
