import type { Btn } from '../core/types';
// All angles and positions are in the BATTER's frame: + = off side, az 0 = straight back past the bowler,
// az +/-180 = straight behind. World x = hand * (batter-frame x).
export type Foot = 'f' | 'b' | 'k' | 's' | 'd'; // front, back, kneeling (sweep), still, down the pitch
export interface Shot {
  id: string; name: string; face: 'v' | 'h'; foot: Foot;
  az: number; el: number;     // intended direction and elevation, degrees
  V: number;                  // bat speed at the sweet spot, m/s
  yc: number;                 // contact plane, metres in front of the stumps
  x: [number, number]; z: [number, number]; // where the bat can comfortably reach
  soft?: number;              // 0..1 soft hands
  tsw: number;                // button press to impact, s
}
const S = (id: string, name: string, face: 'v' | 'h', foot: Foot, az: number, el: number, V: number, yc: number, x: [number, number], z: [number, number], tsw = 0.12, soft = 0): Shot =>
  ({ id, name, face, foot, az, el, V, yc, x, z, tsw, soft });

export const SHOTS = {
  defF:   S('defF', 'FORWARD DEFENCE', 'v', 'f', 4, -28, 0.5, 1.95, [-0.35, 0.5], [0.05, 0.85], 0.1, 1),
  defB:   S('defB', 'BACK-FOOT DEFENCE', 'v', 'b', 4, -25, 0.5, 0.95, [-0.35, 0.5], [0.3, 1.35], 0.1, 1),
  drive:  S('drive', 'STRAIGHT DRIVE', 'v', 'f', 5, -4, 21.5, 2.05, [-0.22, 0.42], [0.06, 0.75]),
  onDrive: S('onDrive', 'ON DRIVE', 'v', 'f', -33, -4, 20.5, 2.0, [-0.4, 0.16], [0.06, 0.75]),
  cover:  S('cover', 'COVER DRIVE', 'v', 'f', 44, -4, 22.5, 2.05, [0.0, 0.85], [0.06, 0.75]),
  square: S('square', 'SQUARE DRIVE', 'v', 'f', 74, -4, 21, 1.95, [0.25, 1.0], [0.06, 0.75]),
  flick:  S('flick', 'FLICK', 'v', 'f', -72, -4, 15.5, 1.95, [-0.5, 0.1], [0.08, 0.8]),
  glance: S('glance', 'LEG GLANCE', 'v', 'f', -138, -5, 5, 1.85, [-0.65, 0.0], [0.08, 0.8]),
  dab:    S('dab', 'LATE DAB', 'v', 'f', 142, -6, 4, 1.7, [0.12, 0.8], [0.08, 0.8]),
  fine:   S('fine', 'GLIDE', 'v', 'f', 158, -6, 3, 1.75, [-0.1, 0.7], [0.08, 0.8]),
  punch:  S('punch', 'BACK-FOOT PUNCH', 'v', 'b', 6, -4, 16, 1.0, [-0.2, 0.42], [0.35, 1.2]),
  bfDrive: S('bfDrive', 'BACK-FOOT DRIVE', 'v', 'b', 50, -4, 18, 1.0, [0.0, 0.75], [0.35, 1.2]),
  whip:   S('whip', 'WHIP OFF THE HIPS', 'v', 'b', -52, -4, 16, 1.0, [-0.45, 0.12], [0.35, 1.25]),
  hip:    S('hip', 'OFF THE HIP', 'v', 'b', -128, -5, 6, 0.95, [-0.6, 0.02], [0.35, 1.3]),
  tuck:   S('tuck', 'TUCK', 'v', 'b', -108, -6, 5, 0.95, [-0.55, 0.12], [0.35, 1.3]),
  cut:    S('cut', 'SQUARE CUT', 'h', 'b', 88, -5, 20.5, 0.95, [0.3, 1.15], [0.3, 1.25]),
  lateCut: S('lateCut', 'LATE CUT', 'h', 'b', 134, -5, 8, 0.75, [0.25, 1.0], [0.2, 1.1]),
  pull:   S('pull', 'PULL', 'h', 'b', -84, -5, 22, 1.3, [-0.5, 0.45], [0.5, 1.45]),
  hook:   S('hook', 'HOOK', 'h', 'b', -122, 22, 19, 1.25, [-0.5, 0.35], [0.95, 2.0]),
  sweep:  S('sweep', 'SWEEP', 'h', 'k', -108, -5, 14.5, 2.25, [-0.7, 0.28], [0.05, 0.75]),
  revSweep: S('revSweep', 'REVERSE SWEEP', 'h', 'k', 108, -4, 12.5, 2.25, [-0.25, 0.6], [0.05, 0.75]),
  loftS:  S('loftS', 'LOFTED STRAIGHT', 'v', 'f', 6, 33, 30.1, 2.1, [-0.28, 0.45], [0.06, 0.95]),
  loftC:  S('loftC', 'OVER COVER', 'v', 'f', 46, 31, 27.4, 2.05, [0.05, 0.85], [0.06, 0.95]),
  loftM:  S('loftM', 'SLOG OVER MID-WICKET', 'h', 'f', -48, 33, 30.6, 2.0, [-0.5, 0.35], [0.08, 1.0], 0.13),
  loftSq: S('loftSq', 'PICK-UP SHOT', 'v', 'f', -80, 33, 25, 1.95, [-0.55, 0.12], [0.08, 0.95]),
  slash:  S('slash', 'SLASH OVER POINT', 'h', 'b', 100, 27, 21, 1.0, [0.3, 1.2], [0.3, 1.6]),
  upper:  S('upper', 'UPPER CUT', 'h', 'b', 138, 34, 12, 0.7, [0.05, 0.95], [0.75, 2.1]),
  ramp:   S('ramp', 'RAMP', 'h', 'f', 160, 38, 5, 1.7, [-0.25, 0.6], [0.05, 1.0]),
  loftP:  S('loftP', 'LOFTED PUNCH', 'v', 'b', 8, 30, 24.5, 1.05, [-0.25, 0.45], [0.4, 1.35]),
  loftBC: S('loftBC', 'BACK-FOOT LOFT OVER COVER', 'v', 'b', 50, 28, 23.2, 1.05, [0.05, 0.8], [0.4, 1.35]),
  loftPull: S('loftPull', 'PULLED IN THE AIR', 'h', 'b', -72, 31, 27, 1.35, [-0.5, 0.45], [0.5, 1.7]),
  slogSw: S('slogSw', 'SLOG SWEEP', 'h', 'k', -64, 34, 28.1, 2.3, [-0.6, 0.35], [0.05, 0.85], 0.13),
  danceS: S('danceS', 'DOWN THE PITCH, STRAIGHT', 'v', 'd', 4, 33, 31.0, 2.95, [-0.3, 0.45], [0.05, 1.0], 0.13),
  danceC: S('danceC', 'DOWN THE PITCH, INSIDE-OUT', 'v', 'd', 46, 31, 29.3, 2.9, [0.0, 0.85], [0.05, 1.0], 0.13),
} as const satisfies Record<string, Shot>;
export type ShotId = keyof typeof SHOTS;

