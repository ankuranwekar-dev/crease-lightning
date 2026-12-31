import { load, save } from '../engine/store';
import { dayBefore, dayKey, FLOORS } from './stages';
// What the player keeps: floors and stars, the daily streak, records, volts and the bats they unlock.
export interface Run { won: boolean; runs: number; wkts: number; used: number; left: number; stars: number; volts: number; marks: string[] }
export interface Progress { v: 1; /** matches by level and length, such as '0-2' */ matches: Record<string, { w: number; l: number; best: number }>; pick: { level: 0 | 1 | 2; overs: number; bat: boolean }; view: number; bowlView: number; /** the view has been set to front on once */ front: boolean; team: string; volts: number; floors: Record<number, { s: number; b: number }>; days: Record<string, { tries: number; best: Run | null }>; streak: { n: number; last: string; max: number }; sudden: { runs: number; overs: number }; bat: number; sixes: number; games: number; taught: boolean }
const fresh = (): Progress => ({ v: 1, matches: {}, pick: { level: 0, overs: 2, bat: true }, view: 3, bowlView: 0, front: true, team: 'ind', volts: 0, floors: {}, days: {}, streak: { n: 0, last: '', max: 0 }, sudden: { runs: 0, overs: 0 }, bat: 0, sixes: 0, games: 0, taught: false });
const saved = load<Partial<Progress>>('arena') ?? {};
// front on became the starting view: players from before it get it once, and may then change it
export const me: Progress = { ...fresh(), ...saved, ...(saved.front ? {} : { view: 3, front: true }) };
export const keepMe = () => save('arena', me);
export const TRIES = 3;
export interface Bat { name: string; at: number; c: number }
/** a new colour of lightning for the bat */
export const BATS: Bat[] = [{ name: 'Ice', at: 0, c: 0x7fd8ff }, { name: 'Volt', at: 1500, c: 0xffd21e }, { name: 'Ember', at: 4000, c: 0xff6a2a }, { name: 'Mint', at: 8000, c: 0x5affa8 }, { name: 'Neon', at: 14000, c: 0xff4fa0 }, { name: 'Royal', at: 22000, c: 0x9a7bff }, { name: 'Blood moon', at: 34000, c: 0xff2f3c }, { name: 'White heat', at: 50000, c: 0xffffff }];
export const nextBat = () => BATS.find(b => b.at > me.volts);
/** the highest floor the player may play */
export const topFloor = () => { let n = 1; while (n < FLOORS && me.floors[n]?.s) n++; return n; };
export const floorsWon = () => Object.values(me.floors).filter(f => f.s > 0).length;
export const starsOf = () => Object.values(me.floors).reduce((a, f) => a + f.s, 0);
export const today = (k = dayKey()) => me.days[k] ?? { tries: 0, best: null };
/** the streak still stands if the last chase was today or yesterday */
export const streakNow = (k = dayKey()) => (me.streak.last === k || me.streak.last === dayBefore(k) ? me.streak.n : 0);
const better = (a: Run, b: Run | null) => !b || Number(a.won) > Number(b.won) || (a.won === b.won && a.volts > b.volts);
/** Write a finished stage down. Says what was new about it. */
export function record(kind: 'daily' | 'tower' | 'sudden' | 'match', r: Run, o: { floor?: number; day?: string; overs?: number; match?: string } = {}): { best: boolean; bat: Bat | null; streak: boolean } {
  const had = me.volts; me.volts += r.volts; me.games++; me.sixes += r.marks.filter(m => m === '6').length; let best = false, streak = false;
  if (kind === 'tower' && o.floor) { const f = me.floors[o.floor]; best = r.won && (!f || r.stars > f.s || r.volts > f.b); if (r.won) me.floors[o.floor] = { s: Math.max(f?.s ?? 0, r.stars), b: Math.max(f?.b ?? 0, r.volts) }; }
  else if (kind === 'daily') { const k = o.day ?? dayKey(), d = today(k); best = better(r, d.best); me.days[k] = { tries: d.tries + 1, best: best ? r : d.best }; if (me.streak.last !== k) { me.streak.n = me.streak.last === dayBefore(k) ? me.streak.n + 1 : 1; me.streak.last = k; me.streak.max = Math.max(me.streak.max, me.streak.n); streak = true; } const old = Object.keys(me.days).sort(); while (old.length > 40) delete me.days[old.shift()!]; }
  else if (kind === 'match') { const k = o.match!, q = me.matches[k] ?? { w: 0, l: 0, best: 0 }; best = r.runs > q.best && q.best > 0; me.matches[k] = { w: q.w + (r.won ? 1 : 0), l: q.l + (r.won ? 0 : 1), best: Math.max(q.best, r.runs) }; }
  else { best = r.runs > me.sudden.runs; if (best) me.sudden = { runs: r.runs, overs: o.overs ?? 0 }; }
  keepMe(); return { best, streak, bat: BATS.find(b => b.at > had && b.at <= me.volts) ?? null };
}
