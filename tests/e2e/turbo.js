// In-page: drives the whole app frame by frame on a virtual clock, many times faster than real time, playing like a person.
(async opts => {
  const o = Object.assign({ jitter: 35, frames: 200000, loft: 0.2, defend: 0.45, metre: 0.018, stopAt: null }, opts), app = window.__cl; app.manual = true; let now = performance.now(); app.last = now; const D = 1000 / 60;
  let sd = o.seed ?? 5; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; }, g = () => { let a = 0; for (let i = 0; i < 6; i++) a += rnd(); return (a - 3) / 0.7071; };
  const R = { log: [], scenes: {}, frames: 0, stuck: null, err: [] }; let last = null, plan = null, wait = 0, up = []; const DIR = [[], ['up'], ['up', 'right'], ['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up']];
  const tap = (a, dt = 0) => { app.fire(a, true, now + dt); up.push([a, now + dt + 40]); };
  let mark = 0, sig = '';
  for (let f = 0; f < o.frames; f++) {
    now += D; R.frames++; if (f % 400 === 0) await new Promise(r => setTimeout(r));
    up = up.filter(([a, t]) => { if (t <= now) { app.fire(a, false, t); return false; } return true; }); wait -= D; const s = app.top, n = o.name ? o.name(s) : s.constructor.name;
    if (s.phase === undefined) { R.scenes[Object.keys(s).slice(0, 6).join()] = 1; if (o.stopAt && o.stopAt(s)) break; if (wait <= 0 && !app.next) { wait = 350; tap('A'); } plan = null; }
    else {
      if (s.lastReplay && s.lastReplay !== last && s.phase === 'beats') { last = s.lastReplay; const q = last.o; R.log.push({ bat: s.batting, bowl: s.bowling, shot: q.shot, timing: q.timing, contact: q.contact, r: q.runsBat, w: q.wicket && q.wicket.how, ex: q.extras.length, kmh: q.kmh, len: q.length }); plan = null; }
      if (s.batting && s.phase === 'live') { const S = s.sim;
        if (S.liveT < 0 && !plan) { const b = S.path.bounces[0], y = b ? b.y : 0, x = (b ? b.x : 0) * S.hand, sh = S.isShort(), good = !sh && y > (S.spin ? 3.6 : 5.6); let d = sh ? (x > 0.45 ? 7 : x > 0 ? 8 : 3) : x > 0.3 ? 8 : x > 0 ? 1 : 2; if (S.hand < 0 && d !== 1 && d !== 5) d = 10 - d; d = (s.viewId === 3 ? [0, 1, 8, 7, 6, 5, 4, 3, 2] : [0, 5, 4, 3, 2, 1, 8, 7, 6])[d]; /* from the stroke to the way it looks on the screen */ plan = { d, b: good && rnd() < o.defend ? 'C' : !good && rnd() < o.loft ? 'B' : 'A', j: g() * o.jitter, done: false }; DIR[d].forEach(a => app.fire(a, true, now)); }
        if (plan && !plan.done) { const t = S.t + s.acc / 240, left = (S.tPlay - 0.12 - t) / s.rate() * 1000 + plan.j; if (left < D) { plan.done = true; tap(plan.b, Math.max(-D, left)); const d = plan.d; up.push(...DIR[d].map(a => [a, now + 60])); } }
        if (S.liveT >= 0 && S.bat && S.bat.ball && S.safety > 0.4 && wait <= 0) { wait = 200; tap('run'); } }
      else if (s.bowling) { if (s.phase === 'pre' && s.preT > 0.4 && wait <= 0) { wait = 300; if (rnd() < 0.3) tap('B'); else tap('A'); } if (s.phase === 'run') { if (!plan) plan = { j: g() * o.metre }; if (s.meterTap === null && s.tr >= (s.sim.spin ? -0.13 : -0.1) + plan.j) tap('A'); } }
      if (!o.noSkip && s.phase === 'beats' && s.beatT > 0.3 && wait <= 0) { wait = 320; tap('A'); }
    }
    if (o.each) o.each(s, f);
    app.frame(now); if (app.errors.length) { R.err = app.errors; break; }
    const k = [n, s.phase, s.m && s.m.totalBalls, app.stack.length, s.tr && s.tr.toFixed(1), s.sim && s.sim.tick, s.beatT && s.beatT.toFixed(0)].join(); if (k !== sig) { sig = k; mark = f; } else if (f - mark > 3000) { R.stuck = k; break; }
    if (o.stopAt && o.stopAt(app.top)) break;
  }
  app.manual = false; app.last = performance.now(); return R;
})
