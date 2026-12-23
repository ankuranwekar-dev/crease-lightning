// node tests/e2e/play.mjs <bat|bowl> <seconds> <shots> [json cfg] : plays a real match with the bot and takes pictures
import { chromium, serve, sleep } from './lib.mjs'; import { readFileSync } from 'node:fs';
const [role = 'bat', secs = '40', shots = '12', extra = '{}', tag = role] = process.argv.slice(2); const s = await serve('dist'), b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1152, height: 648 } }), p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(s.url); await sleep(500);
await p.evaluate(([role, x]) => { const d = window.__dev, cfg = { format: 'od', overs: 10, days: 1, teams: ['ind', 'aus'], ground: 'jacaranda', night: false, difficulty: 0, human: 0, freeHit: true, seed: 77, ...x }; d.settings.seen = true; d.settings.difficulty = cfg.difficulty; d.menus.play(window.__cl, d.createMatch(cfg, 0, role === 'bat'), cfg.format === 'od' ? 'quick' : 'test'); }, [role, JSON.parse(extra)]);
await sleep(900); await p.evaluate(src => { (0, eval)(src)({ jitter: 35 }); }, readFileSync('tests/e2e/bot.js', 'utf8'));
const n = +shots; for (let i = 0; i < n; i++) { await sleep((+secs * 1000) / n); await p.screenshot({ path: `.shots/p-${tag}-${i}.png` }); }
console.log('errors', errs.slice(0, 5), JSON.stringify(await p.evaluate(() => ({ e: window.__cl.errors, fps: window.__cl.fps, phase: window.__cl.top.phase, balls: window.__bot.balls, log: window.__bot.log })))); await b.close(); s.close();
