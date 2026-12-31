import { Rng } from '../core/rng';
import type { Difficulty, MatchConfig, PitchType, Player } from '../core/types';
import { ARENA } from '../data/grounds';
import { TEAMS, teamById } from '../data/teams';
import { isSpin } from '../sim/bowling';
import type { Preset } from '../sim/field';
import { createMatch, Live } from '../sim/match';
import { startNextMut } from '../sim/rules';
// What there is to play in the arena: one chase a day, fifty floors of a tower, and one that only ends when you are out.
export type Attack = 'pace' | 'spin' | 'mixed' | 'quick' | 'wrist';
export interface Stage {
  kind: 'daily' | 'tower' | 'sudden' | 'match' | 'tour'; /** tour: which job, at which ground, by night, and whether the player bowls */ mission?: string; ground?: string; night?: boolean; bowl?: boolean; /** a match: how long, and whether the player bats first */ overs?: number; batFirst?: boolean; id: string; name: string; line: string; op: string; need: number; balls: number; wkts: number;
  attack: Attack; pitch: PitchType; difficulty: Difficulty; field: Preset; deep: number; seed: number; /** balls to spare for the third star */ spare: number; floor?: number; boss?: string;
}
export const FLOORS = 50;
/** the runs a sudden-death over asks for */
export const parOver = (n: number) => Math.min(28, 3 + Math.round(n * 1.5));
const ATT: Record<Attack, string> = { pace: 'Fast bowling', spin: 'Spin bowling', mixed: 'Mixed attack', quick: 'Express pace', wrist: 'Wrist spin' };
const PIT: Record<PitchType, string> = { green: 'green pitch, it seams', flat: 'flat pitch', dusty: 'dusty pitch, it turns', cracked: 'cracked pitch, uneven bounce' };
const BOSS = ['The First Spark', 'The Wrist Wizard', 'Thunder Arm', 'The Night Shift', 'Green Fire', 'The Dust Devil', 'Express Lane', 'The Closer', 'Eye of the Storm', 'The Lightning Room'];
const NAMES = ['Ground level', 'Warm hands', 'Find the gap', 'Take the single', 'Quick feet', 'Under lights', 'Two an over', 'Hold your nerve', 'Off the pads', 'Straight bat', 'Clear the ring', 'Ropes calling', 'Short stuff', 'Turn and bounce', 'Late swing', 'Hard hands', 'Cool head', 'The long side', 'Yorker length', 'Six and out'];

/** Runs a careful club player makes from each ball, by level. Measured with tools/chase.ts; the asks are set from it. */
const PACE_OF = [2.5, 2.35, 2.15];
/** in the arena the timing counts for more than in a long match: a finger on the glass can be exact */ export const ASSIST = [0.45, 0.6, 0.74];
/** the player reads the length from the rings and the batter reads the line: how well, by level */ export const SIGHT = [0.7, 0.5, 0.3];
/** what the bowling and the pitch take away */ const ease = (a: Attack, p: PitchType) => (a === 'wrist' ? 0.9 : a === 'spin' ? 0.92 : a === 'quick' ? 1.02 : 1) * (p === 'dusty' ? 0.94 : p === 'green' ? 0.96 : p === 'cracked' ? 0.97 : 1.03);
export function floor(n: number, salt = 0): Stage {
  const r = new Rng(9001 + n * 131, 3), boss = n % 5 === 0, d: Difficulty = n <= 14 ? 0 : n <= 34 ? 1 : 2, w = d === 0 ? n / 14 : d === 1 ? (n - 14) / 20 : (n - 34) / 16;
  const balls = n <= 2 ? 6 : n % 7 === 0 ? 18 : n % 3 === 0 || boss ? 6 : 12, wkts = balls === 6 ? 2 : 3, hard = [0.6 + 0.32 * w, 0.8 + 0.22 * w, 0.86 + 0.24 * w][d] * (boss ? 1.08 : 1);
  const attack: Attack = boss ? (['pace', 'wrist', 'quick', 'mixed', 'pace', 'spin', 'quick', 'mixed', 'wrist', 'quick'] as Attack[])[n / 5 - 1] : n < 3 ? 'pace' : r.pick(['pace', 'spin', 'mixed', 'pace'] as Attack[]);
  const pitch: PitchType = n === 25 ? 'green' : n === 30 ? 'dusty' : n < 6 ? 'flat' : r.pick(attack === 'spin' || attack === 'wrist' ? (['flat', 'dusty', 'cracked'] as PitchType[]) : (['flat', 'green', 'flat', 'cracked'] as PitchType[]));
  const need = n === 1 ? 5 : n === 2 ? 6 : Math.max(6, Math.min(Math.floor(balls * 2.5), Math.round(balls * PACE_OF[d] * hard * ease(attack, pitch))));
  return { kind: 'tower', id: 't' + n, floor: n, name: boss ? BOSS[n / 5 - 1] : NAMES[(n * 7) % NAMES.length], boss: boss ? BOSS[n / 5 - 1] : undefined, line: `${ATT[attack]}, ${PIT[pitch]}`, op: TEAMS[(n * 5) % TEAMS.length].id, need, balls, wkts, attack, pitch, difficulty: d, field: n < 4 ? 'attack' : r.pick(['balanced', 'balanced', 'defend'] as Preset[]), deep: n < 4 ? 2 : n < 10 ? 3 : d === 2 ? 5 : 4, seed: 70001 + n * 977 + salt * 131, spare: balls === 6 ? 1 : balls === 12 ? 2 : 3 };
}
/** the day in the player's own place */
export const dayKey = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
export const dayBefore = (k: string) => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1)); };
export const dayNo = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 29)) / 864e5); };
/** The same chase for everybody on the same date: same bowlers, same balls. Weekends ask for more. */
export function daily(key = dayKey()): Stage {
  const n = Number(key.replace(/-/g, '')), r = new Rng(n, 11), [y, m, d] = key.split('-').map(Number), wd = new Date(y, m - 1, d).getDay(), big = wd === 0 || wd === 6, balls = big ? 18 : 12, attack = r.pick(['pace', 'spin', 'mixed', 'quick', 'wrist'] as Attack[]), pitch = r.pick(attack === 'spin' || attack === 'wrist' ? (['flat', 'dusty'] as PitchType[]) : (['flat', 'green', 'cracked'] as PitchType[])), need = Math.round(balls * (2.02 + r.next() * 0.26) * ease(attack, pitch));
  return { kind: 'daily', id: 'd' + key, name: ['Sunday Stretch', 'Monday Spark', 'Tuesday Turn', 'Midweek Heat', 'Thursday Thunder', 'Friday Nights', 'Saturday Storm'][wd], line: `${ATT[attack]}, ${PIT[pitch]}`, op: r.pick(TEAMS).id, need, balls, wkts: 3, attack, pitch, difficulty: 1, field: r.pick(['balanced', 'balanced', 'defend'] as Preset[]), deep: 4, seed: n % 900000 + 1000, spare: big ? 3 : 2 };
}
export function sudden(seed: number): Stage { const r = new Rng(seed, 5); return { kind: 'sudden', id: 's', name: 'Sudden Death', line: 'One wicket. Each over asks for more', op: r.pick(TEAMS).id, need: parOver(1), balls: 6, wkts: 1, attack: 'mixed', pitch: r.pick(['flat', 'flat', 'cracked'] as PitchType[]), difficulty: 0, field: 'balanced', deep: 3, seed, spare: 0 }; }

