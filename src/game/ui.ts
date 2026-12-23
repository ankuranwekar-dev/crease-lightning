import { FB, INK, mixHex, rgb, WHITE, W, H } from '../engine/fb';
import { bigText, text, textW } from '../engine/font';
import { KeyEv, Scene } from '../engine/app';
import { sfx } from '../audio/audio';

export const GOLD = rgb(0xffd048), DIM = rgb(0x9aa4c4), RED = rgb(0xff6050), GREEN = rgb(0x70e070), CYAN = rgb(0x80e0f8);
/** Bevelled television graphic bar. */
export function bar(fb: FB, x: number, y: number, w: number, h: number, a: number, b: number, edge = true) {
  if (edge) fb.shade(x + 2, y + 2, w, h, INK, 0.45);
  fb.grad(x, y, w, h, a, b, 5); fb.rect(x, y, w, 1, rgb(mixHex(a, 0xffffff, 0.55))); fb.rect(x, y + h - 1, w, 1, rgb(mixHex(b, 0x000000, 0.5)));
  if (edge) { fb.rect(x - 1, y, 1, h, INK); fb.rect(x + w, y, 1, h, INK); fb.rect(x, y - 1, w, 1, INK); fb.rect(x, y + h, w, 1, INK); }
}
export const NAVY: [number, number] = [0x3850a8, 0x121c50], STEEL: [number, number] = [0x5c6890, 0x2a3054], AMBER: [number, number] = [0xf8c040, 0xb86810], CRIM: [number, number] = [0xe04838, 0x7c1018], TEAL: [number, number] = [0x2c9c9c, 0x0c4450];
export function heading(fb: FB, s: string, sub?: string) { bar(fb, 0, 8, W, 20, ...NAVY); fb.rect(0, 28, W, 2, rgb(0xf0b020)); text(fb, s, 12, 14, WHITE, { shadow: INK }); if (sub) text(fb, sub, W - 12, 14, GOLD, { align: 2, shadow: INK }); }
export function logo(fb: FB, x: number, y: number, k = 1) { // Prism Sport: a split triangle
  const c = [0xf04838, 0xf0b020, 0x40b860, 0x3080e0]; for (let i = 0; i < 9 * k; i++) { const w = i; for (let j = -w; j <= w; j++) fb.px(x + j, y + i, rgb(c[Math.min(3, Math.floor(((j + w) / (2 * w + 1)) * 4))])); }
}
let bgT: FB | null = null;
export function menuBg(fb: FB, t: number) {
  if (!bgT) { bgT = new FB(); bgT.grad(0, 0, W, H, 0x16245c, 0x070a20, 9); }
  fb.copy(bgT); const o = Math.floor(t * 9) % 48;
  for (let i = -6; i < 12; i++) fb.poly([i * 48 + o, H, i * 48 + o + 20, H, i * 48 + o + 116, 0, i * 48 + o + 96, 0], rgb(0x3450a0), 0.16);
}
export interface Item { label: string | (() => string); value?: () => string; go?: () => void; lr?: (d: 1 | -1) => void; hint?: string; off?: () => boolean; color?: number }
export class Menu {
  sel = 0; top = 0; constructor(public items: Item[], public x: number, public y: number, public w: number, public rows = 9, public rh = 17) { while (this.items[this.sel]?.off?.()) this.sel++; }
  key(e: KeyEv, back?: () => void): boolean {
    if (!e.down) return false; const n = this.items.length;
    if (e.a === 'up' || e.a === 'down') { const d = e.a === 'up' ? -1 : 1; let k = this.sel; for (let i = 0; i < n; i++) { k = (k + d + n) % n; if (!this.items[k].off?.()) break; } this.sel = k; sfx('move'); return true; }
    const it = this.items[this.sel]; if (!it) return false;
    if (e.a === 'left' || e.a === 'right') { if (it.lr) { it.lr(e.a === 'left' ? -1 : 1); sfx('move'); } return true; }
    if (e.a === 'A') { if (it.go) { sfx('ok'); it.go(); } else if (it.lr) { it.lr(1); sfx('move'); } return true; }
    if ((e.a === 'B' || e.a === 'pause') && back) { sfx('back'); back(); return true; }
    return false;
  }
  draw(fb: FB, sc: Scene) {
    if (this.sel < this.top) this.top = this.sel; if (this.sel >= this.top + this.rows) this.top = this.sel - this.rows + 1;
    const n = Math.min(this.rows, this.items.length - this.top);
    for (let i = 0; i < n; i++) {
      const k = i + this.top, it = this.items[k], y = this.y + i * this.rh, on = k === this.sel, off = it.off?.() ?? false, l = typeof it.label === 'string' ? it.label : it.label();
      if (on) { bar(fb, this.x, y, this.w, this.rh - 3, ...AMBER); } else fb.shade(this.x, y, this.w, this.rh - 3, rgb(0x0a1030), 0.55);
      const c = off ? rgb(0x5c6488) : on ? INK : it.color ?? WHITE; const ty = y + Math.floor((this.rh - 3 - 7) / 2);
      text(fb, l, this.x + 8, ty, c, { shadow: on ? null : INK });
      if (it.value) { const v = it.value(), vw = textW(v), rx = this.x + this.w - 8; if (it.lr) { text(fb, '>', rx, ty, c, { align: 2, shadow: null }); text(fb, v, rx - 10, ty, on ? INK : GOLD, { align: 2, shadow: on ? null : INK }); text(fb, '<', rx - 18 - vw, ty, c, { align: 2, shadow: null }); } else text(fb, v, rx, ty, on ? INK : GOLD, { align: 2, shadow: on ? null : INK }); }
      sc.touch(this.x, y - 1, this.w, this.rh, () => { if (off) return; const was = this.sel === k; this.sel = k; if (it.go) { sfx('ok'); it.go(); } else if (it.lr) { it.lr(1); sfx('move'); } else if (!was) sfx('move'); });
    }
    if (this.top > 0) text(fb, '^', this.x + this.w / 2, this.y - 9, GOLD, { align: 1 }); if (this.top + n < this.items.length) text(fb, '\u25bc', this.x + this.w / 2, this.y + n * this.rh - 1, GOLD, { align: 1 });
    const h = this.items[this.sel]?.hint; if (h) { fb.shade(0, H - 17, W, 17, INK, 0.5); text(fb, h, W / 2, H - 12, DIM, { align: 1 }); }
  }
}
export const cyc = <T>(a: readonly T[], v: T, d: number): T => a[(a.indexOf(v) + d + a.length) % a.length];
export { bigText, text, textW };
