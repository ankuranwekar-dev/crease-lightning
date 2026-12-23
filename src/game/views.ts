import { Camera } from '../engine/camera';
import { FB, rgb } from '../engine/fb';
import type { Kit, Player } from '../core/types';
import { drawFigure, drawShadow, Skin, Spec, V3 } from '../art/rig';
import * as P from '../art/poses';
import { drawBall, drawStands, drawStumps, drawTurf, Look2 } from '../art/ground';
import { BallSim, Fielder } from '../sim/ball';
import { crossY } from '../sim/bowling';
import { DT, PITCH_LEN } from '../sim/env';

export interface Dress { bat: Kit; bowl: Kit; whites: boolean }
export const skin = (p: Player, k: Kit, whites: boolean, o: Partial<Skin> = {}): Skin => ({
  shirt: whites ? 0xf0ede0 : k.shirt, shirt2: whites ? 0xf0ede0 : k.shirt2, trouser: whites ? 0xf0ede0 : k.trouser, trim: k.shirt2 === 0xffffff ? k.shirt : k.shirt2, cap: k.cap, pattern: k.pattern, whites,
  skin: p.look.skin, hair: p.look.hair, beard: p.look.beard, head: p.look.head === 'helmet' ? 'cap' : p.look.head, build: p.look.build, pads: 0, gloves: 0, ...o,
});
export const UMP: Skin = { shirt: 0xf0ece0, shirt2: 0xf0ece0, trouser: 0x24242c, trim: 0x24242c, cap: 0xf4f0e0, pattern: 'band', skin: 1, hair: 1, beard: 1, head: 'hat', build: 1, pads: 0, gloves: 0, coat: true };

/** Fixed, raised camera behind the bowler's arm: the classic television end. */
export const deliveryCam = () => new Camera().set(0, 42.7, 4.9, 0, 0, 1075, 192, -14);

interface Item { d: number; draw: () => void }
export interface DrawOpts { t: number; dress: Dress; look: Look2; signal?: P.Signal; signalT?: number; hideUmpire?: boolean; cheer?: number; appeal?: number; trail?: boolean; small?: boolean }

function fielderSpec(sim: BallSim, F: Fielder, f: number, t: number, o: DrawOpts): Spec {
  const h = F.p.look.height, b = sim.ball, since = t - F.since, bp: V3 = [b.x, b.y, b.z], held = sim.holder === f;
  if (o.cheer !== undefined && F.state !== 'dive' && (f < 6 || held)) return held || f === 1 || f === 0 ? P.cheerPose(F.x, F.y, F.face, h, o.cheer + f) : P.runPose(F.x, F.y, Math.atan2(-F.x, 4 - F.y), h, o.cheer * 4 + f, 3.5);
  if (o.appeal !== undefined && /keeper|slip|short|silly/.test(F.pos)) return P.appealPose(F.x, F.y, Math.atan2(-F.x, 22 - F.y), h, o.appeal);
  switch (F.state) {
    case 'dive': return P.divePose(F.x - F.vx * 0, F.y, b.x - F.x || F.vx, b.y - F.y || F.vy || 0.1, h, Math.min(1, since / 0.35), held ? [F.x + Math.sin(F.face), F.y + Math.cos(F.face), 0.15] : bp);
    case 'gather': return f === 0 && !sim.bat?.ball && F.y < 0 && since < 0.6 ? P.keeperPose(F.x, F.y, 0, h, 0.8, [F.x, F.y + 0.35, 0.95]) : P.gatherPose(F.x, F.y, F.face, h, 0.25 + since * 1.4);
    case 'throw': return P.throwPose(F.x, F.y, F.face, h, Math.min(1, 0.55 + since * 2.2));
    case 'catch': return P.catchPose(F.x, F.y, F.face, h, bp, since);
    case 'run': { const v = Math.hypot(F.vx, F.vy); return f === 1 && sim.liveT >= 0 && t - sim.liveT < 0.25 ? P.bowlerPose(F.p, sim.path.release.x, t, false) : P.runPose(F.x, F.y, F.face, h, F.run, Math.max(1.5, v), { phase: f * 0.37 }); }
    default: {
      if (f === 0) { // keeper: down until the ball pitches, then up with the bounce
        const c = crossY(sim.path, F.y + 0.4), up = c ? P2(t, c.t - 0.34, c.t - 0.06) : 0, near = c && t > c.t - 0.16 && !sim.bat?.ball && sim.liveT < 0;
        return P.keeperPose(F.x, F.y, 0, h, up, near && c ? [b.x * 0.6 + F.x * 0.4, F.y + 0.42, Math.max(0.15, c.z)] : undefined);
      }
      const close = /slip|gully|short|silly/.test(F.pos); return P.readyPose(F.x, F.y, F.face, h, close ? 0.85 : t < 0 ? 0.1 : 0.32);
    }
  }
}
const P2 = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function batAnim(sim: BallSim): P.BatAnim {
  const b = sim.bat, short = sim.isShort(), c = crossY(sim.path, 1.4), lineX = c ? c.x * sim.hand : 0;
  if (!b) { const pend = sim.ai?.shot; if (pend) { const cc = crossY(sim.path, pend.yc); if (cc) return { shot: pend, tc: cc.t, bx: cc.x * sim.hand, bz: cc.z, yc: pend.yc, swing: cc.t - pend.tsw, az: pend.az, hit: false, short, lineX }; } return { shot: null, tc: sim.tPlay, bx: 0, bz: 0, yc: 1.9, swing: 0, az: 0, hit: false, short, lineX, duck: !!c && c.z > 1.45 && Math.abs(lineX) < 0.45 }; }
  const at = sim.shotAt >= 0 ? sim.shotAt * DT : b.t - b.shot.tsw; // a mistimed swing really does arrive early or late
  const arrive = Math.max(at + b.shot.tsw * 0.8, Math.min(at + b.shot.tsw * 1.25, b.t));
  return { shot: b.shot, tc: b.grade === 'miss' ? at + b.shot.tsw : arrive, bx: b.bx, bz: Math.max(0.12, b.bz), yc: b.yc, swing: at, az: b.shot.az, hit: !!b.ball, short, lineX };
}

