import type { Rng } from '../core/rng';
import type { BallOutcome, Ground } from '../core/types';
import type { BallSim } from '../sim/ball';
import { CY, inRope } from '../sim/field';
import { DT } from '../sim/env';
import { deliveryShot, type Shot } from '../three/shot';
export { deliveryShot, type Shot };
// The film unit: camera positions, moves and cuts. It reads the simulation and never touches it.
type V3 = [number, number, number];
export const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const ease = (k: number, dt: number) => 1 - Math.exp(-dt * k);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, v: number) => { const k = cl((v - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
/** Glide from one shot to another. The lens zooms by ratio, so the move looks even. */
export const blend = (a: Shot, b: Shot, k: number): Shot => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k), tx: mix(a.tx, b.tx, k), ty: mix(a.ty, b.ty, k), tz: mix(a.tz, b.tz, k), fov: a.fov * (b.fov / a.fov) ** k });

/** Angle between the middle of the picture and a point, degrees. */
export function offAxis(s: Shot, p: V3): number { const a = [s.tx - s.x, s.ty - s.y, s.tz - s.z], b = [p[0] - s.x, p[1] - s.y, p[2] - s.z], d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1); return (Math.acos(cl(d, -1, 1)) * 180) / Math.PI; }
/** Where a point falls in a picture of the given shape: -1 to 1 each way, or null when it is behind the camera. */
export function inPicture(s: Shot, p: V3, aspect = 16 / 9): [number, number] | null {
  const fx = s.tx - s.x, fy = s.ty - s.y, fz = s.tz - s.z, l = Math.hypot(fx, fy, fz), h = Math.hypot(fx, fy) || 1e-6, dx = p[0] - s.x, dy = p[1] - s.y, dz = p[2] - s.z, d = (dx * fx + dy * fy + dz * fz) / l; if (d <= 0.05) return null;
  const r = (dx * fy - dy * fx) / h, u = (dz * h * h - fz * (dx * fx + dy * fy)) / (h * l), k = Math.tan((s.fov * Math.PI) / 360) * d; return [r / (k * aspect), u / k];
}
/** Turn the camera just enough to hold a point inside the picture. */
export function keep(s: Shot, p: V3, part = 0.36): Shot {
  const off = offAxis(s, p), lim = s.fov * part; if (off <= lim || off > 170) return s;
  const n = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, L = Math.hypot(s.tx - s.x, s.ty - s.y, s.tz - s.z), a = n([s.tx - s.x, s.ty - s.y, s.tz - s.z]), b = n([p[0] - s.x, p[1] - s.y, p[2] - s.z]), R = Math.PI / 180, S = Math.sin(off * R), i = Math.sin(lim * R) / S, j = Math.sin((off - lim) * R) / S;
  return { ...s, tx: s.x + (a[0] * i + b[0] * j) * L, ty: s.y + (a[1] * i + b[1] * j) * L, tz: s.z + (a[2] * i + b[2] * j) * L };
}
/** Everybody on the field, as feet positions. The first is left out when he is the subject. */
export function people(sim: BallSim): [number, number, number][] { const R: [number, number, number][] = sim.fielders.map((f, i) => [f.x, f.y, i]); R.push([0.05, 24.2, 13], [-sim.hand * 23, 0.5, 14]); sim.runners.forEach((r, i) => R.push([i ? r.x : -0.3 * sim.hand, r.y, 11 + i])); return R; }
/** True when somebody stands between the camera and the point. `skip` = people who belong in the picture. */
export function blocked(s: Shot, p: V3, who: [number, number, number][], skip: number[] = []): boolean {
  const dx = p[0] - s.x, dy = p[1] - s.y, L = Math.hypot(dx, dy) || 1;
  return who.some(([x, y, id]) => { if (skip.includes(id)) return false; const k = ((x - s.x) * dx + (y - s.y) * dy) / (L * L); if (k * L < -0.3 || k > 1 - 0.8 / L) return false; const u = Math.max(0, k), side = Math.hypot(s.x + dx * u - x, s.y + dy * u - y); return side < 0.5 && s.z + (p[2] - s.z) * u < 2.1; });
}

