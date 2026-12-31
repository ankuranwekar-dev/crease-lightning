import { clamp, dexp, dpow, smooth } from '../core/dmath';
import type { Air, Ground, PitchState, PitchType, Weather } from '../core/types';

export const G = 9.81;
export const BALL_M = 0.16;           // Laws of Cricket: 155.9-163 g
export const BALL_R = 0.0361;         // 22.4-22.9 cm round
export const BALL_A = 3.141592653589793 * BALL_R * BALL_R;
export const PITCH_LEN = 20.12;       // stumps to stumps
export const POP = 1.22;              // popping crease in front of the stumps
export const STUMP_H = 0.711;
export const BAIL_H = 0.724;
export const STUMP_HW = 0.1143;       // half of 22.86 cm
export const DT = 1 / 240;

/** Air density from altitude and temperature (ideal gas + barometric formula); viscosity by Sutherland's law. */
export function airFor(g: Ground, w: Weather, night: boolean): Air {
  const T = 273.15 + g.tempC - (night ? 6 : 0) - (w === 'overcast' ? 5 : 0);
  const p = 101325 * dexp(-g.altitude / 8434);
  // Water vapour is lighter than dry air, so humid air is slightly THINNER.
  const humid = w === 'humid' ? 0.985 : w === 'overcast' ? 0.993 : 1;
  const rho = (p / (287.05 * T)) * humid;
  const mu = 1.716e-5 * dpow(T / 273.15, 1.5) * (384 / (T + 111));
  // Humidity itself does not make a ball swing. Cloud cover calms ground-heated turbulence, which keeps the
  // laminar side of the ball laminar for longer: a small, real effect.
  const air: Air = { rho, mu, swing: w === 'overcast' ? 1.15 : w === 'humid' ? 1.0 : 0.95 };
  if (g.wind) { air.wx = g.wind[0]; air.wy = g.wind[1]; }
  return air;
}

const BASE: Record<PitchType, PitchState> = {
  green:   { e: 0.655, mu: 0.30, seam: 0.98, vary: 0.035, wear: 0, rough: 0 },
  flat:    { e: 0.645, mu: 0.345, seam: 0.64, vary: 0.028, wear: 0, rough: 0 },
  dusty:   { e: 0.585, mu: 0.42, seam: 0.58, vary: 0.05, wear: 0.15, rough: 0.1 },
  cracked: { e: 0.65, mu: 0.385, seam: 0.80, vary: 0.075, wear: 0.15, rough: 0.05 },
};
/** Pitch after `overs` overs of play. A Test strip dries, roughens (more friction, more turn) and loses true bounce. */
export function pitchAt(type: PitchType, overs: number): PitchState {
  const b = BASE[type];
  const w = clamp(b.wear + smooth(40, 430, overs) * 0.85, 0, 1);
  const dw = w - b.wear;
  const fresh = 1 - smooth(0, 25, overs); // first-session moisture
  return {
    e: b.e * (1 - 0.09 * dw),
    mu: b.mu + 0.17 * dw,
    seam: b.seam * (1 + 0.12 * fresh) * (1 - 0.18 * dw) + (type === 'cracked' ? 0.3 * dw : 0.08 * dw),
    vary: b.vary + dw * (type === 'cracked' ? 0.09 : 0.05),
    wear: w,
    rough: clamp(b.rough + dw * 1.0, 0, 1),
  };
}
