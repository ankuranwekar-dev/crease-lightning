import { Col, css, FB, FontOpt, hexCss, mixHex } from './fb';
// Text on the 384 x 216 grid. y is the top of the capitals, which are about 7 units tall at the normal size.
export const norm = (s: string) => s.replace(/[\u2013\u2014]/g, '-').replace(/\u2019/g, "'").toUpperCase();
let meas: CanvasRenderingContext2D | null = null, mf = ''; const cache = new Map<string, number>(), SP = 0.25;
export function clearTextCache() { cache.clear(); mf = ''; }
export interface TOpt extends FontOpt { align?: 0 | 1 | 2; shadow?: Col | null; outline?: Col; sp?: number; /** keep upper and lower case */ raw?: boolean; max?: number; alpha?: number }
export function textW(s: string, o: TOpt | number = {}): number { if (typeof o === 'number') o = {}; if (!o.raw) s = norm(s); const f = `${o.italic ? 'italic ' : ''}${o.weight ?? 600} ${(o.size ?? 9.6) * 10}px "Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif`, k = f + s; let w = cache.get(k); if (w === undefined) { meas ??= document.createElement('canvas').getContext('2d')!; if (mf !== f) { meas.font = f; mf = f; } w = meas.measureText(s).width / 10 + (o.raw ? 0 : s.length * SP); if (cache.size > 4000) cache.clear(); cache.set(k, w); } return w; }
export function text(fb: FB, s: string, x: number, y: number, c: Col, o: TOpt = {}): number {
  if (!o.raw) s = norm(s); let size = o.size ?? 9.6, w = textW(s, { ...o, raw: o.raw }); if (o.max && w > o.max) { size *= o.max / w; w = o.max; } const g = fb.g; fb.setFont({ ...o, size }); if (o.align === 1) x -= w / 2; else if (o.align === 2) x -= w; const b = y + size * 0.715; (g as unknown as { letterSpacing: string }).letterSpacing = o.raw ? '0px' : `${SP}px`; if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  if (o.outline !== undefined) { g.lineJoin = 'round'; g.strokeStyle = css(o.outline, 0.85); g.lineWidth = 1.8; g.strokeText(s, x, b); } else if (o.shadow !== null && o.shadow !== undefined) { g.fillStyle = css(o.shadow, 0.45); g.fillText(s, x + 0.35, b + 0.55); }
  g.fillStyle = css(c); g.fillText(s, x, b); if (o.alpha !== undefined) g.globalAlpha = 1; return w;
}
export function wrap(s: string, w: number, o: TOpt = {}): string[] { const out: string[] = []; let l = ''; for (const q of s.split(' ')) { const n = l ? l + ' ' + q : q; if (textW(n, o) > w && l) { out.push(l); l = q; } else l = n; } if (l) out.push(l); return out; }
/** Display type. times 1 = 14 units tall, 2 = 28. top and bot shade the letters. */
export const bigW = (s: string, times = 1, _sp = 0) => textW(s, { size: 10.2 * 2 ** times, weight: 700, italic: true });
export function bigText(fb: FB, s: string, x: number, y: number, top: number, bot: number, times = 1, o: { align?: 0 | 1 | 2; sp?: number; edge?: Col; shadow?: boolean } = {}) {
  s = norm(s); const size = 10.2 * 2 ** times, w = bigW(s, times), g = fb.g; fb.setFont({ size, weight: 700, italic: true }); x = o.align === 1 ? x - w / 2 : o.align === 2 ? x - w : x; const h = size * 0.7, b = y + h; (g as unknown as { letterSpacing: string }).letterSpacing = `${SP}px`;
  if (o.shadow !== false) { g.fillStyle = 'rgba(4,7,16,.5)'; g.fillText(s, x + size * 0.035, b + size * 0.06); }
  const q = g.createLinearGradient(0, y, 0, b); q.addColorStop(0, hexCss(top)); q.addColorStop(0.52, hexCss(mixHex(top, bot, 0.25))); q.addColorStop(1, hexCss(bot)); g.fillStyle = q; g.fillText(s, x, b);
}
