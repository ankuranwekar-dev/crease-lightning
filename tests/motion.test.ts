import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FigureData, MotionData, Rig, Skeleton3 } from '../src/three/skeleton';

// The movements animated in Blender (tools/blender/motion.py), as the game plays them.
const read = (f: string) => JSON.parse(readFileSync(new URL('../public/3d/' + f, import.meta.url), 'utf8'));
const raw = Buffer.from(read('figure.json') as string, 'base64');
const figure = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).extras as FigureData;
const skel = new Skeleton3(figure); skel.motion = read('motion.json') as MotionData;
const rig = new Rig(skel);
const pose = (name: string, at: number, x = 0, y = 0) => ({ x, y, hip: 0.9, face: 0, fl: [0, 0, 0] as [number, number, number], fr: [0, 0, 0] as [number, number, number], clip: { name, at } });

describe('Blender motion', () => {
  it('has every clip the game asks for', () => {
    const asked = [...readFileSync(new URL('../src/three/moment.ts', import.meta.url), 'utf8').matchAll(/'(run|walk|ready|low|stand|standBack|cheer|appeal)'/g)].map(m => m[1]);
    for (const n of new Set(asked)) expect(Object.keys(skel.motion!.clips)).toContain(n);
  });
  for (const [name, stance] of [['run', 0.34], ['walk', 0.62]] as const) {
    it(`${name}: the planted foot stays where it was put down`, () => {
      const C = skel.motion!.clips[name], height = 1.8;
      for (const side of ['foot_l', 'foot_r']) {
        const from = side === 'foot_l' ? 0.02 : 0.52, at: number[] = [];
        for (let u = from; u < from + stance - 0.06; u += 0.02) {
          const metres = u * C.stride; rig.solve(pose(name, metres, 0, metres), height); // he has run exactly as far as the clip says
          at.push(rig.pos[skel.id[side]].y);
        }
        expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.05);
      }
    });
  }
  it('every clip joins up with itself and keeps the feet out of the ground', () => {
    for (const [name, C] of Object.entries(skel.motion!.clips)) {
      const len = C.stride || C.secs, where = () => skel.motion!.bones.map(b => rig.pos[skel.id[b]].clone());
      rig.solve(pose(name, len * 0.999), 1.8); const end = where(); rig.solve(pose(name, len * 1.001), 1.8); const start = where();
      start.forEach((p, i) => expect(p.distanceTo(end[i]), name).toBeLessThan(0.03));
      for (let i = 0; i < 40; i++) { rig.solve(pose(name, (len * i) / 40), 1.8); for (const f of ['foot_l', 'foot_r']) expect(rig.pos[skel.id[f]].z, name).toBeGreaterThan(0.04); }
    }
  });
});
