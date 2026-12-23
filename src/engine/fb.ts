// Software framebuffer. Every pixel of the game is written here, then scaled up whole. Runs in Node too, so
// art and screens can be rendered to PNG by the test tools.
export const W = 384, H = 216;
export type Col = number; // 0xAABBGGRR as stored
export const rgb = (hex: number): Col => (0xff000000 | ((hex & 255) << 16) | (hex & 0xff00) | (hex >> 16)) >>> 0;
const cl = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
export const mixHex = (a: number, b: number, t: number) => {
  const f = (s: number) => cl(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
/** dark, mid, light, highlight */
export type Ramp = [Col, Col, Col, Col];
const cache = new Map<number, Ramp>();
export function ramp(hex: number): Ramp {
  let r = cache.get(hex);
  if (!r) { r = [rgb(mixHex(hex, 0x14102c, 0.5)), rgb(mixHex(hex, 0x201838, 0.2)), rgb(hex), rgb(mixHex(hex, 0xfff4d8, 0.38))]; cache.set(hex, r); }
  return r;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export class FB {
  readonly d: Uint32Array;
  cx0 = 0; cy0 = 0; cx1: number; cy1: number;
  constructor(readonly w = W, readonly h = H, buf?: ArrayBuffer) { this.d = buf ? new Uint32Array(buf) : new Uint32Array(w * h); this.cx1 = w; this.cy1 = h; }
  clip(x = 0, y = 0, w = this.w, h = this.h) { this.cx0 = Math.max(0, x); this.cy0 = Math.max(0, y); this.cx1 = Math.min(this.w, x + w); this.cy1 = Math.min(this.h, y + h); }
  clear(c: Col) { this.d.fill(c); }
  px(x: number, y: number, c: Col) { x |= 0; y |= 0; if (x >= this.cx0 && x < this.cx1 && y >= this.cy0 && y < this.cy1) this.d[y * this.w + x] = c; }
  rect(x: number, y: number, w: number, h: number, c: Col) {
    x = Math.round(x); y = Math.round(y); const x1 = Math.min(this.cx1, x + Math.round(w)), y1 = Math.min(this.cy1, y + Math.round(h)); x = Math.max(this.cx0, x); y = Math.max(this.cy0, y);
    if (x1 <= x) return; for (let j = y; j < y1; j++) this.d.fill(c, j * this.w + x, j * this.w + x1);
  }
  frame(x: number, y: number, w: number, h: number, c: Col) { this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c); }
  /** blend towards c by a (0..1) */
  shade(x: number, y: number, w: number, h: number, c: Col, a: number) {
    const x0 = Math.max(this.cx0, x | 0), x1 = Math.min(this.cx1, (x + w) | 0), y0 = Math.max(this.cy0, y | 0), y1 = Math.min(this.cy1, (y + h) | 0);
    const k = Math.round(a * 256), r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    for (let j = y0; j < y1; j++) for (let i = j * this.w + x0, e = j * this.w + x1; i < e; i++) {
      const p = this.d[i], pr = p & 255, pg = (p >> 8) & 255, pb = (p >> 16) & 255;
      this.d[i] = (0xff000000 | ((pb + (((b - pb) * k) >> 8)) << 16) | ((pg + (((g - pg) * k) >> 8)) << 8) | (pr + (((r - pr) * k) >> 8))) >>> 0;
    }
  }
  blendPx(x: number, y: number, c: Col, a: number) { this.shade(x, y, 1, 1, c, a); }
  /** dithered vertical gradient between two hex colours */
  grad(x: number, y: number, w: number, h: number, a: number, b: number, steps = 6) {
    const cs: Col[] = []; for (let i = 0; i <= steps; i++) cs.push(rgb(mixHex(a, b, i / steps)));
    const x0 = Math.max(this.cx0, x | 0), x1 = Math.min(this.cx1, (x + w) | 0);
    for (let j = Math.max(this.cy0, y | 0); j < Math.min(this.cy1, (y + h) | 0); j++) {
      const t = ((j - y) / Math.max(1, h - 1)) * steps, k = Math.floor(t), f = (t - k) * 16;
      for (let i = x0; i < x1; i++) this.d[j * this.w + i] = cs[Math.min(steps, k + (f > BAYER[(j & 3) * 4 + (i & 3)] + 0.5 ? 1 : 0))];
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Col) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    if (Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)) > 4000) return;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (;;) { this.px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  disc(cx: number, cy: number, rx: number, ry: number, c: Col, a = 1) {
    for (let j = Math.floor(cy - ry); j <= Math.ceil(cy + ry); j++) {
      const t = (j + 0.5 - cy) / (ry || 1); if (t * t >= 1) continue; const w = rx * Math.sqrt(1 - t * t), x0 = Math.round(cx - w), x1 = Math.round(cx + w);
      if (a >= 1) this.rect(x0, j, Math.max(1, x1 - x0), 1, c); else this.shade(x0, j, Math.max(1, x1 - x0), 1, c, a);
    }
  }
  /** filled polygon, even-odd */
  poly(p: number[], c: Col, a = 1) {
    let y0 = 1e9, y1 = -1e9; for (let i = 1; i < p.length; i += 2) { y0 = Math.min(y0, p[i]); y1 = Math.max(y1, p[i]); }
    y0 = Math.max(this.cy0, Math.floor(y0)); y1 = Math.min(this.cy1 - 1, Math.ceil(y1));
    const n = p.length / 2, xs: number[] = [];
    for (let j = y0; j <= y1; j++) {
      const y = j + 0.5; xs.length = 0;
      for (let i = 0; i < n; i++) { const k = (i + 1) % n, ay = p[i * 2 + 1], by = p[k * 2 + 1]; if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(p[i * 2] + ((y - ay) / (by - ay)) * (p[k * 2] - p[i * 2])); }
      xs.sort((q, r) => q - r);
      for (let i = 0; i + 1 < xs.length; i += 2) { const a0 = Math.round(xs[i]), b0 = Math.round(xs[i + 1]); if (a >= 1) this.rect(a0, j, b0 - a0, 1, c); else this.shade(a0, j, b0 - a0, 1, c, a); }
    }
  }
  copy(src: FB) { this.d.set(src.d); }
}
export const INK = rgb(0x0c0a18), WHITE = rgb(0xf8f8f0);