// sector: 0 none, 1 straight, 2 mid-wicket, 3 square leg, 4 fine leg, 5 fine, 6 third man, 7 point, 8 cover
export const SECTORS = ['', 'STRAIGHT', 'MID-WICKET', 'SQUARE LEG', 'FINE LEG', 'FINE', 'THIRD MAN', 'POINT', 'COVER'];

/** The shot table: direction x button x length x pace-or-spin, for the line the batter believes it is on. */
export function pickShot(sector: number, btn: Btn, short: boolean, spin: boolean, line: number, height: number): Shot {
  const s = SHOTS;
  if (btn === 'defend') return short ? s.defB : s.defF;
  if (sector === 0) { // play it where it is bowled
    if (btn === 'loft') return short ? (line > 0.45 ? s.slash : s.loftPull) : line > 0.3 ? s.loftC : line < -0.12 ? s.loftSq : s.loftS;
    if (short) return line > 0.42 ? s.cut : line < -0.1 ? s.hip : height > 0.95 ? s.pull : s.punch;
    return line > 0.24 ? s.cover : line < -0.14 ? s.flick : s.drive;
  }
  if (btn === 'ground') {
    if (short) return [s.punch, s.punch, s.whip, s.pull, s.hip, s.tuck, s.lateCut, s.cut, s.bfDrive][sector];
    if (spin && sector === 4) return s.sweep;
    if (spin && sector === 6) return s.revSweep;
    if (sector === 5) return line < -0.05 ? s.glance : s.fine;
    return [s.drive, s.drive, s.onDrive, s.flick, s.glance, s.glance, s.dab, s.square, s.cover][sector];
  }
  if (short) return [s.loftP, s.loftP, s.loftPull, height > 1.15 ? s.hook : s.loftPull, height > 0.95 ? s.hook : s.loftPull, height > 0.8 ? s.upper : s.slash, height > 0.8 ? s.upper : s.slash, s.slash, s.loftBC][sector];
  if (spin) return [s.danceS, s.danceS, s.loftM, s.slogSw, s.slogSw, s.ramp, s.ramp, s.loftC, s.danceC][sector];
  return [s.loftS, s.loftS, s.loftM, s.loftSq, s.loftSq, s.ramp, s.ramp, s.loftC, s.loftC][sector];
}
