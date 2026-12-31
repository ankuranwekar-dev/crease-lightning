import { clamp, smooth } from '../core/dmath';
import { BALL_A, BALL_M, BALL_R, DT, G } from './env';
import type { Air, PitchState } from '../core/types';

/** Ball state. w = spin vector (rad/s). cs = swing-force coefficient this ball carries (+ = towards +x). */
export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; cs: number }
export const copyBall = (b: Ball): Ball => ({ ...b });

export const CD_BOWLED = 0.45;
export const CD_HIT = 0.38; // a struck ball flies near or past the critical Reynolds number, where drag falls

/** Lift coefficient of a spinning seamed ball against spin parameter S = R*w/v. Fits wind-tunnel lift of 0.30-0.45 N at 30 m/s, 8-17 rev/s. */
export const liftCoef = (S: number) => S / (0.4 + 2.3 * S);

/** Fraction of conventional swing that survives at this speed. New ball: critical Re about 1.95e5 (~145 km/h). */
export function swingAtSpeed(v: number, air: Air, reCrit = 1.95e5): number {
  const re = (air.rho * v * 2 * BALL_R) / air.mu;
  return 1 - smooth(reCrit * 0.93, reCrit * 1.12, re);
}

export function accel(b: Ball, air: Air, cd: number, out: number[]) {
  // drag, lift and swing all come from the air going past the ball, so a wind is taken off its speed first
  const ux = b.vx - (air.wx ?? 0), uy = b.vy - (air.wy ?? 0);
  const v = Math.sqrt(ux * ux + uy * uy + b.vz * b.vz);
  const k = (air.rho * BALL_A) / (2 * BALL_M);
  let ax = -k * cd * v * ux, ay = -k * cd * v * uy, az = -k * cd * v * b.vz - G;
  const w = Math.sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
  if (w > 1 && v > 0.5) {
    // Magnus force along w x v. Only the spin component across the flight path produces lift.
    const cx = b.wy * b.vz - b.wz * uy, cy = b.wz * ux - b.wx * b.vz, cz = b.wx * uy - b.wy * ux;
    const c = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (c > 1e-6) {
      const sPerp = (BALL_R * (c / v)) / v;
      const f = (k * liftCoef(sPerp) * v * v) / c;
      ax += f * cx; ay += f * cy; az += f * cz;
    }
  }
  if (b.cs !== 0) {
    // Swing acts horizontally, square to the flight path.
    const h = Math.sqrt(ux * ux + uy * uy);
    if (h > 1) {
      const f = (k * b.cs * v * v) / h;
      ax += f * -uy * 1; ay += f * ux; // (-vy, vx): for vy < 0 this is +x
    }
  }
  out[0] = ax; out[1] = ay; out[2] = az;
}

const a1 = [0, 0, 0], a2 = [0, 0, 0];
const mid: Ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, cs: 0 };
/** One fixed step (midpoint method, second-order accurate). */
export function stepAir(b: Ball, air: Air, cd = CD_BOWLED, dt = DT) {
  accel(b, air, cd, a1);
  mid.vx = b.vx + a1[0] * dt / 2; mid.vy = b.vy + a1[1] * dt / 2; mid.vz = b.vz + a1[2] * dt / 2;
  mid.wx = b.wx; mid.wy = b.wy; mid.wz = b.wz; mid.cs = b.cs;
  accel(mid, air, cd, a2);
  b.x += mid.vx * dt; b.y += mid.vy * dt; b.z += mid.vz * dt;
  b.vx += a2[0] * dt; b.vy += a2[1] * dt; b.vz += a2[2] * dt;
}

/** Restitution falls a little with impact speed (harder impacts lose more energy to soil and leather). */
export const restitution = (e7: number, vn: number) => clamp(e7 - 0.012 * (vn - 7), 0.2, 0.75);

/**
 * Bounce: rigid sphere on a rough surface. The normal impulse comes from restitution. Friction acts against the
 * slip of the ball's lowest point, limited by Coulomb friction (sliding) or by the impulse that stops the slip (grip).
 * Turn off the pitch, pace lost and top-spin kick all come out of this one rule; nothing is scripted.
 */
export function bounce(b: Ball, e7: number, mu: number, seamDev = 0) {
  const vn = -b.vz;
  const e = restitution(e7, vn);
  // slip velocity of the contact point: v + w x (0,0,-R)
  const sx = b.vx - b.wy * BALL_R;
  const sy = b.vy + b.wx * BALL_R;
  const s = Math.sqrt(sx * sx + sy * sy);
  const jn = (1 + e) * vn;               // per unit mass
  const jt = Math.min(mu * jn, (2 / 7) * s); // 2/7: solid sphere brought to rolling
  if (s > 1e-6) {
    const jx = (-jt * sx) / s, jy = (-jt * sy) / s;
    b.vx += jx; b.vy += jy;
    // torque r x J with r = (0,0,-R), I = 2/5 m R^2
    b.wx += (jy * BALL_R) / (0.4 * BALL_R * BALL_R);
    b.wy += (-jx * BALL_R) / (0.4 * BALL_R * BALL_R);
  }
  b.vz = e * vn;
  if (seamDev !== 0) b.vx += -b.vy * seamDev; // small sideways kick when the seam strikes the turf (radians)
  b.cs = 0; // after pitching the seam is no longer presented, so conventional swing ends
  b.z = BALL_R;
}
export const pitchBounce = (b: Ball, p: PitchState, eMul: number, seamDev: number) => bounce(b, p.e * eMul, p.mu, seamDev);
