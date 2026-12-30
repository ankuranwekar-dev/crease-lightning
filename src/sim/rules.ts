import type { BallOutcome, HowOut, MatchConfig } from '../core/types';

export interface BatCard { id: string; r: number; b: number; f4: number; f6: number; out: null | { how: HowOut; bowler: string | null; fielder: string | null }; in: boolean }
export interface BowlCard { id: string; balls: number; r: number; w: number; m: number; wd: number; nb: number; overR: number; dots: number }
export interface Innings {
  bat: 0 | 1; runs: number; wkts: number; balls: number;
  ex: { wide: number; noball: number; bye: number; legbye: number };
  order: string[]; bats: Record<string, BatCard>; bowls: Record<string, BowlCard>; bowlOrder: string[];
  on: [string, string];                 // [striker, non-striker]
  next: number;                         // index into order of the next batter
  bowler: string | null; prev: string | null;
  over: string[];                       // symbols for this over
  overs: number[]; fow: { r: number; w: number; balls: number; id: string }[];
  pship: { r: number; b: number };
  target: number | null; freeHit: boolean; ballNo: number;
  done: null | 'allout' | 'overs' | 'target' | 'declared' | 'time';
  ballAge: number;                      // legal balls bowled with the current ball
  bouncers: number; followOn?: boolean;
}
export interface MatchResult { winner: 0 | 1 | null; type: 'runs' | 'wickets' | 'tie' | 'draw' | 'innings'; margin: number; text: string }
export interface MatchState {
  cfg: MatchConfig; xi: [string[], string[]]; toss: { winner: 0 | 1; bat: boolean };
  innings: Innings[]; cur: number; result: MatchResult | null;
  day: number; dayBalls: number;        // Test: balls bowled today (changes of innings cost two overs)
  totalBalls: number; canFollowOn: boolean; phase: 'play' | 'change' | 'stumps' | 'over';
}
const card = (id: string): BatCard => ({ id, r: 0, b: 0, f4: 0, f6: 0, out: null, in: false });
export const WKTS = (m: MatchState) => (m.cfg.superOver ? 2 : m.cfg.wickets ?? 10);

export function newInnings(m: MatchState, bat: 0 | 1, target: number | null, followOn = false): Innings {
  const order = m.xi[bat], bats: Record<string, BatCard> = {};
  for (const id of order) bats[id] = card(id);
  bats[order[0]].in = bats[order[1]].in = true;
  return { bat, runs: 0, wkts: 0, balls: 0, ex: { wide: 0, noball: 0, bye: 0, legbye: 0 }, order: [...order], bats, bowls: {}, bowlOrder: [], on: [order[0], order[1]], next: 2, bowler: null, prev: null, over: [], overs: [], fow: [], pship: { r: 0, b: 0 }, target, freeHit: false, ballNo: 0, done: null, ballAge: 0, bouncers: 0, followOn };
}
export function newMatch(cfg: MatchConfig, xi: [string[], string[]], toss: { winner: 0 | 1; bat: boolean }): MatchState {
  const m: MatchState = { cfg, xi, toss, innings: [], cur: 0, result: null, day: 1, dayBalls: 0, totalBalls: 0, canFollowOn: false, phase: 'play' };
  const first = (toss.bat ? toss.winner : 1 - toss.winner) as 0 | 1;
  m.innings.push(newInnings(m, first, null));
  return m;
}
export const inn = (m: MatchState) => m.innings[m.cur];
export const oversStr = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const quota = (cfg: MatchConfig) => (cfg.format === 'od' ? (cfg.superOver ? 1 : Math.ceil(cfg.overs / 5)) : 999);
export const followOnLead = (cfg: MatchConfig) => (cfg.overs >= 80 ? 200 : 100); // Law 14: 200 for five full days, 100 for two days' play
export const newBallDue = (i: Innings, cfg: MatchConfig) => cfg.format === 'test' && i.ballAge >= 480;

export function setBowler(m: MatchState, id: string): MatchState {
  const s: MatchState = structuredClone(m), i = inn(s);
  bowlerIn(i, id); return s;
}
export function bowlerIn(i: Innings, id: string) {
  i.bowler = id; i.over = []; i.bouncers = 0;
  if (!i.bowls[id]) { i.bowls[id] = { id, balls: 0, r: 0, w: 0, m: 0, wd: 0, nb: 0, overR: 0, dots: 0 }; i.bowlOrder.push(id); }
  i.bowls[id].overR = 0;
}
/** Can this bowler take the next over? (Laws 17.6 and the one-day quota.) */
export function canBowl(m: MatchState, id: string): boolean {
  const i = inn(m); if (id === i.prev) return false;
  return Math.ceil((i.bowls[id]?.balls ?? 0) / 6) < quota(m.cfg);
}