// --- the view for playing a ball ---------------------------------------------------------------------------------------
export const VIEWS = ['BROADCAST', 'CLOSE', 'HIGH', "BATTER'S EYE"] as const;
export type ViewId = 0 | 1 | 2 | 3;
export function playShot(v: ViewId, hand: number): Shot {
  if (v === 1) return { x: 0, y: 35.5, z: 4.5, tx: 0, ty: 4.6, tz: 0.95, fov: 14.6 };
  if (v === 2) return { x: 0, y: 47, z: 12.5, tx: 0, ty: 6.2, tz: 0.2, fov: 14.5 };
  if (v === 3) return { x: hand * 1.05, y: -9.6, z: 3.75, tx: hand * 0.2, ty: 10, tz: 0.45, fov: 23.5 };
  return deliveryShot();
}
/** The way into a ball: the camera arrives from somewhere else and has settled well before the ball is bowled. */
export function openShot(kind: number, base: Shot, view: ViewId, k: number): Shot {
  if (k >= 1) return base; const e = smooth(0, 1, k);
  const from: Shot = view === 3 ? { ...base, x: base.x * 4, y: base.y - 7, z: 8.5, fov: 34 } : kind === 0 ? { ...base, tx: 0, ty: 1.3, tz: 1.35, fov: 3.9 } : kind === 1 ? { x: 3.4, y: 33, z: 1.25, tx: 0, ty: 10, tz: 1.3, fov: 24 } : { x: -7, y: 56, z: 19, tx: 0, ty: 8, tz: 0, fov: 23 };
  return blend(from, base, e);
}
/** The picture tightens on the man or the stumps when a wicket falls. */
export function pushIn(base: Shot, sim: BallSim, k: number): Shot { const h = sim.holder >= 0 ? sim.fielders[sim.holder] : null, near = h && Math.hypot(h.x, h.y) < 26, bowled = sim.events.some(e => e.type === 'hitstumps' || e.type === 'stumps'), p: V3 = bowled || !near ? [0, 0.4, 0.75] : [h.x, h.y, 1.2]; return blend(base, { ...base, tx: p[0], ty: p[1], tz: p[2], fov: base.fov * 0.52 }, smooth(0, 1, k)); }

