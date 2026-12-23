import { FB, H, INK, rgb, W } from './fb';
import { settings } from './store';
import { audioReady, setVolumes, sfx, unlock, vol } from '../audio/audio';

export type Act = 'up' | 'down' | 'left' | 'right' | 'A' | 'B' | 'C' | 'run' | 'back' | 'pause' | 'replay';
export interface KeyEv { a: Act; down: boolean; t: number; rep?: boolean }
export interface Pads { A: string; B: string; C: string; run: string; back: string }
export const MENU_PADS: Pads = { A: 'OK', B: 'BACK', C: '', run: '', back: '' };
interface Hot { x: number; y: number; w: number; h: number; f: () => void }

export abstract class Scene {
  app!: App; t = 0; hot: Hot[] = [];
  enter() { /* */ } leave() { /* */ }
  /** the page has gone to the background */ hide() { /* */ }
  update(_dt: number, _now: number) { /* */ }
  abstract draw(fb: FB): void;
  key(_e: KeyEv) { /* */ }
  pads(): Pads { return MENU_PADS; }
  tapAny(_x: number, _y: number): boolean { return false; }
  /** register a tappable area for this frame */
  touch(x: number, y: number, w: number, h: number, f: () => void) { this.hot.push({ x, y, w, h, f }); }
}
const KEYS: Record<string, Act> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  KeyZ: 'A', Enter: 'A', KeyX: 'B', Backspace: 'B', KeyC: 'C', Space: 'run', KeyV: 'back', Escape: 'pause', KeyP: 'pause', KeyR: 'replay',
};
/** The player's own keys win over the standard ones; arrows, Enter and Escape always work. */
export function actFor(code: string): Act | undefined { for (const [a, c] of Object.entries(settings.keys)) if (c === code) return a as Act; const d = KEYS[code]; return d && settings.keys[d] && !/^(Arrow|Enter|Escape)/.test(code) ? undefined : d; }
export const keyFor = (a: Act) => settings.keys[a] ?? Object.keys(KEYS).find(k => KEYS[k] === a)!;
const PAD: [number, Act][] = [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'run'], [5, 'run'], [4, 'back'], [9, 'pause'], [8, 'replay'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

export class App {
  fb = new FB(); stack: Scene[] = []; held = new Set<Act>(); fps = 60; frames = 0; private wipe = 0; private next: (() => void) | null = null; private snap = new FB();
  private cv: HTMLCanvasElement; private g: CanvasRenderingContext2D; private src: HTMLCanvasElement; private sg: CanvasRenderingContext2D; private img: ImageData; private midc: HTMLCanvasElement | null = null;
  private last = 0; private view = { x: 0, y: 0, w: W, h: H }; private btn: Record<string, HTMLElement> = {}; private padState: boolean[] = []; private lab = ''; touchUI = false; scale = 1; /** next key press goes here instead (key set-up) */ capture: ((code: string) => void) | null = null; errors: string[] = [];
  constructor(private root: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.id = 'tv'; this.g = this.cv.getContext('2d', { alpha: false })!; this.src = document.createElement('canvas'); this.src.width = W; this.src.height = H; this.sg = this.src.getContext('2d', { alpha: false })!;
    const buf = new ArrayBuffer(W * H * 4); this.fb = new FB(W, H, buf); this.img = new ImageData(new Uint8ClampedArray(buf), W, H);
    root.appendChild(this.cv); this.controls(); this.listen(); this.layout();
    window.addEventListener('resize', () => this.layout()); window.addEventListener('orientationchange', () => setTimeout(() => this.layout(), 250));
  }
  get top() { return this.stack[this.stack.length - 1]; }
  set(s: Scene, wipe = true) { this.change(() => { while (this.stack.length) this.stack.pop()!.leave(); this.add(s); }, wipe); }
  push(s: Scene, wipe = false) { this.change(() => this.add(s), wipe); }
  pop(wipe = false) { this.change(() => { this.stack.pop()?.leave(); this.top?.enter(); }, wipe); }
  private add(s: Scene) { s.app = this; this.stack.push(s); s.enter(); }
  private change(f: () => void, wipe: boolean) { if (this.next) { const n = this.next; this.next = null; n(); } if (!wipe || !this.stack.length) { f(); return; } sfx('wipe'); this.wipe = 0.001; this.next = f; }

  // --- layout -------------------------------------------------------------------------------------------
  layout() {
    const dpr = window.devicePixelRatio || 1, vw = window.innerWidth, vh = window.innerHeight, portrait = vh > vw * 1.05;
    const box = this.root; box.classList.toggle('portrait', portrait); box.classList.toggle('touch', this.touchUI);
    const cs = getComputedStyle(box), sl = parseFloat(cs.getPropertyValue('--sl')) || 0, sr = parseFloat(cs.getPropertyValue('--sr')) || 0, st = parseFloat(cs.getPropertyValue('--st')) || 0;
    const aw = (portrait ? vw : vw - (sl + sr) * 0) * dpr, ah = (portrait ? vh * 0.6 : vh) * dpr, fit = Math.min(aw / W, ah / H); let s = Math.floor(fit); if (s < 1 || s / fit < 0.9) s = fit; // whole device pixels when that fills the screen
    this.scale = s; const w = Math.round(W * s), h = Math.round(H * s); this.cv.width = w; this.cv.height = h; this.cv.style.width = w / dpr + 'px'; this.cv.style.height = h / dpr + 'px';
    const x = (vw - w / dpr) / 2, y = portrait ? Math.max(st, (vh * 0.52 - h / dpr) / 2) : (vh - h / dpr) / 2; this.cv.style.left = x + 'px'; this.cv.style.top = y + 'px'; this.view = { x, y, w: w / dpr, h: h / dpr };
    box.classList.toggle('gutters', !portrait && x >= 84); box.style.setProperty('--gut', Math.max(0, x) + 'px'); box.style.setProperty('--below', y + h / dpr + 'px'); box.style.setProperty('--px', s / dpr + 'px');
    this.midc = null; if (s !== Math.floor(s)) { const k = Math.ceil(s); this.midc = document.createElement('canvas'); this.midc.width = W * k; this.midc.height = H * k; }
  }
  private controls() {
    const el = (id: string, cls: string, html = '') => { const e = document.createElement('div'); e.id = id; e.className = cls; e.innerHTML = html; this.root.appendChild(e); return e; };
    const pad = el('dpad', 'ctl', '<i class="u"></i><i class="d"></i><i class="l"></i><i class="r"></i><b></b>');
    for (const [id, a] of [['bA', 'A'], ['bB', 'B'], ['bC', 'C'], ['bRun', 'run'], ['bBack', 'back'], ['bPause', 'pause']] as [string, Act][]) {
      const e = el(id, 'ctl btn', '<span></span>'); this.btn[a] = e; const down = (ev: PointerEvent) => { ev.preventDefault(); e.setPointerCapture?.(ev.pointerId); e.classList.add('on'); this.fire(a, true, ev.timeStamp); }, up = (ev: PointerEvent) => { ev.preventDefault(); if (!e.classList.contains('on')) return; e.classList.remove('on'); this.fire(a, false, ev.timeStamp); };
      e.addEventListener('pointerdown', down); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
    }
    this.btn.pause.firstElementChild!.textContent = 'II';
    let id = -1; const dirs: Act[] = ['up', 'down', 'left', 'right'];
    const apply = (set: Act[], t: number) => { for (const d of dirs) { const on = set.includes(d); pad.classList.toggle(d, on); if (on !== this.held.has(d)) this.fire(d, on, t); } };
    const move = (ev: PointerEvent) => { const r = pad.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5, m = Math.hypot(x, y); if (m < 0.12) { apply([], ev.timeStamp); return; } const k = Math.round(Math.atan2(y, x) / (Math.PI / 4)) & 7; apply([['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up'], ['up'], ['up', 'right']][k] as Act[], ev.timeStamp); };
    pad.addEventListener('pointerdown', ev => { ev.preventDefault(); id = ev.pointerId; pad.setPointerCapture?.(id); move(ev); }); pad.addEventListener('pointermove', ev => { if (ev.pointerId === id) move(ev); });
    const end = (ev: PointerEvent) => { if (ev.pointerId === id) { id = -1; apply([], ev.timeStamp); } }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  }
  private listen() {
    window.addEventListener('keydown', e => { if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; } const a = actFor(e.code); if (!a) return; e.preventDefault(); if (this.touchUI) { this.touchUI = false; this.layout(); } this.fire(a, true, e.timeStamp, e.repeat); });
    window.addEventListener('keyup', e => { const a = actFor(e.code); if (a) { e.preventDefault(); this.fire(a, false, e.timeStamp); } });
    window.addEventListener('blur', () => { for (const a of [...this.held]) this.fire(a, false, performance.now()); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.top?.hide(); });
    window.addEventListener('pointerdown', e => { unlock(); if (e.pointerType !== 'mouse' && !this.touchUI) { this.touchUI = true; this.layout(); } }, { capture: true });
    this.cv.addEventListener('pointerdown', e => { e.preventDefault(); const x = ((e.clientX - this.view.x) / this.view.w) * W, y = ((e.clientY - this.view.y) / this.view.h) * H; this.tap(x, y); });
    for (const n of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'dblclick', 'contextmenu', 'selectstart']) this.root.addEventListener(n, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    if (matchMedia('(pointer: coarse)').matches) this.touchUI = true;
  }
  tap(x: number, y: number) {
    if (this.next || !this.top) return; const s = this.top;
    for (let i = s.hot.length - 1; i >= 0; i--) { const h = s.hot[i]; if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) { h.f(); return; } }
    s.tapAny(x, y);
  }
  fire(a: Act, down: boolean, t: number, rep = false) {
    unlock(); if (down && !rep && this.held.has(a)) return; if (down) this.held.add(a); else this.held.delete(a);
    if (rep && !(a === 'up' || a === 'down' || a === 'left' || a === 'right')) return;
    if (this.next) return; this.top?.key({ a, down, t, rep });
  }
  /** 0 = none, 1..8 clockwise from up */
  dir8(): number { const u = this.held.has('up'), d = this.held.has('down'), l = this.held.has('left'), r = this.held.has('right'); if (u && !d) return l && !r ? 8 : r && !l ? 2 : 1; if (d && !u) return l && !r ? 6 : r && !l ? 4 : 5; return l && !r ? 7 : r && !l ? 3 : 0; }
  private pollPad(now: number) { let gp: Gamepad | null = null; try { gp = navigator.getGamepads?.()[0] ?? null; } catch { return; } if (!gp) return; const ax = gp.axes; PAD.forEach(([b, a], i) => { let on = !!gp!.buttons[b]?.pressed; if (a === 'left') on ||= ax[0] < -0.45; if (a === 'right') on ||= ax[0] > 0.45; if (a === 'up') on ||= ax[1] < -0.45; if (a === 'down') on ||= ax[1] > 0.45; if (on !== !!this.padState[i]) { this.padState[i] = on; this.fire(a, on, now); } }); }
  buzz(ms: number | number[]) { if (settings.buzz) try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }

  /** set by tests that drive frames themselves */ manual = false;
  start() { this.last = performance.now(); const f = (n: number) => { requestAnimationFrame(f); if (this.manual) return; try { this.frame(n); } catch (e) { const m = String((e as Error)?.stack ?? e); if (this.errors.length < 5 && !this.errors.includes(m)) { this.errors.push(m); console.error(e); } } }; requestAnimationFrame(f); }
  frame(now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; this.frames++; if (dt > 0) this.fps += (1 / dt - this.fps) * 0.04;
    vol.music = settings.music / 10; vol.fx = settings.sfx / 10; vol.crowd = settings.crowd / 10; if (this.frames % 30 === 0 && audioReady()) setVolumes();
    this.pollPad(now); const fb = this.fb; fb.clip();
    if (this.wipe > 0) {
      this.wipe += dt * 2.6; if (this.wipe >= 1 && this.next) { const n = this.next; this.next = null; n(); }
      if (this.next) { this.render(fb); this.curtain(fb, this.wipe); } else { if (this.top) { this.top.t += dt; this.top.update(dt, now); } this.render(fb); this.curtain(fb, this.wipe); if (this.wipe >= 2) this.wipe = 0; }
    } else { const s = this.top; if (s) { s.t += dt; s.update(dt, now); } this.render(fb); }
    this.sg.putImageData(this.img, 0, 0); const g = this.g;
    if (this.midc) { const m = this.midc, mg = m.getContext('2d')!; mg.imageSmoothingEnabled = false; mg.drawImage(this.src, 0, 0, m.width, m.height); g.imageSmoothingEnabled = true; g.drawImage(m, 0, 0, this.cv.width, this.cv.height); }
    else { g.imageSmoothingEnabled = false; g.drawImage(this.src, 0, 0, this.cv.width, this.cv.height); }
    this.root.classList.toggle('crt', settings.crt);
    const p = this.top?.pads(); if (p) { const key = Object.values(p).join('|'); if (key !== this.lab) { this.lab = key; for (const k of ['A', 'B', 'C', 'run', 'back'] as const) { const e = this.btn[k]; e.firstElementChild!.textContent = p[k]; e.classList.toggle('off', !p[k]); } } }
  }
  private render(fb: FB) { const s = this.top; if (!s) return; s.hot = []; fb.clip(); s.draw(fb); fb.clip(); }
  /** Slanted television wipe in the channel colours. */
  private curtain(fb: FB, k: number) {
    void this.snap; const cols = [0xf0b020, 0xe04028, 0x28408c, 0x101830].map(rgb), run = W + 130;
    for (let y = 0; y < H; y++) { const sk = (y - H / 2) * 0.35; if (k < 1) { const e = -90 + run * k - sk; fb.rect(0, y, e, 1, cols[3]); fb.rect(e, y, 14, 1, cols[2]); fb.rect(e + 14, y, 10, 1, cols[1]); fb.rect(e + 24, y, 8, 1, cols[0]); fb.rect(e + 32, y, 1, 1, INK); } else { const e = -90 + run * (k - 1) - sk; fb.rect(e + 32, y, W, 1, cols[3]); fb.rect(e + 18, y, 14, 1, cols[2]); fb.rect(e + 8, y, 10, 1, cols[1]); fb.rect(e, y, 8, 1, cols[0]); } }
  }
}
