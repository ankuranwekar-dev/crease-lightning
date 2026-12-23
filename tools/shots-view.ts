import { FB } from '../src/engine/fb'; import { savePng } from './png'; import { BallSim } from '../src/sim/ball'; import { autoStep, createMatch, setupBall, groundOf, pitchNow } from '../src/sim/match'; import { Rng } from '../src/core/rng'; import { inn } from '../src/sim/rules'; import { deliveryBg, deliveryCam, drawPlay, fieldBg, FieldCam, replayCam } from '../src/game/views'; import { teamById } from '../src/data/teams'; import { Camera } from '../src/engine/camera';
const fmt = (process.argv[2] ?? 'od') as 'od' | 'test', gid = process.argv[3] ?? 'jacaranda';
const M = createMatch({ format: fmt, overs: fmt === 'od' ? 20 : 90, days: 5, teams: ['ind', 'aus'], ground: gid, night: process.argv[4] === 'night', difficulty: 1, human: null, freeHit: true, seed: 12 }, 0, true); const r = new Rng(1);
while (!inn(M.m).bowler) autoStep(M, r);
const look = { ground: groundOf(M.m), pitchType: M.m.cfg.pitch ?? groundOf(M.m).pitch, pitch: pitchNow(M.m), night: M.m.cfg.night, overcast: groundOf(M.m).weather === 'overcast', test: fmt === 'test', circle: fmt === 'od', time: 0, excite: 0 };
const dress = { bat: teamById(M.m.cfg.teams[inn(M.m).bat]).kit, bowl: teamById(M.m.cfg.teams[1 - inn(M.m).bat]).kit, whites: fmt === 'test' };
for (let guard = 0; guard < 60; guard++) { const s = setupBall(M); const q = new BallSim(s); q.runToEnd(); if (q.bat?.ball && q.bat.speed > 22 && !q.outcome.wicket) break; autoStep(M, r); while (!inn(M.m).bowler) autoStep(M, r); }
const sim = new BallSim(setupBall(M)), fb = new FB(), cam = deliveryCam(), ts = [-0.9, -0.3, 0, 0.25, sim.tPlay - 0.02, sim.tPlay + 0.1];
const strip = new FB(384 * 3, 216 * 4); const put = (n: number) => { for (let y = 0; y < 216; y++) strip.d.set(fb.d.subarray(y * 384, y * 384 + 384), (Math.floor(n / 3) * 216 + y) * strip.w + (n % 3) * 384); };
let n = 0; const t0 = performance.now();
for (const t of ts) { while (sim.t < t) sim.step(); deliveryBg(fb, cam, look); drawPlay(fb, cam, sim, { t, dress, look }); put(n++); }
const fc = new FieldCam(); let last = sim.t;
for (const dt of [0.3, 0.9, 1.7]) { const T = ts[5] + dt; while (sim.t < T && !sim.done) { sim.step(); if (sim.tick % 4 === 0) fc.update(sim, 1 / 60); } last = sim.t; fieldBg(fb, fc.cam, look); drawPlay(fb, fc.cam, sim, { t: last, dress, look, small: true }); put(n++); }
for (const k of ['side', 'keeper', 'over'] as const) { const s2 = new BallSim(setupBall(M)); while (s2.t < s2.tPlay - 0.01) s2.step(); const c = replayCam(k, s2, s2.t, new Camera()); fieldBg(fb, c, look); drawPlay(fb, c, s2, { t: s2.t, dress, look }); put(n++); }
console.log('ms per frame', ((performance.now() - t0) / n).toFixed(1), sim.outcome.shot, sim.outcome.region); savePng(strip, `.shots/view-${fmt}-${gid}.png`);
