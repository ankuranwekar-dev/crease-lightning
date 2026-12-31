import { Rng } from '../core/rng';
import type { BallSim } from '../sim/ball';
import { DEG, dcos, dsin } from '../core/dmath';
import type { Difficulty, PitchType } from '../core/types';
import type { Preset } from '../sim/field';
import type { Attack, Stage } from './stages';
// The World Tour: ten grounds, three jobs at each, the third against somebody with a name. This file is only rules and numbers,
// so that the game, the screens and the automatic player all read the same ones.

export type Goal =
  | { k: 'chase'; n: number }   // score n
  | { k: 'sixes'; n: number }
  | { k: 'deck'; n: number }    // n runs from strokes kept on the ground
  | { k: 'targets'; n: number } // put the ball through n lit circles
  | { k: 'timing'; n: number }  // n clean hits in a row
  | { k: 'survive'; n: number } // still there after the last ball; n clean hits for the third star
  | { k: 'compass'; n: number } // score off side, straight and leg side, n times each
  | { k: 'defend'; n: number }  // bowl: they must not reach n
  | { k: 'wickets'; n: number } // bowl
  | { k: 'dots'; n: number };   // bowl
export const bowling = (g: Goal) => g.k === 'defend' || g.k === 'wickets' || g.k === 'dots';

/** what one ball did, as far as a job cares */
export interface Entry { runs: number; off: number; four: boolean; six: boolean; wicket: boolean; legal: boolean; loft: boolean; clean: boolean; zone: boolean; /** where the stroke went in the batter's view, degrees: 0 straight, + off side; null = no hit */ az: number | null }

export interface Mission { id: string; stop: number; at: number; name: string; goal: Goal; balls: number; wkts: number; attack: Attack; pitch?: PitchType; difficulty: Difficulty; field: Preset; /** fielders allowed deep */ deep: number; spare: number; boss?: string; night?: boolean }
export interface Stop { id: string; ground: string; name: string; trait: string; /** stars needed to open it */ need: number; tint: [number, number] }

export const STOPS: Stop[] = [
  { id: 'skyline', ground: 'skyline', name: 'Skyline Arena', trait: 'Home. A true pitch under lights', need: 0, tint: [0x2f6bff, 0x7a2fd0] },
  { id: 'gully', ground: 'gully', name: 'Purani Gali', trait: 'Tiny square walls. Break a window', need: 2, tint: [0xe8542c, 0xf6b42a] },
  { id: 'jacaranda', ground: 'jacaranda', name: 'Jacaranda Park', trait: 'A big ground in the sun. Find the gaps', need: 5, tint: [0x8a5ad0, 0x4cae5a] },
  { id: 'coralbay', ground: 'coralbay', name: 'Coral Bay', trait: 'By the sea. Flat and quick', need: 9, tint: [0x14a0b0, 0xf0b428] },
  { id: 'saltpan', ground: 'saltpan', name: 'Salt Flats', trait: 'Huge and fast. Run like mad', need: 13, tint: [0xf2a13c, 0x8c2f39] },
  { id: 'wetherby', ground: 'wetherby', name: 'Wetherby Lane', trait: 'Cloud and green grass. It swings', need: 18, tint: [0x4a6a8a, 0x5a8a4a] },
  { id: 'gale', ground: 'gale', name: 'Gale Point', trait: 'A real wind. It carries the ball to off', need: 23, tint: [0x1f4a7a, 0x5a7a9a] },
  { id: 'saraswati', ground: 'saraswati', name: 'Saraswati Gardens', trait: 'Dust. It turns a mile', need: 29, tint: [0xd0862a, 0x2f7fe0] },
  { id: 'snowline', ground: 'snowline', name: 'Snowline Bowl', trait: 'Thin air at 3,600 m. It flies', need: 35, tint: [0x1aa890, 0x3a3a9a] },
  { id: 'thunder', ground: 'skyline', name: 'Thunder Final', trait: 'The storm comes home', need: 42, tint: [0xffc928, 0x2a1060] },
];

