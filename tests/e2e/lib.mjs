import { createRequire } from 'node:module'; import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
const req = createRequire(import.meta.url); let pw; for (const p of ['playwright', '/home/claude/.npm-global/lib/node_modules/playwright', 'playwright-core']) { try { pw = req(p); break; } catch { /* next */ } }
export const { chromium, webkit, firefox, devices } = pw;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
export function serve(dir, port = 0) { return new Promise(r => { const s = http.createServer(async (q, a) => { let f = decodeURIComponent(q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html'; try { const b = await readFile(path.join(dir, f)); a.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); } }).listen(port, '127.0.0.1', () => r({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); }); }
export const sleep = ms => new Promise(r => setTimeout(r, ms));
// Software 3D, so the tests run on a machine without a graphics card.
export const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
export const ready = p => p.waitForFunction(() => window.__cl?.top, null, { timeout: 180000, polling: 250 });
/** 3D frames are only drawn when a picture is wanted: the logic is what the long runs test. */
export const lazy = p => p.evaluate(() => { const g = window.__cl.v3.gl, r = g.render.bind(g); let on = false; g.render = (a, b) => { if (on) r(a, b); }; window.paint = () => { on = true; const a = window.__cl, m = a.manual; a.manual = true; a.top.hot = []; a.fb.begin(a.scale * a.dpr, a.org.x * a.dpr, a.org.y * a.dpr); a.top.picture(a.v3, 0); a.fb.clip(); a.top.draw(a.fb); a.fb.clip(); a.manual = m; on = false; }; });
