// The interface painter. Screens are laid out on a 384 x 216 grid, drawn at the full resolution of the display over
// the 3D picture. The grid is centred; l, r, t and b are the real edges of the screen in the same units.
export const W = 384, H = 216;
export type Col = number; // 0xAABBGGRR
export const rgb = (hex: number): Col => (0xff000000 | ((hex & 255) << 16) | (hex & 0xff00) | (hex >> 16)) >>> 0;
const cl = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
export const mixHex = (a: number, b: number, t: number) => { const f = (s: number) => cl(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
export const INK = rgb(0x070b16), WHITE = rgb(0xf6f7fa);
export const css = (c: Col, a = 1) => (a >= 1 ? `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})` : `rgba(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255},${a})`), hexCss = (h: number, a = 1) => css(rgb(h), a);
export interface FontOpt { size?: number; weight?: 500 | 600 | 700; italic?: boolean }
export class FB {
  g: CanvasRenderingContext2D; s = 1; l = 0; r = W; t = 0; b = H; /** bleed edges, past any notch */ fl = 0; fr = W; ft = 0; fb = H; touch = false; private clipped = false; private font = '';
  constructor(readonly cv: HTMLCanvasElement) { this.g = cv.getContext('2d')!; }
  /** ox, oy = where the grid starts, in device pixels */
  begin(scale: number, ox: number, oy: number) { const g = this.g; this.clip(); this.s = scale; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.setTransform(scale, 0, 0, scale, ox, oy); g.textBaseline = 'alphabetic'; this.font = ''; }
  clip(x?: number, y = 0, w = 0, h = 0) { if (this.clipped) { this.g.restore(); this.clipped = false; this.font = ''; } if (x === undefined) return; this.g.save(); this.g.beginPath(); this.g.rect(x, y, w, h); this.g.clip(); this.clipped = true; }
  fill(c: string) { this.g.fillStyle = c; }
  clear(c: Col, a = 1) { this.g.fillStyle = css(c, a); this.g.fillRect(this.fl, this.ft, this.fr - this.fl, this.fb - this.ft); }
  rect(x: number, y: number, w: number, h: number, c: Col) { if (w <= 0 || h <= 0) return; this.g.fillStyle = css(c); this.g.fillRect(x, y, w, h); }
  px(x: number, y: number, c: Col) { this.rect(x, y, 1, 1, c); }
  shade(x: number, y: number, w: number, h: number, c: Col, a: number) { if (w <= 0 || h <= 0) return; this.g.fillStyle = css(c, a); this.g.fillRect(x, y, w, h); }
  frame(x: number, y: number, w: number, h: number, c: Col, t = 0.8, r = 2) { const g = this.g; g.strokeStyle = css(c); g.lineWidth = t; g.beginPath(); g.roundRect(x + t / 2, y + t / 2, w - t, h - t, r); g.stroke(); }
  grad(x: number, y: number, w: number, h: number, a: number, b: number, _steps = 0, alpha = 1) { if (w <= 0 || h <= 0) return; const q = this.g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, hexCss(a, alpha)); q.addColorStop(1, hexCss(b, alpha)); this.g.fillStyle = q; this.g.fillRect(x, y, w, h); }
  /** a rounded panel with a gentle top-to-bottom shade */
  panel(x: number, y: number, w: number, h: number, a: number, b = a, r = 2, alpha = 1) { if (w <= 0 || h <= 0) return; const g = this.g, q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, hexCss(a, alpha)); q.addColorStop(1, hexCss(b, alpha)); g.fillStyle = q; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); g.fill(); }
  line(x0: number, y0: number, x1: number, y1: number, c: Col, t = 0.8) { const g = this.g; g.strokeStyle = css(c); g.lineWidth = t; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  disc(cx: number, cy: number, rx: number, ry: number, c: Col, a = 1) { const g = this.g; g.fillStyle = css(c, a); g.beginPath(); g.ellipse(cx, cy, Math.max(0.05, rx), Math.max(0.05, ry), 0, 0, Math.PI * 2); g.fill(); }
  ring(cx: number, cy: number, rx: number, ry: number, c: Col, t = 0.8, a = 1) { const g = this.g; g.strokeStyle = css(c, a); g.lineWidth = t; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.stroke(); }
  poly(p: number[], c: Col, a = 1) { const g = this.g; g.fillStyle = css(c, a); g.beginPath(); for (let i = 0; i < p.length; i += 2) if (i) g.lineTo(p[i], p[i + 1]); else g.moveTo(p[0], p[1]); g.closePath(); g.fill(); }
  setFont(o: FontOpt = {}) { const f = `${o.italic ? 'italic ' : ''}${o.weight ?? 600} ${o.size ?? 9.6}px "Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif`; if (f !== this.font) { this.g.font = f; this.font = f; } }
}
