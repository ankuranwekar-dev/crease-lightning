import { describe, expect, it } from 'vitest';
import type { BallOutcome, ExtraKind, HowOut, MatchConfig } from '../src/core/types';
import { applyBall, bowlerIn, canBowl, declare, followOnLead, inn, MatchState, newMatch, nextDay, oversStr, quota, resultText, startNext, startNextMut } from '../src/sim/rules';
import { nrr, newCup, table, record, advance, roundFx, cfgFor } from '../src/game/wc';
import { TEAMS } from '../src/data/teams';

const ids = (p: string) => Array.from({ length: 11 }, (_, i) => p + i);
const cfg = (o: Partial<MatchConfig> = {}): MatchConfig => ({ format: 'od', overs: 10, days: 1, teams: ['ind', 'aus'], ground: 'jacaranda', night: false, difficulty: 1, human: null, freeHit: true, seed: 1, ...o });
const mk = (o: Partial<MatchConfig> = {}) => { const m = newMatch(cfg(o), [ids('a'), ids('b')], { winner: 0, bat: true }); bowlerIn(inn(m), 'b10'); m.phase = 'play'; return m; };
const o = (x: Partial<BallOutcome> = {}): BallOutcome => ({ runsBat: 0, extras: [], boundary: 0, wicket: null, legal: true, crossed: false, kmh: 130, shot: null, timing: null, contact: 'none', length: 7, line: 0, region: null, carry: 0, thirdUmpire: false, dropped: null, turn: 0, swing: 0, zStumps: 1, xStumps: 0, lbw: null, exit: 0, ...x });
const runs = (n: number) => o({ runsBat: n, crossed: n % 2 === 1 }), ex = (kind: ExtraKind, r: number, x: Partial<BallOutcome> = {}) => o({ extras: [{ kind, runs: r }], legal: kind === 'bye' || kind === 'legbye', ...x });
const out = (how: HowOut, x: Partial<BallOutcome> = {}, st = true) => o({ wicket: { how, outStriker: st, fielder: how === 'caught' || how === 'stumped' ? 'b1' : null, bowlerCredit: how !== 'runout' }, ...x });
const play = (m: MatchState, bs: BallOutcome[]) => { let k = 0; for (const b of bs) { if (!inn(m).bowler) bowlerIn(inn(m), ['b10', 'b9'][++k % 2]); m = applyBall(m, b); } return m; };
const over = (m: MatchState, b: () => BallOutcome = () => o(), w?: string) => { bowlerIn(inn(m), w ?? (inn(m).prev === 'b10' ? 'b9' : 'b10')); for (let i = 0; i < 6 && !inn(m).done; i++) m = applyBall(m, b()); return m; };

