import { clamp, dpow, lerp, smooth } from '../core/dmath';
import { Rng } from '../core/rng';
import type { Air, BallOutcome, DeliveryPlan, Ground, MatchConfig, PitchState, Player } from '../core/types';
import { groundById } from '../data/grounds';
import { batRating, pickXI, playerById, teamById } from '../data/teams';
import { choosePreset, deepAllowed, planDelivery } from './ai-bowl';
import { BallSetup, BallSim } from './ball';
import { isSpin } from './bowling';
import { airFor, pitchAt } from './env';
import type { Preset } from './field';
import { applyMut, bowlerIn, canBowl, followOnLead, inn, Innings, lead, MatchState, newBallDue, newMatch, quota, startNextMut } from './rules';

/** Everything needed to carry on a match: rules state plus the tiredness of each bowler. Plain JSON, so it saves as is. */
export interface Live { m: MatchState; fat: Record<string, number>; seedBall: number }

export function createMatch(cfg: MatchConfig, tossWin?: 0 | 1, batFirst?: boolean): Live {
  const g = groundById(cfg.ground), pt = cfg.pitch ?? g.pitch, spinny = pt === 'dusty', r = new Rng(cfg.seed, 77);
  const xi = cfg.xi ?? [pickXI(teamById(cfg.teams[0]), spinny), pickXI(teamById(cfg.teams[1]), spinny)] as [string[], string[]];
  const w = tossWin ?? (r.chance(0.5) ? 0 : 1);
  const bat = batFirst ?? (cfg.format === 'test' ? pt !== 'green' || r.chance(0.35) : r.chance(0.5));
  return { m: newMatch(cfg, xi, { winner: w, bat }), fat: {}, seedBall: 0 };
}
export const groundOf = (m: MatchState): Ground => groundById(m.cfg.ground);
/** Compact Tests have fewer overs, so each over wears the pitch (and tires nobody) proportionally more. */
export function pitchNow(m: MatchState): PitchState {
  const pt = m.cfg.pitch ?? groundOf(m).pitch;
  if (m.cfg.format === 'od') return pitchAt(pt, (m.totalBalls / 6) * 0.6);
  return pitchAt(pt, ((m.day - 1) * 90 + (m.dayBalls / (m.cfg.overs * 6)) * 90));
}
export const airNow = (m: MatchState): Air => airFor(groundOf(m), m.cfg.weather ?? groundOf(m).weather, m.cfg.night && m.cur === 1);
export const stage = (m: MatchState) => (m.cfg.format === 'od' ? inn(m).balls / (m.cfg.overs * 6) : clamp(((m.day - 1) * m.cfg.overs * 6 + m.dayBalls) / (m.cfg.days * m.cfg.overs * 6), 0, 1));
export const batTeam = (m: MatchState) => inn(m).bat;
export const bowlTeam = (m: MatchState) => (1 - inn(m).bat) as 0 | 1;
export const keeperOf = (ids: string[]): Player => { const ps = ids.map(playerById); return ps.find(p => p.role === 'wk') ?? ps.reduce((a, b) => (b.r.catch + b.r.field > a.r.catch + a.r.field ? b : a)); };
const bowlQ = (p: Player) => (p.bowl ? p.r.skill * 0.6 + p.r.acc * 0.4 : 0);
export const bowlersOf = (ids: string[]) => ids.map(playerById).filter(p => p.bowl).sort((a, b) => bowlQ(b) - bowlQ(a));

/** Runs per over needed to run-scoring intent. */
const intent = (rr: number) => { const T = [[1, 0.12], [2.6, 0.2], [3.8, 0.3], [5, 0.41], [6, 0.5], [7.5, 0.62], [9, 0.74], [11, 0.87], [14, 1]]; let v = 1; for (let i = 1; i < T.length; i++) if (rr < T[i][0]) { v = lerp(T[i - 1][1], T[i][1], clamp((rr - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), 0, 1)); break; } return v; };
export const parRate = (overs: number) => (overs >= 45 ? 5.25 : overs >= 18 ? 7.7 : overs >= 9 ? 8.9 : 10.2);

