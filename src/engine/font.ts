import { Col, FB, INK, mixHex, rgb } from './fb';
// 5x7 capitals drawn for this game, one hex pair per row.
const G: Record<string, string> = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F', F: '1F10101E101010', G: '0E11101711110F', H: '1111111F111111', I: '07020202020207', J: '0702020202120C',
  K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11191915131311', O: '0E11111111110E', P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404',
  U: '1111111111110E', V: '11111111110A04', W: '1111111515150A', X: '11110A040A1111', Y: '11110A04040404', Z: '1F01020408101F',
  '0': '0E11131519110E', '1': '02060202020207', '2': '0E11010608101F', '3': '0E11010601110E', '4': '02060A121F0202', '5': '1F101E0101110E', '6': '0608101E11110E', '7': '1F010204040808', '8': '0E11110E11110E', '9': '0E11110F01020C',
  '.': '00000000000001', ',': '00000000000101', ':': '00000100000100', ';': '00000100000101', '!': '01010101010001', '?': '0E110106040004', "'": '01010000000000', '"': '05050000000000', '-': '00000007000000', '+': '0004041F040400', '/': '01010202040808',
  '(': '01020202020201', ')': '02010101010102', '&': '0C12140815120D', '%': '19190204081313', '=': '00001F001F0000', '*': '00150E1F0E1500', '#': '0A0A1F0A1F0A0A', '>': '08040201020408', '<': '01020408040201', '_': '0000000000001F',
  '[': '03020202020203', ']': '03010101010103', '|': '01010101010101', '~': '00000815020000', '^': '040E1F00000000', '\u25bc': '0000001F0E0400', '@': '0E11171517100E', '$': '040F140E051E04',
};
interface Glyph { w: number; r: number[] }
const F = new Map<string, Glyph>();
for (const [k, s] of Object.entries(G)) {
  const r = [0, 1, 2, 3, 4, 5, 6].map(i => parseInt(s.slice(i * 2, i * 2 + 2), 16)); const all = r.reduce((a, b) => a | b, 0);
  let w = 1; for (let b = 4; b >= 0; b--) if (all & (1 << b)) { w = b + 1; break; }
  F.set(k, { w, r });
}
export const norm = (s: string) => s.replace(/[\u2013\u2014]/g, '-').replace(/\u2019/g, "'").toUpperCase();
export function textW(s: string, sp = 1): number { let w = 0; for (const c of norm(s)) w += c === ' ' ? 3 + sp : (F.get(c)?.w ?? 3) + sp; return Math.max(0, w - sp); }
export interface TOpt { align?: 0 | 1 | 2; shadow?: Col | null; outline?: Col; sp?: number }
export function text(fb: FB, s: string, x: number, y: number, c: Col, o: TOpt = {}): number {
  s = norm(s); const sp = o.sp ?? 1, w = textW(s, sp); x = Math.round(o.align === 1 ? x - w / 2 : o.align === 2 ? x - w : x); y = Math.round(y);
  const draw = (dx: number, dy: number, col: Col) => { let px = x + dx; for (const ch of s) { if (ch === ' ') { px += 3 + sp; continue; } const g = F.get(ch); if (!g) { px += 3 + sp; continue; } for (let j = 0; j < 7; j++) for (let i = 0; i < g.w; i++) if (g.r[j] & (1 << (g.w - 1 - i))) fb.px(px + i, y + dy + j, col); px += g.w + sp; } };
  if (o.outline !== undefined) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) draw(a, b, o.outline);
  if (o.shadow !== null && o.shadow !== undefined) draw(1, 1, o.shadow);
  draw(0, 0, c); return w;
}
export function wrap(s: string, w: number): string[] { const out: string[] = []; let l = ''; for (const q of s.split(' ')) { const n = l ? l + ' ' + q : q; if (textW(n) > w && l) { out.push(l); l = q; } else l = n; } if (l) out.push(l); return out; }

// Chunky display face: the 5x7 capitals enlarged with the corner-smoothing Scale2x rule, then filled with a TV gradient.
const big = new Map<string, { w: number; h: number; m: Uint8Array }>();
function bigGlyph(ch: string, times: number) {
  const key = ch + times; let b = big.get(key); if (b) return b;
  const g = F.get(ch) ?? { w: 3, r: [0, 0, 0, 0, 0, 0, 0] }; let w = g.w, h = 7, m = new Uint8Array(w * h);
  for (let j = 0; j < 7; j++) for (let i = 0; i < w; i++) m[j * w + i] = g.r[j] & (1 << (w - 1 - i)) ? 1 : 0;
  for (let k = 0; k < times; k++) {
    const n = new Uint8Array(w * h * 4), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const E = at(x, y), B = at(x, y - 1), D = at(x - 1, y), Fv = at(x + 1, y), Hh = at(x, y + 1); let e0 = E, e1 = E, e2 = E, e3 = E;
      if (B !== Hh && D !== Fv) { e0 = D === B ? D : E; e1 = B === Fv ? Fv : E; e2 = D === Hh ? D : E; e3 = Hh === Fv ? Fv : E; }
      const o = y * 2 * w * 2 + x * 2; n[o] = e0; n[o + 1] = e1; n[o + w * 2] = e2; n[o + w * 2 + 1] = e3;
    }
    m = n; w *= 2; h *= 2;
  }
  b = { w, h, m }; big.set(key, b); return b;
}
export const bigW = (s: string, times = 1, sp = 2) => { let w = 0; for (const c of norm(s)) w += c === ' ' ? 5 * times + sp : bigGlyph(c, times).w + sp; return w - sp; };
export function bigText(fb: FB, s: string, x: number, y: number, top: number, bot: number, times = 1, o: { align?: 0 | 1 | 2; sp?: number; edge?: Col; shadow?: boolean } = {}) {
  s = norm(s); const sp = o.sp ?? 2, w = bigW(s, times, sp); x = Math.round(o.align === 1 ? x - w / 2 : o.align === 2 ? x - w : x); y = Math.round(y);
  const h = 7 * 2 ** times, cols: Col[] = []; for (let j = 0; j < h; j++) { const t = j / (h - 1); cols.push(rgb(t < 0.48 ? mixHex(mixHex(top, 0xffffff, 0.55), top, t / 0.48) : mixHex(mixHex(bot, 0x000000, 0.12), bot, (t - 0.48) / 0.52))); }
  const each = (f: (x: number, y: number, j: number) => void) => { let px = x; for (const ch of s) { if (ch === ' ') { px += 5 * times + sp; continue; } const g = bigGlyph(ch, times); for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.m[j * g.w + i]) f(px + i, y + j, j); px += g.w + sp; } };
  const e = o.edge ?? INK;
  if (o.shadow !== false) each((a, b) => { fb.px(a + 2, b + 2, e); fb.px(a + 1, b + 2, e); fb.px(a + 2, b + 1, e); });
  each((a, b) => { fb.px(a - 1, b, e); fb.px(a + 1, b, e); fb.px(a, b - 1, e); fb.px(a, b + 1, e); });
  each((a, b, j) => fb.px(a, b, cols[j]));
}
