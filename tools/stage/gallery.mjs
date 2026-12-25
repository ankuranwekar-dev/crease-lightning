// The fixed picture set for comparing one build with the next: same seeds, same cameras, same moments.
// node tools/stage/play.mjs tools/stage/gallery.mjs outdir [w h]     ONLY=day,night limits it
export default async ({ ev, shot, step }) => {
  const only = process.env.ONLY?.split(','), S = async (n, f, a) => { if (only && !only.includes(n)) return; await ev(f, a); await ev(() => step(1 / 60)); await shot(n); };
  await ev(() => { D.settings.seen = true;
    window.mk = c => { const L = D.createMatch({ format: 'od', overs: 20, days: 1, teams: ['ind', 'aus'], ground: 'saraswati', night: false, difficulty: 1, human: 0, freeHit: true, seed: 5, ...c }, 0, true); const M = new D.MatchScene(L, { mode: 'quick', onEnd: () => {}, onQuit: () => {} }); M.opened = 0; M.cutN = 0; __cl.set(M, false); step(0.9, 60, false); return __cl.top; };
    window.live = (s, t) => { for (let z = 0; z < 1500 && s.phase !== 'live'; z++) step(1 / 60, 60, false); while (s.sim.t < t) step(1 / 60, 60, false); };
    window.cutaway = (s, kind, signal, t) => { s.phase = 'beats'; s.beatT = 0; s.beats = [{ d: 99, cut: { kind, signal, p: kind === 'cheer' || kind === 'bowler' ? s.setup.bowler : s.setup.striker, q: kind === 'walkoff' ? s.setup.bowler : s.setup.keeper }, draw() {} }]; step(t, 60, false); };
    window.hit = (s, dir, b, want) => { for (let k = 0; k < 40; k++) { for (let z = 0; z < 2500 && s.phase !== 'live'; z++) step(1 / 60, 60, false); let pressed = false; for (let z = 0; z < 2500 && s.phase === 'live'; z++) { step(1 / 60, 60, false); if (!pressed && s.sim.t > (s.sim.path.bounces[0]?.t ?? 0.4) - 0.02) { pressed = true; for (const d of dir) __cl.held.add(d); key(b, 0); __cl.held.clear(); } if (want === 'field' && s.fc && s.fieldT > 0.9) return; } if (want !== 'field' && s.lastReplay && (want === 'any' || s.lastReplay.o.boundary)) return; } }; });
  await S('title', () => { __cl.set(new D.menus.TitleScene(), false); step(2.6, 60, false); });
  await S('team', () => { __cl.set(new D.menus.TitleScene(), false); step(0.2, 60, false); const m = D.menus; if (m.galleryTeam) m.galleryTeam(__cl); else { key('A'); step(0.8, 60, false); key('A'); step(1.2, 60, false); } });
  const line = (look, row, feel) => ev(([look, row, feel]) => { const v = __cl.v3, L = D.scenery.lookAt('jacaranda', look === 'night', look === 'test'), A = []; for (let i = 0; i < 6; i++) { const T = D.teams[(row * 6 + i) % 12], p = T.players[(i * 2 + row) % 11], q = D.poses.standPose((i - 2.5) * -0.56, 6, 0, p.look.height, i); q.feel = feel; q.look = [(i - 2.5) * -0.2, 12, 1.6]; A.push({ id: i, key: 's', pose: q, p, side: 'bat', outfit: i === 5 ? 'cap' : i === 4 ? 'batter' : 'bare', kit: T.kit }); } __cl.manual = true; const P0 = __cl.top.picture; __cl.top.picture = (V, dt) => { A.forEach((a, i) => { V.cut(A, { bat: a.kit, bowl: a.kit, whites: look === 'test' }, L, { x: 0, y: 11.2, z: 1.62, tx: 0, ty: 6, tz: 1.52, fov: 11.5 }, 1); }); D.scenery.paintAt(V, [0, 6, 5]); }; step(0.6, 60, false); void P0; }, [look, row, feel]);
  for (const [n, ...a] of [['faces0', 'day', 0, [0, 0]], ['faces1', 'night', 1, [0.9, 0]], ['faces2', 'test', 2, [0, 0.9]]]) if (!only || only.includes(n)) { await ev(() => { __cl.set(new D.menus.HelpScene(), false); __cl.top.draw = () => {}; }); await line(...a); await ev(() => step(1 / 60)); await shot(n); }
  await S('day', () => live(mk({ ground: 'margalla', teams: ['ind', 'eng'], seed: 15 }), 0.12));
  await S('night', () => live(mk({ night: true }), 0.12));
  await S('overcast', () => live(mk({ ground: 'wetherby', teams: ['eng', 'nzl'], seed: 9 }), 0.12));
  await S('bowling', () => { mk({ human: 1, ground: 'tasman', teams: ['sri', 'nzl'] }); });
  await S('field', () => hit(mk({ ground: 'coralbay', teams: ['win', 'rsa'] }), ['right'], 'A', 'field'));
  await S('fieldnight', () => hit(mk({ night: true, seed: 8 }), ['left'], 'A', 'field'));
  await S('replay', () => { const s = mk({ ground: 'jacaranda', seed: 77 }); hit(s, ['up'], 'B', 'any'); s.beats.length = 0; s.showReplay(); for (let z = 0; z < 400; z++) { step(1 / 60, 60, false); const r = s.beats[0]; if (!r) break; if (z > 70) break; } });
  await S('bounce', () => { const s = mk({ ground: 'saraswati', seed: 21 }); live(s, 0.05); s.lastReplay = null; const v = __cl.v3, S = s.sim, b = S.path.bounces[0]; __cl.top.picture = (V, dt) => { const W = V; for (let k = 0; k < 14; k++) { while (S.t < b.t + 0.16 && k * 0.012 + b.t > S.t) S.step(); W.draw(S, s.dress, { t: S.t }, s.look, { x: 2.6, y: b.y + 1.4, z: 0.5, tx: b.x, ty: b.y, tz: 0.16, fov: 24 }); } W.render(1 / 60, b.x, b.y, 4); }; step(1 / 60, 60, false); });
  await S('stump', () => { const s = mk({ ground: 'jacaranda', seed: 77 }); s.sim.fielders; __cl.top.picture = V => { V.draw(s.sim, s.dress, { t: -0.4 }, s.look, { x: 1.4, y: 6.5, z: 0.75, tx: 0, ty: 0, tz: 0.7, fov: 24 }); V.render(1 / 60, 0, 1, 5); }; });
  await S('cheer', () => cutaway(mk({ ground: 'jacaranda', seed: 77 }), 'cheer', '', 0.9));
  await S('raise', () => cutaway(mk({ night: true, seed: 77 }), 'raise', '', 1.2));
  await S('walkoff', () => cutaway(mk({ ground: 'jacaranda', seed: 77 }), 'walkoff', '', 1.2));
  await S('bowler', () => cutaway(mk({ night: true, seed: 77 }), 'bowler', '', 1));
  await S('umpire', () => cutaway(mk({ ground: 'jacaranda', seed: 77 }), 'umpire', 'out', 0.8));
  await S('bank', () => { const s = mk({ ground: 'jacaranda', seed: 77 }); __cl.v3.world.excite = 0.6; __cl.top.picture = V => { V.draw(s.sim, s.dress, { t: -0.4 }, s.look, { x: 10, y: 30, z: 12, tx: 55, ty: 62, tz: 5, fov: 26 }); V.render(1 / 60, 0, 1, 5); }; });
  await S('harbour', () => live(mk({ ground: 'tasman', teams: ['nzl', 'eng'], seed: 9 }), 0.12));
  await S('harbourfield', () => { const s = mk({ ground: 'tasman', teams: ['nzl', 'eng'], seed: 9 }); __cl.top.picture = V => { V.draw(s.sim, s.dress, { t: -0.4 }, s.look, { x: -30, y: 40, z: 16, tx: 30, ty: 0, tz: 4, fov: 34 }); V.render(1 / 60, 0, 1, 5); }; });
  for (const [n, ground, x, y, z, tx, ty, tz, fov] of [['coral', 'coralbay', 0, 44, 4.7, 0, 4, 1, 11.4], ['coralquay', 'coralbay', -30, -66, 3.4, 14, -92, -0.6, 42], ['harbourquay', 'tasman', 38, -64, 4.2, -30, -110, 0.5, 40], ['river', 'padma', -24, -40, 9, 20, -120, 0, 44]]) await S(n, ([ground, x, y, z, tx, ty, tz, fov]) => { const s = mk({ ground, teams: ['win', 'eng'], seed: 9 }); __cl.top.picture = V => { V.draw(s.sim, s.dress, { t: -0.4 }, s.look, { x, y, z, tx, ty, tz, fov }); V.render(1 / 60, 0, 1, 14); }; }, [ground, x, y, z, tx, ty, tz, fov]);
  await S('setup', () => { __cl.set(new D.menus.SetupScene('od', 'win', 'eng'), false); __cl.top.g = 10; step(1, 60, false); });
  await S('cup', () => { __cl.set(new D.menus.CupSetup('ind'), false); step(1, 60, false); });
  await S('nightwide', () => { const s = mk({ ground: 'jacaranda', night: true, seed: 9 }); __cl.top.picture = V => { V.draw(s.sim, s.dress, { t: -0.4 }, s.look, { x: -26, y: 46, z: 7, tx: 14, ty: -20, tz: 13, fov: 48 }); V.render(1 / 60, 0, 1, 17); }; });
  await S('trophy', () => { __cl.set(new D.menus.TrophyScene({ user: 'ind', champion: 'ind', stats: {}, fx: [], round: 7 }), false); step(3, 60, false); });
};
