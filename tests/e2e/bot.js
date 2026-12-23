// Runs inside the page: plays the game through real key events, like a decent player with human timing error.
(opts => {
  const o = Object.assign({ jitter: 35, turbo: 0 }, opts), ev = (code, type) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })), tap = c => { ev(c, 'keydown'); setTimeout(() => ev(c, 'keyup'), 45); };
  const g = () => { let a = 0; for (let i = 0; i < 6; i++) a += Math.random(); return (a - 3) / 0.7071; }; const B = window.__bot = { balls: 0, log: [], on: true, shots: 0 }; let last = null, plan = null, lastBeat = 0;
  const dirs = { 0: [], 1: ['ArrowUp'], 2: ['ArrowUp', 'ArrowRight'], 3: ['ArrowRight'], 4: ['ArrowRight', 'ArrowDown'], 5: ['ArrowDown'], 6: ['ArrowDown', 'ArrowLeft'], 7: ['ArrowLeft'], 8: ['ArrowLeft', 'ArrowUp'] };
  const tick = () => {
    if (!B.on) return; requestAnimationFrame(tick); const s = window.__cl.top; if (!s) return; const n = s.constructor.name;
    if (s.phase === undefined) { if (s.ids && s.menu && s.t > 0.3 && performance.now() - lastBeat > 500) { lastBeat = performance.now(); tap('KeyZ'); } return; }
    if (s.phase === 'beats' && s.lastReplay && s.lastReplay !== last) { last = s.lastReplay; const q = last.o; B.balls++; B.log.push([q.shot, q.timing, q.contact, q.runsBat, q.wicket && q.wicket.how, Math.round(q.exit), q.region]); plan = null; }
    if (s.batting) {
      if (s.phase === 'live' && s.sim.liveT < 0 && !plan) { const S = s.sim, y = S.path.bounces[0] ? S.path.bounces[0].y : 0, x = (S.path.bounces[0] ? S.path.bounces[0].x : 0) * S.hand, short = S.isShort(); let d = short ? (x > 0.45 ? 7 : x > 0 ? 8 : 3) : x > 0.3 ? 8 : x > 0 ? 1 : 2; if (S.hand < 0 && d !== 1 && d !== 5) d = 10 - d; const good = !short && y > (S.spin ? 3.6 : 5.6); const loft = !good && Math.random() < (o.loft ?? 0.2); plan = { d, btn: good && Math.random() < 0.45 ? 'KeyC' : loft ? 'KeyX' : 'KeyZ', j: g() * o.jitter / 1000 * s.rate(), done: false }; dirs[d].forEach(c => ev(c, 'keydown')); }
      if (plan && !plan.done && s.phase === 'live') { const S = s.sim, t = S.t + s.acc / 240; if (t >= S.tPlay - 0.12 + plan.j) { plan.done = true; B.shots++; tap(plan.btn); const D = plan.d; setTimeout(() => dirs[D].forEach(c => ev(c, 'keyup')), 60); } }
      if (s.phase === 'live' && s.sim.liveT >= 0 && s.sim.bat && s.sim.bat.ball && s.sim.safety > 0.4 && performance.now() - lastBeat > 250) { lastBeat = performance.now(); tap('Space'); }
    } else if (s.bowling) {
      if (s.phase === 'pre' && s.preT > 0.5) { tap('KeyZ'); } if (s.phase === 'run' && s.meterTap === null) { const f = s.sim.spin ? -0.13 : -0.1; if (s.tr >= f + g() * 0.02 - 0.01) tap('KeyZ'); }
    }
    if (s.phase === 'beats' && o.skip && s.beatT > 0.3 && performance.now() - lastBeat > 300) { lastBeat = performance.now(); tap('KeyZ'); }
  }; tick();
})