/** The only way match state changes during play. Pure: returns a new state. */
export function applyBall(m0: MatchState, o: BallOutcome): MatchState { const m: MatchState = structuredClone(m0); applyMut(m, o); return m; }

export function applyMut(m: MatchState, o: BallOutcome) {
  const i = inn(m), bw = i.bowls[i.bowler!];
  const [sid, nid] = i.on, st = i.bats[sid];
  let total = o.runsBat, conceded = o.runsBat, sym = '';
  i.ballNo++; m.totalBalls++;
  const wide = o.extras.find(e => e.kind === 'wide');
  for (const e of o.extras) {
    total += e.runs; i.ex[e.kind] += e.runs;
    if (e.kind === 'wide') { conceded += e.runs; bw.wd += e.runs; }
    if (e.kind === 'noball') { conceded += e.runs; bw.nb += e.runs; }
  }
  if (!wide) { st.b++; st.r += o.runsBat; if (o.boundary === 4 && o.runsBat >= 4) st.f4++; if (o.boundary === 6) st.f6++; }
  i.runs += total; bw.r += conceded; bw.overR += conceded; i.pship.r += total; if (!wide) i.pship.b++;
  if (conceded === 0 && o.legal) bw.dots++;
  if (o.legal) { i.balls++; bw.balls++; i.ballAge++; m.dayBalls++; }

  let [s, n] = o.crossed && o.wicket?.how !== 'runout' ? [nid, sid] : [sid, nid];
  if (o.wicket) {
    const w = o.wicket, outId = w.outStriker ? sid : nid;
    i.bats[outId].out = { how: w.how, bowler: w.bowlerCredit || w.how === 'runout' ? i.bowler : null, fielder: w.fielder };
    i.wkts++; if (w.bowlerCredit) bw.w++;
    i.fow.push({ r: i.runs, w: i.wkts, balls: i.balls, id: outId }); i.pship = { r: 0, b: 0 };
    const surv = w.outStriker ? nid : sid, nw = i.next < i.order.length && i.wkts < WKTS(m) ? i.order[i.next++] : '';
    if (nw) i.bats[nw].in = true;
    if (w.how === 'runout') [s, n] = (w.outStriker ? o.crossed : !o.crossed) ? [surv, nw] : [nw, surv];
    else [s, n] = [nw, nid]; // since 2022 the new batter always takes strike after a catch
    sym = 'W';
  }
  if (!sym) {
    if (wide) sym = wide.runs > 1 ? `${wide.runs}WD` : 'WD';
    else if (o.extras.some(e => e.kind === 'noball')) sym = o.runsBat ? `NB${o.runsBat}` : 'NB';
    else if (o.extras.length) sym = `${o.extras[0].runs}${o.extras[0].kind === 'bye' ? 'B' : 'LB'}`;
    else sym = String(o.runsBat);
  }
  i.over.push(sym);
  if (o.length > 9.2) i.bouncers++;
  i.on = [s, n];
  if (m.cfg.format === 'od') i.freeHit = o.extras.some(e => e.kind === 'noball') ? m.cfg.freeHit : i.freeHit && !o.legal;

  // --- end of over / innings ----------------------------------------------------------------------
  if (i.wkts >= WKTS(m)) i.done = 'allout';
  else if (i.target !== null && i.runs >= i.target) i.done = 'target';
  else if (m.cfg.format === 'od' && i.balls >= m.cfg.overs * 6) i.done = 'overs';
  if (o.legal && i.balls % 6 === 0) {
    if (bw.overR === 0) bw.m++;
    i.overs.push(i.runs - i.overs.reduce((a, b) => a + b, 0));
    i.on = [i.on[1], i.on[0]];
    i.prev = i.bowler; i.bowler = null;
    m.phase = 'over';
  } else m.phase = 'play';
  if (i.done) { if (i.balls % 6) i.overs.push(i.runs - i.overs.reduce((a, b) => a + b, 0)); endInnings(m); }
  else if (m.cfg.format === 'test' && i.bowler === null && m.dayBalls >= m.cfg.overs * 6) endDay(m);
}
function endDay(m: MatchState) {
  if (m.day >= m.cfg.days) { inn(m).done ??= 'time'; m.result = { winner: null, type: 'draw', margin: 0, text: 'MATCH DRAWN' }; m.phase = 'stumps'; return; }
  m.phase = 'stumps';
}
export function nextDay(m0: MatchState): MatchState { const m: MatchState = structuredClone(m0); m.day++; m.dayBalls = 0; m.phase = inn(m).done ? 'change' : 'over'; return m; }

