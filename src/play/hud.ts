import type { BallSim } from '../sim/ball';
import { CY } from '../sim/field';
import { bolt, el, press, put } from './dom';
import type { PowerId } from './powers';
import { NOTCH } from './swipe';
// What the player reads while he plays. Numbers first: score, what is needed, what is left.
export interface Strip { code: string; score: string; overs: string; need: number; left: number; label: string; part: number; time: number; pips: string[]; slots: number; bowler: string; kind: string; hot?: boolean; /** the other side is batting */ them?: boolean }
export class Hud {
  readonly root = el(`<div class="play" role="application" aria-label="Cricket: flick to bat">
    <div class="pad"></div>
    <header>
      <div class="lb"><button class="ic pause" aria-label="Pause"><i></i><i></i></button></div>
      <div class="strip"><div class="sc"><b></b><strong></strong><span></span></div><p class="who"><b></b><span></span></p><div class="nd"><strong></strong><span></span></div><div class="rail"><i></i><u></u></div></div>
    </header>
    <div class="pips" aria-hidden="true"></div>
    <button class="cam" aria-label="Change the camera angle"><svg viewBox="0 0 24 24"><path d="M3 7.5A1.5 1.5 0 0 1 4.500 6H7l1.500-2h7L17 6h2.500A1.500 1.500 0 0 1 21 7.500v10a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500zM12 8.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg><span><small>Camera</small><b></b></span></button>
    <div class="wind" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 5 12h4.500v10h5V12H19z"/></svg><span></span></div>
    <div class="powers"></div>
    <div class="intro" hidden><p></p><b></b><span></span><em>Tap to skip</em></div><div class="pop" aria-live="polite"></div>
    <p class="say"></p>
    <footer>
      <div class="mv"><button class="ic l" aria-label="Move left"><svg viewBox="0 0 20 20"><path d="M13 3 5 10l8 7z"/></svg></button><button class="ic r" aria-label="Move right"><svg viewBox="0 0 20 20"><path d="m7 3 8 7-8 7z"/></svg></button><em>Move</em></div>
      <div class="pw"><div class="ch">${bolt.repeat(5)}<em></em></div><div class="bar"><i></i><u style="left:${NOTCH * 100}%"></u></div><p><span>Ground</span><span>Air</span></p></div>
      <canvas class="map" width="208" height="208" aria-hidden="true"></canvas>
    </footer>
    <div class="bl"><div class="chips"></div><div class="row"><div class="opt"><button class="fd"><small>Field</small><b></b></button><button class="sd"><small>Side</small><b></b></button></div><button class="go bw">Bowl</button></div></div>
    <div class="sheet" hidden></div></div>`);
  readonly pad = this.root.querySelector<HTMLElement>('.pad')!; private q = (s: string) => this.root.querySelector<HTMLElement>(s)!; private last = ''; private pipKey = ''; private g = this.q('.map') as HTMLCanvasElement; private popT = 0;
  constructor(cb: { pause: () => void; move: (d: number) => void; view: () => void; bowl: () => void; field: () => void; side: () => void; type: (i: number) => void; power: (id: PowerId) => void }) { this.use = cb.power; press(this.q('.pause'), cb.pause); press(this.q('.cam'), cb.view); press(this.q('.bw'), cb.bowl); press(this.q('.fd'), cb.field); press(this.q('.sd'), cb.side); this.type = cb.type; for (const [s, d] of [['.l', -1], ['.r', 1]] as [string, number][]) { const b = this.q('.mv ' + s); b.addEventListener('pointerdown', e => { e.stopPropagation(); cb.move(d); }); b.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') cb.move(d); }); } }
  strip(s: Strip) {
    const k = [s.score, s.overs, s.need, s.left, s.label, s.code, s.bowler, s.kind].join('|'); if (k !== this.last) { this.last = k; put(this.q('.sc b'), s.code); put(this.q('.sc strong'), s.score); put(this.q('.sc span'), s.overs); put(this.q('.nd strong'), String(Math.max(0, s.need))); put(this.q('.nd span'), s.label); put(this.q('.who b'), s.bowler); put(this.q('.who span'), s.kind); this.q('.nd').classList.toggle('hot', !!s.hot); this.root.classList.toggle('them', !!s.them); }
    this.q('.rail i').style.transform = `scaleX(${Math.min(1, s.part).toFixed(3)})`; this.q('.rail u').style.left = `${(s.time * 100).toFixed(1)}%`;
    const p = s.pips.join() + '/' + s.slots; if (p !== this.pipKey) { this.pipKey = p; const n = Math.max(s.slots, s.pips.length); this.q('.pips').innerHTML = Array.from({ length: n }, (_, i) => { const v = s.pips[i]; return `<i class="${v === undefined ? (i === s.pips.length ? 'now' : '') : v === 'W' ? 'w' : v === '4' ? 'f' : v === '6' ? 's' : v === '0' ? 'z' : 'r'}">${v === undefined ? '' : v === '0' ? '' : v}</i>`; }).join(''); }
  }
  /** the fly-over that opens a job: the ground's name, the job and what it asks; null puts it away */
  intro(c: { ground: string; job: string; ask: string; tint: number } | null) {
    const e = this.q('.intro'); e.hidden = !c; this.root.classList.toggle('flying', !!c); if (!c) return; put(e.querySelector('b'), c.ground); put(e.querySelector('p'), c.job); put(e.querySelector('span'), c.ask); e.style.setProperty('--c', `#${c.tint.toString(16).padStart(6, '0')}`);
  }
  camera(name: string) { put(this.q('.cam b'), name); }
  private use: (id: PowerId) => void = () => { /* */ }; private powerKey = '';
  /** the powers that can be used now */
  powers(list: { id: PowerId; name: string; n: number; left: number; icon: string; c: number }[]) {
    const k = list.map(p => `${p.id}${p.n}.${p.left}`).join(); if (k === this.powerKey) return; this.powerKey = k; const box = this.q('.powers'); box.innerHTML = '';
    for (const p of list) { const b = el(`<button class="${p.left ? 'on' : p.n ? '' : 'none'}" style="--c:#${p.c.toString(16).padStart(6, '0')}" aria-label="${p.name}: ${p.left ? `on for ${p.left} more balls` : `${p.n} in the bag`}">${p.icon}<b>${p.left || p.n}</b></button>`); press(b, () => this.use(p.id)); box.appendChild(b); }
  }
  /** the wind, as an arrow the way it blows on the screen */
  wind(wx: number, wy: number, heading: 1 | -1) {
    const e = this.q('.wind'), v = Math.sqrt(wx * wx + wy * wy); if (e.hidden !== v < 0.5) e.hidden = v < 0.5; if (v < 0.5) return; put(e.querySelector('span'), `${Math.round(v * 3.6)} km/h`);
    (e.firstElementChild as HTMLElement).style.transform = `rotate(${Math.round((Math.atan2(wx * heading, wy * heading) * 180) / Math.PI)}deg)`;
  }
  /** a word that hits the middle of the screen */
  pop(big: string, small = '', cls = '') { const p = this.q('.pop'); p.innerHTML = ''; const e = el(`<div class="${cls}"><strong></strong><span></span></div>`); put(e.querySelector('strong'), big); put(e.querySelector('span'), small); p.appendChild(e); this.popT = performance.now(); }
  clearPop(after = 0) { if (this.popT && performance.now() - this.popT > after) { this.q('.pop').innerHTML = ''; this.popT = 0; } }
  say(s: string, cls = '') { const p = this.q('.say'); put(p, s); p.className = 'say ' + cls; if (cls) { void p.offsetWidth; p.classList.add('brief'); } }
  power(k: number | null) { const i = this.q('.pw .bar i'); i.style.transform = `scaleX(${(k ?? 0).toFixed(3)})`; this.q('.pw').classList.toggle('air', (k ?? 0) > NOTCH); }
  charge(n: number, mult: number) { this.q('.pw .ch').className = 'ch n' + n + (n >= 5 ? ' full' : ''); [...this.root.querySelectorAll('.ch .bolt')].forEach((b, i) => b.classList.toggle('on', i < n)); put(this.q('.pw .ch em'), mult > 1 ? `×${mult}` : ''); }
  private type: (i: number) => void = () => { /* */ };
  /** the deliveries this bowler has, and the settings beside them */
  balls(names: string[], on: number, field: string, side: string) { const c = this.q('.chips'); c.innerHTML = ''; names.forEach((n, i) => { const b = el(`<button class="${i === on ? 'on' : ''}"></button>`); b.textContent = n.charAt(0) + n.slice(1).toLowerCase(); press(b, () => this.type(i)); c.appendChild(b); }); put(this.q('.fd b'), field); put(this.q('.sd b'), side); }
  /** 'bat' = flick; 'bowl' = aim; 'tap' = running in; 'look' = only watching */
  mode(m: 'bat' | 'bowl' | 'tap' | 'look' | 'cut' | 'end') { if (this.root.dataset.mode !== m) this.root.dataset.mode = m; }
  /** the field from above, turned the way the batter looks: up is straight back past the bowler */
  map(sim: BallSim, o: { aim: number | null; line: [number, number][]; heading?: 1 | -1; marks?: { x: number; y: number; r: number; lit: boolean }[]; drone?: { x: number; y: number } | null }) {
    const c = this.g.getContext('2d')!, S = 208, g = sim.s.ground, H = o.heading ?? 1, k = 92 / Math.max(g.rx, g.ry), P = (x: number, y: number): [number, number] => [S / 2 + x * k * H, S / 2 - (y - CY) * k * H]; c.clearRect(0, 0, S, S);
    c.beginPath(); c.ellipse(S / 2, S / 2, g.rx * k + 7, g.ry * k + 7, 0, 0, 7); c.fillStyle = 'rgba(6,10,28,.72)'; c.fill(); c.beginPath(); c.ellipse(S / 2, S / 2, g.rx * k, g.ry * k, 0, 0, 7); c.fillStyle = '#1f6a37'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2.5; c.stroke(); c.save(); c.setLineDash([5, 6]); c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); const [ax, ay] = P(0, H === 1 ? 20.1 : 0), [, by] = P(0, H === 1 ? 0 : 20.1), R = 27.4 * k; c.arc(ax, ay, R, Math.PI, 0); c.arc(ax, by, R, 0, Math.PI); c.closePath(); c.stroke(); c.restore();
    const [px, py] = P(0, H === 1 ? 20.1 : 0); c.fillStyle = '#e4cf9c'; c.fillRect(px - 3.5, py, 7, 20.1 * k); const [bx, by2] = P(0, 1.2);
    if (o.aim !== null) { const a = ((o.aim * 1 + (H === 1 ? 0 : 180) - 90) * Math.PI) / 180; c.beginPath(); c.moveTo(bx, by2); c.arc(bx, by2, 74, a - 0.2, a + 0.2); c.closePath(); c.fillStyle = 'rgba(255,210,30,.55)'; c.fill(); }
    if (o.line.length > 1) { c.beginPath(); o.line.forEach(([x, y], i) => { const q = P(x, y); if (i) c.lineTo(...q); else c.moveTo(...q); }); c.strokeStyle = '#ffd21e'; c.lineWidth = 3; c.stroke(); }
    for (const m of o.marks ?? []) { const [x, y] = P(m.x * sim.hand, m.y); c.beginPath(); c.arc(x, y, Math.max(9, m.r * k), 0, 7); c.fillStyle = m.lit ? 'rgba(90,255,168,.85)' : 'rgba(255,210,30,.8)'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); }
    if (o.drone) { const [x, y] = P(o.drone.x * sim.hand, o.drone.y); c.fillStyle = '#58f0ff'; c.strokeStyle = '#071022'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 10); c.lineTo(x + 10, y); c.lineTo(x, y + 10); c.lineTo(x - 10, y); c.closePath(); c.fill(); c.stroke(); }
    sim.fielders.forEach(f => { const [x, y] = P(f.x, f.y); c.beginPath(); c.arc(x, y, 5.4, 0, 7); c.fillStyle = '#071022'; c.fill(); c.beginPath(); c.arc(x, y, 4, 0, 7); c.fillStyle = '#ff6a4a'; c.fill(); }); for (const r of sim.runners) { const [x, y] = P(0, r.y); c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.fillStyle = '#8fe3ff'; c.fill(); }
    if (sim.liveT >= 0) { const [x, y] = P(sim.ball.x, sim.ball.y); c.beginPath(); c.arc(x, y, 5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#071022'; c.stroke(); }
  }
  get sheet() { return this.q('.sheet'); }
  open(e: HTMLElement) { const s = this.sheet; s.innerHTML = ''; s.appendChild(e); s.hidden = false; } close() { this.sheet.hidden = true; this.sheet.innerHTML = ''; }
}
