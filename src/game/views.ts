import type { Player } from '../core/types';
import type { Look3 } from '../three/world';
import type { Actor, Dress } from '../three/moment';
import type { View3 } from '../three/view';
import type { Shot } from '../three/shot';
import { smooth } from './film';
import * as P from '../art/poses';
import type { Pose } from '../three/skeleton';
// The outside-broadcast truck: shadows for each shot, and the close-ups between balls. The film cameras are in film.ts.
export type { Dress, Look3, Shot };
/** ground patch that needs sharp shadows for a shot: x, y, half-width */
export const lit = (s: Shot): [number, number, number] => { const d = Math.hypot(s.tx - s.x, s.ty - s.y); return s.fov > 28 || s.z > 9 ? [s.tx, s.ty, 34] : d > 35 ? [0, 14, 22] : [s.tx, s.ty, Math.max(5, Math.min(17, d * Math.tan((s.fov * Math.PI) / 180)))]; };

// --- cut-aways: one or two people, close ----------------------------------------------------------------------------
export interface Cut { kind: 'walkoff' | 'walkon' | 'cheer' | 'bowler' | 'umpire' | 'raise' | 'sea'; p?: Player; q?: Player; signal?: P.Signal; /** which of the angles; none = the first, without its move */ v?: number }
export function cutTo(v: View3, c: Cut, t: number, look: Look3, dress: Dress) {
  const A: Actor[] = []; let shot: Shot; const add = (id: number, pose: Pose, p: Player | null, side: Actor['side'], outfit: Actor['outfit'], key: string) => A.push({ id, key: 'cut' + key, pose, p, side, outfit }), h = c.p?.look.height ?? 1.8, n = (c.v ?? -1) % 3, m = c.v === undefined ? 0 : t;
  if (c.kind === 'umpire') { add(13, { ...P.umpirePose(0.05, 24.2, Math.PI, 1.78, c.signal ?? 'none', t), handR: c.signal === 'out' ? 'point' : 'open', handL: 'open' }, null, 'ump', 'hat', 'u'); shot = n === 1 ? { x: 0.75, y: 20.9 + m * 0.14, z: 0.82, tx: 0.05, ty: 24.2, tz: 1.62, fov: 41 } : n === 2 ? { x: -3.1 + m * 0.3, y: 20.7, z: 1.7, tx: 0.05, ty: 24.2, tz: 1.48, fov: 32 } : { x: 1.0, y: 19.3 + m * 0.22, z: 1.62, tx: 0.05, ty: 24.2, tz: 1.44, fov: 30 }; }
  else if (c.kind === 'sea') { const e = v.world.shoreY(look.ground); shot = { x: -34 + t * 1.1, y: e + 7.5, z: 3.1, tx: 12 + t * 0.6, ty: e - 22, tz: -0.4, fov: 40 }; }
  else if (c.kind === 'walkoff') { const d = 1 + t * 1.35, x = 8 - d * 0.5, y = -1 + d; add(11, { ...P.runPose(x, y, -0.35, h, d, 1.35, { bat: true }), look: [x + 0.2, y + 3, 0.5] }, c.p!, 'bat', 'batter', 'w'); if (c.q) { add(1, { ...P.cheerPose(-1.4, 16 + 0, 2.2, c.q.look.height, t), handL: 'fist', handR: 'fist' }, c.q, 'bowl', 'bare', 'c'); } shot = n === 1 ? { x: x + 1.5, y: y - 4.6, z: 1.2 + m * 0.12, tx: x - 0.3, ty: y + 2, tz: 1.6, fov: 33 } : n === 2 ? { x: x - 2.6, y: y + 5.2 + m * 0.9, z: 1.3 + smooth(0, 2.8, m) * 5.2, tx: x, ty: y, tz: 1.1, fov: 34 } : { x: x - 0.5 + t * 0.12, y: y + 4.6, z: 1.55, tx: x, ty: y, tz: 1.28, fov: 26 }; }
  else if (c.kind === 'walkon') { const d = t * 1.5, y = 30 - d; add(11, P.runPose(9, y, Math.PI + 0.3, h, d, 1.5, { bat: true }), c.p!, 'bat', 'batter', 'n'); shot = n === 1 ? { x: 10.1, y: y + 4.4, z: 1.75, tx: 8.4, ty: y - 5, tz: 1.35, fov: 36 } : n === 2 ? { x: 9.9 - m * 0.25, y: y - 3.9, z: 0.62, tx: 9, ty: y, tz: 1.22, fov: 40 } : { x: 8.2, y: y - 5.2, z: 1.15, tx: 9, ty: y, tz: 1.12, fov: 28 }; }
  else if (c.kind === 'raise') { const s = P.standPose(0.3, 2.2, 0.5, h, t) as Pose, top: [number, number, number] = [0.3 + 0.36, 2.2 + 0.2, h * 1.06]; s.hr = top; s.bat = { top, dir: [0.12, 0.1, 0.98], face: [0, 1, 0] }; s.look = [6, 16, 4]; add(11, s, c.p!, 'bat', 'batter', 'r'); shot = n === 1 ? { x: 0.45 + Math.sin(0.75 - m * 0.28) * 4.9, y: 2.2 + Math.cos(0.75 - m * 0.28) * 4.9, z: 0.85 + m * 0.1, tx: 0.45, ty: 2.2, tz: 1.72, fov: 38 } : n === 2 ? { x: -1.1, y: 7.8 + m * 0.7, z: 1.5 + smooth(0, 2.6, m) * 3.4, tx: 0.45, ty: 2.2, tz: 1.5, fov: 38 } : { x: 2.1 - t * 0.1, y: 7.2, z: 1.35, tx: 0.45, ty: 2.2, tz: 1.62, fov: 34 }; }
  else if (c.kind === 'cheer') { const S = [[0, 0, 0], [-1.15, -0.5, 0.7], [1.2, -0.35, -0.8]]; [c.p, c.q].forEach((p, i) => { if (p) add(i + 1, { ...P.cheerPose(S[i][0], 14 + S[i][1], S[i][2], p.look.height, t * 0.8 + i * 1.7), handL: 'fist', handR: 'open' }, p, 'bowl', i ? 'cap' : 'bare', 'e' + i); }); shot = n === 1 ? { x: -0.4 + Math.sin(-0.6 + m * 0.35) * 5.2, y: 13.8 + Math.cos(-0.6 + m * 0.35) * 5.2, z: 0.9, tx: -0.4, ty: 13.8, tz: 1.55, fov: 40 } : n === 2 ? { x: 1.2, y: 20.8 - m * 0.6, z: 3.6 - m * 0.55, tx: -0.3, ty: 13.8, tz: 1.3, fov: 34 } : { x: 0.7, y: 19.2, z: 1.3, tx: 0.1, ty: 14, tz: 1.52, fov: 36 }; }
  else { add(1, P.runPose(0, 20 + t * 1.2, 0, h, t * 1.2, 1.2), c.p!, 'bowl', 'bare', 'b'); const Y = 20 + t * 1.2; shot = n === 1 ? { x: -1.5 + m * 0.35, y: Y + 3.5, z: 0.66, tx: 0, ty: Y, tz: 1.36, fov: 37 } : n === 2 ? { x: 3.9, y: Y + 1.7 - m * 0.5, z: 1.45, tx: 0, ty: Y + 0.2, tz: 1.3, fov: 31 } : { x: 0.8, y: 25 + t * 1.0, z: 1.5, tx: 0, ty: Y, tz: 1.35, fov: 24 }; }
  v.cut(A, dress, look, shot, t);
}