type M = Omit<Mission, 'id' | 'stop' | 'at'>;
const bat = (name: string, goal: Goal, balls: number, o: Partial<M> = {}): M => ({ name, goal, balls, wkts: 2, attack: 'pace', difficulty: 0, field: 'balanced', deep: 3, spare: 2, ...o });
const bowl = (name: string, goal: Goal, balls: number, o: Partial<M> = {}): M => ({ name, goal, balls, wkts: 3, attack: 'pace', difficulty: 0, field: 'balanced', deep: 4, spare: 1, ...o });
const LIST: M[][] = [
  [bat('First light', { k: 'chase', n: 8 }, 6, { field: 'attack', deep: 2 }), bat('Light them up', { k: 'targets', n: 2 }, 12, { wkts: 3, field: 'attack', deep: 2, spare: 3 }), bat('The First Spark', { k: 'chase', n: 20 }, 12, { boss: 'The First Spark', attack: 'mixed' })],
  [bat('Over the wall', { k: 'sixes', n: 2 }, 12, { wkts: 3, spare: 4 }), bowl('Keep it in the lane', { k: 'defend', n: 18 }, 6, { attack: 'spin' }), bat('The Window Breaker', { k: 'sixes', n: 3 }, 12, { boss: 'The Window Breaker', attack: 'spin', spare: 2 })],
  [bat('Along the carpet', { k: 'deck', n: 11 }, 12, { wkts: 3, spare: 2 }), bat('All round the park', { k: 'compass', n: 1 }, 12, { wkts: 3, spare: 4 }), bat('The Gap Hunter', { k: 'chase', n: 22 }, 12, { boss: 'The Gap Hunter', field: 'defend', deep: 4, attack: 'mixed' })],
  [bat('Clean as a bell', { k: 'timing', n: 3 }, 12, { wkts: 3, spare: 4 }), bowl('Tie them down', { k: 'dots', n: 5 }, 12), bowl('The Reef Breaker', { k: 'wickets', n: 2 }, 18, { boss: 'The Reef Breaker', field: 'attack', deep: 2, spare: 3 })],
  [bat('Long legs', { k: 'chase', n: 18 }, 12, { difficulty: 1, deep: 4 }), bat('Mirage', { k: 'targets', n: 3 }, 18, { wkts: 3, difficulty: 1, attack: 'mixed', spare: 3 }), bat('The Desert Express', { k: 'survive', n: 6 }, 12, { wkts: 1, difficulty: 1, attack: 'quick', boss: 'The Desert Express' })],
  [bat('See it off', { k: 'survive', n: 5 }, 12, { wkts: 1, difficulty: 1, pitch: 'green' }), bowl('Make it talk', { k: 'wickets', n: 2 }, 18, { difficulty: 1, field: 'attack', deep: 2, spare: 3 }), bat('The Cloud Man', { k: 'chase', n: 24 }, 12, { difficulty: 1, boss: 'The Cloud Man', pitch: 'green' })],
  [bat('Ride the wind', { k: 'sixes', n: 3 }, 18, { wkts: 3, difficulty: 1, spare: 4 }), bowl('Hold the headland', { k: 'defend', n: 20 }, 12, { difficulty: 1 }), bat('Green Fire', { k: 'chase', n: 28 }, 18, { wkts: 3, difficulty: 1, attack: 'quick', boss: 'Green Fire' })],
  [bat('Sweep the dust', { k: 'compass', n: 2 }, 24, { wkts: 3, difficulty: 1, attack: 'spin', spare: 3 }), bowl('Web', { k: 'dots', n: 4 }, 12, { difficulty: 2, attack: 'spin' }), bat('The Wrist Wizard', { k: 'chase', n: 26 }, 12, { wkts: 3, difficulty: 2, attack: 'wrist', boss: 'The Wrist Wizard' })],
  [bat('Touch the sky', { k: 'sixes', n: 4 }, 18, { wkts: 3, difficulty: 2, spare: 2, night: true }), bat('Northern lights', { k: 'targets', n: 4 }, 18, { wkts: 3, difficulty: 2, attack: 'mixed', night: true }), bat('The Ice Wall', { k: 'chase', n: 32 }, 12, { wkts: 3, difficulty: 2, attack: 'quick', boss: 'The Ice Wall', night: true })],
  [bowl('Last stand', { k: 'defend', n: 22 }, 12, { difficulty: 2, attack: 'mixed', field: 'defend', deep: 5 }), bat('Thunder rolls', { k: 'timing', n: 5 }, 18, { wkts: 3, difficulty: 2, attack: 'mixed', spare: 4 }), bat('The Lightning King', { k: 'chase', n: 40 }, 18, { wkts: 3, difficulty: 2, attack: 'quick', boss: 'The Lightning King' })],
];
export const MISSIONS: Mission[] = LIST.flatMap((L, stop) => L.map((m, at) => ({ ...m, id: `${STOPS[stop].id}-${at + 1}`, stop, at })));
export const missionById = (id: string) => MISSIONS.find(m => m.id === id)!;

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : w.endsWith('x') ? 'es' : 's'}`;
export function brief(m: Mission): string {
  const g = m.goal, b = plural(m.balls, 'ball');
  switch (g.k) {
    case 'chase': return `Score ${g.n} from ${b}`;
    case 'sixes': return `Hit ${plural(g.n, 'six')} in ${b}`;
    case 'deck': return `Make ${g.n} along the ground. Lofted runs do not count`;
    case 'targets': return `Put the ball through ${plural(g.n, 'lit circle')} in ${b}`;
    case 'timing': return `${g.n} clean hits in a row`;
    case 'survive': return `Bat out ${b} without getting out`;
    case 'compass': return g.n === 1 ? 'Score off side, straight and leg side' : `Score ${g.n === 2 ? 'twice' : `${g.n} times`} each to off, straight and leg`;
    case 'defend': return `Bowl. Stop them making ${g.n} from ${b}`;
    case 'wickets': return `Bowl. Take ${plural(g.n, 'wicket')} in ${b}`;
    case 'dots': return `Bowl ${plural(g.n, 'dot ball')} in ${b}`;
  }
}
/** the three stars, in words */
export function starsFor(m: Mission): [string, string, string] {
  const g = m.goal;
  return ['Do the job', bowling(g) ? 'Give away no boundary' : 'Lose no wicket', g.k === 'survive' ? `Hit ${g.n} balls cleanly` : g.k === 'defend' ? `Keep them under ${g.n - 6}` : `Finish with ${plural(m.spare, 'ball')} to spare`];
}

export interface Verdict { have: number; of: number; done: boolean; failed: boolean; /** what the screen says beside the number that is left */ label: string }
const sector = (az: number) => (az > 35 && az < 150 ? 0 : Math.abs(az) <= 35 ? 1 : az < -35 && az > -150 ? 2 : -1);
export const SECTORS = ['off', 'straight', 'leg'];
/** how many times each side of the field has been scored in */
export const compass = (log: Entry[]) => { const c = [0, 0, 0]; for (const e of log) if (e.off > 0 && e.az !== null) { const s = sector(e.az); if (s >= 0) c[s]++; } return c; };

/** Where the job stands after these balls. `extra` is wickets added by a power. */
export function judge(m: Mission, log: Entry[], extra = 0): Verdict {
  const g = m.goal, used = log.filter(e => e.legal).length, left = m.balls - used, outs = log.filter(e => e.wicket).length, allOut = outs >= m.wkts + extra, sum = (f: (e: Entry) => number) => log.reduce((a, e) => a + f(e), 0);
  let have = 0, of = 'n' in g ? g.n : 0, done = false, failed = false, label = '';
  switch (g.k) {
    case 'chase': have = sum(e => e.runs); done = have >= g.n; label = `runs from ${left}`; break;
    case 'sixes': have = sum(e => Number(e.six)); done = have >= g.n; failed = g.n - have > left; label = `sixes, ${plural(left, 'ball')}`; break;
    case 'deck': have = sum(e => (e.loft ? 0 : e.off)); done = have >= g.n; label = `runs, ${plural(left, 'ball')}`; break;
    case 'targets': have = sum(e => Number(e.zone)); done = have >= g.n; failed = g.n - have > left; label = `circles, ${plural(left, 'ball')}`; break;
    case 'timing': { let run = 0, best = 0; for (const e of log) { run = e.clean ? run + 1 : 0; best = Math.max(best, run); } have = best >= g.n ? g.n : run; done = best >= g.n; failed = !done && run + left < g.n; label = `in a row, ${plural(left, 'ball')}`; break; }
    case 'survive': have = used; of = m.balls; done = used >= m.balls && !allOut; label = 'balls to see out'; break;
    case 'compass': { const c = compass(log); have = c.reduce((a, v) => a + Math.min(v, g.n), 0); of = g.n * 3; done = have >= of; failed = of - have > left; label = 'left: ' + (c.map((v, i) => (v >= g.n ? '' : SECTORS[i])).filter(Boolean).join(', ') || 'none'); break; }
    case 'defend': have = sum(e => e.runs); of = g.n; failed = have >= g.n; done = !failed && (left <= 0 || allOut); label = `they need, ${plural(left, 'ball')}`; break;
    case 'wickets': have = outs; done = have >= g.n; failed = g.n - have > left; label = `wickets, ${plural(left, 'ball')}`; break;
    case 'dots': have = sum(e => Number(e.legal && e.runs === 0)); done = have >= g.n; failed = g.n - have > left; label = `dots, ${plural(left, 'ball')}`; break;
  }
  if (!done && !failed && (left <= 0 || (!bowling(g) && allOut) || (bowling(g) && g.k !== 'defend' && allOut))) failed = true;
  return { have, of, done, failed, label };
}
/** stars for a finished job */
export function starsWon(m: Mission, log: Entry[], extra = 0): number {
  const v = judge(m, log, extra); if (!v.done) return 0;
  const g = m.goal, used = log.filter(e => e.legal).length;
  const second = bowling(g) ? !log.some(e => e.four || e.six) : !log.some(e => e.wicket);
  const third = g.k === 'survive' ? log.filter(e => e.clean).length >= g.n : g.k === 'defend' ? v.have < g.n - 6 : m.balls - used >= m.spare;
  return 1 + Number(second) + Number(third);
}

/** the stage the game plays for a job */
export function missionStage(m: Mission, salt = 0): Stage {
  const r = new Rng(7001 + m.stop * 97 + m.at * 13 + salt, 17), s = STOPS[m.stop], b = bowling(m.goal);
  const pitch: PitchType = m.pitch ?? PITCH_OF[s.ground] ?? 'flat';
  return { kind: 'tour', id: m.id, mission: m.id, name: m.name, line: brief(m), op: OPPONENTS[(m.stop * 3 + m.at) % OPPONENTS.length], need: m.goal.k === 'chase' || m.goal.k === 'defend' ? m.goal.n : 999, balls: m.balls, wkts: m.wkts, attack: m.attack, pitch, difficulty: m.difficulty, field: m.field, deep: m.deep, seed: 1000 + r.int(0, 900000), spare: m.spare, boss: m.boss, ground: s.ground, night: m.night ?? (s.ground === 'skyline'), bowl: b };
}
const OPPONENTS = ['aus', 'eng', 'nzl', 'rsa', 'win', 'pak', 'sri', 'ban', 'afg', 'ire', 'zim'];
export const PITCH_OF: Record<string, PitchType> = { gully: 'cracked', wetherby: 'green', gale: 'green', saraswati: 'dusty', snowline: 'flat', coralbay: 'flat', jacaranda: 'flat', saltpan: 'flat', skyline: 'flat' };

// What happens on the field, as a job sees it. The game and the automatic player both use these.
/** a lit circle: x is in the batter's terms, + to the off side */
export interface Spot { x: number; y: number; r: number }
/** the n-th circle of a job: in the biggest gap on its side of the field, off and leg in turn, somewhere a stroke can reach.
 *  `men` are the fielders in the batter's terms. */
export function spotAt(seed: number, n: number, rx: number, ry: number, men: readonly { x: number; y: number }[] = []): Spot {
  const r = new Rng(seed, 41, n), side = [-1, 1, -1, 1][n % 4];
  let best = 0, room = -1;
  for (let k = 0; k < 9; k++) {
    const a = side * r.range(10, 78); let gap = 180;
    for (const p of men) { const d = Math.abs(Math.atan2(p.x, p.y - 1.5) / DEG - a); if (d < gap) gap = d; }
    if (gap > room) { room = gap; best = a; }
  }
  // the same walk from the bat on every ground, so that a big one does not put them out of reach
  const far = Math.min(r.range(21, 31), Math.min(rx, ry) - 16), az = best * DEG;
  return { x: dsin(az) * far, y: 1.5 + dcos(az) * far, r: 7 };
}
/** how hard the other side goes at the player's bowling */
export const bowlAggr = (g: Goal, d: Difficulty) => (g.k === 'wickets' ? [0.8, 0.85, 0.9][d] : [0.5, 0.62, 0.72][d]);
/** the ball is low enough, and inside the circle */
export const through = (b: { x: number; y: number; z: number }, m: Spot, hand: number) => { const dx = b.x - m.x * hand, dy = b.y - m.y; return b.z < 1.2 && dx * dx + dy * dy < m.r * m.r; };
/** off the middle or close to it */
export const cleanHit = (s: BallSim) => !!s.bat?.ball && !s.bat.shot.soft && (s.bat.grade === 'perfect' || s.bat.grade === 'good');
