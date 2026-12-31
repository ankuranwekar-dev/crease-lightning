import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { GROUNDS } from '../src/data/grounds';
import { BallSetup, BallSim } from '../src/sim/ball';
import { CY } from '../src/sim/field';
import { autoStep, chooseBowler, createMatch, setupBall, startOver } from '../src/sim/match';
import { inn } from '../src/sim/rules';
import * as F from '../src/game/film';
import { Replay, sectorOf } from '../src/game/match-scene';
import type { MatchConfig } from '../src/core/types';

type P3 = [number, number, number];
const seen = (s: F.Shot, p: P3) => { const u = F.inPicture(s, p); return !!u && Math.abs(u[0]) < 1 && Math.abs(u[1]) < 1; };
/** real balls from CPU matches on every ground */
const balls: { s: BallSetup; n: number }[] = [];
for (let m = 0; m < GROUNDS.length; m++) { const L = createMatch({ format: 'od', overs: 20, days: 1, teams: ['ind', 'aus'], ground: GROUNDS[m].id, night: false, difficulty: 1, human: null, freeHit: true, seed: 300 + m } as MatchConfig, 0, true), r = new Rng(m, 7); for (let i = 0; i < 40; i++) { const I = inn(L.m); if (L.m.result || I.done) break; if (!I.bowler) startOver(L, chooseBowler(L, r)); balls.push({ s: setupBall(L), n: i * 5 + m }); autoStep(L, r); } }