export function declare(m0: MatchState): MatchState { const m: MatchState = structuredClone(m0); inn(m).done = 'declared'; endInnings(m); return m; }

const sum = (m: MatchState, t: 0 | 1) => m.innings.filter(i => i.bat === t).reduce((a, i) => a + i.runs, 0);
export function lead(m: MatchState): number { const b = inn(m).bat; return sum(m, b) - sum(m, (1 - b) as 0 | 1); }

function endInnings(m: MatchState) {
  const i = inn(m), nI = m.innings.length, bat = i.bat, bowl = (1 - bat) as 0 | 1;
  m.phase = 'change';
  if (m.cfg.format === 'od') {
    if (nI === 1) return;
    const need = i.target!;
    if (i.runs >= need) m.result = { winner: bat, type: 'wickets', margin: WKTS(m) - i.wkts, text: '' };
    else if (i.runs === need - 1) m.result = { winner: null, type: 'tie', margin: 0, text: 'MATCH TIED' };
    else m.result = { winner: bowl, type: 'runs', margin: need - 1 - i.runs, text: '' };
    return;
  }
  m.canFollowOn = false;
  const a = sum(m, bat), b = sum(m, bowl);
  if (nI === 2 && m.innings[0].runs - i.runs >= followOnLead(m.cfg)) m.canFollowOn = true;
  if (nI === 3 && a < b) m.result = { winner: bowl, type: 'innings', margin: b - a, text: '' };
  if (nI === 4) {
    if (a > b) m.result = { winner: bat, type: 'wickets', margin: 10 - i.wkts, text: '' };
    else if (a === b) m.result = i.done === 'allout' ? { winner: null, type: 'tie', margin: 0, text: 'MATCH TIED' } : { winner: null, type: 'draw', margin: 0, text: 'MATCH DRAWN' };
    else m.result = { winner: bowl, type: 'runs', margin: b - a, text: '' };
  }
  if (!m.result) m.dayBalls += 12; // ten minutes between innings
}
/** Begin the next innings. For Tests, `enforce` = follow-on. */
export function startNext(m0: MatchState, enforce = false): MatchState {
  const m: MatchState = structuredClone(m0);
  startNextMut(m, enforce); return m;
}
export function startNextMut(m: MatchState, enforce = false) {
  const last = inn(m);
  let bat = (1 - last.bat) as 0 | 1, fo = false;
  if (m.cfg.format === 'od') m.innings.push(newInnings(m, bat, last.runs + 1));
  else {
    if (m.canFollowOn && enforce) { bat = last.bat; fo = true; }
    let target: number | null = null;
    if (m.innings.length === 3) target = sum(m, (1 - bat) as 0 | 1) - sum(m, bat) + 1;
    m.innings.push(newInnings(m, bat, target, fo));
  }
  m.cur++; m.canFollowOn = false; m.phase = 'over';
  if (m.cfg.format === 'test' && m.dayBalls >= m.cfg.overs * 6 - 6) { if (m.day >= m.cfg.days) { m.result = { winner: null, type: 'draw', margin: 0, text: 'MATCH DRAWN' }; } m.phase = 'stumps'; }
}
export function resultText(m: MatchState, names: [string, string]): string {
  const r = m.result; if (!r) return '';
  if (r.winner === null) return r.text;
  const N = names[r.winner].toUpperCase(), pl = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 'S'}`;
  if (r.type === 'innings') return `${N} WON BY AN INNINGS AND ${pl(r.margin, 'RUN')}`;
  return `${N} WON BY ${r.type === 'runs' ? pl(r.margin, 'RUN') : pl(r.margin, 'WICKET')}`;
}
export function howOutText(b: BatCard, nm: (id: string) => string): string {
  if (!b.out) return b.in ? 'NOT OUT' : '';
  const o = b.out, bw = o.bowler ? nm(o.bowler) : '';
  switch (o.how) {
    case 'bowled': return `B ${bw}`; case 'lbw': return `LBW B ${bw}`;
    case 'caught': return o.fielder === o.bowler ? `C & B ${bw}` : `C ${o.fielder ? nm(o.fielder) : 'SUB'} B ${bw}`;
    case 'stumped': return `ST ${o.fielder ? nm(o.fielder) : ''} B ${bw}`; case 'runout': return `RUN OUT${o.fielder ? ` (${nm(o.fielder)})` : ''}`;
    default: return `HIT WICKET B ${bw}`;
  }
}
