import { clamp, lerp, smooth } from '../core/dmath';
import type { Rng } from '../core/rng';
import type { DeliveryPlan, Hand, Player, VariationId } from '../core/types';
import { isSpin, releasePoint, repertoire, turnDir } from './bowling';
import type { Preset } from './field';

export interface BowlCtxAI { bowler: Player; striker: Player; format: 'od' | 'test'; stage: number; ballInOver: number; recent: string[]; difficulty: number; rng: Rng; bouncers: number; attack: number; ballOvers: number; faced: number; freeHit: boolean }

/** Where to pitch the ball so that, on its natural angle, it would arrive at xs on the stump line. */
export const aimFor = (xs: number, y: number, relX: number) => xs + (relX - xs) * (y / 18.6);

export function planDelivery(c: BowlCtxAI): DeliveryPlan {
  const { bowler: b, striker: s, rng } = c, h = s.bat as Hand, rep = repertoire(b), spin = isSpin(b.bowl);
  const cunning = [0.35, 0.75, 1][c.difficulty] * (b.r.skill / 100);
  const w = new Map<VariationId, number>();
  let y: number, xs: number, over = true;
  if (spin) {
    const d = turnDir(b.bowl!) * h; // +1 turns away from this batter
    rep.forEach((v, i) => w.set(v, i === 0 ? 5.5 : v === 'flight' ? 1.5 : v === 'quick' ? 1.3 : 0.9 * (0.5 + cunning)));
    const v = rep[rng.weighted(rep.map(r => w.get(r)!))];
    y = 4.35 + rng.gauss(0, 0.25) + (v === 'quick' ? 0.4 : v === 'flight' ? -0.35 : 0) + (c.stage > 0.8 && c.format === 'od' ? -0.7 : 0);
    if (d < 0 && b.arm !== h && rng.chance(0.3)) over = false;
    if (d < 0 && b.arm === h && c.format === 'test' && c.stage > 0.6 && rng.chance(0.35)) over = false;
    const rel = releasePoint(b, over).x * h;
    const straight = v === 'arm' || v === 'top' || v === 'slider', other = v === 'googly' || v === 'wrongun';
    const dir = straight ? 0 : other ? -d : d;
    xs = 0.12 - dir * 0.17; // where it would go with no turn
    return { variation: v, x: aimFor(xs, y, rel) * h, y, over, meter: aiMeter(b, rng) };
  }
  const death = c.format === 'od' && c.stage > 0.8, fresh = c.ballOvers < 14, rev = c.ballOvers > 38 && b.r.kmh > 133 && c.format === 'test';
  const swing = (fresh ? 1.5 : rev ? 1.3 : 0.45) * (0.5 + b.r.move / 100);
  const away: VariationId = h === 1 ? 'out' : 'in', inn: VariationId = h === 1 ? 'in' : 'out';
  const last2 = c.recent.slice(-2).join();
  rep.forEach(v => w.set(v, v === 'stock' ? 3 : v === away ? 2.2 * swing : v === inn ? 0.8 * swing * (last2.includes('0,0') ? 1 + 1.6 * cunning : 1) : v === 'slower' ? (death ? 1.8 : c.format === 'od' ? 0.55 : 0.08) : v === 'effort' ? 0.45 : death || !fresh ? 0.7 : 0.3));
  const v = rep[rng.weighted(rep.map(r => w.get(r)!))];
  const rel = releasePoint(b, over).x * h;
  const r = rng.next();
  const bouncerOk = c.bouncers < 2 && b.r.kmh > 126 && v !== 'slower';
  if (death && r < 0.42) { y = 1.7 + rng.gauss(0, 0.2); xs = rng.chance(0.7) ? 0.08 : 0.42; }                   // yorker
  else if (bouncerOk && r > (c.format === 'test' ? 0.945 - 0.03 * cunning : 0.93)) { y = 11.0 + rng.gauss(0, 0.4); xs = 0.0; } // bouncer
  else {
    y = (c.format === 'test' ? 7.0 : 7.35) + rng.gauss(0, 0.45) + (v === away || v === inn ? -0.75 : 0) + (last2.includes('0,0') && rng.chance(0.25 * cunning) ? -1.6 : 0) + (b.r.kmh - 132) * 0.02;
    xs = (v === inn ? 0.42 : v === away ? 0.12 : 0.2) + rng.gauss(0, 0.05);
    if (c.format === 'od' && c.faced > 30) xs += rng.pick([-0.1, 0, 0.18]);
  }
  if (h !== b.arm && rng.chance(0.15)) over = false;
  const relx = over ? rel : releasePoint(b, false).x * h;
  return { variation: v, x: aimFor(xs, y, relx) * h, y, over, meter: aiMeter(b, rng) };
}
export const aiMeter = (b: Player, rng: Rng) => clamp(rng.gauss(0, lerp(0.34, 0.16, b.r.acc / 100)), -0.84, 0.84);

export function choosePreset(format: 'od' | 'test', stage: number, wkts: number, attack: number, runRate: number): Preset {
  if (format === 'od') return stage > 0.78 ? 'defend' : (attack > 0.6 || stage < 0.14) && wkts < 7 ? 'attack' : 'balanced';
  return attack > 0.44 ? 'attack' : runRate > 4.6 && attack < 0.3 ? 'defend' : 'balanced';
}
export const deepAllowed = (format: 'od' | 'test', stage: number) => (format === 'test' ? 5 : stage < 0.2 ? 2 : stage < 0.8 ? 4 : 5);
export { smooth };