// --- cameras that follow a ball in the field ------------------------------------------------------------------------------
/** High camera that follows the ball and keeps the man chasing it in the picture. */
export class FieldCam {
  shot: Shot = { ...deliveryShot() }; fx = 0; fy = 6; fz = 0; zoom = 1; private init = false;
  /** end: 1 looks from the bowler's end, -1 from behind the batter */ constructor(readonly end: 1 | -1 = 1) {}
  update(sim: BallSim, dt: number) {
    const b = sim.ball, c = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null, g = sim.s.ground; let tx = b.x + b.vx * 0.18, ty = b.y + b.vy * 0.18, tz = 1;
    if (c && sim.phase !== 'held') { const d = Math.hypot(c.x - b.x, c.y - b.y), w = d < 42 ? 0.4 : 0.22; tx += (c.x - tx) * w; ty += (c.y - ty) * w; tz = d > 34 ? 1.22 : 0.98; }
    if (sim.phase === 'throw') { tx = b.x * 0.6; ty = b.y * 0.6 + (sim.throwEnd ? 20 : 0) * 0.4; tz = 1.12; }
    const r = sim.runners; if (r[0].state !== 'in' && Math.hypot(tx, ty - 10) < 24) { tx *= 0.75; ty = ty * 0.7 + 3; }
    if (!this.init) { this.fx = tx * 0.3; this.fy = 5 + ty * 0.2; this.init = true; } const k = ease(3.6, dt); this.fx += (tx - this.fx) * k; this.fy += (ty - this.fy) * k; this.fz += (Math.min(14, b.z * 0.45) - this.fz) * ease(3, dt); this.zoom += (tz - this.zoom) * ease(2, dt);
    let x = this.fx * 0.62, y = this.fy + 37 * this.end, z = 15.5; const q = Math.hypot(x / (g.rx - 1), (y - CY) / (g.ry - 1)); if (q > 1) { const y0 = y, x0 = x; x /= q; y = CY + (y - CY) / q; z += Math.hypot(x - x0, y - y0) * 0.55; }
    this.shot = { x, y, z: z + this.fz * 0.3, tx: this.fx, ty: this.fy, tz: 0.6 + this.fz, fov: 25.5 * this.zoom };
  }
}
/** Tilt and widen a shot so that it holds everything from a low point (height lo at distance d) up to a point in the air. */
function tall(s: Shot, d: number, lo: number, p: V3, min: number, max: number): Shot { const a = Math.atan2(lo - s.z, d), b = Math.max(a + 0.2, Math.atan2(p[2] - s.z, Math.hypot(p[0] - s.x, p[1] - s.y) || 1)), fov = cl(((b - a) * 180 * 1.22) / Math.PI, min, max), m = Math.min((a + b) / 2, a + (fov * 0.42 * Math.PI) / 180), L = Math.hypot(s.tx - s.x, s.ty - s.y); return { ...s, tz: s.z + L * Math.tan(m), fov }; }
export type Track = 'under' | 'chase' | 'rail' | 'drone' | 'rope' | 'sky' | 'land' | 'catch';
/** Where the ball is going, read from the fielders' own forecast. */
export interface Fate { kind: 'six' | 'four' | 'catch' | 'field'; /** when and where it ends */ t: number; x: number; y: number }
export function fateOf(sim: BallSim): Fate {
  const Q = sim.pred; if (!Q) return { kind: 'field', t: sim.meetT, x: sim.meet.x, y: sim.meet.y };
  if (Q.out >= 0 && sim.meetT >= sim.predT + Q.out * Q.dt) return { kind: Q.sixAt >= 0 && !sim.bounced && !!sim.bat?.ball && !sim.touched ? 'six' : 'four', t: sim.predT + Q.out * Q.dt, x: Q.x[Q.out], y: Q.y[Q.out] };
  return { kind: sim.meet.air && !sim.bounced ? 'catch' : 'field', t: sim.meetT, x: sim.meet.x, y: sim.meet.y };
}
const inside = (g: Ground, x: number, y: number, m: number): [number, number] => { const q = Math.hypot(x / (g.rx - m), (y - CY) / (g.ry - m)); return q > 1 ? [x / q, CY + (y - CY) / q] : [x, y]; };
/** One film camera on the ball. It moves with weight, and it always holds the ball in the picture. */
export class TrackCam {
  shot: Shot = { ...deliveryShot() }; private st: Shot = this.shot; private h = 1; private h1 = 1; private gone = 0; private on = false; private d: [number, number]; private s: 1 | -1; private who = -1;
  constructor(readonly kind: Track, sim: BallSim, readonly end: Fate, side: 1 | -1 = 1) {
    const b = sim.ball, l = Math.hypot(end.x - b.x, end.y - b.y); this.d = l > 3 ? [(end.x - b.x) / l, (end.y - b.y) / l] : (h => [b.vx / h, b.vy / h] as [number, number])(Math.hypot(b.vx, b.vy) || 1); this.s = side; this.who = sim.chaser;
    if (kind === 'rail') { const c = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null; if (c) this.s = (c.x - b.x) * -this.d[1] + (c.y - b.y) * this.d[0] > 0 ? -1 : 1; side = this.s; /* the man chasing is on the far side, so he runs through the picture */ const P = (s: number) => Math.hypot((b.x - this.d[1] * s * 9) / sim.s.ground.rx, (b.y + this.d[0] * s * 9 - CY) / sim.s.ground.ry); if (P(side) > P(-side)) this.s = -side as 1 | -1; }
  }
  update(sim: BallSim, dt: number, at?: V3) {
    const b = sim.ball, g = sim.s.ground, [dx, dy] = this.d, px = -dy * this.s, py = dx * this.s, B: V3 = at ?? [b.x, b.y, b.z], k = this.kind, E = this.end; let w: Shot, km = 7, ka = 9, kz = 0, hold = true;
    if (k === 'chase') { const [x, y] = inside(g, B[0] - dx * 5.6 + px * 1.2, B[1] - dy * 5.6 + py * 1.2, 2); w = { x, y, z: 1.35 + Math.min(4, B[2] * 0.5), tx: B[0] + dx * 7, ty: B[1] + dy * 7, tz: 0.7 + B[2] * 0.75, fov: 36 }; }
    else if (k === 'rail') { const [x, y] = inside(g, B[0] + px * 8 + dx * 1.5, B[1] + py * 8 + dy * 1.5, 1.5); w = { x, y, z: 1.5 + B[2] * 0.25, tx: B[0] + dx * 1.5, ty: B[1] + dy * 1.5, tz: 0.85 + B[2] * 0.8, fov: 33 }; }
    else if (k === 'drone') { const [x, y] = inside(g, B[0] - dx * 9 + px * 2.5, B[1] - dy * 9 + py * 2.5, 3); w = { x, y, z: 4.8 + B[2] * 0.85, tx: B[0] + dx * 6, ty: B[1] + dy * 6, tz: B[2] * 0.75, fov: 34 }; km = 5; }
    else if (k === 'sky') { const [x, y] = inside(g, B[0] - dx * 9 + px * 2.5, B[1] - dy * 9 + py * 2.5, 4); w = { x, y, z: 1.8 + B[2] * 0.66, tx: B[0] + dx * 5, ty: B[1] + dy * 5, tz: B[2] + 0.2, fov: 38, ball: 3.3 }; km = 5; }
    else if (k === 'land') { const [x, y] = inside(g, E.x - dx * 21 + px * 5, E.y - dy * 21 + py * 5, 5), past = !inRope(g, B[0], B[1]); w = tall({ x, y, z: 1.7, tx: past ? B[0] : mix(B[0], E.x + dx * 12, 0.5), ty: past ? B[1] : mix(B[1], E.y + dy * 12, 0.5), tz: 0, fov: 37, ball: 3.3 }, 23, 0.4, B, 32, 58); ka = 8; }
    else if (k === 'under') { const n = Math.hypot(E.x / (g.rx * g.rx), (E.y - CY) / (g.ry * g.ry)) || 1, nx = E.x / (g.rx * g.rx) / n, ny = (E.y - CY) / (g.ry * g.ry) / n; w = tall({ x: E.x + nx * 3.6 + px * 3, y: E.y + ny * 3.6 + py * 3, z: 1.6, tx: mix(B[0], 0, 0.4), ty: mix(B[1], 4, 0.4), tz: 0, fov: 40, ball: 3.3 }, 60, -2.4, B, 26, 58); ka = 9; }
    else if (k === 'rope') { const n = Math.hypot(E.x / (g.rx * g.rx), (E.y - CY) / (g.ry * g.ry)) || 1, nx = E.x / (g.rx * g.rx) / n, ny = (E.y - CY) / (g.ry * g.ry) / n, out = !inRope(g, B[0], B[1], -0.6); this.gone = out || this.gone ? this.gone + dt : 0; const back = smooth(0, 1.1, this.gone), q: V3 = [mix(B[0], E.x - dx * 6, back), mix(B[1], E.y - dy * 6, back), mix(B[2], 0.7, back)]; /* the look comes back off the rope gradually */ w = { x: E.x + nx * 4.2 + px * 2.1, y: E.y + ny * 4.2 + py * 2.1, z: 2.1, tx: mix(q[0], 0, 0.06), ty: mix(q[1], 4, 0.06), tz: Math.max(0.1, q[2] * 0.9), fov: 26 }; ka = mix(11, 2.5, back); hold = !this.gone; }
    else { const F = sim.fielders[sim.holder >= 0 ? sim.holder : this.who], dead = sim.holder >= 0, [x, y] = inside(g, E.x + dx * 5.2 + px * 2.9, E.y + dy * 5.2 + py * 2.9, -3.4), S: Shot = { x, y, z: 1.0, tx: F.x, ty: F.y, tz: 1.3, fov: 38, ball: 3.3 }; w = dead ? S : tall({ ...S, tx: mix(F.x, B[0], 0.12), ty: mix(F.y, B[1], 0.12) }, Math.hypot(F.x - x, F.y - y), -0.5, B, 36, 66); hold = !dead; km = 3; }
    if (k === 'chase' || k === 'rail' || k === 'drone') { const F = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null, q = F ? Math.hypot(F.x - B[0], F.y - B[1]) : 99; if (F && q < 26) { const m = 0.3 * (1 - q / 26) + 0.12; w = { ...w, tx: mix(w.tx, F.x, m), ty: mix(w.ty, F.y, m) }; } }
    if (k === 'catch' || k === 'land') { const S = this.on ? this.st : w; for (const [x, y] of people(sim)) { const q = Math.hypot(S.x - x, S.y - y); if (q < 3 && q > 0.01) { w = { ...w, x: w.x + ((S.x - x) / q) * (3 - q) * 2.4, y: w.y + ((S.y - y) / q) * (3 - q) * 2.4 }; km = 7; } } }
    // step over anybody in the way: a camera never passes through a man, and nobody fills the picture by accident
    if (k !== 'rope' && k !== 'land' && k !== 'catch') { const S = this.on ? this.st : w; let near = 99; for (const [x, y] of people(sim)) near = Math.min(near, Math.hypot(x - S.x, y - S.y), Math.hypot(x - w.x, y - w.y)); const up = 3.3 * (1 - smooth(2.2, 6, near)); if (w.z < up) w = { ...w, z: up }; if (near < 6) kz = 14; }
    // The camera's own glide (st) and the turn that holds the ball are kept apart. When the turn was fed back into the glide, the
    // glide pulled the camera off the ball again and the turn snapped it back, several times a second: the picture shook.
    const first = !this.on; if (first) { this.st = w; this.on = true; } else { const m = ease(km, dt), a = ease(ka, dt), s = this.st; this.st = { x: mix(s.x, w.x, m), y: mix(s.y, w.y, m), z: mix(s.z, w.z, kz ? ease(kz, dt) : m), tx: mix(s.tx, w.tx, a), ty: mix(s.ty, w.ty, a), tz: mix(s.tz, w.tz, a), fov: mix(s.fov, w.fov, ease(6, dt)), ball: w.ball }; }
    // letting go of the ball is gradual too, or the camera swings back in one picture
    this.h1 = first ? (hold ? 1 : 0) : this.h1 + ((hold ? 1 : 0) - this.h1) * ease(5, dt); this.h = first ? this.h1 : this.h + (this.h1 - this.h) * ease(5, dt); const held = this.h > 0.001 ? keep(this.st, [B[0], B[1], B[2]]) : this.st;
    this.shot = this.h > 0.999 ? held : this.h > 0.001 ? blend(this.st, held, this.h) : this.st;
  }
}
/** Cuts between cameras while the ball is live. When there is a run to judge, the high camera stays on. */
export class Director {
  fc: FieldCam; shot: Shot; kind: 'high' | Track = 'high'; private cam: TrackCam | null = null; private since = 0; cuts = 0;
  constructor(readonly film: boolean, private pick: number, /** nobody has to judge a run or a throw */ readonly free: boolean, end: 1 | -1 = 1) { this.fc = new FieldCam(end); this.shot = this.fc.shot; }
  private cut(k: 'high' | Track, sim: BallSim, f: Fate) { this.kind = k; this.since = 0; this.cuts++; this.cam = k === 'high' ? null : new TrackCam(k, sim, f, this.pick & 4 ? 1 : -1); }
  update(sim: BallSim, dt: number, at?: V3) {
    this.fc.update(sim, dt); this.since += dt;
    if (this.film && sim.phase === 'live') {
      const f = fateOf(sim), left = f.t - sim.t, p = this.pick % 3, s = this.since, k = this.kind;
      if (f.kind === 'six') { if (k === 'high' && s > 0.75 && left > 1.9 && p !== 1) this.cut('sky', sim, f); else if (k === 'high' && p === 1 && s > 0.75 && left < 2.1 && left > 1.6) this.cut('under', sim, f); else if (k !== 'land' && left < 0.95 && left > 0.3 && s > 0.7) this.cut('land', sim, f); }
      else if (f.kind === 'four') { if (k === 'high' && s > 0.6 && left > 1.75) this.cut((['chase', 'rail', 'drone'] as const)[p], sim, f); else if (k !== 'rope' && left < 1.05 && left > 0.35 && s > 0.6) this.cut('rope', sim, f); }
      else if (f.kind === 'catch') { if (k !== 'catch' && left < 1.15 && left > 0.5 && s > 0.7 && Math.hypot(f.x, f.y) > 24) this.cut('catch', sim, f); }
      else if (k !== 'high' && s > 0.35 && !(this.free && k !== 'catch' && left > 0.5)) this.cut('high', sim, f);
      else if (this.free && k === 'high' && s > 0.6 && left > 1.6 && Math.hypot(f.x, f.y) > 38) this.cut(p === 2 ? 'chase' : 'rail', sim, f);
    } else if (this.kind !== 'high' && (sim.phase === 'throw' || (sim.phase === 'held' && this.since > 0.5))) this.cut('high', sim, fateOf(sim));
    if (this.cam) { this.cam.update(sim, dt, at); this.shot = this.cam.shot; } else this.shot = this.fc.shot;
  }
}

