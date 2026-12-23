import { clamp, DEG, datan2, dhypot, lerp, sigmoid, smooth, wrapPi } from '../core/dmath';
import type { Rng } from '../core/rng';
import { batSkill, judge, Judged } from './batting';
import type { BallSim } from './ball';
import { pickShot, Shot, SHOTS } from './shots';

export interface AiShot { shot: Shot | null; delta: number; scale: number }

/** Where a ball of this length sits on the batter's scale from "smother it" (0) to "help yourself" (1). */
export function ease(y: number, spin: boolean, x: number): number {
  const T: [number, number][] = spin
    ? [[-1, 0.75], [0.8, 0.55], [2.4, 0.86], [3.2, 0.62], [4.2, 0.34], [5.2, 0.38], [6.2, 0.66], [7.5, 0.9], [12, 0.92]]
    : [[-1, 0.8], [0.6, 0.35], [2.0, 0.6], [3.6, 0.9], [4.8, 0.74], [5.8, 0.42], [6.8, 0.24], [7.8, 0.27], [8.8, 0.45], [10, 0.58], [12, 0.5], [15, 0.35]];
  let e = T[T.length - 1][1];
  for (let i = 1; i < T.length; i++) if (y < T[i][0]) { const a = T[i - 1], b = T[i]; e = lerp(a[1], b[1], clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); break; }
  if (x < -0.12) e += 0.2; else if (x > 0.5) e += 0.16;
  return clamp(e, 0, 1);
}

const AZ = [0, 0, -48, -88, -135, 178, 138, 90, 46];
/** How open is the field in this direction? 0 = straight to a man, 1 = clear. */
function gap(sim: BallSim, sector: number, loft: boolean): number {
  const a = AZ[sector] * DEG; let best = 60;
  for (const f of sim.fielders) {
    const x = f.x * sim.hand, y = f.y - 1.5, r = dhypot(x, y);
    if (r < 9) continue;
    const d = Math.abs(wrapPi(datan2(x, y) - a)) / DEG;
    const w = loft ? (r > 45 ? d : d + 14) : r < 40 ? d : d + 16;
    if (w < best) best = w;
  }
  if (sector === 6 && !loft && sim.fielders.some(f => f.pos === 'slip1')) best *= sim.spin ? 0.08 : 0.5;
  return clamp(best / 34, 0.1, 1);
}

export function aiBat(sim: BallSim, rng: Rng): AiShot {
  const s = sim.s, P = sim.path, spin = sim.spin, st = s.striker;
  const J = (y: number) => judge(P, y, sim.hand, sim.stockDir, s.pitch, spin, sim.read);
  const j = J(1.95) as Judged | null;
  if (!j) return { shot: null, delta: 0, scale: 1 };
  const short = sim.isShort(), at = short ? J(1.0)! : j;
  const sk = batSkill(st, spin), a = clamp(s.aggression + (st.r.aggr - 50) / 260 + 0.1 * smooth(10, 60, s.faced), 0, 1);
  const line = at.x + rng.gauss(0, 0.03), ez = ease(j.pitchY, spin, line);
  const onStumps = Math.abs(at.xStumps) < 0.26 && at.zStumps < 0.84;
  const wideLeg = line < -0.55, wideOff = line > 1.05;
  if (wideLeg || wideOff) { if (rng.chance(0.75)) return { shot: null, delta: 0, scale: 1 }; }
  if (at.z > 1.55 && a < 0.75 && rng.chance(0.8 - 0.5 * a)) return { shot: null, delta: 0, scale: 1 }; // duck

  const sdT = lerp(0.0205, 0.0088, sk) * sim.settled * (spin ? 0.95 : lerp(0.86, 1.12, smooth(115, 148, P.kmh)));
  let delta = rng.gauss(0, sdT);
  if (!sim.read && s.plan.variation === 'slower') delta += rng.range(0.012, 0.034);     // through the shot too soon
  if (!sim.read && s.plan.variation === 'flight') delta += rng.range(0.004, 0.02);
  if (!sim.read && (s.plan.variation === 'quick' || s.plan.variation === 'effort')) delta -= rng.range(0.002, 0.012);

  const pAttack = sigmoid((a - 0.47) * 5.2 + (ez - 0.54) * 6.4 + (spin ? 0.3 : 0));
  if (!rng.chance(pAttack)) {
    // leave, defend, or work it around
    const pLeave = !onStumps && line > 0.24 ? (1 - a) * (spin ? 0.35 : 0.9) * smooth(0.22, 0.42, line) : !onStumps && at.zStumps > 0.9 && line > 0.05 ? (1 - a) * 0.4 : 0;
    if (rng.chance(pLeave)) return { shot: null, delta: 0, scale: 1 };
    const pNudge = clamp((spin ? 0.24 : 0.12) + 1.35 * a + (line < -0.05 ? 0.2 : 0), 0, 0.95);
    if (rng.chance(pNudge)) {
      const opts = line > 0.38 ? [6, 7, 8] : line > 0.12 ? [8, 1, 6] : line > -0.08 ? [2, 1, 8] : [4, 3, 2];
      const sec = opts[rng.weighted(opts.map(o => 0.03 + gap(sim, o, false) ** 2))];
      const shot = pickShot(sec, 'ground', short, false, line, at.z);
      return { shot, delta, scale: shot.V > 12 ? rng.range(0.42, 0.78) : 1 };
    }
    return { shot: pickShot(0, 'defend', short, spin, line, at.z), delta: delta * 1.1, scale: 1 };
  }
  const pow = st.r.power / 100;
  const pLoft = clamp((a - 0.42) * 1.15 + (pow - 0.5) * 0.25 + (ez - 0.6) * 0.6 - (sim.settled > 1.15 ? 0.05 : 0), 0.02, 0.8);
  const loft = rng.chance(pLoft);
  let opts: number[];
  if (short) opts = line > 0.42 ? [7, 7, 8, 6] : line > 0.12 ? (at.z > 0.75 ? [3, 7, 8, 1] : [1, 8, 2]) : [3, 3, 4, 2];
  else if (spin && !loft && rng.chance(0.2) && line < 0.28) opts = [4];
  else opts = line > 0.55 ? [7, 8, 7] : line > 0.2 ? [8, 8, 1, 7] : line > 0.08 ? [1, 8, 2] : line > -0.1 ? [1, 2, 1] : [3, 2, 4];
  if (loft) opts = opts.map(o => (o === 6 || o === 4 ? (short ? o : 3) : o));
  if (loft && short && line > 0.42) opts = [7, 8, 7];
  const sec = opts[rng.weighted(opts.map(o => 0.12 + gap(sim, o, loft) ** 2))];
  let shot = pickShot(sec, loft ? 'loft' : 'ground', short, spin, line, at.z);
  if (shot.foot === 'd' && (j.pitchY > 4.7 || line > 0.55 || line < -0.2 || rng.chance(0.55))) shot = sec === 8 ? SHOTS.loftC : SHOTS.loftS; // only skip down to one that is there for it
  return { shot, delta: delta * (loft ? 1.12 : 1), scale: 1 };
}
