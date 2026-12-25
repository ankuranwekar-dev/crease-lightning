import type { Kit, Player } from '../core/types';
import { GROUNDS, groundById } from '../data/grounds';
import { teamById } from '../data/teams';
import * as P from '../art/poses';
import { pitchAt } from '../sim/env';
import type { Actor, Dress } from '../three/moment';
import type { Outfit } from '../three/figure';
import type { Pose } from '../three/skeleton';
import type { Shot, View3 } from '../three/view';
import type { Look3 } from '../three/world';
import { settings } from '../engine/store';
import { lit } from './views';
import { SHORES } from '../three/water';
// The live 3D pictures behind the menus.
export const lookAt = (ground: string, night = false, test = false): Look3 => { const g = groundById(ground); return { ground: g, pitchType: g.pitch, pitch: pitchAt(g.pitch, 5), night, overcast: g.weather === 'overcast', test, circle: !test }; };
export const MENU = lookAt('jacaranda', true);
/** The look of the last match, so that cards and results stay at the same ground. */
export const scene = { look: MENU as Look3 };
const RED: Kit = { shirt: 0xd8342c, shirt2: 0xf4c030, trouser: 0xd8342c, trim: 0xf8f0e0, cap: 0x7a1c1c, pattern: 'chevron' };
const dress = (a: Kit, b: Kit, whites = false): Dress => ({ bat: a, bowl: b, whites });
/** set up a picture; whatever is added afterwards (ball, cup, coin) is in it too, because it is drawn last */
let pend: [number, number, number] = [0, 8, 17], last = 0;
const shoot = (v: View3, list: Actor[], d: Dress, look: Look3, s: Shot, t: number, wickets = true) => { pend = lit(s); v.cut(list, d, look, s, t, wickets); };
export const paint = (v: View3) => { const n = performance.now(), dt = Math.min(0.05, (n - last) / 1000); last = n; v.render(dt, ...pend); };
/** for the picture tools */ export const paintAt = (v: View3, at: [number, number, number]) => v.render(1 / 60, ...at);
const act = (id: number, key: string, pose: Pose, p: Player, side: Actor['side'], outfit: Outfit): Actor => ({ id, key, pose, p, side, outfit });

