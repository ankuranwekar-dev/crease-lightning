import { load, save } from '../engine/store';
import { dayBefore, dayKey, FLOORS } from './stages';
import { MISSIONS, STOPS } from './tour';
import { POWERS, type PowerId } from './powers';
// What the player keeps: floors and stars, the daily streak, records, volts and the bats they unlock.
export interface Run { won: boolean; runs: number; wkts: number; used: number; left: number; stars: number; volts: number; marks: string[] }
export interface Progress { v: 1; /** matches by level and length, such as '0-2' */ matches: Record<string, { w: number; l: number; best: number }>; /** the stadium chosen for a match */ home: string; pick: { level: 0 | 1 | 2; overs: number; bat: boolean }; view: number; bowlView: number; /** the view has been set to front on once */ front: boolean; team: string; volts: number; floors: Record<number, { s: number; b: number }>; days: Record<string, { tries: number; best: Run | null }>; streak: { n: number; last: string; max: number }; sudden: { runs: number; overs: number }; bat: number; sixes: number; games: number; taught: boolean; /** stars for each job of the World Tour */ tour: Record<string, number>; /** powers in the bag */ bag: Partial<Record<PowerId, number>>; drones: number; windows: number }
const fresh = (): Progress => ({ v: 1, matches: {}, pick: { level: 0, overs: 2, bat: true }, home: 'skyline', view: 3, bowlView: 0, front: true, team: 'ind', volts: 0, floors: {}, days: {}, streak: { n: 0, last: '', max: 0 }, sudden: { runs: 0, overs: 0 }, bat: 0, sixes: 0, games: 0, taught: false, tour: {}, bag: {}, drones: 0, windows: 0 });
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

// --- World Tour --------------------------------------------------------------------------------------------------------------
export const tourStars = () => Object.values(me.tour).reduce((a, s) => a + s, 0);
export const stopStars = (stop: number) => MISSIONS.filter(m => m.stop === stop).reduce((a, m) => a + (me.tour[m.id] ?? 0), 0);
export const stopOpen = (stop: number) => tourStars() >= STOPS[stop].need;
/** jobs at a ground are done in order */
export const jobOpen = (id: string) => { const m = MISSIONS.find(q => q.id === id)!; return stopOpen(m.stop) && (m.at === 0 || !!me.tour[MISSIONS[MISSIONS.indexOf(m) - 1].id]); };
/** the job to offer next: the first open one not yet done, else the first with stars to find */
export const nextJob = () => MISSIONS.find(m => jobOpen(m.id) && !me.tour[m.id]) ?? MISSIONS.find(m => jobOpen(m.id) && me.tour[m.id] < 3) ?? MISSIONS[0];
export const have = (p: PowerId) => me.bag[p] ?? 0;
export const unlocked = () => POWERS.filter(p => tourStars() >= p.at);
export const give = (p: PowerId, n = 1) => { me.bag[p] = Math.min(9, have(p) + n); keepMe(); };
export const spend = (p: PowerId) => { if (have(p) < 1) return false; me.bag[p] = have(p) - 1; keepMe(); return true; };

export interface TourNews { stars: number; newStars: number; volts: number; powers: { id: PowerId; n: number; isNew: boolean }[]; stops: number[]; trophies: string[] }
export function recordTour(id: string, stars: number, volts: number, sixes: number): TourNews {
  const before = tourStars(), old = me.tour[id] ?? 0, was = new Set(trophies().filter(t => t.got).map(t => t.id)), opened = STOPS.map((_, i) => i).filter(stopOpen), had = unlocked().map(p => p.id);
  if (stars > old) me.tour[id] = stars;
  const now = tourStars(), powers: TourNews['powers'] = [];
  // a power arrives with two charges; every job done for the first time pays one charge of something already open
  for (const p of unlocked()) if (!had.includes(p.id)) { me.bag[p.id] = have(p.id) + 2; powers.push({ id: p.id, n: 2, isNew: true }); }
  if (stars > 0 && !old) { const U = unlocked().filter(p => !powers.some(q => q.id === p.id)); if (U.length) { const p = U[MISSIONS.findIndex(m => m.id === id) % U.length]; me.bag[p.id] = Math.min(9, have(p.id) + 1); powers.push({ id: p.id, n: 1, isNew: false }); } }
  me.volts += volts; me.games++; me.sixes += sixes; keepMe();
  return { stars, newStars: now - before, volts, powers, stops: STOPS.map((_, i) => i).filter(i => stopOpen(i) && !opened.includes(i)), trophies: trophies().filter(t => t.got && !was.has(t.id)).map(t => t.name) };
}
export interface Trophy { id: string; name: string; line: string; got: boolean }
export function trophies(): Trophy[] {
  const done = (id: string) => !!me.tour[id], bosses = MISSIONS.filter(m => m.boss && done(m.id)).length, T = (id: string, name: string, line: string, got: boolean): Trophy => ({ id, name, line, got });
  return [
    T('first', 'Off the mark', 'Finish your first job', Object.keys(me.tour).length > 0),
    T('six', 'Into the night', 'Hit a six', me.sixes > 0),
    T('sixes', 'Ball hunter', 'Hit 100 sixes', me.sixes >= 100),
    T('boss', 'Giant killer', 'Beat a named bowler', bosses > 0),
    T('bosses', 'Nobody left', 'Beat all ten', bosses >= STOPS.length),
    T('window', 'Glazier', 'Break a window in Purani Gali', me.windows > 0),
    T('drone', 'Sky thief', 'Catch a supply drone', me.drones > 0),
    T('drones', 'Air traffic', 'Catch ten drones', me.drones >= 10),
    T('clean', 'Full marks', 'Three stars at every job of one ground', STOPS.some((_, i) => stopStars(i) === 9)),
    T('week', 'Every night', 'Play tonight’s chase seven days running', me.streak.max >= 7),
    T('tower', 'Top floor', 'Light the fiftieth floor', !!me.floors[50]?.s),
    T('tour', 'World champion', 'Win the Thunder Final', done('thunder-3')),
  ];
}
