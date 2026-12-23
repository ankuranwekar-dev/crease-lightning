import { createRequire } from 'node:module'; import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
const req = createRequire(import.meta.url); let pw; for (const p of ['playwright', '/home/claude/.npm-global/lib/node_modules/playwright', 'playwright-core']) { try { pw = req(p); break; } catch { /* next */ } }
export const { chromium, webkit, firefox, devices } = pw;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export function serve(dir, port = 0) { return new Promise(r => { const s = http.createServer(async (q, a) => { let f = decodeURIComponent(q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html'; try { const b = await readFile(path.join(dir, f)); a.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); } }).listen(port, '127.0.0.1', () => r({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); }); }
export const sleep = ms => new Promise(r => setTimeout(r, ms));
