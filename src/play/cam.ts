import type { BallSim } from '../sim/ball';
import { CY } from '../sim/field';
import { blend, ease, fateOf, inPicture, keep, smooth } from '../game/film';
import type { Shot } from '../three/shot';
// The arena's cameras. Four places to bat from, two to bowl from, and one that flies after the ball.
export const VIEWS = ['Behind the bat', 'Off stump', 'Leg stump', 'Front on'] as const, BOWL_VIEWS = ['Behind the bowler', 'High'] as const;
/** which way the picture looks: 1 = up the pitch from the batter, -1 = down it from the bowler */
export const headingOf = (view: number): 1 | -1 => (view === 3 ? -1 : 1);
/** A flick on the glass to a direction on the field, in degrees from straight, + to the bowler's left. The ball goes where the finger goes, in every view. */
export function flickToField(dir: number, heading: 1 | -1): number { let a = heading === 1 ? dir : 180 + dir; while (a > 180) a -= 360; while (a <= -180) a += 360; return a; }
export function stance(view: number, hand: number, tall: boolean, spin = false): Shot {
  const E = { exact: true, ball: 2.8 };
  if (view === 3) return tall ? { x: 0.3, y: 37, z: 5.3, tx: 0, ty: 3, tz: 0.62, fov: 16.5, ...E } : { x: 0.3, y: 37, z: 5.3, tx: 0, ty: 4, tz: 0.9, fov: 11.5, ...E };
  if (view === 1) return tall ? { x: hand * 1.4, y: -3.5, z: 1.6, tx: -hand * 1.2, ty: 9, tz: 1.02, fov: 58, ...E } : { x: hand * 1.75, y: -3.3, z: 1.55, tx: -hand * 0.3, ty: 9, tz: 1.45, fov: 44, ...E };
  if (view === 2) return tall ? { x: -hand * 1.9, y: -4.1, z: 1.75, tx: hand * 0.9, ty: 9, tz: 1.02, fov: 58, ...E } : { x: -hand * 2.05, y: -3.5, z: 1.65, tx: hand * 0.5, ty: 9, tz: 1.45, fov: 44, ...E };
  // the keeper stands up to the stumps for a spinner: look over him instead of leaving him out
  if (spin) return tall ? { x: hand * 1.0, y: -5.9, z: 3.5, tx: hand * 0.16, ty: 10, tz: 0.85, fov: 49, ...E } : { x: hand * 1.1, y: -6.0, z: 3.3, tx: hand * 0.2, ty: 10, tz: 1.25, fov: 38, ...E };
  return tall ? { x: hand * 0.88, y: -4.3, z: 2.36, tx: hand * 0.2, ty: 10, tz: 1.2, fov: 56, ...E } : { x: hand * 0.95, y: -4.7, z: 2.05, tx: hand * 0.2, ty: 10, tz: 1.8, fov: 42, ...E };
}
/** The bowler's camera. It stands still for the whole run-up. */
export function mark(view: number, tall: boolean): Shot { const E = { exact: true, ball: 2.8 }; return view === 1 ? (tall ? { x: 0, y: 40, z: 13, tx: 0, ty: 5.5, tz: 0, fov: 19, ...E } : { x: 0, y: 42, z: 12, tx: 0, ty: 6.5, tz: 0, fov: 14.5, ...E }) : tall ? { x: 0.35, y: 37.5, z: 5.6, tx: 0, ty: 4.4, tz: 0.35, fov: 18, ...E } : { x: 0.35, y: 38.5, z: 5.2, tx: 0, ty: 5.2, tz: 0.75, fov: 12.5, ...E }; }

/** Turn just enough that a point is inside the middle part of the picture: less room sideways on a phone that stands up, more up and down. */
export function hold(s: Shot, p: [number, number, number], asp: number, X = 0.76, Y = 0.76): Shot {
  const q = inPicture(s, p, asp); if (!q) return keep(s, p, 0.1); const v = Math.tan((s.fov * Math.PI) / 360), over = (a: number, m: number, t: number) => (Math.abs(a) <= m ? 0 : Math.atan(a * t) - Math.atan(Math.sign(a) * m * t)), yaw = over(q[0], X, v * asp), pit = over(q[1], Y, v); if (!yaw && !pit) return s;
  const dx = s.tx - s.x, dy = s.ty - s.y, h = Math.hypot(dx, dy), L = Math.hypot(h, s.tz - s.z), a = Math.atan2(dx, dy) + yaw / Math.max(0.35, Math.cos(Math.atan2(s.tz - s.z, h))), e = Math.max(-1.4, Math.min(1.4, Math.atan2(s.tz - s.z, h) + pit)); return { ...s, tx: s.x + Math.sin(a) * Math.cos(e) * L, ty: s.y + Math.cos(a) * Math.cos(e) * L, tz: s.z + Math.sin(e) * L };
}
/** The camera that goes after a hit ball. The rule: it never turns the field round. Off side stays on the side where it was when the ball
 *  was hit, so the eye never has to work out where it is. It may swing up to 48 degrees; a ball that goes behind the camera is watched from above. */
