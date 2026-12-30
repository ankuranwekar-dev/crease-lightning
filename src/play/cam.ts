import type { BallSim } from '../sim/ball';
import { CY } from '../sim/field';
import { blend, ease, fateOf, inPicture, keep, smooth } from '../game/film';
import type { Shot } from '../three/shot';
// The arena camera. It stands low behind the batter, and when the ball is hit it lifts off and flies after it: one move, no cut.
export function stance(hand: number, tall: boolean): Shot { return tall ? { x: hand * 0.88, y: -4.3, z: 2.36, tx: hand * 0.2, ty: 10, tz: 1.2, fov: 56, exact: true, ball: 2.6, near: true } : { x: hand * 0.95, y: -4.7, z: 2.05, tx: hand * 0.2, ty: 10, tz: 1.8, fov: 42, exact: true, ball: 2.6, near: true }; }
/** Turn just enough that a point is inside the middle part of the picture: less room sideways on a phone that stands up, more up and down. */
export function hold(s: Shot, p: [number, number, number], asp: number, X = 0.6, Y = 0.7): Shot {
  const q = inPicture(s, p, asp); if (!q) return keep(s, p, 0.1); const v = Math.tan((s.fov * Math.PI) / 360), over = (a: number, m: number, t: number) => (Math.abs(a) <= m ? 0 : Math.atan(a * t) - Math.atan(Math.sign(a) * m * t)), yaw = over(q[0], X, v * asp), pit = over(q[1], Y, v); if (!yaw && !pit) return s;
  const dx = s.tx - s.x, dy = s.ty - s.y, h = Math.hypot(dx, dy), L = Math.hypot(h, s.tz - s.z), a = Math.atan2(dx, dy) + yaw / Math.max(0.35, Math.cos(Math.atan2(s.tz - s.z, h))), e = Math.max(-1.4, Math.min(1.4, Math.atan2(s.tz - s.z, h) + pit)); return { ...s, tx: s.x + Math.sin(a) * Math.cos(e) * L, ty: s.y + Math.cos(a) * Math.cos(e) * L, tz: s.z + Math.sin(e) * L };
}
export class Chaser {
  shot: Shot; private d: [number, number] | null = null; private k = 0; private far = 0;
  constructor(readonly from: Shot, readonly tall: boolean, readonly asp = tall ? 393 / 852 : 852 / 393) { this.shot = from; }
  update(sim: BallSim, dt: number, at?: [number, number, number]) {
    const b = sim.ball, B = at ?? [b.x, b.y, b.z]; if (!this.d) { const F = fateOf(sim), x = F.x - 0, y = F.y - 1.5, l = Math.hypot(x, y); this.d = l > 4 ? [x / l, y / l] : (h => [b.vx / h, b.vy / h] as [number, number])(Math.hypot(b.vx, b.vy) || 1); if (this.d[1] < -0.15) this.k = 1; /* behind the wicket: the camera is already on the other side */ }
    this.k = Math.min(1, this.k + dt / 0.85); const [dx, dy] = this.d, r = Math.hypot(B[0], B[1] - 1.5), g = sim.s.ground, aim = Math.min(r, Math.max(g.rx, g.ry) + 6); this.far += (aim - this.far) * ease(aim > this.far ? 3.2 : 1.4, dt);
    const back = 8 - this.far * 0.52, z = 3.6 + Math.min(11, this.far * 0.17) + Math.min(9, B[2] * 0.28); let px = -dx * back, py = 1.5 - dy * back; const q = Math.hypot(px / (g.rx - 2), (py - CY) / (g.ry - 2)); if (q > 1) { px /= q; py = CY + (py - CY) / q; }
    const c = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null, gap = c ? Math.hypot(c.x - B[0], c.y - B[1]) : 1, w = c && sim.phase !== 'held' ? Math.min(0.3, (this.tall ? 1.6 : 4.5) / Math.max(1, gap)) : 0, tx = B[0] + (c ? (c.x - B[0]) * w : 0), ty = B[1] + (c ? (c.y - B[1]) * w : 0), tz = Math.max(0.6, B[2] * 0.74), D = Math.hypot(tx - px, ty - py, tz - z), high = this.tall ? 13 + B[2] * 0.42 : 8.4 + B[2] * 0.3, fov = Math.max(this.tall ? 24 : 15, Math.min(this.tall ? 62 : 46, (2 * Math.atan(high / D) * 180) / Math.PI));
    const want: Shot = { x: px, y: py, z, tx, ty, tz, fov, exact: true, ball: 4.4 }, e = smooth(0, 1, this.k); this.shot = e >= 1 ? want : { ...blend(this.from, want, e), exact: true, ball: 2.8, near: e < 0.12 };
    this.shot = hold(this.shot, B, this.asp); // whatever else happens, the ball stays in the picture
  }
}
/** home again before the next ball */
export const settle = (a: Shot, b: Shot, k: number): Shot => (k >= 1 ? b : { ...blend(a, b, smooth(0, 1, k)), exact: true, ball: b.ball, near: k > 0.75 });