/** Everything on the field for one ball, from any camera. t = seconds from release (may be fractional ticks). */
export function drawPlay(fb: FB, cam: Camera, sim: BallSim, o: DrawOpts) {
  const items: Item[] = [], { t, dress } = o, whites = dress.whites, live = sim.liveT >= 0;
  const fig = (s: Spec, h: number, k: Skin, bias = 0) => { const d = cam.depth(s.x, s.y, 0); if (d < 1.2) return; items.push({ d: d + bias, draw: () => { drawShadow(fb, cam, s.x, s.y, 0.34, 0.32); drawFigure(fb, cam, s, h, k, { outline: !o.small || cam.scale(d) > 5 }); } }); };
  // fielding side
  sim.fielders.forEach((F, f) => {
    const wk = f === 0; let s: Spec;
    if (f === 1 && !live) s = P.bowlerPose(F.p, sim.path.release.x, t, t < 0);
    else s = fielderSpec(sim, F, f, t, o);
    fig(s, F.p.look.height, skin(F.p, dress.bowl, whites, wk ? { pads: 2, gloves: 2 } : /shortLeg|sillyPt/.test(F.pos) ? { head: 'helmet' } : f === 1 ? { head: 'none' } : {}));
  });
  // batters
  sim.runners.forEach((r, i) => {
    const h = r.p.look.height, k = skin(r.p, dress.bat, whites, { pads: 1, gloves: 1, head: 'helmet', cap: dress.bat.cap }); let s: Spec;
    const moving = r.dist > 0.25 || r.state === 'turn';
    if (moving) {
      const goal = r.to === 1 ? 18.9 : 1.22, left = Math.abs(goal - r.y), dir = r.state === 'in' ? (r.to === 1 ? 1 : -1) : r.dir, x = i === 0 ? sim.hand * -0.0 + (sim.path.release.x > 0 ? 0.95 : -0.95) : r.x;
      const px = i === 0 ? x * Math.min(1, r.dist / 4) - 0.3 * sim.hand * (1 - Math.min(1, r.dist / 4)) : x;
      s = r.state === 'in' && r.v < 1.2 ? { ...P.standPose(px, r.y + dir * 0.4, dir === 1 ? Math.PI : 0, h), bat: undefined } : P.runPose(px, r.y, dir === 1 ? 0 : Math.PI, h, r.dist, Math.max(2, r.v), { bat: true, reach: left < 1.6 && r.state === 'run' ? 1 - left / 1.6 : 0 });
      if (!s.bat) { const q = P.runPose(px, r.y, dir === 1 ? Math.PI : 0, h, 0.4, 0.3, { bat: true }); s = q; }
    } else if (i === 0) s = P.batterPose(r.p, t, batAnim(sim), t > 0 && !live ? [sim.ball.x, sim.ball.y, sim.ball.z] : null);
    else { const back = P2(t, -0.35, 0.35) * 1.5; s = P.runPose(r.x, 19.35 - back, Math.PI, h, back + 0.5, back > 0.1 && back < 1.4 ? 2.4 : 0.35, { bat: true }); }
    fig(s, h, k);
  });
  if (!o.hideUmpire) { const face = o.signal && o.signal !== 'none' ? Math.PI : Math.PI; fig(P.umpirePose(0.05, 24.2, face, 1.78, o.signal ?? 'none', o.signalT ?? 0), 1.78, UMP); }
  fig(P.standPose(-sim.hand * 23, 0.5, sim.hand * Math.PI / 2, 1.76), 1.76, { ...UMP, skin: 2 });
  for (const e of [0, 1] as const) { const y = e ? PITCH_LEN : 0; items.push({ d: cam.depth(0, y, 0), draw: () => drawStumps(fb, cam, y, sim.stumpsDown[e] >= 0 ? t - sim.stumpsDown[e] * DT : -1, sim.s.ballNo + e, !whites) }); }
  // ball
  const heldBy = sim.holder >= 0 ? sim.fielders[sim.holder] : null;
  if (t >= 0 && !(heldBy && heldBy.state === 'cheer')) { const b = sim.ball; items.push({ d: cam.depth(b.x, b.y, b.z) - 0.25, draw: () => drawBall(fb, cam, b.x, b.y, b.z, whites, o.small ? 1.7 : 1.35) }); }
  items.sort((a, b) => b.d - a.d);
  for (const i of items) i.draw();
}