export class Chaser {
  shot: Shot; private a: number | null = null; private over = false; private k = 0; private far = 0; private base = 0; private near: [number, number] | null = null;
  constructor(readonly from: Shot, readonly tall: boolean, readonly asp = tall ? 393 / 852 : 852 / 393, readonly heading: 1 | -1 = 1) { this.shot = from; }
  update(sim: BallSim, dt: number, at?: [number, number, number]) {
    const b = sim.ball, B = at ?? [b.x, b.y, b.z], g = sim.s.ground, H = this.heading;
    if (this.a === null) { const F = fateOf(sim), l = Math.hypot(F.x, F.y - 1.5), v = Math.hypot(b.vx, b.vy) || 1, x = l > 4 ? F.x / l : b.vx / v, y = l > 4 ? (F.y - 1.5) / l : b.vy / v, a = Math.atan2(x * H, y * H); this.over = Math.abs(a) > 1.75; this.a = this.over ? 0 : Math.max(-0.84, Math.min(0.84, a)); this.base = H === 1 ? 0 : Math.PI; }
    this.k = Math.min(1, this.k + dt / (this.over ? 1.0 : 0.85)); const r = Math.hypot(B[0], B[1] - 1.5), aim = Math.min(r, Math.max(g.rx, g.ry) + 6); this.far += (aim - this.far) * ease(aim > this.far ? 3.2 : 1.4, dt);
    // The ball and the man who goes for it, together: look between them, and open the lens or step back until both fit. An empty lawn tells the player nothing.
    const F = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null; let ox = F ? F.x - B[0] : 0, oy = F ? F.y - B[1] : 0; const cap = Math.min(1, 23 / Math.max(1, Math.hypot(ox, oy))); ox *= cap; oy *= cap;
    const quick = ease(this.near === null ? 60 : 3, dt); this.near ??= [ox, oy]; this.near[0] += (ox - this.near[0]) * quick; this.near[1] += (oy - this.near[1]) * quick;
    const c = this.base + this.a, cx = Math.sin(c), cy = Math.cos(c), [nx, ny] = this.near, side = Math.abs(nx * cy - ny * cx), deep = Math.abs(nx * cx + ny * cy), up = Math.max(0, B[2]), w = 0.52, tx = B[0] + nx * w, ty = B[1] + ny * w, tz = Math.max(0.6, up * 0.42);
    const tall = this.tall, room = Math.max(tall ? 27 : 16, (side * 1.22 + 6) / this.asp, deep * 0.62 + up * 1.15 + 11), max = tall ? 66 : 48, need = room / 2 / Math.tan((max * Math.PI) / 360);
    let R = Math.max(this.over ? 11 + this.far * 0.16 : 8 + this.far * 0.48, need * 0.86), px = tx - cx * R, py = ty - cy * R, z = (this.over ? 9 + this.far * 0.24 : 3.6 + Math.min(11, this.far * 0.17)) + up * 0.42;
    const lim = this.over ? -7 : 2, q = Math.hypot(px / (g.rx - lim), (py - CY) / (g.ry - lim)); if (q > 1) { px /= q; py = CY + (py - CY) / q; } R = Math.hypot(tx - px, ty - py); z = Math.max(z, tz + Math.sqrt(Math.max(0, need * need - R * R))); const D = Math.hypot(R, tz - z), fov = Math.max(tall ? 26 : 16, Math.min(max, (2 * Math.atan(room / 2 / D) * 180) / Math.PI));
    const want: Shot = { x: px, y: py, z, tx, ty, tz, fov, exact: true, ball: 4.4 }, e = smooth(0, 1, this.k); this.shot = e >= 1 ? want : { ...blend(this.from, want, e), exact: true, ball: 3.2 }; this.shot = hold(this.shot, B, this.asp); // whatever else happens, the ball stays in the picture
  }
}
/** home again before the next ball */
export const settle = (a: Shot, b: Shot, k: number): Shot => (k >= 1 ? b : { ...blend(a, b, smooth(0, 1, k)), exact: true, ball: b.ball });

/** People who are left out of the picture because they would stand in front of a low camera, or run through it. A man who has been left out comes
 *  back only where nobody sees it happen: outside the picture, or when the ball comes to him. */
export class Wings {
  private out = new Set<number>(); private sim: BallSim | null = null;
  ids(sim: BallSim, s: Shot, asp: number, low: boolean): Set<number> {
    if (sim !== this.sim) { this.sim = sim; this.out = new Set(); } const live = sim.liveT >= 0, b = sim.ball;
    if (s.y > 30) this.out.add(13); else this.out.delete(13); /* the umpire's hat fills the picture from the bowler's end */
    sim.fielders.forEach((f, i) => { if (i === 1) return; const near = Math.hypot(f.x - s.x, f.y - s.y), needed = i === sim.holder || (live && (i === sim.chaser || (sim.phase === 'throw' && i === 0)) && Math.hypot(b.x - f.x, b.y - f.y) < 9) || (!sim.bat?.ball && live && i === 0); const p = inPicture(s, [f.x, f.y, 1], asp), seen = !!p && Math.abs(p[0]) < 1.25 && Math.abs(p[1]) < 1.35;
      if (this.out.has(i)) { if (needed || (!seen && near > 12)) this.out.delete(i); return; } if (needed) return;
      if (low && !live && ((f.y < -1.6 && near < 7) || near < 2.2)) this.out.add(i); else if (live && !seen && near < 12 && (i === 0 || f.y < -1.6)) this.out.add(i); });
    return this.out;
  }
}
