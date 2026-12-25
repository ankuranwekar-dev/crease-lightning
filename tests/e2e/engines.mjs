// The same 60 balls must come out bit-identical in every browser engine available here.
import * as L from './lib.mjs'; import { readFileSync } from 'node:fs';
const want = readFileSync('tests/golden.json', 'utf8').trim(), s = await L.serve('dist'); let bad = 0;
for (const n of ['chromium', 'firefox', 'webkit']) { let b; try { b = await L[n].launch(n === 'chromium' ? { args: L.GL } : {}); } catch { console.log(`  --   ${n}: not installed, skipped`); continue; } const p = await b.newPage(); await p.goto(s.url); await p.waitForFunction(() => window.__dev, null, { timeout: 60000 }); const got = JSON.stringify(await p.evaluate(() => window.__dev.goldenHashes())), ok = got === JSON.stringify(JSON.parse(want)); if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', `${n}: same physics to the last bit`); await b.close(); }
// offline
{ const b = await L.chromium.launch({ args: L.GL }), c = await b.newContext(), p = await c.newPage(); await p.goto(s.url); await p.evaluate(() => navigator.serviceWorker.ready); await L.ready(p); await L.sleep(5000); await c.setOffline(true); await p.reload(); const up = await p.waitForFunction(() => window.__cl?.top, null, { timeout: 30000 }).then(() => true, () => false); if (!up) bad++; console.log(up ? '  ok  ' : '  FAIL', 'loads with no network after the first visit'); await b.close(); }
s.close(); process.exit(bad ? 1 : 0);
