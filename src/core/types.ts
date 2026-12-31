// Shared contracts.
// World axes (right-handed, metres, seconds):
//   origin = middle stump at the STRIKER's end, ground level
//   +y runs down the pitch towards the bowler's stumps (y = 20.12)
//   +z is up
//   +x is the bowler's left = OFF side for a right-handed batter
export type Hand = 1 | -1; // 1 = right, -1 = left
export type BowlStyle = 'fast' | 'fastmed' | 'med' | 'off' | 'leg' | 'slo' | 'slw';
export type Role = 'bat' | 'wk' | 'all' | 'bowl';

export interface Ratings {
  vPace: number; vSpin: number; power: number; aggr: number; // batting 0..100
  skill: number; kmh: number; move: number; acc: number; stam: number; // bowling (kmh = stock speed at release)
  catch: number; field: number; throw: number; speed: number; // fielding
}
export interface Look { skin: number; hair: number; beard: number; build: number; head: 'helmet' | 'cap' | 'hat'; height: number }
export interface Player {
  id: string; name: string; short: string; role: Role;
  bat: Hand; arm: Hand; bowl: BowlStyle | null;
  r: Ratings; look: Look;
}
export interface Kit { shirt: number; shirt2: number; trouser: number; trim: number; cap: number; pattern: 'band' | 'chevron' | 'halves' | 'sash' | 'hoops' | 'shoulder' }
export interface Team { id: string; name: string; code: string; kit: Kit; players: Player[]; style: string; home: string }

export type PitchType = 'green' | 'flat' | 'dusty' | 'cracked';
export type Weather = 'sunny' | 'overcast' | 'humid';
export interface Ground {
  id: string; name: string; city: string; country: string;
  rx: number; ry: number; // boundary half-axes, metres
  pitch: PitchType; weather: Weather; altitude: number; tempC: number;
  outfield: number; // rolling deceleration, m/s^2
  crowd: number[]; landmark: string;
  /** a steady wind over the ground, m/s along world x and y */ wind?: [number, number];
  /** a sky of its own, for the eye only */ sky?: 'aurora' | 'sunset' | 'storm';
}
/** Physical state of the strip at a given moment. */
export interface PitchState {
  e: number;        // effective normal restitution at 7 m/s
  mu: number;       // sliding friction
  seam: number;     // sd of seam deviation, degrees, for an upright new seam
  vary: number;     // sd of restitution, relative
  wear: number;     // 0..1
  rough: number;    // 0..1 footmarks
}
export interface BallState { overs: number; white: boolean }
export interface Air { rho: number; mu: number; swing: number; wx?: number; wy?: number } // density, viscosity, stability multiplier

export type VariationId =
  | 'stock' | 'out' | 'in' | 'offcut' | 'legcut' | 'slower' | 'effort'
  | 'offbreak' | 'arm' | 'top' | 'flight' | 'quick' | 'legbreak' | 'googly' | 'slider' | 'wrongun';

export interface DeliveryPlan {
  variation: VariationId;
  x: number; y: number;       // intended pitching point
  over: boolean;              // over the wicket
  meter: number;              // -1 (far too early) .. 0 perfect .. +1 (too late)
}
export type Btn = 'ground' | 'loft' | 'defend';
/** dir: 0 = none, 1..8 clockwise from straight: 1 straight, 2 mid-wicket ... see shots.ts. Always batter-relative. */
/** tick = when the simulation receives it; ref = when the finger actually moved (screen and touch lag removed). */
export interface SimInput { tick: number; ref?: number; kind: 'shot' | 'run' | 'back' | 'throwS' | 'throwN'; sector?: number; btn?: Btn; /** touch play: the exact line wanted, degrees in the batter's frame, and how hard, 0 to 1 */ aim?: number; pow?: number }

export type HowOut = 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped' | 'hitwicket';
export type ExtraKind = 'wide' | 'noball' | 'bye' | 'legbye';

export interface BallEvent {
  t: number; type:
    | 'release' | 'bounce' | 'shot' | 'contact' | 'edge' | 'miss' | 'leave' | 'pad' | 'body' | 'bowled' | 'keeper'
    | 'stop' | 'misfield' | 'catch' | 'drop' | 'throw' | 'stumps' | 'four' | 'six' | 'run' | 'dead' | 'appeal' | 'hitstumps';
  x?: number; y?: number; z?: number; who?: number; v?: number; tag?: string;
}
export interface BallOutcome {
  runsBat: number;               // credited to the batter
  extras: { kind: ExtraKind; runs: number }[];
  boundary: 0 | 4 | 6;
  wicket: null | { how: HowOut; outStriker: boolean; fielder: string | null; bowlerCredit: boolean };
  legal: boolean;
  crossed: boolean;              // batters ended at swapped ends
  // descriptive data for commentary, graphics and stats
  kmh: number; shot: string | null; timing: string | null; contact: 'none' | 'middle' | 'off-centre' | 'edge' | 'inside-edge' | 'top-edge' | 'glove' | 'pad';
  length: number; line: number; region: string | null; carry: number; thirdUmpire: boolean; dropped: string | null;
  turn: number; swing: number; zStumps: number; xStumps: number; lbw: null | { pitch: string; impact: string; hitting: string; out: boolean };
  exit: number;
}

export type Difficulty = 0 | 1 | 2;
export type Format = 'od' | 'test';
export interface MatchConfig {
  format: Format; overs: number; // od: per innings; test: per day
  days: number;
  teams: [string, string]; xi?: [string[], string[]];
  ground: string; pitch?: PitchType; weather?: Weather; night: boolean;
  difficulty: Difficulty; human: 0 | 1 | null; // which side the player controls, null = CPU v CPU
  freeHit: boolean; seed: number; superOver?: boolean; /** wickets a side has; unset = ten */ wickets?: number; label?: string; knockout?: boolean;
}