/** The overhead chase camera. Keeps the ball and the man after it in shot. */
export class FieldCam {
  cam = new Camera(); fx = 0; fy = 6; zoom = 1; init = false;
  update(sim: BallSim, dt: number) {
    const b = sim.ball, c = sim.chaser >= 0 ? sim.fielders[sim.chaser] : null; let tx = b.x, ty = b.y, tz = 1;
    if (c && sim.phase !== 'held') { const d = Math.hypot(c.x - b.x, c.y - b.y); const w = d < 42 ? 0.4 : 0.22; tx = b.x + (c.x - b.x) * w; ty = b.y + (c.y - b.y) * w; tz = d > 34 ? 0.8 : 1; }
    if (sim.phase === 'throw') { tx = b.x * 0.6; ty = b.y * 0.6 + (sim.throwEnd ? 20 : 0) * 0.4; tz = 0.9; }
    ty += b.z * 0.35;
    const r = sim.runners; if (r[0].state !== 'in' && Math.hypot(tx, ty - 10) < 24) { tx *= 0.75; ty = ty * 0.7 + 3; }
    if (!this.init) { this.fx = tx * 0.4; this.fy = 4 + ty * 0.3; this.init = true; }
    const k = 1 - Math.exp(-dt * 4.2); this.fx += (tx - this.fx) * k; this.fy += (ty - this.fy) * k; this.zoom += (tz - this.zoom) * (1 - Math.exp(-dt * 2));
    this.cam.look(this.fx * 0.94, this.fy + 62, 47, this.fx, this.fy, 0, 880 * this.zoom, 192, 112);
  }
}
let bgKey = '', bg: FB | null = null;
/** Static delivery-view backdrop, redrawn only when conditions change or the crowd moves. */
export function deliveryBg(fb: FB, cam: Camera, look: Look2) {
  const key = [look.ground.id, look.pitchType, look.pitch.wear.toFixed(2), look.night, look.overcast, look.test, look.circle, look.excite > 0 ? Math.floor(look.time * 6) : 0].join();
  if (key !== bgKey || !bg) { bg ??= new FB(fb.w, fb.h); bg.clear(rgb(0x203018)); drawTurf(bg, cam, look); drawStands(bg, cam, look); bgKey = key; }
  fb.copy(bg);
}
export function fieldBg(fb: FB, cam: Camera, look: Look2) {
  if (cam.pitch < 0.3) { const h = Math.max(1, Math.min(fb.h, Math.round(cam.cy - Math.tan(cam.pitch) * cam.f) + 2)), c = look.night ? [0x04061a, 0x1c2450] : look.overcast ? [0x7c8898, 0xb4bcc4] : [0x3c84d8, 0xa8d4f0]; fb.clear(rgb(0x2c3040)); fb.grad(0, 0, fb.w, h, c[0], c[1], 6); if (!look.night) for (let i = 0; i < 5; i++) { const x = ((i * 113 + cam.yaw * 900 + 4000) % 460) - 40, y = h * (0.12 + 0.13 * (i % 3)); for (const [a, b, r] of [[0, 0, 9], [10, 2, 7], [-10, 3, 6], [4, -4, 7]]) fb.disc(x + a, y + b, r * 1.4, r * 0.55, rgb(look.overcast ? 0x9ca4b0 : 0xf4faff), 0.75); } } else fb.clear(rgb(0x2c3040));
  drawTurf(fb, cam, look); drawStands(fb, cam, look); }
/** Side-on, keeper's-end and overhead replay cameras. */
export function replayCam(kind: 'side' | 'keeper' | 'over', sim: BallSim, t: number, out: Camera): Camera {
  const live = sim.liveT >= 0 && t > sim.liveT, b = sim.ball;
  if (kind === 'side') { const by = live ? Math.max(-6, Math.min(24, b.y)) : Math.min(16, b.y), fx = Math.max(2.5, Math.min(17, by)); return out.look(-sim.hand * -34, fx, 3.2, 0, fx, 1.0, 1150, 192, 118); }
  if (kind === 'keeper') return out.look(1.2, -24, 3.4, 0, 8, 1.1, 820, 192, 120);
  return out.look(0, 22, 21, 0, 5.5, 0, 470, 192, 108);
}
