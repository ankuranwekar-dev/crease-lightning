import { deflateSync } from 'node:zlib'; import { writeFileSync, mkdirSync } from 'node:fs'; import { dirname } from 'node:path';
import type { FB } from '../src/engine/fb';
const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function savePng(fb: FB, path: string, k = 1) {
  const w = fb.w * k, h = fb.h * k, raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { let o = y * (w * 3 + 1) + 1; const r = ((y / k) | 0) * fb.w; for (let x = 0; x < w; x++) { const c = fb.d[r + ((x / k) | 0)]; raw[o++] = c & 255; raw[o++] = (c >> 8) & 255; raw[o++] = (c >> 16) & 255; } }
  const ch = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(raw, { level: 1 })), ch('IEND', Buffer.alloc(0))]));
}