export function aggression(m: MatchState): number {
  const i = inn(m), W = m.cfg.wickets, left = W ? ((W - i.wkts) * 10) / W : 10 - i.wkts;
  if (m.cfg.format === 'od') {
    const B = m.cfg.overs * 6, ballsLeft = Math.max(1, B - i.balls), s = i.balls / B;
    let rr: number;
    if (i.target !== null) {
      rr = ((i.target - i.runs) / ballsLeft) * 6;
      // chasing sides keep a little in hand early and never chase slower than par by much
      rr = lerp(Math.max(rr, parRate(m.cfg.overs) * 0.72), rr, smooth(0.3, 0.8, s));
    } else rr = parRate(m.cfg.overs) * (0.93 - 0.12 * smooth(0.12, 0.3, s) + 0.18 * smooth(0.45, 0.7, s) + 0.62 * smooth(0.72, 0.97, s));
    let a = intent(rr);
    const expect = 10 - 7.2 * dpow(s, 1.25); // wickets you'd hope still to have
    a += clamp((left - expect) * 0.035, -0.2, 0.1);
    if (m.cfg.superOver) a = Math.max(a, 0.8);
    return clamp(a, 0.1, 1);
  }
  const target = i.target, ballsLeft = Math.max(1, (m.cfg.days - m.day) * m.cfg.overs * 6 + (m.cfg.overs * 6 - m.dayBalls));
  let a = 0.27;
  if (target !== null) {
    const need = target - i.runs, rr = (need / ballsLeft) * 6;
    if (rr < 4.2) a = 0.24 + 0.05 * rr; else if (rr < 6.5 && left > 5) a = 0.55; else a = 0.08;
    if (need < 60 && left > 3) a = Math.max(a, 0.4);
  } else if (m.innings.length === 3 && lead(m) > 200) a = 0.27 + clamp((lead(m) - 200) / 220, 0, 0.45);
  else if (m.innings.length === 1 && i.runs > 380) a = 0.42;
  if (m.cfg.overs < 60) a += 0.05;
  if (i.wkts >= 7) a += 0.06;
  return clamp(a, 0.05, 1);
}
export function attackLevel(m: MatchState): number { // how hard the fielding captain attacks
  const i = inn(m), st = playerById(i.on[0]);
  const isNew = 1 - smooth(4, 28, i.bats[i.on[0]].b), tail = 1 - smooth(28, 52, batRating(st));
  const ball = 1 - smooth(8, 22, m.cfg.format === 'test' ? i.ballAge / 6 : (i.balls / 6) * (50 / m.cfg.overs));
  let a = 0.16 + 0.3 * ball + 0.22 * isNew + 0.25 * tail;
  if (i.target !== null && m.cfg.format === 'od') a += clamp((aggression(m) - 0.55) * -0.4, -0.2, 0.2);
  if (m.cfg.format === 'test' && i.runs > 300) a -= 0.1;
  return clamp(a, 0, 1);
}

export function chooseBowler(L: Live, rng: Rng): string {
  const m = L.m, i = inn(m), ids = m.xi[bowlTeam(m)], s = stage(m), P = pitchNow(m), Q = quota(m.cfg);
  const c = bowlersOf(ids).filter(p => canBowl(m, p.id));
  if (!c.length) return ids.find(id => canBowl(m, id))!;
  const ov = m.cfg.format === 'od' ? (i.balls / 6) * (50 / m.cfg.overs) : i.ballAge / 6, oversLeft = m.cfg.overs - Math.floor(i.balls / 6);
  let best = c[0], bs = -1e9;
  for (const p of c) {
    const spin = isSpin(p.bowl), fat = L.fat[p.id] ?? 0, bowled = Math.ceil((i.bowls[p.id]?.balls ?? 0) / 6);
    let v = bowlQ(p) - fat * 34 + rng.range(0, 7);
    if (ov < 10) v += spin ? -26 : p.r.kmh > 128 ? 12 : 0;
    else v += spin ? (P.mu - 0.36) * 80 + P.wear * 10 : 0;
    if (m.cfg.format === 'od' && s > 0.78) v += spin ? -8 : 7;
    const used = i.bowls[p.id];
    if (used && used.balls > 11) v -= clamp((used.r / used.balls) * 6 - (m.cfg.format === 'od' ? parRate(m.cfg.overs) + 1 : 4), -2, 5) * 1.6;
    if (m.cfg.format === 'od' && s < 0.72 && s > 0.2 && Q - bowled <= Math.ceil(Q * 0.25) && !spin) v -= 13; // keep the quicks for the end
    if (v > bs) { bs = v; best = p; }
  }
  if (m.cfg.format === 'od') { // never leave a side unable to finish its overs legally
    const cap = ids.map(playerById).filter(p => p.bowl).map(p => ({ p, left: Q - Math.ceil((i.bowls[p.id]?.balls ?? 0) / 6) })).sort((a, b) => b.left - a.left);
    if (cap[0] && cap[0].left * 2 > oversLeft && canBowl(m, cap[0].p.id)) return cap[0].p.id;
  }
  return best.id;
}
export function startOver(L: Live, id: string) {
  bowlerIn(inn(L.m), id); L.m.phase = 'play';
  for (const k of Object.keys(L.fat)) if (k !== id) L.fat[k] = Math.max(0, L.fat[k] - 0.035);
  const p = playerById(id);
  L.fat[id] = clamp((L.fat[id] ?? 0) + (isSpin(p.bowl) ? 0.045 : 0.14) * (1.5 - p.r.stam / 100), 0, 1);
}
/** Tiredness only starts to show once a spell has gone on a while. */
export const tired = (L: Live, id: string) => smooth(0.3, 1.0, L.fat[id] ?? 0);

