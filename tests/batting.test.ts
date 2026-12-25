import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { batterPose, type BatAnim } from '../src/art/batting';
import { SHOTS, type ShotId } from '../src/sim/shots';
import { TEAMS } from '../src/data/teams';
import { Rig, Skeleton3 } from '../src/three/skeleton';

const glb = readFileSync('art/figure.glb'), rig = new Rig(new Skeleton3(JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')).extras)), id = rig.k.id;
const R = TEAMS[0].players.find(p => p.bat === 1)!, H = TEAMS.flatMap(t => t.players).find(p => p.bat === -1)!;
const D = 180 / Math.PI, tc = 0.55, ids = Object.keys(SHOTS) as ShotId[];
const setup = (k: ShotId, known = 0.3): BatAnim => { const s = SHOTS[k], x = (s.x[0] + s.x[1]) / 2, z = ((s.z[0] + s.z[1]) / 2) * (s.foot === 'k' ? 0.7 : 0.9); return { shot: s, tc, bx: x, bz: z, yc: s.yc, go: tc - known, tp: tc, az: s.az, hit: true, short: s.foot === 'b', lineX: x }; };
const sweet = (a: BatAnim, t: number, p = R) => { const b = batterPose(p, t, a, null).bat!; return [0, 1, 2].map(i => b.top[i] + b.dir[i] * 0.67); };
const bend = (a: string, b: string, c: string) => { const u = rig.pos[id[a]].clone().sub(rig.pos[id[b]]), v = rig.pos[id[c]].clone().sub(rig.pos[id[b]]); return u.angleTo(v) * D; };
const pose = (a: BatAnim, t: number, p = R) => rig.solve(batterPose(p, t, a, null), p.look.height);

describe('batting technique', () => {
  it('the middle of the bat meets the ball', () => { for (const p of [R, H]) for (const k of ids) { const a = setup(k), s = sweet(a, tc, p), d = Math.hypot(s[0] - a.bx * p.bat, s[1] - a.yc, s[2] - Math.max(0.16, a.bz)); expect(d, `${k} ${d.toFixed(3)}`).toBeLessThan(0.09); } });
  it('at contact the bat moves at the speed the simulation used, along the line of the stroke', () => {
    for (const known of [0.12, 0.3]) for (const k of ids) { const s = SHOTS[k]; if (s.soft) continue; const a = setup(k, known), e = 0.002, p = sweet(a, tc - e), q = sweet(a, tc), v = q.map((x, i) => (x - p[i]) / e), V = Math.hypot(...v); expect(V / s.V, `${k} ${V.toFixed(1)} m/s for ${s.V}`).toBeGreaterThan(0.8); expect(V / s.V, `${k} ${V.toFixed(1)}`).toBeLessThan(s.V < 9 ? 1.4 : 1.25); if (Math.abs(s.az) < 100) expect(Math.sign(v[0]) === Math.sign(s.az) || Math.abs(s.az) < 12 || Math.abs(v[0]) < 3, `${k} goes the right way`).toBe(true); }
  });
  it('it speeds up all the way down and slows down after', () => { for (const k of ['drive', 'cover', 'pull', 'cut', 'loftS', 'sweep', 'flick'] as ShotId[]) { const a = setup(k), v = (t: number) => { const p = sweet(a, t - 0.004), q = sweet(a, t); return Math.hypot(...q.map((x, i) => x - p[i])) / 0.004; }; const w = [-0.12, -0.07, -0.03, 0].map(d => v(tc + d)); expect(w[3], `${k} ${w.map(x => x.toFixed(1))}`).toBeGreaterThan(w[1]); expect(w[1]).toBeGreaterThan(w[0]); expect(v(tc + 0.2)).toBeLessThan(w[3] * 0.75); } });
  it('hips lead, shoulders follow', () => { for (const k of ['drive', 'loftS', 'loftM', 'pull', 'flick'] as ShotId[]) { const a = setup(k), s = SHOTS[k], at = (d: number) => batterPose(R, tc + d, a, null), done = (f: 'twist' | 'hipTwist', d: number) => (at(d)[f]! - at(-0.29)[f]!) / (at(0)[f]! - at(-0.29)[f]!); void s; expect(done('hipTwist', -0.1), k).toBeGreaterThan(done('twist', -0.1) + 0.15); const gap = (at(-0.15).hipTwist! - at(-0.15).twist!) * D; expect(gap, `${k} separation ${gap.toFixed(0)}`).toBeGreaterThan(18); } });
  it('front-foot drives: stride down before contact, front knee bent, front elbow high, back heel up', () => {
    for (const k of ['drive', 'onDrive', 'cover', 'square'] as ShotId[]) { const a = setup(k), P = (d: number) => batterPose(R, tc + d, a, null), f0 = P(-0.065).fl, f1 = P(0).fl; expect(Math.hypot(f0[0] - f1[0], f0[1] - f1[1]), k).toBeLessThan(0.02); expect(P(0).fl[1] - P(0).fr[1], 'stride').toBeGreaterThan(0.75);
      pose(a, tc); const knee = 180 - bend('thigh_l', 'calf_l', 'foot_l'), el = rig.pos[id.lowerarm_l].z - rig.pos[id.hand_l].z; expect(knee, `${k} knee ${knee.toFixed(0)}`).toBeGreaterThan(22); expect(knee).toBeLessThan(85); expect(el, `${k} elbow above the wrist ${el.toFixed(2)}`).toBeGreaterThan(0.1); expect(P(0).fr[2]).toBeGreaterThan(0.04); expect(rig.pos[id.head].y - f1[1], `${k} head over the front foot`).toBeGreaterThan(-0.35); }
  });
  it('cut and pull use long arms, sweeps put the back knee down', () => {
    for (const k of ['cut', 'pull', 'hook'] as ShotId[]) { const a = setup(k); pose(a, tc); const e = Math.max(bend('upperarm_l', 'lowerarm_l', 'hand_l'), bend('upperarm_r', 'lowerarm_r', 'hand_r')); expect(e, `${k} elbow ${e.toFixed(0)}`).toBeGreaterThan(115); }
    for (const k of ['sweep', 'slogSw', 'revSweep'] as ShotId[]) { pose(setup(k), tc); expect(rig.pos[id.calf_r].z, `${k} knee`).toBeLessThan(0.16); expect(rig.pos[id.calf_r].z).toBeGreaterThan(-0.02); }
  });
  it('nothing jumps: not when he picks his stroke late, not at contact, not on the way back', () => {
    for (const known of [0.12, 0.3]) for (const p of [R, H]) for (const k of ids) { const a = setup(k, known), none: BatAnim = { ...a, shot: null, go: 0 }; let last: ReturnType<typeof batterPose> | null = null; for (let t = -0.6; t < tc + 1.6; t += 1 / 240) { const s = batterPose(p, t, t < a.go ? none : a, null); if (last) { const v = (A: number[], B: number[]) => Math.hypot(...A.map((x, i) => x - B[i])) * 240, w = `${k} ${known} t=${(t - tc).toFixed(3)}`; expect(v([s.x, s.y, s.hip], [last.x, last.y, last.hip]), w + ' hips').toBeLessThan(SHOTS[k].foot === 'd' ? 16 : 8.5); expect(v(s.fl, last.fl), w + ' front foot').toBeLessThan(SHOTS[k].foot === 'd' ? 28 : 15); expect(v(s.fr, last.fr), w + ' back foot').toBeLessThan(SHOTS[k].foot === 'd' ? 28 : 15); expect(v(s.bat!.top, last.bat!.top), w + ' hands').toBeLessThan(24); expect(v(s.bat!.dir, last.bat!.dir), w + ' bat').toBeLessThan(75); } last = s; } }
  }, 60000);
});