// --- replays ------------------------------------------------------------------------------------------------------------------
export type ReplayKind = 'side' | 'stroke' | 'keeper' | 'stump' | 'over' | 'field' | 'crease0' | 'crease1' | 'orbit' | 'toe' | 'ride' | 'wicket' | 'top0' | 'top1';
/** One angle of a replay: from time a to time b of the ball, slowest around `slow`. */
export interface Take { cam: ReplayKind | Track; a: number; b: number; slow: number; base: number; low: number; side?: 1 | -1 }
/** u = how far the take has run, 0 to 1, for cameras that move on their own */
export function replayShot(kind: ReplayKind, sim: BallSim, t: number, u = 0, side: 1 | -1 = 1): Shot {
  const live = sim.liveT >= 0 && t > sim.liveT, b = sim.ball, s = sim.hand, pull = (k: number, m: number): V3 => { const q = Math.max(0, 1 - Math.hypot(b.x, b.y - 1.3) / m); return [cl(b.x, -2, 2) * k * Math.min(1, q * 2.5), cl(b.y - 1.3, -2, 2.6) * k * Math.min(1, q * 2.5), cl(b.z - 1, -1, 1.4) * k * Math.min(1, q * 2.5)]; };
  if (kind === 'side') { const f = cl(live ? cl(b.y, -2, 4.4) : b.y * 0.55 + 1.2, -1.6, 11); return { x: s * 25, y: f + 1.5, z: 1.75, tx: 0, ty: f, tz: 1.12, fov: 10.5 }; }
  if (kind === 'stroke') return { x: s * 6.2, y: 11.5, z: 1.35, tx: s * 0.15, ty: 1.6, tz: 1.12, fov: 15.5 };
  if (kind === 'keeper') return { x: s * 3.1, y: -14.5, z: 2.7, tx: s * 0.1, ty: 1.4, tz: 1.0, fov: 15 };
  if (kind === 'stump') return { x: 0.16, y: 19.4, z: 0.95, tx: cl(b.x * 0.3, -1, 1), ty: 0, tz: 0.85, fov: 17 };
  if (kind === 'over') return { x: 0, y: 25, z: 19, tx: 0, ty: 7.5, tz: 0, fov: 36 };
  if (kind === 'orbit') { const a = side * mix(0.35, 1.5, u), r = mix(6.1, 5.4, u), q = pull(0.42, 5); return { x: Math.sin(a) * r, y: 1.2 + Math.cos(a) * r, z: mix(0.85, 1.75, u), tx: -0.1 * s + q[0], ty: 1.15 + q[1], tz: 1.05 + q[2], fov: 32 }; }
  if (kind === 'toe') { const q = pull(0.38, 5); return { x: side * mix(3.6, 3.0, u), y: mix(5.9, 5.2, u), z: 0.36, tx: -0.05 * s + q[0], ty: 0.9 + q[1], tz: 1.0 + q[2], fov: 36 }; }
  if (kind === 'wicket') return { x: side * mix(2.9, 2.5, u), y: mix(-4.9, -4.2, u), z: mix(0.42, 0.62, u), tx: 0, ty: 0.15, tz: 0.6, fov: 26 };
  if (kind === 'ride') { const y = Math.max(6.4, (live ? 0 : b.y) + 3.6), h = smooth(12, 19, y); return { x: mix(b.x * 0.6, -Math.sign(sim.path.release.x || 1) * 0.55, h), y, z: Math.max(0.55, b.z * 0.75) + 0.35 + h * 1.35, tx: b.x * 0.4, ty: Math.max(0, y - 13), tz: 0.85, fov: 38 }; }
  if (kind === 'top0' || kind === 'top1') { const y = kind === 'top1' ? 19.1 : 1; return { x: 0.02, y: y + (kind === 'top1' ? 3.4 : -3.4), z: 8.4, tx: 0, ty: y + (kind === 'top1' ? -0.5 : 0.5), tz: 0, fov: 34 }; }
  const y = kind === 'crease1' ? 19.1 : 1.0; return { x: sim.runners[1].x > 0 ? -13 : 13, y: y + 0.6, z: 1.15, tx: 0, ty: y, tz: 0.62, fov: 17 };
}
const TRACKS: string[] = ['under', 'chase', 'rail', 'drone', 'rope', 'sky', 'land', 'catch']; export const isTrack = (k: string): k is Track => TRACKS.includes(k);
/** speed of a take at time t: a slow middle with soft shoulders */
export const speedAt = (k: Take, t: number) => mix(k.low, k.base, smooth(0.03, 0.17, Math.abs(t - k.slow)));

