import type { Kit, Player } from '../core/types';
import type { V3 } from '../art/rig';
import * as P from '../art/poses';
import { BallSim, Fielder } from '../sim/ball';
import { crossY } from '../sim/bowling';
import { DT } from '../sim/env';
import type { Outfit } from './figure';
import type { Pose } from './skeleton';
// Who is where, doing what, at one instant of a ball. No drawing here: it returns poses.
export interface Dress { bat: Kit; bowl: Kit; whites: boolean }
export interface Actor { id: number; key: string; pose: Pose; p: Player | null; side: 'bat' | 'bowl' | 'ump'; outfit: Outfit }
export interface MomentOpts { t: number; signal?: P.Signal; signalT?: number; cheer?: number; appeal?: number; /** real seconds, for small idle movement */ idle?: number; /** where across the crease the batter is right now, while he is still moving */ shift?: number }
const P2 = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Which way a man throws himself: on along his run when he was running, else across the line of the ball. Never head first at the batter. */
function across(F: Fielder, f: number): [number, number] {
  if (f === 0 && F.y < 0) return [(Math.abs(F.vx) > 0.05 ? F.vx : F.x) < 0 ? -1 : 1, 0.12]; if (Math.hypot(F.vx, F.vy) > 0.5) return [F.vx, F.vy];
  const x = F.x, y = F.y - 1.5, l = Math.hypot(x, y) || 1, px = y / l, py = -x / l, s = F.vx * px + F.vy * py < 0 || (F.vx === 0 && F.vy === 0 && f % 2) ? -1 : 1; return [px * s - (x / l) * 0.15, py * s - (y / l) * 0.15];
}
/** walking or running, chosen by how fast he is going; the stride comes from the distance covered, so the feet do not slide */
const gait = (v: number, metres: number) => ({ clip: { name: v < 2.4 ? 'walk' : 'run', at: metres } });
function fielder(sim: BallSim, F: Fielder, f: number, o: MomentOpts): [string, Pose] {
  const t = o.t, h = F.p.look.height, b = sim.ball, since = t - F.since, bp: V3 = [b.x, b.y, b.z], held = sim.holder === f;
  if (o.cheer !== undefined && F.state !== 'dive' && (f < 6 || held)) return held || f === 1 || f === 0 ? ['cheer', { ...P.cheerPose(F.x, F.y, F.face, h, o.cheer + f), handL: 'fist', handR: 'fist', clip: { name: 'cheer', at: o.cheer + f * 0.17 } }] : ['run', { ...P.runPose(F.x, F.y, Math.atan2(-F.x, 4 - F.y), h, o.cheer * 4 + f, 3.5), ...gait(3.5, o.cheer * 4 + f) }];
  if (o.appeal !== undefined && /keeper|slip|short|silly/.test(F.pos)) return ['appeal', { ...P.appealPose(F.x, F.y, Math.atan2(-F.x, 22 - F.y), h, o.appeal), handL: 'open', handR: 'open', clip: { name: 'appeal', at: o.appeal + f * 0.11 } }];
  switch (F.state) {
    case 'dive': return ['dive', { ...P.divePose(F.x, F.y, ...across(F, f), h, Math.min(1, since / 0.35), held ? [F.x + Math.sin(F.face), F.y + Math.cos(F.face), 0.15] : bp), handL: 'cup', handR: 'cup' }];
    case 'gather': return f === 0 && !sim.bat?.ball && F.y < 0 && since < 0.6 ? ['kgather', { ...P.keeperPose(F.x, F.y, 0, h, 0.8, [F.x, F.y + 0.35, 0.95]), handL: 'cup', handR: 'cup' }] : ['gather', { ...P.gatherPose(F.x, F.y, F.face, h, 0.25 + since * 1.4), handL: 'cup', handR: 'cup' }];
    case 'throw': return ['throw', { ...P.throwPose(F.x, F.y, F.face, h, Math.min(1, 0.55 + since * 2.2)) }];
    case 'catch': return ['catch', { ...P.catchPose(F.x, F.y, F.face, h, bp, since), handL: 'cup', handR: 'cup' }];
    case 'run': { const v = Math.hypot(F.vx, F.vy); return f === 1 && sim.liveT >= 0 && t - sim.liveT < 0.25 ? ['bowl', P.bowlerPose(F.p, sim.path.release.x, t, false)] : [v < 2.4 ? 'walk' : 'run', { ...P.runPose(F.x, F.y, F.face, h, F.run, Math.max(1.5, v), { phase: f * 0.37 }), ...gait(v, F.run + f * 1.1), look: v > 2 ? [b.x, b.y, Math.max(0.8, b.z)] : undefined }]; }
    default: {
      if (f === 0) { const c = crossY(sim.path, F.y + 0.4), up = c ? P2(t, c.t - 0.34, c.t - 0.06) : 0, near = c && t > c.t - 0.16 && !sim.bat?.ball && sim.liveT < 0; return ['keeper', { ...P.keeperPose(F.x, F.y, 0, h, up, near && c ? [b.x * 0.6 + F.x * 0.4, F.y + 0.42, Math.max(0.15, c.z)] : undefined), handL: 'cup', handR: 'cup' }]; }
      const close = /slip|gully|short|silly/.test(F.pos), id = (o.idle ?? 0) + f * 1.9; if (t < -1.55) { const s = P.standPose(F.x, F.y, F.face, h, id) as Pose; if (f % 3 === 1) { const a = F.face, R = [Math.cos(a), -Math.sin(a)], B = [-Math.sin(a), -Math.cos(a)]; s.hr = [F.x + R[0] * 0.2 + B[0] * 0.05, F.y + R[1] * 0.2 + B[1] * 0.05, h * 0.575]; s.hl = [F.x - R[0] * 0.2 + B[0] * 0.05, F.y - R[1] * 0.2 + B[1] * 0.05, h * 0.575]; s.elbow = [B[0], B[1], -0.1]; } s.clip = { name: f % 3 === 1 ? 'standBack' : 'stand', at: id }; return ['stand', s]; } return ['ready', { ...P.readyPose(F.x, F.y, F.face, h, close ? 0.85 : t < 0 ? 0.1 : 0.32), handL: 'cup', handR: 'cup', clip: { name: close ? 'low' : 'ready', at: (o.idle ?? 0) + f * 0.83 } }];
    }
  }
}
export function batAnim(sim: BallSim): P.BatAnim {
  const b = sim.bat, short = sim.isShort(), c = crossY(sim.path, 1.4), lineX = c ? c.x * sim.hand : 0;
  if (!b) { const pend = sim.ai?.shot; if (pend) { const cc = crossY(sim.path, pend.yc); const dl = sim.ai!.delta, tc = cc ? cc.t - dl + Math.max(-0.2 * pend.tsw, Math.min(0.25 * pend.tsw, dl)) : 0; if (cc) return { shot: pend, tc, bx: cc.x * sim.hand, bz: cc.z, yc: pend.yc, go: tc - (pend.foot === 'd' ? 0.5 : 0.3), tp: sim.tPlay, az: pend.az, hit: false, short, lineX }; } return { shot: null, tc: sim.tPlay, bx: 0, bz: 0, yc: 1.9, go: 0, tp: sim.tPlay, az: 0, hit: false, short, lineX, duck: !!c && c.z > 1.45 && Math.abs(lineX) < 0.45 }; }
  const own = !sim.ai, at = sim.shotAt >= 0 ? sim.shotAt * DT : b.t - b.shot.tsw, arrive = Math.max(at + b.shot.tsw * 0.8, Math.min(at + b.shot.tsw * 1.25, b.t));
  return { shot: b.shot, tc: b.grade === 'miss' ? at + b.shot.tsw : arrive, bx: b.bx, bz: Math.max(0.12, b.bz), yc: b.yc, go: own ? at : arrive - (b.shot.foot === 'd' ? 0.5 : 0.3), tp: sim.tPlay, az: b.shot.az, hit: !!b.ball, short, lineX };
}
/** the same pose, some way to the side */
function slide(s: Pose, d: number): Pose { const m = (v?: V3): V3 | undefined => v && [v[0] + d, v[1], v[2]]; return { ...s, x: s.x + d, fl: m(s.fl)!, fr: m(s.fr)!, hl: m(s.hl), hr: m(s.hr), look: m(s.look), ball: m(s.ball), bat: s.bat && { ...s.bat, top: m(s.bat.top)! } }; }
export function moment(sim: BallSim, o: MomentOpts): Actor[] {
  const out: Actor[] = [], t = o.t, live = sim.liveT >= 0;
  sim.fielders.forEach((F, f) => { let k: string, s: Pose; if (f === 1 && !live) { k = 'bowl'; s = P.bowlerPose(F.p, sim.path.release.x, t, t < 0); } else [k, s] = fielder(sim, F, f, o); const close = /shortLeg|sillyPt/.test(F.pos); out.push({ id: f, key: k, pose: s, p: F.p, side: 'bowl', outfit: f === 0 ? (sim.spin ? 'keeperhelmet' : 'keeper') : close ? 'closein' : f === 1 ? 'bare' : F.p.look.head === 'hat' ? 'hat' : 'cap' }); });
  sim.runners.forEach((r, i) => {
    const h = r.p.look.height; let s: Pose, k = 'bat'; const moving = r.dist > 0.25 || r.state === 'turn';
    if (moving) {
      const goal = r.to === 1 ? 18.9 : 1.22, left = Math.abs(goal - r.y), dir = r.state === 'in' ? (r.to === 1 ? 1 : -1) : r.dir, x = i === 0 ? (sim.path.release.x > 0 ? 0.95 : -0.95) : r.x, px = i === 0 ? x * Math.min(1, r.dist / 4) - (0.3 - (sim.s.shift ?? 0)) * sim.hand * (1 - Math.min(1, r.dist / 4)) : x, stop = r.state === 'in' && r.v < 1.2; k = stop ? 'stand' : 'run';
      s = stop ? P.runPose(px, r.y, dir === 1 ? Math.PI : 0, h, 0.4, 0.3, { bat: true }) : P.runPose(px, r.y, dir === 1 ? 0 : Math.PI, h, r.dist, Math.max(2, r.v), { bat: true, reach: left < 1.6 && r.state === 'run' ? 1 - left / 1.6 : 0 });
    } else if (i === 0) { const m = o.shift ?? sim.s.shift ?? 0, A = batAnim(sim), d = m * sim.hand; if (m) { A.bx -= m; A.lineX -= m; } s = P.batterPose(r.p, t, A, t > 0 && !live ? [sim.ball.x - d, sim.ball.y, sim.ball.z] : null, o.idle); if (m) s = slide(s, d); }
    else { const back = P2(t, -0.35, 0.35) * 1.5; k = 'ns'; s = P.runPose(r.x, 19.35 - back, Math.PI, h, back + 0.5, back > 0.1 && back < 1.4 ? 2.4 : 0.35, { bat: true }); }
    out.push({ id: 11 + i, key: k, pose: s, p: r.p, side: 'bat', outfit: 'batter' });
  });
  out.push({ id: 13, key: 'ump' + (o.signal ?? ''), pose: P.umpirePose(0.05, 24.2, Math.PI, 1.78, o.signal ?? 'none', o.signalT ?? 0), p: null, side: 'ump', outfit: 'hat' }, { id: 14, key: 'ump', pose: P.standPose(-sim.hand * 23, 0.5, (sim.hand * Math.PI) / 2, 1.76), p: null, side: 'ump', outfit: 'hat' });
  return out;
}
