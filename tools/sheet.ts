import { FB, rgb, INK, WHITE } from '../src/engine/fb'; import { Camera } from '../src/engine/camera'; import { text } from '../src/engine/font';
import { drawFigure, drawShadow, Skin } from '../src/art/rig'; import * as P from '../src/art/poses'; import { SHOTS } from '../src/sim/shots'; import { TEAMS } from '../src/data/teams'; import { savePng } from './png';
import { phases, releasePoint, bowlerAt } from '../src/sim/bowling';
const team = (id: string) => TEAMS.find(t => t.id === id)!;
export const skinOf = (id: string, i: number, o: Partial<Skin> = {}): Skin => { const t = team(id), p = t.players[i]; return { ...t.kit, skin: p.look.skin, hair: p.look.hair, beard: p.look.beard, head: p.look.head, build: p.look.build, pads: 0, gloves: 0, ...o }; };
const CW = 96, CH = 108;
function sheet(name: string, n: number, cols: number, draw: (fb: FB, i: number, ox: number, oy: number) => string, cw = CW, ch = CH) {
  const rows = Math.ceil(n / cols), fb = new FB(cols * cw, rows * ch); fb.clear(rgb(0x4c8c3c));
  for (let i = 0; i < n; i++) { const ox = (i % cols) * cw, oy = Math.floor(i / cols) * ch; fb.clip(ox, oy, cw, ch); fb.rect(ox, oy, cw, ch, rgb((i + Math.floor(i / cols)) & 1 ? 0x57984a : 0x4c8c3c)); const l = draw(fb, i, ox, oy); text(fb, l, ox + 3, oy + 2, WHITE, { shadow: INK }); }
  fb.clip(); savePng(fb, `.shots/${name}.png`, 2);
}
const bowl = (tid: string, idx: number, name: string, view: 'back' | 'side') => {
  const p = team(tid).players[idx], q = phases(p), rel = releasePoint(p, true), ts = [q.jump - 0.5, q.jump - 0.3, q.jump - 0.1, q.jump, q.jump + 0.12, q.bfc - 0.06, q.bfc, q.bfc + 0.1, q.ffc, -0.05, 0, 0.05, 0.1, 0.18, 0.3, 0.45, 0.7, 1.0];
  sheet(name, ts.length, 6, (fb, i, ox, oy) => {
    const t = ts[i], b = bowlerAt(p, rel.x, t), c = new Camera(); const s = 46; // px per metre
    if (view === 'side') c.look(-40, b.y, 3, b.x, b.y, 0.95, 40 * s, ox + CW / 2, oy + 56); else c.look(b.x * 0.6, b.y + 40, 5, b.x, b.y, 0.95, 40 * s, ox + CW / 2, oy + 56);
    drawShadow(fb, c, b.x, b.y, 0.35); drawFigure(fb, c, P.bowlerPose(p, rel.x, t, true), p.look.height, skinOf(tid, idx, { head: 'none' })); return t.toFixed(2);
  });
};
const what = process.argv[2] ?? 'all';
if (what === 'all' || what === 'bowl') { bowl('aus', 7, 'bowl-fast-side', 'side'); bowl('aus', 7, 'bowl-fast-back', 'back'); bowl('pak', 8, 'bowl-left-back', 'back'); bowl('sri', 8, 'bowl-spin-side', 'side'); }
if (what === 'all' || what === 'bat') {
  const ids = ['defF', 'drive', 'cover', 'flick', 'pull', 'cut', 'sweep', 'loftS', 'glance', 'lateCut', 'revSweep', 'hook'] as const, dts = [-0.6, -0.2, -0.06, 0, 0.06, 0.15, 0.3, 0.6];
  for (const view of ['front', 'side']) sheet('bat-' + view, ids.length * dts.length, dts.length, (fb, i, ox, oy) => {
    const sh = SHOTS[ids[Math.floor(i / dts.length)]], dt = dts[i % dts.length], c = new Camera(), s = 42; const p = team('ind').players[Math.floor(i / dts.length) % 5 === 3 ? 1 : 0];
    const bx = (sh.x[0] + sh.x[1]) / 2 * 0.8, bz = sh.face === 'v' ? 0.35 : (sh.z[0] + sh.z[1]) / 2; const hd = p.bat;
    if (view === 'front') c.look(0, 45, 5, 0, 1.4, 0.9, 43.6 * s, ox + CW / 2, oy + 60); else c.look(40 * hd, 1.5, 3, 0, 1.5, 0.9, 40 * s, ox + CW / 2, oy + 60);
    const a: P.BatAnim = { shot: sh, tc: 0.5, bx, bz, yc: sh.yc, swing: 0.5 - sh.tsw, az: sh.az, hit: true, short: sh.foot === 'b', lineX: bx };
    drawShadow(fb, c, -0.3 * hd, 1.4, 0.4); drawFigure(fb, c, P.batterPose(p, 0.5 + dt, a, null), p.look.height, skinOf('ind', 0, { pads: 1, gloves: 1, head: 'helmet' }));
    if (dt === 0) { const q = [0, 0, 0]; c.p(bx * hd, sh.yc, bz, q); fb.disc(q[0], q[1], 1.6, 1.6, WHITE); } return `${sh.id} ${dt}`;
  });
}
if (what === 'all' || what === 'misc') {
  const h = 1.82, B: [string, (t: number) => ReturnType<typeof P.standPose>, Partial<Skin>][] = [
    ['stand', () => P.standPose(0, 0, 0.3, h), {}], ['ready', () => P.readyPose(0, 0, 0, h, 0.3), {}], ['slip', () => P.readyPose(0, 0, 0, h, 0.9), {}], ['keeper', () => P.keeperPose(0, 0, 0, h, 0), { gloves: 2, pads: 2 }], ['kp up', () => P.keeperPose(0, 0, 0, h, 1, [0.4, 0.4, 0.9]), { gloves: 2, pads: 2 }],
    ['run1', () => P.runPose(0, 0, 1.4, h, 0.4, 6.5), {}], ['run2', () => P.runPose(0, 0, 1.4, h, 1.2, 6.5), {}], ['run3', () => P.runPose(0, 0, 0, h, 2.0, 6.5), {}], ['run bat', () => P.runPose(0, 0, 0.1, h, 0.8, 6.5, { bat: true }), { pads: 1, gloves: 1, head: 'helmet' }], ['run in', () => P.runPose(0, 0, 0.1, h, 0.8, 6.5, { bat: true, reach: 1 }), { pads: 1, gloves: 1, head: 'helmet' }],
    ['dive', () => P.divePose(0, 0, 1, 0.1, h, 0.4, [1.2, 0.1, 0.6]), {}], ['landed', () => P.divePose(0, 0, 1, 0.1, h, 1, [1.2, 0.1, 0.1]), {}], ['gather', () => P.gatherPose(0, 0, 0.6, h, 0.5), {}], ['throw a', () => P.throwPose(0, 0, 0.8, h, 0.3), {}], ['throw b', () => P.throwPose(0, 0, 0.8, h, 0.6), {}],
    ['catch', () => P.catchPose(0, 0, 0, h, [0.1, 0.4, 1.7], 0), {}], ['cheer', () => P.cheerPose(0, 0, 0, h, 0.2), {}], ['appeal', () => P.appealPose(0, 0, 0, h, 0.2), {}],
    ...(['none', 'out', 'four', 'six', 'wide', 'noball', 'bye', 'legbye'] as P.Signal[]).map(g => ['ump ' + g, () => P.umpirePose(0, 0, 0, 1.78, g, 0.6), { coat: true, head: 'hat' }] as [string, () => ReturnType<typeof P.standPose>, Partial<Skin>])];
  sheet('misc', B.length, 9, (fb, i, ox, oy) => { const c = new Camera().look(0, 42, 6, 0, 0, 0.95, 42 * 44, ox + CW / 2, oy + 60), ids = ['afg', 'aus', 'ban', 'eng', 'ind', 'ire', 'nzl', 'pak', 'rsa', 'sri', 'win', 'zim']; drawShadow(fb, c, 0, 0, 0.35); drawFigure(fb, c, B[i][1](0), h, skinOf(ids[i % 12], i % 8, B[i][2])); return B[i][0]; });
}
