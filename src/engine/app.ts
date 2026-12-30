import { FB, H, rgb, W } from './fb';
import { clearTextCache } from './font';
import type { View3 } from '../three/view';
import { saveSettings, settings } from './store';
import { audioReady, setVolumes, sfx, unlock, vol } from '../audio/audio';

export type Act = 'up' | 'down' | 'left' | 'right' | 'A' | 'B' | 'C' | 'run' | 'back' | 'pause' | 'replay' | 'cam';
export interface KeyEv { a: Act; down: boolean; t: number; rep?: boolean }
export interface Pads { A: string; B: string; C: string; run: string; back: string }
export const MENU_PADS: Pads = { A: 'OK', B: 'BACK', C: '', run: '', back: '' };
interface Hot { x: number; y: number; w: number; h: number; f: (x: number) => void }

export abstract class Scene {
  app!: App; t = 0; hot: Hot[] = [];
  enter() { /* */ } leave() { /* */ }
  /** nothing is moving that matters: the picture may change size now */ get calm() { return true; }
  /** another scene has been put on top, or taken away again */ veil(_on: boolean) { /* */ }
  /** the page has gone to the background */ hide() { /* */ }
  update(_dt: number, _now: number) { /* */ }
  abstract draw(fb: FB): void;
  /** draws the 3D picture behind the interface; false = leave the last one */
  picture(v: View3, dt: number): void { this.app.backdrop(v, dt); }
  key(_e: KeyEv) { /* */ }
  pads(): Pads { return MENU_PADS; }
  /** true = keep the thumb pad on screen; menus are tapped directly */ padded = false; /** true = the picture fills the screen on a phone too, and the scene brings its own controls */ full = false;
  tapAny(_x: number, _y: number): boolean { return false; }
  /** register a tappable area for this frame */
  touch(x: number, y: number, w: number, h: number, f: (x: number) => void) { this.hot.push({ x, y, w, h, f }); }
}
const KEYS: Record<string, Act> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  KeyZ: 'A', Enter: 'A', KeyX: 'B', Backspace: 'B', KeyC: 'C', Space: 'run', KeyV: 'back', Escape: 'pause', KeyP: 'pause', KeyR: 'replay', KeyQ: 'cam',
};
/** The player's own keys win over the standard ones; arrows, Enter and Escape always work. */
export function actFor(code: string): Act | undefined { for (const [a, c] of Object.entries(settings.keys)) if (c === code) return a as Act; const d = KEYS[code]; return d && settings.keys[d] && !/^(Arrow|Enter|Escape)/.test(code) ? undefined : d; }
export const keyFor = (a: Act) => settings.keys[a] ?? Object.keys(KEYS).find(k => KEYS[k] === a)!;
const PAD: [number, Act][] = [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'run'], [5, 'run'], [4, 'back'], [9, 'pause'], [8, 'replay'], [10, 'cam'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

export class App {
  fb: FB; stack: Scene[] = []; held = new Set<Act>(); fps = 60; frames = 0; private wipe = 0; private next: (() => void) | null = null;
  private cv: HTMLCanvasElement; readonly glc: HTMLCanvasElement; private last = 0; private view = { x: 0, y: 0, s: 1 }; private btn: Record<string, HTMLElement> = {}; private padState: boolean[] = []; private lab = ''; touchUI = false; scale = 1; /** next key press goes here instead (key set-up) */ capture: ((code: string) => void) | null = null; errors: string[] = [];
  /** menu backdrop, set by the menus */ backdrop: (v: View3, dt: number) => void = () => { /* */ }; private org = { x: 0, y: 0 }; private dpr = 1; private pw = 1; private ph = 1;
  constructor(readonly root: HTMLElement, readonly v3: View3) {
    this.glc = v3.canvas; this.glc.id = 'gl'; root.appendChild(this.glc); this.cv = document.createElement('canvas'); this.cv.id = 'tv'; this.fb = new FB(this.cv); root.appendChild(this.cv); this.controls(); this.listen(); this.layout(); document.fonts?.addEventListener?.('loadingdone', () => clearTextCache());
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
    const dpr = (this.dpr = Math.min(window.devicePixelRatio || 1, 2.5)), vw = window.innerWidth, vh = window.innerHeight, portrait = vh > vw * 1.05, box = this.root; box.classList.toggle('portrait', portrait); box.classList.toggle('touch', this.touchUI); box.classList.toggle('full', (this.wasFull = !!this.top?.full));
    const cs = getComputedStyle(box), inset = (n: string) => { const e = document.getElementById('probe') ?? (() => { const q = document.createElement('div'); q.id = 'probe'; box.appendChild(q); return q; })(); void cs; return parseFloat(getComputedStyle(e).getPropertyValue(n)) || 0; }, sl = inset('padding-left'), sr = inset('padding-right'), st = inset('padding-top');
    const pw = (this.pw = vw), ph = (this.ph = portrait && !this.top?.full ? Math.round(vh * 0.56) : vh), s = Math.min(pw / W, ph / H), ox = (pw - W * s) / 2, oy = (ph - H * s) / 2; for (const c of [this.cv, this.glc]) { c.style.width = pw + 'px'; c.style.height = ph + 'px'; c.style.left = '0px'; c.style.top = '0px'; } this.cv.width = Math.round(pw * dpr); this.cv.height = Math.round(ph * dpr); this.sharp();
    this.scale = s; this.org = { x: ox, y: oy }; this.view = { x: ox, y: oy, s }; const f = this.fb; f.fl = -ox / s; f.fr = W + ox / s; f.ft = -oy / s; f.fb = H + oy / s; f.l = f.fl + sl / s; f.r = f.fr - sr / s; f.t = f.ft + (portrait ? st / s : 0); f.b = f.fb; f.touch = this.touchUI && !portrait; box.style.setProperty('--below', ph + 'px'); box.style.setProperty('--ptop', ox > 58 ? '8px' : '46px');
  }
  private wasFull = false; private seen: Scene | undefined;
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
    window.addEventListener('pointerdown', e => { unlock(); window.focus(); if (e.pointerType !== 'mouse' && !this.touchUI) { this.touchUI = true; this.layout(); } }, { capture: true });
    this.cv.addEventListener('pointerdown', e => { e.preventDefault(); this.tap((e.clientX - this.view.x) / this.view.s, (e.clientY - this.view.y) / this.view.s); });
    for (const n of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'dblclick', 'contextmenu', 'selectstart']) this.root.addEventListener(n, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    if (matchMedia('(pointer: coarse)').matches) this.touchUI = true;
  }
  /** a place on the interface grid, in page pixels */
  grid(x: number, y: number): [number, number] { return [this.view.x + x * this.view.s, this.view.y + y * this.view.s]; }
  tap(x: number, y: number) {
    if (this.next || !this.top) return; const s = this.top;
    for (let i = s.hot.length - 1; i >= 0; i--) { const h = s.hot[i]; if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) { h.f(x); return; } }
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
  start() { this.last = performance.now(); const f = (n: number) => { if (this.manual) return; try { this.frame(n); } catch (e) { const m = String((e as Error)?.stack ?? e); if (this.errors.length < 5 && !this.errors.includes(m)) { this.errors.push(m); console.error(e); } } }; this.v3.gl.setAnimationLoop(f); }
  frame(now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; this.frames++; if (dt > 0) this.fps += (1 / dt - this.fps) * 0.04;
    this.v3.shake = settings.still ? 0 : settings.shake / 10; vol.music = settings.music / 10; vol.fx = settings.sfx / 10; vol.crowd = settings.crowd / 10; if (this.frames % 30 === 0 && audioReady()) setVolumes();
    if (this.top !== this.seen) { this.seen?.veil(true); this.seen = this.top; this.seen?.veil(false); } if (!!this.top?.full !== this.wasFull) this.layout(); this.pollPad(now); const fb = this.fb; fb.begin(this.scale * this.dpr, this.org.x * this.dpr, this.org.y * this.dpr); this.v3.world.excite *= Math.exp(-dt * 0.6);
    if (this.wipe > 0) {
      this.wipe += dt * 2.6; if (this.wipe >= 1 && this.next) { const n = this.next; this.next = null; n(); }
      if (this.next) { this.render(fb, 0); this.curtain(fb, this.wipe); } else { if (this.top) { this.top.t += dt; this.top.update(dt, now); } this.render(fb, dt); this.curtain(fb, this.wipe); if (this.wipe >= 2) this.wipe = 0; }
    } else { const s = this.top; if (s) { s.t += dt; s.update(dt, now); } this.render(fb, dt); }
    if (!this.manual) this.pace(dt);
    const p = this.top?.pads(); if (p) { if (this.root.classList.contains('menus') === this.top!.padded) this.root.classList.toggle('menus', !this.top!.padded); const key = Object.values(p).join('|'); if (key !== this.lab) { this.lab = key; this.root.classList.toggle('watch', p.A === 'SKIP'); for (const k of ['A', 'B', 'C', 'run', 'back'] as const) { const e = this.btn[k]; e.firstElementChild!.textContent = p[k]; e.classList.toggle('off', !p[k]); } } }
  }
  private render(fb: FB, dt: number) { const s = this.top; if (!s) return; s.hot = []; s.picture(this.v3, dt); fb.clip(); s.draw(fb); fb.clip(); }
  /** How sharp, and with how much light work. The device starts at the top (or where it settled last time) and only ever steps down, once,
   *  between balls. It used to hunt up and down in the middle of a ball, and each change of size was a visible jolt. */
  private static readonly RUNG = { phone: [2.4, 2, 1.7, 1.4], big: [2, 1.75, 1.5, 1.2] }; private dts: number[] = []; private before = 0; private stuck = false; private due = false;
  private pace(dt: number) {
    if (settings.quality !== 1 || this.stuck || dt <= 0 || document.hidden) return; if (this.t0++ < 40) return; if (dt < 0.09) this.dts.push(dt); if (this.dts.length >= 150) { const d = this.dts.sort((a, b) => a - b), mid = d[75], most = d[120]; this.dts = []; this.due = mid > 1 / 50 || most > 1 / 40; if (this.due && this.before && mid > this.before * 0.93) { /* stepping down did not help: the browser itself holds the rate (a phone saving power, a busy page) */ this.stuck = true; this.due = false; settings.rung = Math.max(0, settings.rung - 1); saveSettings(); this.want = settings.rung; this.go = true; } else if (this.due) this.before = mid; }
    if ((this.due || this.go) && (this.top?.calm ?? true)) { if (this.due) { if (settings.rung >= 3) { this.stuck = true; this.due = false; return; } settings.rung++; saveSettings(); } this.due = this.go = false; this.apply(); this.t0 = 0; this.dts = []; }
  } private t0 = 0; private go = false; private want = 0;
  private apply() { const v = this.v3, q = settings.quality, phone = matchMedia('(pointer: coarse)').matches, r = q === 0 ? 3 : q === 2 ? 0 : settings.rung; void this.want; v.lens.cheap = r > 2; v.setDetail(r > 1, q === 0 ? 1 : phone ? (q === 2 ? 2 : 1) : r > 0 ? 1 : 2); v.quality = 1; this.sharp(); }
  requality() { this.v3.shake = settings.shake / 10; this.stuck = false; this.before = 0; this.apply(); this.t0 = 0; }
  /** 3D pixels per page pixel */
  private sharp() { const phone = matchMedia('(pointer: coarse)').matches, r = settings.quality === 0 ? 3 : settings.quality === 2 ? 0 : settings.rung; this.v3.size(this.pw, this.ph, Math.min(Math.max(1, window.devicePixelRatio || 1), App.RUNG[phone ? 'phone' : 'big'][r])); }
  /** Slanted television wipe in the channel colours. */
  private curtain(fb: FB, k: number) { if (settings.still) { fb.clear(0x0b1230, k < 1 ? k : 2 - k); return; } const w = fb.fr - fb.fl, h = fb.fb - fb.ft, sk = h * 0.18, run = w + 60 + sk * 2, e = fb.fl - 30 - sk + run * (k < 1 ? k : k - 1), P = (a: number, b: number, c: number) => fb.poly([a + sk, fb.ft, b + sk, fb.ft, b - sk, fb.fb, a - sk, fb.fb], rgb(c)); if (k < 1) { P(fb.fl - 90 - sk, e, 0x0b1230); P(e, e + 9, 0x28408c); P(e + 9, e + 16, 0xe04028); P(e + 16, e + 22, 0xffd21e); } else { P(e + 22, fb.fr + 90 + sk, 0x0b1230); P(e + 13, e + 22, 0x28408c); P(e + 6, e + 13, 0xe04028); P(e, e + 6, 0xffd21e); } }
}
