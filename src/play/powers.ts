import type { BallSetup } from '../sim/ball';
import { ASSIST } from './stages';
// What a player can earn and spend. None of them touches the flight or the bounce of the ball: they change what a better
// batter or bowler would have (eyes, hands, strength, rhythm), the pace of the show, or how many wickets are in hand.

export type PowerId = 'clock' | 'sweet' | 'thunder' | 'life' | 'pin' | 'express';
export interface Power { id: PowerId; name: string; line: string; side: 'bat' | 'bowl'; /** stars needed before it can be had */ at: number; c: number; /** the drawing on its button */ icon: string }
const ic = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const POWERS: Power[] = [
  { id: 'clock', name: 'Slow clock', line: 'The next six balls come slower to your eye', side: 'bat', at: 2, c: 0x7fd8ff, icon: ic('<path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 3v4.6l3 1.8-1 1.6-4-2.4V7z"/>') },
  { id: 'sweet', name: 'Sweet spot', line: 'For six balls, early or late matters half as much', side: 'bat', at: 8, c: 0x5affa8, icon: ic('<path fill-rule="evenodd" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>') },
  { id: 'life', name: 'Second wind', line: 'One more wicket in hand for this job', side: 'bat', at: 14, c: 0xff6a8a, icon: ic('<path d="M12 21 3.500 12.500a5 5 0 0 1 7-7L12 7l1.500-1.500a5 5 0 0 1 7 7z"/>') },
  { id: 'thunder', name: 'Thunder arm', line: 'A stronger swing for six balls', side: 'bat', at: 20, c: 0xffd21e, icon: ic('<path d="M13 2 4 14h6l-2 8 11-13h-6z"/>') },
  { id: 'pin', name: 'Pinpoint', line: 'A much wider rhythm window for six balls', side: 'bowl', at: 5, c: 0xff9a3a, icon: ic('<path fill-rule="evenodd" d="M11 2h2v3.1A7 7 0 0 1 18.900 11H22v2h-3.100A7 7 0 0 1 13 18.900V22h-2v-3.100A7 7 0 0 1 5.100 13H2v-2h3.100A7 7 0 0 1 11 5.100zm1 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>') },
  { id: 'express', name: 'Express', line: 'Your bowler finds 9 km/h more for six balls', side: 'bowl', at: 17, c: 0xc08aff, icon: ic('<path d="M3 5l8 7-8 7zm9 0 8 7-8 7z"/>') },
];
export const powerById = (id: PowerId) => POWERS.find(p => p.id === id)!;

/** how much slower the ball looks with the slow clock */
export const CLOCK = 0.72;
/** the ball as it is set up, with the powers that are running */
export function empower(s: BallSetup, on: ReadonlySet<PowerId>): BallSetup {
  if (on.has('sweet')) s.assist = (s.assist ?? ASSIST[s.difficulty]) * 0.55;
  if (on.has('thunder')) s.striker = { ...s.striker, r: { ...s.striker.r, power: Math.min(100, s.striker.r.power + 30) } };
  if (on.has('express')) s.bowler = { ...s.bowler, r: { ...s.bowler.r, kmh: s.bowler.r.kmh + 9 } };
  return s;
}