describe('film cameras', () => {
  it('live: the ball stays in the picture, no camera enters a man or leaves the ground, and cuts are not hurried', () => {
    const used = new Set<string>(), all = { n: 0, off: 0 }; let shortest = 99, closest = 99;
    for (const { s, n } of balls) {
      const sim = new BallSim(s), fly = new F.Flight(); let d: F.Director | null = null, last = '', held = 0;
      while (!sim.done) {
        for (let k = 0; k < 4 && !sim.done; k++) sim.step(); const at = fly.step(sim, 1 / 60), b: P3 = at ?? [sim.ball.x, sim.ball.y, sim.ball.z];
        if (!d && sim.liveT >= 0 && sim.t - sim.liveT > 0.2 && sim.phase !== 'dead' && Math.hypot(b[0], b[1] - 1.5) > 7) d = new F.Director(true, n, n % 2 === 0); if (!d) continue;
        d.update(sim, 1 / 60, at); const c = d.shot, g = s.ground; used.add(d.kind); if (d.kind !== last) { if (last && last !== 'high') shortest = Math.min(shortest, held); last = d.kind; held = 0; } held += 1 / 60;
        if (sim.phase !== 'dead' && sim.holder < 0) { all.n++; if (!seen(c, b)) all.off++; }
        expect(c.z).toBeGreaterThan(0.3); expect(Math.hypot(c.x / (g.rx + 4.8), (c.y - CY) / (g.ry + 4.8))).toBeLessThan(1);
        if (d.kind !== 'high') for (const [x, y] of F.people(sim)) if (c.z < 2.1) closest = Math.min(closest, Math.hypot(x - c.x, y - c.y));
      }
      const plain = new BallSim(s); plain.runToEnd(); expect(sim.hash()).toBe(plain.hash());
    }
    expect([...used].sort()).toEqual(['catch', 'chase', 'drone', 'high', 'land', 'rail', 'rope', 'sky', 'under']); expect(all.off / all.n).toBeLessThan(0.01); expect(shortest).toBeGreaterThan(0.3); expect(closest).toBeGreaterThan(0.6);
  }, 120000);
  it('replays: at least two angles, the key moment is in the picture, and none is too long', () => {
    let n = 0; const used = new Set<string>();
    for (const { s, n: k } of balls) {
      const sim = new BallSim(s); sim.runToEnd(); const o = sim.outcome; if (!o.wicket && !o.boundary && !o.dropped && k % 11) continue; n++;
      const cut = F.replayCut(sim, o, new Rng(k, 3)), r = new Replay(s, sim.inputs, cut, true); let T = 0, bad = 0, key = 0; expect(cut.length).toBeGreaterThan(1); cut.forEach(q => used.add(q.cam));
      while (!r.over && T < 20) { r.step(1 / 60); T += 1 / 60; if (Math.abs(r.t - cut[r.i].slow) < 0.03 && r.sim.holder < 0 && r.sim.phase !== 'dead' && r.at && !/keeper/.test(cut[r.i].cam)) { key++; if (!seen(r.shot(), r.at)) bad++; } }
      expect(T).toBeGreaterThan(2.5); expect(T).toBeLessThan(8.2); expect(bad).toBeLessThanOrEqual(key * 0.1);
    }
    expect(n).toBeGreaterThan(60); expect(used.size).toBeGreaterThan(11);
  }, 120000);
  it('replays: no camera shakes. Inside one angle the picture never turns one way and straight back', () => {
    let worst = 0, shakes = 0;
    for (const { s, n: k } of balls) {
      const sim = new BallSim(s); sim.runToEnd(); const o = sim.outcome; if (!o.wicket && !o.boundary && !o.dropped && k % 11) continue;
      const r = new Replay(s, sim.inputs, F.replayCut(sim, o, new Rng(k, 3)), true); let take = -1, T = 0; const seenDirs: [number, number][] = [];
      while (!r.over && T < 20) {
        r.step(1 / 60); T += 1 / 60; const c = r.shot(); if (r.i !== take) { take = r.i; seenDirs.length = 0; }
        seenDirs.push([(Math.atan2(c.tx - c.x, c.ty - c.y) * 180) / Math.PI, (Math.atan2(c.tz - c.z, Math.hypot(c.tx - c.x, c.ty - c.y)) * 180) / Math.PI]); if (seenDirs.length > 3) seenDirs.shift();
        if (seenDirs.length === 3) for (const j of [0, 1] as const) { const wrap = (d: number) => ((d + 540) % 360) - 180, a = wrap(seenDirs[1][j] - seenDirs[0][j]), b = wrap(seenDirs[2][j] - seenDirs[1][j]); if (a * b < 0) { const jerk = Math.min(Math.abs(a), Math.abs(b)) / c.fov; worst = Math.max(worst, jerk); if (jerk > 0.02) shakes++; } }
      }
    }
    expect(shakes, `worst ${worst.toFixed(3)} of the picture`).toBe(0);
  }, 120000);
  it('holding the ball turns the camera only as far as it must, so it never snaps', () => {
    const s: F.Shot = { x: 0, y: 0, z: 0, tx: 0, ty: 10, tz: 0, fov: 30 }; const lim = 30 * 0.36; let last = 0;
    for (let deg = 0; deg <= 60; deg += 0.25) { const a = (deg * Math.PI) / 180, p: P3 = [Math.sin(a) * 10, Math.cos(a) * 10, 0], c = F.keep(s, p), yaw = (Math.atan2(c.tx, c.ty) * 180) / Math.PI; expect(yaw).toBeCloseTo(Math.max(0, deg - lim), 5); expect(yaw - last).toBeLessThan(0.26); last = yaw; }
  });
  it('playing views show the batter, the landing area and the bowler, clear of the men in the way', () => {
    for (const v of [0, 1, 2, 3] as F.ViewId[]) for (const h of [1, -1]) { const s = F.playShot(v, h); for (const p of [[0, 0, 0.7], [-0.3 * h, 1.2, 1.7], [0.3, 7, 0], [-0.3, 3, 0], [0, 19, 2.1]] as P3[]) expect(seen(s, p), `${F.VIEWS[v]} ${p}`).toBe(true); }
    for (const { s } of balls.slice(0, 200)) { const sim = new BallSim(s), c = F.playShot(3, sim.hand), b = sim.path.bounces[0]; if (b && b.y > 1.5 && Math.abs(b.x) < 1) expect(F.blocked(c, [b.x, b.y, 0.05], F.people(sim).filter(q => q[2] === 0 && q[1] < -3), [])).toBe(false); }
  });
  it('in every playing view the ball goes on the screen where the pad is pressed', () => {
    const AZ = [0, 0, -48, -88, -135, 180, 138, 90, 46], SX = [0, 0, 1, 1, 1, 0, -1, -1, -1], SY = [0, 1, 1, 0, -1, -1, -1, 0, 1];
    for (const v of [0, 1, 2, 3] as F.ViewId[]) for (const h of [1, -1]) for (let d = 1; d <= 8; d++) { const s = F.playShot(v, h), a = (AZ[sectorOf(d, h, v === 3)] * Math.PI) / 180, m = F.inPicture(s, [0, 1.5, 0])!, u = F.inPicture(s, [Math.sin(a) * h * 3, 1.5 + Math.cos(a) * 3, 0])!, w = `${F.VIEWS[v]} hand ${h} press ${d}`, x = u[0] - m[0], y = u[1] - m[1];
      if (SX[d]) expect(Math.sign(x), w).toBe(SX[d]); else expect(Math.abs(x), w).toBeLessThan(0.12); if (SY[d]) expect(Math.sign(y), w).toBe(SY[d]); }
  });
  it('the way in has settled before the ball is bowled', () => { for (const v of [0, 1, 2, 3] as F.ViewId[]) for (const k of [0, 1, 2]) { const b = F.playShot(v, 1); expect(F.openShot(k, b, v, 1)).toEqual(b); const near = F.openShot(k, b, v, 0.97); expect(Math.hypot(near.x - b.x, near.y - b.y, near.z - b.z)).toBeLessThan(0.05); } });
});