/** seconds a take lasts on the screen */ export const lasts = (k: Take) => { let s = 0; for (let t = k.a; t < k.b; t += 0.01) s += 0.01 / speedAt(k, t); return s; };
/** The cutting list for a ball that has been played out. Never longer than seven and a half seconds. */
export function replayCut(sim: BallSim, o: BallOutcome, rng: Rng, crease?: 0 | 1): Take[] { const L = cutList(sim, o, rng, crease), q = L.reduce((a, k) => a + lasts(k), 0) / 7.5; return q > 1 ? L.map(k => ({ ...k, base: k.base * q, low: k.low * q })) : L; }
function cutList(sim: BallSim, o: BallOutcome, rng: Rng, crease?: 0 | 1): Take[] {
  const ev = (t: string) => sim.events.find(e => e.type === t), c = sim.bat?.t ?? sim.tPlay, w = o.wicket, pos = w ? sim.fielders.find(q => q.p.id === w.fielder)?.pos ?? '' : '', side = rng.chance(0.5) ? 1 : -1, hs = sim.hand as 1 | -1;
  const T = (cam: Take['cam'], a: number, b: number, slow: number, base = 0.5, low = 0.16, sd: 1 | -1 = side): Take => ({ cam, a: Math.max(-0.1, a), b, slow, base, low, side: sd });
  const bat = (after = 0.09): Take => T(rng.pick(['orbit', 'orbit', 'toe', 'stroke'] as const), c - 0.2, c + after, c, 0.4, 0.06, rng.chance(0.7) ? hs : (-hs as 1 | -1));
  if (crease !== undefined || w?.how === 'runout') { const e = crease ?? (sim.stumpsDown[1] >= 0 ? 1 : 0), f = sim.stumpsDown[e] >= 0 ? sim.stumpsDown[e] * DT : sim.t - 1; return [T(e ? 'top1' : 'top0', f - 0.75, f + 0.15, f, 0.7, 0.3), T(e ? 'crease1' : 'crease0', f - 0.9, f + 0.3, f, 0.45, 0.14)]; }
  if (w?.how === 'bowled') { const h = ev('hitstumps')?.t ?? c; return [rng.pick([T('ride', -0.05, h + 0.12, h, 0.45, 0.22), T('side', h - 0.4, h + 0.35, h, 0.45)]), T(rng.pick(['wicket', 'stump', 'keeper'] as const), h - 0.15, h + 0.75, h, 0.42, 0.1, hs)]; }
  if (w?.how === 'lbw') { const p = ev('pad')?.t ?? c; return [T('side', p - 0.45, p + 0.2, p, 0.45), T('stump', p - 0.5, p + 0.35, p, 0.42, 0.12)]; }
  if (w?.how === 'stumped' || w?.how === 'hitwicket') { const h = (ev('stumps') ?? ev('hitstumps'))?.t ?? c; return [T('side', h - 0.6, h + 0.25, h, 0.5), T('wicket', h - 0.3, h + 0.5, h, 0.4, 0.1, hs)]; }
  if (w?.how === 'caught' && /keeper|slip|gully|short|silly/.test(pos)) { const k = ev('catch')!.t; return [T('stroke', c - 0.22, Math.min(k, c + 0.18), c, 0.4, 0.09), T('keeper', c - 0.12, k + 0.5, k, 0.5, 0.16)]; }
  if (w?.how === 'caught' || o.dropped) { const k = (w ? ev('catch') : ev('drop'))!.t; return k - c > 0.55 ? [bat(), T('catch', Math.max(c + Math.min(0.35, (k - c) * 0.4), k - 1.5), k + 0.8, k, 1, 0.35)] : [bat(), T('side', c - 0.15, k + 0.5, k, 0.6, 0.25)]; }
  if (o.boundary === 6) { const e = ev('six')!.t; return [bat(0.11), ...(rng.chance(0.5) ? [T('sky', c + 0.25, Math.max(c + 0.9, e - 0.9), -9, 1.5)] : [T('under', Math.max(c + 0.3, e - 2.1), e - 0.45, -9, 1)]), T('land', Math.max(c + 0.6, e - 0.9), e + 0.8, -9, 0.9)]; }
  if (o.boundary === 4) { const e = ev('four')!.t, L: Take[] = [bat()]; if (e - c > 1.6) L.push(T(rng.pick(['chase', 'rail'] as const), c + 0.2, e - 0.8, -9, 1.6)); L.push(T('rope', Math.max(c + 0.2, e - 0.85), e + 0.4, e, 0.85, 0.45)); return L; }
  return [sim.bat?.ball ? bat(0.12) : T('ride', -0.05, c + 0.15, c, 0.45, 0.25), T(rng.pick(['side', 'keeper', 'stump'] as const), c - 0.3, c + 0.7, c, 0.55, 0.22)];
}
/** Picks the side with a clear line of sight to the batter. */
export function clearSide(k: Take, sim: BallSim): 1 | -1 { const want = k.side ?? 1; if (!['orbit', 'toe', 'wicket'].includes(k.cam)) return want; const who = people(sim), bad = (s: 1 | -1) => [0, 0.5, 1].filter(u => blocked(replayShot(k.cam as ReplayKind, sim, sim.t, u, s), [0, 0.8, 1], who, [11])).length; return bad(want) <= bad(-want as 1 | -1) ? want : (-want as 1 | -1); }