// --- a match: both sides bat, both sides bowl ---------------------------------------------------------------------------------
export const OVERS = [2, 4, 6, 10] as const; export const LEVELS = ['Easy', 'Medium', 'Hard'] as const;
export const wicketsFor = (overs: number) => ({ 2: 3, 4: 5, 6: 7 })[overs] ?? 10;
/** what the arena gives a batter in a match, by level: timing help and sight of the line */ export const MATCH_ASSIST = [0.52, 0.72, 0.9], MATCH_SIGHT = [0.35, 0.15, 0];
/** how hard the computer goes when it bats: a short match leaves no time to play itself in */
export const goHard = (level: Difficulty, overs: number, asked: number) => Math.max(asked, (overs <= 4 ? [0.86, 1, 1] : [0.72, 0.84, 0.94])[level]);
export function matchStage(level: Difficulty, overs: number, batFirst: boolean, seed: number, me: string): Stage { const r = new Rng(seed, 21), T = TEAMS.filter(t => t.id !== me); return { kind: 'match', id: `m${level}-${overs}`, name: `${overs} overs, ${LEVELS[level].toLowerCase()}`, line: 'Both sides bat. Both sides bowl', op: r.pick(T).id, need: 0, balls: overs * 6, wkts: wicketsFor(overs), attack: 'mixed', pitch: r.pick(['flat', 'flat', 'green', 'dusty', 'cracked'] as PitchType[]), difficulty: level, field: 'balanced', deep: 4, seed, spare: 0, overs, batFirst }; }

/** the bowlers a stage uses, best first */
export function attackOf(st: Stage): Player[] {
  const all = teamById(st.op).players.filter(p => p.bowl).sort((a, b) => b.r.skill - a.r.skill), spin = all.filter(p => isSpin(p.bowl)), fast = all.filter(p => !isSpin(p.bowl)), F = fast.length ? fast : all, S = spin.length ? spin : all;
  const L = st.attack === 'spin' ? S : st.attack === 'wrist' ? [...S.filter(p => /leg|slw/i.test(p.bowl!)), ...S] : st.attack === 'quick' ? [...F].sort((a, b) => b.r.kmh - a.r.kmh) : st.attack === 'pace' ? F : [F[0], S[0], F[1] ?? F[0], S[1] ?? S[0]];
  const out = [...new Set(L)]; if (st.difficulty === 0 && !st.boss && st.kind !== 'daily') out.reverse(); for (const p of all) if (!out.includes(p)) out.push(p); return out;
}
/** A match that is already in its last overs, with the player's side batting second. */
export function stageMatch(st: Stage, me: string): Live {
  if (st.kind === 'match') return createMatch({ format: 'od', overs: st.overs!, days: 1, teams: [me, st.op], ground: st.ground ?? ARENA.id, pitch: st.pitch, night: st.night ?? true, difficulty: st.difficulty, human: 0, freeHit: true, seed: st.seed, wickets: st.wkts, label: st.name }, 0, st.batFirst);
  const op = st.op === me ? TEAMS[(TEAMS.findIndex(t => t.id === me) + 1) % TEAMS.length].id : st.op, overs = st.kind === 'sudden' ? 50 : st.balls / 6;
  // when the player bowls in a job, his side has batted already and the others are after the runs
  const cfg: MatchConfig = { format: 'od', overs, days: 1, teams: st.bowl ? [me, op] : [op, me], ground: st.ground ?? ARENA.id, pitch: st.pitch, night: st.night ?? true, difficulty: st.difficulty, human: st.bowl ? 0 : 1, freeHit: true, seed: st.seed, label: st.name };
  const L = createMatch(cfg, 0, true), i = L.m.innings[0]; i.runs = (st.kind === 'sudden' ? 9999 : st.need) - 1; i.balls = overs * 6; i.done = 'overs'; startNextMut(L.m); return L;
}
