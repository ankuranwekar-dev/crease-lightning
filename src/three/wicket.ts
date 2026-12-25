import { Matrix4, Quaternion, Vector3 } from 'three';
import { Rng } from '../core/rng';
// What the stumps and bails do once they are hit: five rigid rods with gravity, spin and bounces off the turf.
const H = 0.711, GAP = 0.0965, DT = 1 / 240;
interface Rod { p: Vector3; q: Quaternion; v: Vector3; w: Vector3; half: number; axis: Vector3; m: number; free: boolean; frames: Float32Array }
const LEN = 200, STEP = 3; // 2.5 s kept at 80 Hz
export class Wicket {
  private rods: Rod[] = [];
  /** v = ball velocity (m/s), x and z = where it struck, relative to middle stump. bailsOnly = a run-out or stumping. */
  constructor(seed: number, v: [number, number, number], x: number, z: number, bailsOnly: boolean) {
    const r = new Rng(seed, 77, 3), sp = Math.min(22, Math.hypot(v[0], v[1], v[2])) / 30, dir = new Vector3(...v).normalize();
    for (let i = 0; i < 5; i++) {
      const st = i < 3, X = st ? (i - 1) * GAP : (i === 3 ? -0.5 : 0.5) * GAP, rod: Rod = { p: new Vector3(X, 0, st ? H / 2 : H + 0.008), q: new Quaternion(), v: new Vector3(), w: new Vector3(), half: st ? H / 2 : 0.055, axis: st ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), m: 1, free: false, frames: new Float32Array(LEN * 7) };
      if (st) { const d = Math.abs(X - x), hit = d < 0.055 && !bailsOnly, brush = d < 0.12 && !bailsOnly; if (hit) { const lever = (z - 0.05) / H; rod.v.copy(dir).multiplyScalar(2.2 + 5.5 * sp).add(new Vector3(r.gauss(0, 0.5), 0, 0.8 + 1.8 * r.next())); rod.w.set(dir.y * -(7 + 13 * sp) * (0.6 + 0.6 * lever) * -1, r.gauss(0, 2) + dir.x * 4, r.gauss(0, 3)); rod.w.x = -dir.y * -(6 + 14 * sp) * (lever > 0.45 ? 1 : -0.5); rod.free = true; } else if (brush && r.chance(0.75)) { rod.v.copy(dir).multiplyScalar(0.25); rod.w.set((dir.y > 0 ? -1 : 1) * r.range(0.5, 1.6), Math.sign(X - x) * r.range(0.3, 1.2), 0); } else if (bailsOnly && r.chance(0.35)) rod.w.set((dir.y > 0 ? -1 : 1) * r.range(0.3, 1.0), 0, 0); }
      else { rod.free = true; const k = bailsOnly ? 0.45 : 1; rod.v.set(r.gauss(0, 0.9) + dir.x * 2, dir.y * r.range(1.5, 4.5) * k * (0.6 + sp), r.range(1.6, 3.6) * k + 0.5); rod.w.set(r.gauss(0, 18), r.gauss(0, 22), r.gauss(0, 16)); }
      this.rods.push(rod);
    }
    const a = new Vector3(), im = new Vector3(), dq = new Quaternion();
    for (let n = 0; n < LEN * STEP; n++) for (const R of this.rods) {
      if (n % STEP === 0) { const f = n / STEP; R.frames.set([R.p.x, R.p.y, R.p.z, R.q.x, R.q.y, R.q.z, R.q.w], f * 7); }
      const st = R.half > 0.1;
      if (!R.free) { // still in the ground: rocks back about its foot
        if (R.w.lengthSq() > 1e-4) { dq.set(R.w.x * DT / 2, R.w.y * DT / 2, 0, 1).normalize(); R.q.premultiply(dq); R.w.multiplyScalar(1 - 9 * DT); a.set(0, 0, R.half).applyQuaternion(R.q); R.p.set(R.frames[0] + a.x, R.frames[1] + a.y, a.z); } continue; }
      R.v.z -= 9.81 * DT; R.p.addScaledVector(R.v, DT); const wl = R.w.length(); if (wl > 0.01) { dq.setFromAxisAngle(im.copy(R.w).divideScalar(wl), wl * DT); R.q.premultiply(dq); }
      const I = (R.half * R.half) / 3 + 0.0002;
      for (const e of [-1, 1]) { a.copy(R.axis).multiplyScalar(R.half * e).applyQuaternion(R.q); const z = R.p.z + a.z - (st ? 0.017 : 0.007); if (z >= 0) continue; const vz = R.v.z + R.w.x * a.y - R.w.y * a.x, vx = R.v.x + R.w.y * a.z - R.w.z * a.y, vy = R.v.y + R.w.z * a.x - R.w.x * a.z; R.p.z -= z * 0.5; if (vz >= 0) continue; const h2 = a.x * a.x + a.y * a.y, jn = (-(1 + (vz < -0.4 ? 0.32 : 0)) * vz) / (1 + h2 / I), vt = Math.hypot(vx, vy), jt = Math.min(0.55 * jn, vt * 0.5), jx = vt > 1e-3 ? (-vx / vt) * jt : 0, jy = vt > 1e-3 ? (-vy / vt) * jt : 0; R.v.x += jx; R.v.y += jy; R.v.z += jn; R.w.x += (a.y * jn - a.z * jy) / I; R.w.y += (a.z * jx - a.x * jn) / I; R.w.z += (a.x * jy - a.y * jx) / I; }
      if (R.p.z < 0.06) { R.v.x *= 1 - 3 * DT; R.v.y *= 1 - 3 * DT; R.w.multiplyScalar(1 - 5 * DT); }
    }
  }
  /** matrix of rod i (0-2 stumps, 3-4 bails) t seconds after the hit, about the middle stump at ground level */
  at(i: number, t: number, out: Matrix4) { const R = this.rods[i], f = Math.max(0, Math.min(LEN - 1.001, t * 80)), k = Math.floor(f), w = f - k, F = R.frames, o = k * 7, g = (j: number) => F[o + j] * (1 - w) + F[o + 7 + j] * w, q = new Quaternion(F[o + 3], F[o + 4], F[o + 5], F[o + 6]).slerp(new Quaternion(F[o + 10], F[o + 11], F[o + 12], F[o + 13]), w), p = new Vector3(g(0), g(1), g(2)); if (i < 3) p.add(new Vector3(0, 0, -H / 2).applyQuaternion(q)); return out.compose(p, q, new Vector3(1, 1, 1)); }
}
/** standing wicket */
export const restMatrix = (i: number, out: Matrix4) => (i < 3 ? out.makeTranslation((i - 1) * GAP, 0, 0) : out.makeTranslation((i === 3 ? -0.5 : 0.5) * GAP, 0, H + 0.006));
