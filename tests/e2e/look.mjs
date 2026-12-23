// quick look: node tests/e2e/look.mjs
import { chromium, serve, sleep } from './lib.mjs';
const s = await serve('dist'), b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1152, height: 648 } }), p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(s.url); await sleep(1700); const shot = n => p.screenshot({ path: `.shots/e-${n}.png` });
await shot('title'); await p.keyboard.press('Enter'); await sleep(1500); await shot('menu'); await p.keyboard.press('Enter'); await sleep(1300); await shot('team'); await p.keyboard.press('Enter'); await sleep(200); await p.keyboard.press('Enter'); await sleep(1300); await shot('setup');
await p.keyboard.press('Enter'); await sleep(1300); await p.keyboard.press('Enter'); await sleep(2100); await shot('toss'); await p.keyboard.press('Enter'); await sleep(2600); await shot('pre');
for (let i = 0; i < 6; i++) { await sleep(1000); await shot('m' + i); } console.log(errs.slice(0, 6), await p.evaluate(() => [window.__cl.errors, window.__cl.fps, window.__cl.top.constructor.name, window.__cl.top.phase])); await b.close(); s.close();