// --- the ground from above ------------------------------------------------------------------------------------------------------
export function airShot(g: Ground, t: number, kind: number): Shot {
  if (kind === 1) { const k = smooth(0, 3.4, t); return { x: mix(9, 3, k), y: mix(37, 58, k), z: mix(1.6, 17, k), tx: 0, ty: mix(12, 6, k), tz: mix(1.4, 0, k), fov: mix(34, 38, k) }; }
  const a = (kind === 2 ? 2.4 : -0.7) + t * 0.09; return { x: Math.sin(a) * g.rx * 0.93, y: CY + Math.cos(a) * g.ry * 0.93, z: 25 - t * 0.8, tx: 0, ty: CY, tz: 1, fov: 46 };
}
/** After the ball clears the rope the simulation has finished with it. The picture lets it fly on into the crowd. */
export class Flight {
  private p: V3 | null = null; private v: V3 = [0, 0, 0];
  step(sim: BallSim, dt: number): V3 | undefined {
    const b = sim.ball; if (sim.phase !== 'dead' || sim.holder >= 0 || inRope(sim.s.ground, b.x, b.y, -4)) { this.p = null; return undefined; }
    if (!this.p) { this.p = [b.x, b.y, b.z]; this.v = [b.vx, b.vy, b.z < 0.4 ? 0 : b.vz]; }
    const n = Math.min(dt, 0.05);
    if (this.p[2] > 0.4 || this.v[2] !== 0) { this.v[2] -= 9.81 * n; for (const i of [0, 1, 2]) this.p[i] += this.v[i] * n; if (this.p[2] < 0.05) { this.p[2] = 0.05; this.v[2] = 0; } }
    else { const slow = Math.exp(-n * 9); /* into the cushion: quickly, but not in one picture */ for (const i of [0, 1] as const) { this.p[i] += this.v[i] * n; this.v[i] *= slow; } } return this.p;
  }
}
