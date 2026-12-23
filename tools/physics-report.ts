// Prints the physics engine's numbers next to published measurements. Run: npm run physics
import { Rng } from '../src/core/rng';
import { bowlDelivery, crossY } from '../src/sim/bowling';
import { pitchAt, BALL_A, BALL_M, STUMP_H } from '../src/sim/env';
import type { Air, DeliveryPlan, Player, PitchType, BowlStyle, VariationId } from '../src/core/types';

const std: Air = { rho: 1.2, mu: 1.81e-5, swing: 1 };
export const mk = (bowl: BowlStyle, kmh: number, move = 65, acc = 75, height = 1.86): Player => ({
  id: 't', name: 'T', short: 'T', role: 'bowl', bat: 1, arm: bowl === 'slo' || bowl === 'slw' ? -1 : 1, bowl,
  r: { vPace: 50, vSpin: 50, power: 50, aggr: 50, skill: 75, kmh, move, acc, stam: 70, catch: 70, field: 70, throw: 70, speed: 70 },
  look: { skin: 0, hair: 0, beard: 0, build: 1, head: 'cap', height },
});
const run = (p: Player, v: VariationId, x: number, y: number, pt: PitchType, overs: number, n: number, ballOvers = 5, air = std) => {
  const out = []; const plan: DeliveryPlan = { variation: v, x, y, over: true, meter: 0 };
  for (let i = 0; i < n; i++) out.push(bowlDelivery({ bowler: p, plan, air, pitch: pitchAt(pt, overs), ball: { overs: ballOvers, white: false }, fatigue: 0, rng: new Rng(1234, i) }));
  return out;
};
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const row = (a: string, b: string, c: string) => console.log(a.padEnd(58), b.padEnd(26), c);
row('MEASURE', 'ENGINE', 'PUBLISHED');
row('-'.repeat(58), '-'.repeat(24), '-'.repeat(30));
{
  const k = (std.rho * BALL_A) / (4 * BALL_M) * 0.3 * 225;
  row('Swing over 15 m at Cs 0.3 (closed form)', k.toFixed(2) + ' m', '0.52 m (Grimshaw 2024)');
}
{
  const P = run(mk('fastmed', 130), 'stock', 0.1, 7, 'flat', 0, 400);
  row('Pace kept through the bounce, 36 m/s seamer', mean(P.map(p => p.bounces[0].vOut / p.bounces[0].vIn)).toFixed(3), '0.76-0.90, average ~0.86 (Howard)');
}
for (const pt of ['green', 'flat', 'dusty', 'cracked'] as PitchType[]) {
  const P = run(mk('fast', 140), 'stock', 0.1, 7.5, pt, 0, 400);
  const zs = P.map(p => crossY(p, 0)!.z);
  const m = mean(zs), sd = Math.sqrt(mean(zs.map(z => (z - m) ** 2)));
  row(`Height at stumps, 140 km/h pitching 7.5 m, ${pt}`, `${m.toFixed(2)} m (sd ${sd.toFixed(2)})`, pt === 'flat' ? 'just under 0.96-0.98 m (tallest bowlers, CricViz)' : '');
}
for (const pt of ['green', 'flat', 'dusty', 'cracked'] as PitchType[]) {
  const P = run(mk('fastmed', 135), 'stock', 0.1, 7, pt, 0, 2000);
  row(`Mean |seam deviation|, ${pt}`, mean(P.map(p => Math.abs(p.bounces[0].dev))).toFixed(2) + ' deg', '0.5-1.1 deg by Test (CricViz)');
}
for (const [s, k] of [['off', 85], ['leg', 80], ['slo', 87]] as [BowlStyle, number][]) for (const [pt, ov] of [['flat', 0], ['dusty', 0], ['dusty', 400]] as [PitchType, number][]) {
  const P = run(mk(s, k), s === 'off' ? 'offbreak' : 'legbreak', 0.1, 4.2, pt, ov, 1000);
  const t = P.map(p => Math.abs(p.bounces[0].turn));
  row(`Turn, ${s} spin ${k} km/h, ${pt}, over ${ov}`, `${mean(t).toFixed(1)} deg (max ${Math.max(...t).toFixed(1)})`, pt === 'flat' ? '3.6 deg avg in Australia' : 'usual 2.5-5, sharp >5 (ESPN)');
}
{
  const P = run(mk('off', 85), 'offbreak', 0.1, 4.2, 'flat', 0, 500);
  row('Off-spinner drift (sideways, in the air)', (mean(P.map(p => p.swing)) * 100).toFixed(0) + ' cm away', 'drifts away from the right-hander');
  const lands = (v: VariationId) => { const p = run(mk('off', 85, 65, 200), v, 0.1, 4.2, 'flat', 0, 200); return p; };
  void lands;
}
for (const [ov, lab, pub] of [[0.5, 'new ball', '44% / 41% / 15%'], [60, 'old ball', '53% / 43% / 4%']] as [number, string, string][]) {
  const cs: number[] = []; const vs: VariationId[] = ['stock', 'stock', 'out', 'out', 'in'];
  for (let j = 0; j < 10; j++) for (const v of vs) cs.push(...run(mk(j % 3 ? 'fastmed' : 'fast', 128 + j * 1.8, 35 + j * 5), v, 0.1, 7, 'flat', ov, 60, ov).map(p => Math.abs(p.cs)));
  const f = (a: number, b: number) => (100 * cs.filter(c => c >= a && c < b).length / cs.length).toFixed(0) + '%';
  row(`|Cs| below 0.1 / 0.1-0.3 / above 0.3, ${lab}`, `${f(0, 0.1)} / ${f(0.1, 0.3)} / ${f(0.3, 9)}`, pub);
}
{
  const P = run(mk('fast', 140), 'stock', 0, 7, 'flat', 0, 200);
  const c = P.map(p => crossY(p, 1.8)!);
  row('Release to bat, 140 km/h good length', mean(c.map(q => q.t)).toFixed(3) + ' s', '~0.45-0.5 s');
  row('Speed at the bat after pitching', mean(c.map(q => Math.sqrt(q.vx ** 2 + q.vy ** 2 + q.vz ** 2) * 3.6)).toFixed(0) + ' km/h', '');
}
{ // length that just clears the stumps
  let y = 4; for (; y < 9; y += 0.05) { const z = mean(run(mk('fast', 140, 65, 300), 'stock', 0, y, 'flat', 0, 12).map(p => crossY(p, 0)!.z)); if (z > STUMP_H + 0.036) break; }
  row('Shortest length still hitting the stumps, 140 km/h', y.toFixed(1) + ' m', '~6-7 m');
}
