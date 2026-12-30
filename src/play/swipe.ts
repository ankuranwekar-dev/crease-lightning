// One finger, one flick. The stroke starts the moment the finger has clearly moved; how far it gets in the next few hundredths of a
// second says how hard. A tap that does not move is a block. Distances are measured in a phone's own scale, so every screen feels the same.
export interface Flick { /** degrees on the screen: 0 up, + to the right */ dir: number; pow: number; /** when the finger set off (event time) */ t: number }
export const NOTCH = 0.55; /** above this the ball goes in the air */
const START = 24, HOLD = 62, SOFT = 46, HARD = 205;
export class Swipe {
  private id = -1; private pts: { x: number; y: number; t: number }[] = []; private down = 0; private set: { x: number; y: number; t: number; dir: number } | null = null; private timer = 0; private spent = false; /** the finger's line on the screen, for drawing */ trail: { x: number; y: number; t: number }[] = [];
  constructor(private el: HTMLElement, private cb: { flick: (f: Flick) => void; tap: (t: number) => void; touch: (e: PointerEvent) => boolean }) {
    el.addEventListener('pointerdown', this.start); el.addEventListener('pointermove', this.move); el.addEventListener('pointerup', this.end); el.addEventListener('pointercancel', this.end);
  }
  private unit() { return Math.min(window.innerWidth, window.innerHeight) / 393; }
  private start = (e: PointerEvent) => { if (this.id >= 0 && e.pointerId !== this.id) return; e.preventDefault(); if (this.cb.touch(e)) return; this.id = e.pointerId; try { this.el.setPointerCapture(e.pointerId); } catch { /* a finger that is already gone */ } this.pts = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]; this.trail = [...this.pts]; this.down = e.timeStamp; this.set = null; this.spent = false; };
  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return; const all = e.getCoalescedEvents?.() ?? []; for (const q of all.length ? all : [e]) { this.pts.push({ x: q.clientX, y: q.clientY, t: q.timeStamp }); this.trail.push(this.pts[this.pts.length - 1]); if (this.spent) continue; const u = this.unit(), n = this.pts[this.pts.length - 1];
      if (!this.set) { while (this.pts.length > 2 && this.pts[0].t < n.t - 130) this.pts.shift(); /* a thumb may rest on the glass: only quick movement counts */ const a = this.pts[0], d = Math.hypot(n.x - a.x, n.y - a.y); if (d >= START * u) { this.set = { x: a.x, y: a.y, t: n.t, dir: 0 }; this.timer = window.setTimeout(() => this.go(), HOLD); } }
      else if (n.t - this.set.t >= HOLD) this.go(); }
  };
  private go() { if (!this.set || this.spent) return; clearTimeout(this.timer); this.spent = true; const s = this.set, n = this.pts[this.pts.length - 1], u = this.unit(), l = Math.hypot(n.x - s.x, n.y - s.y) / u; this.cb.flick({ dir: (Math.atan2(n.x - s.x, s.y - n.y) * 180) / Math.PI, pow: Math.max(0, Math.min(1, (l - SOFT) / (HARD - SOFT))), t: s.t }); }
  private end = (e: PointerEvent) => { if (e.pointerId !== this.id) return; this.id = -1; if (this.set) this.go(); else if (!this.spent && e.type === 'pointerup' && e.timeStamp - this.down < 420) this.cb.tap(this.down); this.set = null; };
  free() { clearTimeout(this.timer); this.el.removeEventListener('pointerdown', this.start); this.el.removeEventListener('pointermove', this.move); this.el.removeEventListener('pointerup', this.end); this.el.removeEventListener('pointercancel', this.end); }
}