export interface SetupOpts { plan?: DeliveryPlan; preset?: Preset; autoRun?: boolean; aggr?: number }
export function aiPlan(L: Live, rng: Rng): DeliveryPlan {
  const m = L.m, i = inn(m);
  return planDelivery({ bowler: playerById(i.bowler!), striker: playerById(i.on[0]), format: m.cfg.format, stage: stage(m), ballInOver: i.balls % 6, recent: i.over, difficulty: m.cfg.human === null || m.cfg.human !== i.bat ? 1 : m.cfg.difficulty, rng, bouncers: i.bouncers, attack: attackLevel(m), ballOvers: i.ballAge / 6, faced: i.bats[i.on[0]].b, freeHit: i.freeHit });
}
export const ballSeed = (m: MatchState) => (m.cfg.seed + 7919 * m.cur) | 0;
export const aiPreset = (m: MatchState): Preset => choosePreset(m.cfg.format, stage(m), inn(m).wkts, attackLevel(m), inn(m).balls > 30 ? (inn(m).runs / inn(m).balls) * 6 : 3);

export function setupBall(L: Live, o: SetupOpts = {}): BallSetup {
  const m = L.m, i = inn(m), cfg = m.cfg, bt = i.bat, ids = m.xi[bowlTeam(m)];
  const rng = new Rng(ballSeed(m), i.ballNo, 9);
  return {
    seed: ballSeed(m), innings: m.cur, ballNo: i.ballNo,
    bowler: playerById(i.bowler!), striker: playerById(i.on[0]), nonStriker: playerById(i.on[1]),
    fielders: ids.map(playerById), keeper: keeperOf(ids),
    ground: groundOf(m), air: airNow(m), pitch: pitchNow(m), ball: { overs: i.ballAge / 6, white: cfg.format === 'od' },
    plan: o.plan ?? aiPlan(L, rng), preset: o.preset ?? aiPreset(m), maxDeep: deepAllowed(cfg.format, stage(m)),
    humanBat: cfg.human === bt, humanBowl: cfg.human !== null && cfg.human !== bt, difficulty: cfg.difficulty, autoRun: o.autoRun ?? false,
    format: cfg.format, freeHit: i.freeHit, fatigue: tired(L, i.bowler!), aggression: (o.aggr ?? (i.freeHit ? 0.95 : aggression(m))) * (cfg.human !== null && cfg.human !== bt ? [0.84, 0.96, 1][cfg.difficulty] : 1),
    faced: i.bats[i.on[0]].b, nsFaced: i.bats[i.on[1]].b, tail: i.wkts,
  };
}

/** CPU captain between balls: declaration. */
export function wantsDeclare(m: MatchState): boolean {
  const i = inn(m); if (m.cfg.format !== 'test' || i.balls % 6 !== 0) return false;
  const left = (m.cfg.days - m.day) * m.cfg.overs + (m.cfg.overs - m.dayBalls / 6), full = m.cfg.overs >= 80, L = lead(m);
  if (m.innings.length === 3) return left < (full ? 125 : 62) && L > left * 3.1 + (full ? 40 : 25) && L > 150;
  if (m.innings.length <= 2) return L > (full ? 260 : 150) && i.runs > (full ? 520 : 330) || (m.innings.length === 1 && i.runs > (full ? 560 : 380));
  return false;
}
export const wantsFollowOn = (m: MatchState) => m.canFollowOn && (m.innings[0].runs - m.innings[1].runs > followOnLead(m.cfg) + 40 || m.innings[1].balls < 480);

/** Advance the match by one ball with the full physics engine, no graphics. Returns the outcome, or null if it only did admin. */
export function autoStep(L: Live, rng: Rng, humanToo = true): BallOutcome | null {
  const m = L.m, i = inn(m);
  if (m.result) return null;
  if (m.phase === 'stumps') { m.day++; m.dayBalls = 0; m.phase = i.done ? 'change' : 'over'; return null; }
  if (i.done) { startNextMut(m, wantsFollowOn(m)); L.fat = Object.fromEntries(Object.entries(L.fat).map(([k, v]) => [k, v * 0.4])); return null; }
  if (!i.bowler) {
    if (wantsDeclare(m) && (humanToo || m.cfg.human !== i.bat)) { i.done = 'declared'; const d = m.dayBalls; m.dayBalls = d; m.phase = 'change'; if (m.innings.length === 2 && m.innings[0].runs - i.runs >= followOnLead(m.cfg)) m.canFollowOn = true; m.dayBalls += 12; return null; }
    if (newBallDue(i, m.cfg)) i.ballAge = 0;
    startOver(L, chooseBowler(L, rng)); return null;
  }
  const s = setupBall(L); s.humanBat = false; s.humanBowl = false;
  const sim = new BallSim(s), o = sim.runToEnd();
  applyMut(m, o);
  return o;
}
export type { Innings };
