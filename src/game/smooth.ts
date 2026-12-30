import type { BallSim } from '../sim/ball';
import { DT } from '../sim/env';
// The simulation moves in steps of 1/240 s, and the fielders in steps of 1/60 s. A screen shows moments in between, so without help
// the ball moves 2 steps in one picture and 3 in the next, and in slow motion everything stutters. This remembers the step before and
// draws the place in between. It only lends the numbers for the length of one drawing; the simulation gets its own back.
type V3 = [number, number, number];
export class Tween {
  private sim: BallSim | null = null; private b: V3 = [0, 0, 0]; private f: number[][] = []; private r: number[][] = []; private at = 0;
  /** call before every step */
  mark(s: BallSim) {
    if (s !== this.sim) { this.sim = s; this.f = []; this.r = []; } const b = s.ball; this.b = [b.x, b.y, b.z]; this.r = s.runners.map(q => [q.x, q.y, q.dist]);
    if (s.tick % 4 === 0) { this.f = s.fielders.map(q => [q.x, q.y, q.run, q.face]); this.at = s.tick; }
  }
  /** the ball between two steps. part = how much of the next step has gone by, 0..1 */
  ball(s: BallSim, part: number): V3 { const b = s.ball; return s === this.sim ? [this.b[0] + (b.x - this.b[0]) * part, this.b[1] + (b.y - this.b[1]) * part, this.b[2] + (b.z - this.b[2]) * part] : [b.x, b.y, b.z]; }
  time(s: BallSim, part: number) { return s === this.sim ? Math.max(0, s.t - DT * (1 - part)) : s.t; }
  /** draw with everybody in between */
  lend(s: BallSim, part: number, draw: () => void) {
    if (s !== this.sim || !this.r.length) { draw(); return; } const F = s.fielders.map(q => [q.x, q.y, q.run, q.face]), R = s.runners.map(q => [q.x, q.y, q.dist]), k = Math.max(0, Math.min(1, (s.tick - 1 + part - this.at) / 4));
    s.fielders.forEach((q, i) => { const p = this.f[i]; if (!p || Math.hypot(q.x - p[0], q.y - p[1]) > 1) return; q.x = p[0] + (q.x - p[0]) * k; q.y = p[1] + (q.y - p[1]) * k; q.run = p[2] + (q.run - p[2]) * k; let d = q.face - p[3]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; q.face = p[3] + d * k; });
    s.runners.forEach((q, i) => { const p = this.r[i]; if (!p) return; q.x = p[0] + (q.x - p[0]) * part; q.y = p[1] + (q.y - p[1]) * part; q.dist = p[2] + (q.dist - p[2]) * part; });
    draw(); s.fielders.forEach((q, i) => { [q.x, q.y, q.run, q.face] = F[i]; }); s.runners.forEach((q, i) => { [q.x, q.y, q.dist] = R[i]; });
  }
}