describe('scoring', () => {
  it.each([0, 1, 2, 3, 4, 6])('%i off the bat', n => { const m = applyBall(mk(), o({ runsBat: n, crossed: n === 1 || n === 3, boundary: n === 4 ? 4 : n === 6 ? 6 : 0 })), i = inn(m); expect(i.runs).toBe(n); expect(i.bats.a0.r).toBe(n); expect(i.bats.a0.b).toBe(1); expect(i.balls).toBe(1); expect(i.bowls.b10.r).toBe(n); expect(i.on[0]).toBe(n === 1 || n === 3 ? 'a1' : 'a0'); });
  it('does not change the state it is given', () => { const m = mk(), s = JSON.stringify(m); applyBall(m, runs(4)); expect(JSON.stringify(m)).toBe(s); });
  it('counts fours and sixes', () => { const i = inn(play(mk(), [o({ runsBat: 4, boundary: 4 }), o({ runsBat: 6, boundary: 6 }), runs(4)])); expect([i.bats.a0.f4, i.bats.a0.f6]).toEqual([1, 1]); });
  it('swaps ends after an over', () => { expect(inn(over(mk())).on).toEqual(['a1', 'a0']); });
  it('a single off the last ball keeps the strike', () => { const m = play(mk(), [o(), o(), o(), o(), o(), runs(1)]); expect(inn(m).on[0]).toBe('a0'); });
  it('a maiden needs no bat runs, wides or no-balls', () => { expect(inn(over(mk())).bowls.b10.m).toBe(1); const m = play(mk(), [o(), o(), ex('wide', 1), o(), o(), o(), o()]); expect(inn(m).bowls.b10.m).toBe(0); expect(inn(m).balls).toBe(6); });
  it('byes and leg-byes do not spoil a maiden', () => { const m = play(mk(), [o(), ex('bye', 4), ex('legbye', 1, { crossed: true }), o(), o(), o()]); expect(inn(m).bowls.b10.m).toBe(1); expect(inn(m).bowls.b10.r).toBe(0); expect(inn(m).runs).toBe(5); });
});
describe('extras', () => {
  it.each([['wide', 1, 1, 0, 0, 1], ['wide', 5, 5, 0, 0, 5], ['noball', 1, 1, 0, 1, 1], ['bye', 2, 2, 1, 1, 0], ['legbye', 3, 3, 1, 1, 0]] as [ExtraKind, number, number, number, number, number][])('%s %i', (k, r, total, legal, faced, conceded) => { const i = inn(applyBall(mk(), ex(k, r))); expect(i.runs).toBe(total); expect(i.balls).toBe(legal); expect(i.bats.a0.b).toBe(faced); expect(i.bowls.b10.r).toBe(conceded); expect(i.ex[k]).toBe(r); expect(i.bats.a0.r).toBe(0); });
  it('no-ball hit for four: five to the total, four to the batter', () => { const i = inn(applyBall(mk(), o({ runsBat: 4, boundary: 4, legal: false, extras: [{ kind: 'noball', runs: 1 }] }))); expect([i.runs, i.bats.a0.r, i.balls, i.bowls.b10.r]).toEqual([5, 4, 0, 5]); });
  it('free hit follows a no-ball, survives a wide, and ends after a legal ball', () => { let m = applyBall(mk(), ex('noball', 1)); expect(inn(m).freeHit).toBe(true); m = applyBall(m, ex('wide', 1)); expect(inn(m).freeHit).toBe(true); m = applyBall(m, o()); expect(inn(m).freeHit).toBe(false); });
  it('no free hit in Tests or when switched off', () => { expect(inn(applyBall(mk({ format: 'test', overs: 90, days: 5 }), ex('noball', 1))).freeHit).toBe(false); expect(inn(applyBall(mk({ freeHit: false }), ex('noball', 1))).freeHit).toBe(false); });
});
describe('wickets', () => {
  it.each(['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'] as HowOut[])('%s: bowler credited, new batter on strike', h => { const i = inn(applyBall(mk(), out(h))); expect(i.wkts).toBe(1); expect(i.bowls.b10.w).toBe(1); expect(i.on).toEqual(['a2', 'a1']); expect(i.bats.a0.out!.how).toBe(h); expect(i.fow[0]).toMatchObject({ w: 1, id: 'a0' }); });
  it('run out is not credited to the bowler', () => { expect(inn(applyBall(mk(), out('runout'))).bowls.b10.w).toBe(0); });
  it('new batter takes strike even if they crossed before the catch', () => { expect(inn(applyBall(mk(), out('caught', { crossed: true }))).on).toEqual(['a2', 'a1']); });
  it.each([[true, false, ['a2', 'a1']], [true, true, ['a1', 'a2']], [false, false, ['a0', 'a2']], [false, true, ['a2', 'a0']]] as [boolean, boolean, string[]][])('run out: striker out %s, survivor changed ends %s', (st, cr, on) => { expect(inn(applyBall(mk(), out('runout', { crossed: cr, runsBat: 0 }, st))).on).toEqual(on); });
  it('wicket with the last ball of an over: new batter is at the non-striker end', () => { const m = play(mk(), [o(), o(), o(), o(), o(), out('bowled')]); expect(inn(m).on).toEqual(['a1', 'a2']); });
  it('stumped off a wide: wicket, a run, no ball faced', () => { const i = inn(applyBall(mk(), out('stumped', { extras: [{ kind: 'wide', runs: 1 }], legal: false }))); expect([i.wkts, i.runs, i.balls, i.bats.a0.b, i.bowls.b10.w]).toEqual([1, 1, 0, 0, 1]); });
  it('run out off a no-ball: counts, bowler gets nothing', () => { const i = inn(applyBall(mk(), out('runout', { runsBat: 1, extras: [{ kind: 'noball', runs: 1 }], legal: false }))); expect([i.wkts, i.runs, i.balls, i.bowls.b10.w]).toEqual([1, 2, 0, 0]); });
  it('runs completed before a run out count', () => { expect(inn(applyBall(mk(), out('runout', { runsBat: 1 }))).runs).toBe(1); });
  it('all out ends the innings at ten wickets', () => { let m = mk(); for (let i = 0; i < 10; i++) { if (!inn(m).bowler) bowlerIn(inn(m), i > 5 ? 'b9' : 'b10'); m = applyBall(m, out('bowled')); } expect(inn(m).done).toBe('allout'); expect(inn(m).wkts).toBe(10); });
});
describe('one-day conditions', () => {
  it('quota is a fifth of the overs', () => { expect([5, 10, 20, 50].map(v => quota(cfg({ overs: v })))).toEqual([1, 2, 4, 10]); });
  it('no consecutive overs, no exceeding the quota', () => { let m = over(mk(), undefined, 'b10'); expect(canBowl(m, 'b10')).toBe(false); expect(canBowl(m, 'b9')).toBe(true); m = over(m, undefined, 'b9'); expect(canBowl(m, 'b10')).toBe(true); m = over(m, undefined, 'b10'); m = over(m, undefined, 'b9'); expect(canBowl(m, 'b10')).toBe(false); });
  const set = (r: number) => { let m = mk({ overs: 1 }); m = play(m, [runs(0), runs(0), runs(0), runs(0), runs(0), o({ runsBat: r })]); expect(inn(m).done).toBe('overs'); m = startNext(m); bowlerIn(inn(m), 'a10'); return m; };
  it('target is one more than the first innings', () => { expect(inn(set(6)).target).toBe(7); });
  it('win by wickets the moment the target is passed', () => { const m = play(set(3), [runs(4)]); expect(m.result).toMatchObject({ winner: 1, type: 'wickets', margin: 10 }); expect(resultText(m, ['India', 'Australia'])).toBe('AUSTRALIA WON BY 10 WICKETS'); });
  it('win by runs', () => { const m = play(set(6), Array.from({ length: 6 }, () => o())); expect(m.result).toMatchObject({ winner: 0, type: 'runs', margin: 6 }); });
  it('tie when level at the end', () => { expect(play(set(6), [runs(6), o(), o(), o(), o(), o()]).result!.type).toBe('tie'); });
  it('a wide can win it', () => { expect(play(set(0), [ex('wide', 1)]).result).toMatchObject({ winner: 1, type: 'wickets' }); });
  it('last-ball four when one is needed', () => { expect(play(set(3), [o(), o(), o(), o(), o(), o({ runsBat: 4, boundary: 4 })]).result).toMatchObject({ winner: 1 }); });
  it('Super Over ends at two wickets', () => { let m = mk({ overs: 1, superOver: true }); m = play(m, [out('bowled'), out('caught')]); expect(inn(m).done).toBe('allout'); });
});
describe('Test matches', () => {
  const T = (x: Partial<MatchConfig> = {}) => mk({ format: 'test', overs: 90, days: 5, ...x });
  const end = (m: MatchState, r: number, why: 'allout' | 'declared' = 'allout') => { const i = inn(m); i.runs = r; if (why === 'declared') return declare(m); i.wkts = 9; if (!i.bowler) bowlerIn(i, i.bat ? 'a10' : 'b10'); return applyBall(m, out('bowled')); };
  it('follow-on needs a lead of 200 over five days, 100 in the compact game', () => { expect([followOnLead(cfg({ format: 'test', overs: 90 })), followOnLead(cfg({ format: 'test', overs: 30 }))]).toEqual([200, 100]); });
  it.each([[199, false], [200, true]])('lead of %i: follow-on available %s', (l, a) => { let m = end(T(), 400); m = startNext(m); m = end(m, 400 - l); expect(m.canFollowOn).toBe(a); });
  it('enforcing it sends the same side in again', () => { let m = startNext(end(T(), 500)); m = end(m, 150); m = startNext(m, true); expect(inn(m).bat).toBe(1); expect(inn(m).followOn).toBe(true); });
  it('innings victory', () => { let m = startNext(end(T(), 500)); m = startNext(end(m, 150), true); m = end(m, 200); expect(m.result).toMatchObject({ winner: 0, type: 'innings', margin: 150 }); });
  it('fourth-innings target and win by wickets', () => { let m = startNext(end(T(), 300)); m = startNext(end(m, 250)); m = startNext(end(m, 100)); expect(inn(m).target).toBe(151); inn(m).runs = 150; bowlerIn(inn(m), 'a10'); m = applyBall(m, runs(1)); expect(m.result).toMatchObject({ winner: 1, type: 'wickets' }); });
  it('win by runs, and a tie', () => { for (const [r, t] of [[140, 'runs'], [150, 'tie']] as [number, string][]) { let m = startNext(end(T(), 300)); m = startNext(end(m, 250)); m = startNext(end(m, 100)); m = end(m, r); expect(m.result!.type).toBe(t); } });
  it('declaration closes the innings', () => { expect(inn(end(T(), 450, 'declared')).done).toBe('declared'); });
  it('stumps after the day\'s overs, then a draw on the last evening', () => { let m = T({ overs: 2, days: 2 }); m = over(over(m)); expect(m.phase).toBe('stumps'); m = nextDay(m); expect(m.day).toBe(2); m = over(over(m)); expect(m.result!.type).toBe('draw'); });
  it('changing innings costs two overs', () => { const m = end(T(), 100); expect(m.dayBalls).toBe(1 + 12); void startNextMut; });
  it('formats overs', () => { expect([oversStr(0), oversStr(7), oversStr(300)]).toEqual(['0.0', '1.1', '50.0']); });
});
describe('World Cup', () => {
  it('net run rate charges a side bowled out with its full overs', () => { expect(nrr([{ r: 100, b: 60, w: 10 }], [{ r: 101, b: 90, w: 3 }], 20)).toBeCloseTo(100 / 20 - 101 / 15, 6); });
  it('net run rate uses balls faced when wickets remain', () => { expect(nrr([{ r: 121, b: 90, w: 4 }], [{ r: 120, b: 120, w: 6 }], 20)).toBeCloseTo(121 / 15 - 120 / 20, 6); });
  it('draws two groups of six and a full round robin', () => { const c = newCup('ind', 10, 1, 42); expect(c.groups.flat().sort()).toEqual(TEAMS.map(t => t.id).sort()); expect(c.fx).toHaveLength(30); for (const t of c.groups.flat()) { const f = c.fx.filter(q => q.a === t || q.b === t); expect(f).toHaveLength(5); expect(new Set(f.map(q => q.round)).size).toBe(5); expect(new Set(f.map(q => (q.a === t ? q.b : q.a))).size).toBe(5); } });
  it('runs to a champion', () => { const c = newCup('ind', 10, 1, 7); let g = 0; while (!c.champion && g++ < 10) { for (const f of roundFx(c)) { const m = newMatch(cfgFor(c, f, false), [ids('a'), ids('b')], { winner: 0, bat: true }); inn(m).runs = 80 + ((f.seed * 7) % 50); inn(m).balls = 60; inn(m).done = 'overs'; startNextMut(m); inn(m).runs = 60; inn(m).balls = 60; m.result = { winner: 0, type: 'runs', margin: 1, text: '' }; record(c, f, m); } if (c.round < 5) { const s = [...table(c, 0), ...table(c, 1)].reduce((a, r) => a + r.pts, 0); expect(s).toBe(2 * c.fx.filter(f => f.res).length); } advance(c); } expect(c.champion).toBeTruthy(); expect(c.fx.filter(f => f.stage === 'semi')).toHaveLength(2); });
});
