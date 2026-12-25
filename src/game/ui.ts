import { FB, INK, rgb, WHITE, W, H } from '../engine/fb';
import { bigText, text, textW } from '../engine/font';
import { KeyEv, Scene } from '../engine/app';
import { sfx } from '../audio/audio';

export const GOLD = rgb(0xffd21e), DIM = rgb(0x9fabc8), RED = rgb(0xff6a5a), GREEN = rgb(0x5fe08a), CYAN = rgb(0x86dcff);
/** A television graphic panel. edge = false runs flat to the screen edge. */
export function bar(fb: FB, x: number, y: number, w: number, h: number, a: number, b: number, edge = true, alpha = 0.94) { if (edge) fb.panel(x, y, w, h, a, b, 2.2, alpha); else fb.grad(x, y, w, h, a, b, 0, alpha); }
export const NAVY: [number, number] = [0x18254a, 0x0c1430], STEEL: [number, number] = [0x222f52, 0x141d38], AMBER: [number, number] = [0xffd83c, 0xf2b312], CRIM: [number, number] = [0xe03c34, 0x9c1620], TEAL: [number, number] = [0x15766f, 0x0b4448];
export function heading(fb: FB, s: string, sub?: string) { fb.grad(fb.fl, fb.ft, fb.fr - fb.fl, 30 - fb.ft, 0x0a1128, 0x0f1936, 0, 0.9); fb.rect(fb.fl, 29, fb.fr - fb.fl, 1, rgb(0xffd21e)); bigText(fb, s, 12, 9, 0xffffff, 0xdfe6f8, 0.7, { shadow: false }); if (sub) text(fb, sub, W - 12, 12, GOLD, { align: 2 }); }
export function logo(fb: FB, x: number, y: number, k = 1) { const c = [0xf04838, 0xf0b020, 0x40b860, 0x3080e0], h = 9 * k; for (let i = 0; i < 4; i++) { const u0 = -1 + i / 2, u1 = u0 + 0.5; fb.poly([x, y, x + u0 * h, y + h, x + u1 * h, y + h], rgb(c[i])); } } // Prism Sport: a split triangle
/** Menus sit over the live 3D picture: darken it just enough to read on. */
export function menuBg(fb: FB, _t: number, k = 0.62) { fb.shade(fb.fl, fb.ft, fb.fr - fb.fl, fb.fb - fb.ft, rgb(0x060a18), k); }
/** "PLAY IT. NOW" -> "Play it. Now" */
export const sentence = (h: string) => h.toLowerCase().replace(/(^|[.:] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
/** Names of the two main buttons on whatever the player is using. */
export const btn = (sc: Scene, a: 'A' | 'B') => (sc.app.touchUI ? a : a === 'A' ? 'ENTER' : 'X');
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
      if (on) fb.panel(this.x, y, this.w, this.rh - 3, ...AMBER, 2); else fb.panel(this.x, y, this.w, this.rh - 3, 0x0d1530, 0x0d1530, 2, 0.72);
      const c = off ? rgb(0x5c6488) : on ? INK : it.color ?? WHITE; const ty = y + (this.rh - 3 - 6.9) / 2;
      text(fb, l, this.x + 8, ty, c, { shadow: on ? null : INK });
      if (it.value) { const v = it.value(), vw = textW(v), rx = this.x + this.w - 8; if (it.lr) { text(fb, '>', rx, ty, c, { align: 2, shadow: null }); text(fb, v, rx - 10, ty, on ? INK : GOLD, { align: 2, shadow: on ? null : INK }); text(fb, '<', rx - 18 - vw, ty, c, { align: 2, shadow: null }); } else text(fb, v, rx, ty, on ? INK : GOLD, { align: 2, shadow: on ? null : INK }); }
      let lx = -1; if (it.lr && it.value) lx = this.x + this.w - 8 - 14 - textW(it.value()) / 2; sc.touch(this.x, y - 1, this.w, this.rh, x => { if (off) return; const was = this.sel === k; this.sel = k; if (it.go) { sfx('ok'); it.go(); } else if (it.lr) { it.lr(x < lx && x > this.x + this.w * 0.45 ? -1 : 1); sfx('move'); } else if (!was) sfx('move'); });
    }
    if (this.top > 0) sc.touch(this.x + this.w / 2 - 30, this.y - 14, 60, 13, () => { this.sel = this.top - 1; sfx('move'); }); if (this.top + n < this.items.length) sc.touch(this.x + this.w / 2 - 40, this.y + n * this.rh - 1, 80, 18, () => { this.sel = Math.min(this.items.length - 1, this.top + n); sfx('move'); });
    if (this.top > 0) fb.poly([this.x + this.w / 2 - 4, this.y - 3, this.x + this.w / 2 + 4, this.y - 3, this.x + this.w / 2, this.y - 7], GOLD); if (this.top + n < this.items.length) fb.poly([this.x + this.w / 2 - 4, this.y + n * this.rh, this.x + this.w / 2 + 4, this.y + n * this.rh, this.x + this.w / 2, this.y + n * this.rh + 4], GOLD);
    const h = this.items[this.sel]?.hint; if (h) { fb.shade(fb.fl, H - 17, fb.fr - fb.fl, fb.fb - H + 17, INK, 0.55); text(fb, sentence(h), W / 2, H - 12.5, rgb(0xc8d2ea), { align: 1, raw: true, weight: 500 }); }
  }
}
export const cyc = <T>(a: readonly T[], v: T, d: number): T => a[(a.indexOf(v) + d + a.length) % a.length];
export { bigText, text, textW };