/** Along the sea wall, where a ground has one. */
function quay(v: View3, t: number, look: Look3) { const e = v.world.shoreY(look.ground), k = 0.5 + 0.5 * Math.sin(t * 0.07); shoot(v, [], dress(RED, RED), look, { x: -40 + k * 16, y: e + 9, z: 3.5 + k * 0.8, tx: 22 + k * 8, ty: e - 26, tz: -0.2, fov: 40 }, t); }
/** A slow crane shot of the empty ground. */
export function crane(v: View3, t: number, look = scene.look) { if (settings.still) t = 4; if (SHORES[look.ground.id] && t % 24 < 14) { quay(v, t, look); return; } const a = 0.5 + Math.sin(t * 0.045) * 0.55, R = look.ground.rx * 0.62; shoot(v, [], dress(RED, RED), look, { x: Math.sin(a) * R, y: 10 + Math.cos(a) * R, z: 9 + 2.5 * Math.sin(t * 0.07), tx: -Math.sin(a) * 20, ty: 10 - Math.cos(a) * 20, tz: 5.5, fov: 40 }, t); }
/** Title: a batter puts one over the top, again and again. Slow motion round the moment of contact. */
export function titlePicture(v: View3, time: number): number {
  const c = time % 7.5, tc = 0.52, T = c < 2.2 ? c - 1.7 : c < 5.2 ? 0.5 + (c - 2.2) * 0.075 : 0.725 + (c - 5.2) * 0.8, p = { ...teamById('nzl').players[1], bat: 1 } as Player, look = lookAt('jacaranda', true); scene.look = MENU;
  const s = P.batterPose(p, T, { shot: { id: 'loftS', name: '', face: 'v', foot: 'f', az: 10, el: 32, V: 28, yc: 2, x: [0, 0], z: [0, 1], tsw: 0.12 }, tc, bx: 0.12, bz: 0.4, yc: 2.0, go: tc - 0.3, tp: tc, az: 10, hit: true, short: false, lineX: 0.1 }, null, time), k = Math.min(1, c / 7.5);
  const shot: Shot = { x: 2.9 - k * 0.9, y: 6.4 - k * 0.5, z: 0.75 + k * 0.2, tx: 0.15, ty: 1.5, tz: 1.12, fov: 25, ox: 0.44 };
  shoot(v, [act(11, 't', s, p, 'bat', 'batter')], dress(RED, RED), look, shot, T); v.showBall(T < tc ? [0.12 + (tc - T) * 0.9, 2 + (tc - T) * 27, 0.4 + (tc - T) * 1.9 - 0.4 * Math.min(1, (tc - T) * 3)] : [0.12 + (T - tc) * 4, 2 + (T - tc) * 24, 0.4 + (T - tc) * 15 - 4.9 * (T - tc) ** 2], T, false); return T - tc;
}
/** Main menu: a fast bowler, tracked from the front quarter. */
export function bowlerPicture(v: View3, time: number) {
  const p = teamById('win').players[8], c = time % 4.6, T = c < 1.35 ? c - 1.9 : c < 3.2 ? -0.55 + (c - 1.35) * 0.38 : 0.153 + (c - 3.2) * 0.75, s = P.bowlerPose(p, 0.55, T, true);
  shoot(v, [act(1, 'm', s, p, 'bowl', 'bare')], dress(RED, teamById('win').kit), lookAt('jacaranda', true), { x: s.x - 2.6, y: s.y - 6.3, z: 1.25, tx: s.x, ty: s.y, tz: 1.06, fov: 27, ox: 0.5 }, T); if (T < 0) v.holdBall(1, p.arm === 1 ? 'r' : 'l'); else v.showBall([0.2 + T * 0.2, 17.9 - T * 38, 2.1 - T * 1.5 - 4.9 * T * T], T, false);
}
/** Choosing a team: three of its players. */
export function teamPicture(v: View3, id: string, time: number, whites: boolean) {
  const t = teamById(id), k = t.players.find(p => p.role === 'wk') ?? t.players[5], bw = [...t.players].filter(p => p.bowl).sort((a, b) => b.r.skill - a.r.skill)[0], bt = [...t.players].filter(p => p !== bw && p !== k).sort((a, b) => b.r.vPace + b.r.vSpin - a.r.vPace - a.r.vSpin)[0];
  const h = bt.look.height, a = P.standPose(0, 1.5, 0.12, h, time) as Pose; { const sx = bt.bat; a.x = 0; const top: [number, number, number] = [0.3 * sx, 1.72, h * 0.49]; a.bat = { top, dir: [0.12 * sx, 0.1, -0.98], face: [0, 1, 0] }; if (sx === 1) { a.hr = [top[0], top[1], top[2]]; } else a.hl = [top[0], top[1], top[2]]; a.look = [0.6, 9, 1.6]; }
  const b = P.standPose(-0.62, 0.75, 0.24, bw.look.height, time + 2) as Pose; { const H = bw.look.height, c = [-0.62 + 0.27, 1.16] as const, u = 0.05 * Math.max(0, Math.sin(time * 2.2)); b.hr = [c[0] - 0.02, c[1], H * 0.6 + u]; b.handR = 'ball'; b.look = [-0.2, 9, 1.65]; }
  const c = P.standPose(0.64, 0.75, -0.24, k.look.height, time + 4) as Pose; { const H = k.look.height; c.hl = [0.64 - 0.05, 1.08, H * 0.545]; c.hr = [0.64 + 0.06, 1.1, H * 0.545]; c.handL = c.handR = 'cup'; c.look = [0.2, 9, 1.65]; }
  shoot(v, [act(11, 's' + id, a, bt, 'bat', 'batter'), act(1, 'b' + id, b, bw, 'bowl', 'cap'), act(0, 'k' + id, c, k, 'bowl', 'keeper')], dress(t.kit, t.kit, whites), lookAt(t.home, false, whites), { x: Math.sin(time * 0.2) * 0.25, y: 9.2, z: 1.3, tx: 0, ty: 1.2, tz: 1.13, fov: 21.5, ox: 0.07 }, time); v.holdBall(1, 'r');
}
/** The toss: two captains and a spinning coin. s = seconds since it left the thumb, or null. */
export function tossPicture(v: View3, me: string, op: string, look: Look3, time: number, s: number | null, whites: boolean) {
  const A = teamById(me), B = teamById(op), a = A.players[2], b = B.players[2], pa = P.standPose(1.02, 14, 0.42, a.look.height, time) as Pose, pb = P.standPose(-1.02, 14, -0.42, b.look.height, time + 1.3) as Pose; scene.look = look; let z = 1.02;
  if (s !== null && s < 1.7) { const u = s / 1.45; z = u < 1 ? 1.05 + 4 * 0.72 * u * (1 - u) : 0.03; const f: [number, number, number] = [0, 14.4, z]; pa.look = pb.look = f; } if (s === null) { const H = a.look.height; pa.hl = [0.42, 14.42, H * 0.58]; pa.handL = 'fist'; }
  shoot(v, [act(11, 'A', pa, a, 'bat', 'cap'), act(1, 'B', pb, b, 'bowl', 'cap')], dress(A.kit, B.kit, whites), look, { x: 0, y: 20.4, z: 1.5, tx: 0, ty: 14, tz: 1.22, fov: 25 }, time); v.coin.visible = s !== null && s < 9; if (v.coin.visible) { const fly = s! < 1.45; v.coin.position.set(s! < 1.45 ? 0.3 * (1 - s! / 1.45) : 0, 14.4, fly ? z : 0.025); v.coin.rotation.set(fly ? s! * 38 : Math.PI / 2, 0, 0); }
}
/** The winners, and the cup. */
export function trophyPicture(v: View3, id: string, t: number) {
  const T = teamById(id), L: Actor[] = [], cap = T.players[2], h = cap.look.height; for (let i = 0; i < 10; i++) { const p = T.players[i < 2 ? i : i + 1] ?? T.players[i], row = i % 2, x = (i - 4.5) * 0.62, q = P.cheerPose(x, 9 - row * 0.75 - Math.abs(x) * 0.12, x * -0.09, p.look.height, t * 0.7 + i * 1.7) as Pose; q.handL = i % 3 ? 'fist' : 'open'; q.handR = i % 2 ? 'open' : 'fist'; L.push(act(i === 0 ? 12 : i, 'c', q, p, i === 0 ? 'bowl' : 'bowl', i % 3 === 0 ? 'cap' : 'bare')); }
  const lift = Math.min(1, Math.max(0, (t - 0.8) / 0.9)), e = lift * lift * (3 - 2 * lift), c = P.standPose(0, 10.1, 0, h, t) as Pose, z = h * (0.62 + 0.52 * e) + 0.02 * Math.sin(t * 5) * e; c.hl = [-0.14, 10.42 - 0.12 * e, z]; c.hr = [0.14, 10.42 - 0.12 * e, z]; c.handL = c.handR = 'fist'; c.look = [0, 12, 1.7 + e * 1.3]; c.elbow = [0, -0.2, -0.6]; L.push(act(11, 'k', c, cap, 'bowl', 'cap'));
  scene.look = lookAt('meridian', true); v.world.excite = 1; shoot(v, L, dress(T.kit, T.kit), scene.look, { x: Math.sin(t * 0.25) * 0.8, y: 18.2, z: 1.25, tx: 0, ty: 9.6, tz: 1.42, fov: 27 }, t); v.dust.confetti(t, 0, 10, [0xffd21e, 0xe04028, 0x3fcf74, 0x3080e0, 0xffffff, T.kit.shirt]); v.stage.visible = true; v.trophy.visible = true; v.trophy.position.set(0, 10.42 - 0.12 * e, z - 0.02); v.trophy.rotation.set(Math.PI / 2, 0, 0); v.trophy.scale.setScalar(0.9);
}
/** The cup on its stand, for the tournament screens. */
export function cupPicture(v: View3, t: number, ox: number) { const L = lookAt('meridian', true); scene.look = L; shoot(v, [], dress(RED, RED), L, { x: 0, y: 12.6, z: 1.5, tx: 0, ty: 10, tz: 1.12, fov: 24, ox }, t, false); v.trophy.visible = true; v.trophy.position.set(0, 10, 0.86); v.trophy.rotation.set(Math.PI / 2, 0, 0); v.trophy.rotateY(t * 0.5); v.trophy.scale.setScalar(1); v.plinth.visible = v.stage.visible = true; }
export const HOMES = GROUNDS.map(g => g.id);
