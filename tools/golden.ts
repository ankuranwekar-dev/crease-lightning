// Fingerprints of 60 full balls. Every engine (Node, Chromium, Firefox, WebKit) must produce exactly these.
import { Rng } from '../src/core/rng'; import { BallSim } from '../src/sim/ball'; import { autoStep, createMatch, setupBall } from '../src/sim/match'; import { inn } from '../src/sim/rules';
export function goldenHashes(): string[] {
  const out: string[] = []; for (const [seed, g, a, b] of [[5, 'magalies', 'pak', 'rsa'], [6, 'kandula', 'sri', 'eng'], [7, 'tasman', 'nzl', 'win']] as [number, string, string, string][]) { const L = createMatch({ format: 'od', overs: 20, days: 1, teams: [a, b], ground: g, night: false, difficulty: 1, human: null, freeHit: true, seed }), r = new Rng(seed); for (let n = 0; n < 20;) { const i = inn(L.m); if (!i.bowler || i.done) { autoStep(L, r); continue; } const s = new BallSim(setupBall(L)); s.runToEnd(); out.push(s.hash()); autoStep(L, r); n++; } } return out;
}
