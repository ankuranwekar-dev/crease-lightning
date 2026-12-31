import { KeyEv, Pads, Scene } from '../engine/app';
import { FB, hexCss } from '../engine/fb';
import { settings } from '../engine/store';
import { playMusic, setCrowd, sfx } from '../audio/audio';
import { ARENA } from '../data/grounds';
import { TEAMS, teamById } from '../data/teams';
import { pitchAt } from '../sim/env';
import type { View3 } from '../three/view';
import { ChaseScene, type Go } from './chase';
import { bolt, el, hex, num, press, put } from './dom';
import { goals, starRow } from './sheets';
import { BATS, floorsWon, keepMe, me, nextBat, starsOf, streakNow, today, topFloor, TRIES } from './progress';
import { daily, dayKey, floor, FLOORS, LEVELS, matchStage, OVERS, Stage, sudden } from './stages';
import type { App } from '../engine/app';
// Home: tonight's chase first, then the tower, sudden death, and the full game behind them.
const lum = (h: number) => 0.3 * ((h >> 16) & 255) + 0.59 * ((h >> 8) & 255) + 0.11 * (h & 255);
const gear = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M10.2 2h3.6l.5 2.7 1.6.7 2.3-1.6 2.5 2.5-1.6 2.3.7 1.6 2.7.5v3.6l-2.7.5-.7 1.6 1.6 2.3-2.5 2.5-2.3-1.6-1.6.7-.5 2.7h-3.6l-.5-2.7-1.6-.7-2.3 1.6-2.5-2.5 1.6-2.3-.7-1.6-2.7-.5v-3.6l2.7-.5.7-1.6-1.6-2.3 2.5-2.5 2.3 1.6 1.6-.7zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>';
const LOOK = { ground: ARENA, pitchType: 'flat' as const, pitch: pitchAt('flat', 4), night: true, overcast: false, test: false, circle: true };
/** a slow flight round the arena at dusk */
export function arenaPicture(v: View3, t: number, dt: number) {
  const tall = window.innerHeight > window.innerWidth, a = settings.still ? 3.05 : 3.0 + Math.sin(t * 0.07) * 0.32, R = 46; const k = teamById(me.team).kit, C = v.world.city; C.climbed = floorsWon() / FLOORS;
  v.cut([], { bat: k, bowl: k, whites: false }, LOOK, tall ? { x: Math.sin(a) * R, y: 8 + Math.cos(a) * R, z: 7.5, tx: 4, ty: 60, tz: 8, fov: 62, exact: true } : { x: Math.sin(a) * R, y: 8 + Math.cos(a) * R, z: 6.5, tx: 38, ty: 60, tz: 17, fov: 46, exact: true }, t); v.render(dt, 0, 10, 30);
}
export const go = (app: App): Go => ({ home: () => app.set(new HomeScene()), play: s => app.set(new ChaseScene(s.kind === 'tower' ? floor(s.floor!, 1 + Math.floor(Math.random() * 5000)) : s, go(app))) }); // a floor is never the same twice; the daily chase always is
let full: () => Scene, setup: () => Scene; /** the older menus tell this file about themselves, so that neither has to load the other first */ export const link = (a: () => Scene, b: () => Scene) => { full = a; setup = b; };
export class HomeScene extends Scene {
  full = true; private root = el('<div class="homes"></div>'); private day = dayKey(); private flash = 6;
  enter() { if (!this.root.isConnected) this.app.root.appendChild(this.root); this.home(); this.app.v3.lens.crisp = true; playMusic('menu'); setCrowd(1, 0); this.app.v3.world.city.write(String(daily(this.day).need)); this.app.v3.world.city.ribbon('CREASE LIGHTNING', 'SKYLINE ARENA'); }
  leave() { this.root.remove(); this.app.v3.lens.crisp = false; setCrowd(0); } veil(on: boolean) { this.root.hidden = on; } pads(): Pads { return { A: '', B: '', C: '', run: '', back: '' }; }
  private start(s: Stage) { sfx('ok'); go(this.app).play(s); }
  private home() {
    const d = daily(this.day), T = today(this.day), left = TRIES - T.tries, s = streakNow(this.day), f = topFloor(), F = floor(f), won = floorsWon(), doneAll = left <= 0 || T.best?.stars === 3, P = me.pick, q = (x: string) => this.root.querySelector<HTMLElement>(x)!;
    const seg = (n: string, L: readonly (string | number)[], on: number) => `<div class="seg ${n}" role="radiogroup">${L.map((t, i) => `<button role="radio" aria-checked="${i === on}" data-i="${i}" class="${i === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    this.root.innerHTML = `<div class="top"><h1 class="mark">Crease <b>Lightning</b></h1><div class="quick"><button class="badge c" aria-label="Your team: ${teamById(me.team).name}. Change team" style="--a:${hex(teamById(me.team).kit.shirt)};--b:${hex(teamById(me.team).kit.shirt2)};--t:${lum(teamById(me.team).kit.shirt) > 140 ? '#070b1c' : '#fff'}">${teamById(me.team).code}</button><button class="chip b" aria-label="${num(me.volts)} volts. Choose your bat">${bolt}<span>${num(me.volts)}</span><small>Bats</small></button><button class="gear o" aria-label="Settings">${gear}</button></div></div>
      <div class="main"><section class="box play1"><div class="row"><h2>Play a match</h2><span class="rec"></span></div><label>Overs</label>${seg('ov', OVERS, OVERS.indexOf(P.overs as 2))}<label>Level</label>${seg('lv', LEVELS, P.level)}<label>You start</label>${seg('st', ['Batting', 'Bowling'], P.bat ? 0 : 1)}<button class="go">Play</button><button class="more m">World Cup, Tests and Nets</button></section>
      <div class="trio"><button class="box d"><h3>Tonight's chase</h3><p></p><span class="stat"></span></button><button class="box t"><h3>The Tower</h3><p></p><span class="stat">Floor ${f}</span></button><button class="box s"><h3>Sudden Death</h3><p>One wicket</p><span class="stat">${me.sudden.runs ? 'Best ' + me.sudden.runs : 'New'}</span></button></div></div>`;
    const rec = () => { const r = me.matches[`${me.pick.level}-${me.pick.overs}`]; put(q('.rec'), r ? `Won ${r.w} of ${r.w + r.l}` : 'Not played yet'); }; rec();
    const pick = (n: string, set: (i: number) => void) => this.root.querySelectorAll<HTMLElement>(`.${n} button`).forEach(b => press(b, () => { set(Number(b.dataset.i)); keepMe(); sfx('move'); this.root.querySelectorAll(`.${n} button`).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); rec(); }));
    pick('ov', i => { me.pick.overs = OVERS[i]; }); pick('lv', i => { me.pick.level = i as 0 | 1 | 2; }); pick('st', i => { me.pick.bat = i === 0; });
    press(q('.play1 .go'), () => this.start(matchStage(me.pick.level, me.pick.overs, me.pick.bat, 1 + Math.floor(Math.random() * 9e5), me.team)));
    put(q('.d p'), doneAll ? (T.best?.won ? 'Won. Back tomorrow' : 'Back tomorrow') : `${d.need} from ${d.balls} balls`); put(q('.d .stat'), s > 0 ? `${s} day${s === 1 ? '' : 's'}` : `${left} tries`); put(q('.t p'), won ? `${won} of ${FLOORS} lit` : 'Fifty floors');
    press(q('.d'), () => { if (doneAll) this.start(F); else this.start(d); }); press(q('.t'), () => { sfx('ok'); this.tower(); }); press(q('.s'), () => this.start(sudden(1 + Math.floor(Math.random() * 9e5)))); press(q('.b'), () => { sfx('move'); this.bats(); }); press(q('.c'), () => { sfx('move'); this.teams(); }); press(q('.m'), () => { sfx('ok'); this.app.set(full()); }); press(q('.o'), () => { sfx('ok'); this.app.push(setup(), true); });
  }
  private panel(h: string, lead: string, body: string): HTMLElement { const p = el(`<div class="panel" role="dialog"><div><h2></h2><p class="lead"></p>${body}<button class="alt">Back</button></div></div>`); put(p.querySelector('h2'), h); put(p.querySelector('.lead'), lead); press(p.querySelector('.alt'), () => { sfx('back'); this.home(); }); this.root.appendChild(p); return p; }
  private tower() {
    const top = topFloor(), rows: number[] = []; for (let r = 9; r >= 0; r--) for (let c = 1; c <= 5; c++) rows.push(r * 5 + c); const wide = window.innerWidth > window.innerHeight; if (wide) { rows.length = 0; for (let r = 4; r >= 0; r--) for (let c = 1; c <= 10; c++) rows.push(r * 10 + c); }
    const p = this.panel('The Tower', `${floorsWon()} of ${FLOORS} floors lit, ${starsOf()} stars. Every fifth floor has a boss.`, `<div class="floors">${rows.map(n => `<button data-n="${n}" class="${n === top && !me.floors[n]?.s ? 'now' : me.floors[n]?.s ? 'won' : ''}${n % 5 === 0 ? ' boss' : ''}" ${n > top ? 'disabled' : ''}>${n}<small>${'<i></i>'.repeat(me.floors[n]?.s ?? 0)}</small></button>`).join('')}</div>`);
    p.querySelectorAll<HTMLElement>('.floors button').forEach(b => press(b, () => { sfx('move'); this.brief(floor(Number(b.dataset.n))); }));
  }
  private brief(s: Stage) { const e = el(`<div class="sheet"><div class="card"><h2></h2><p class="l"></p><p><b class="n"></b></p>${starRow(me.floors[s.floor!]?.s ?? 0)}<ul class="goals">${goals(s).map(g => `<li><span>${g}</span></li>`).join('')}</ul><button class="go">Play</button><button class="alt">Back</button></div></div>`); put(e.querySelector('h2'), `${s.floor}. ${s.name}`); put(e.querySelector('.l'), s.line); put(e.querySelector('.n'), `${s.need} from ${s.balls} balls, ${s.wkts} wickets`); press(e.querySelector('.go'), () => this.start(s)); press(e.querySelector('.alt'), () => e.remove()); this.root.appendChild(e); }
  private bats() { const n = nextBat(), p = this.panel('Bats', n ? `${num(n.at - me.volts)} more volts for ${n.name}.` : 'You have them all.', `<div class="bats">${BATS.map((b, i) => `<button data-i="${i}" style="--c:${hex(b.c)}" class="${i === me.bat ? 'on' : ''}" ${b.at > me.volts ? 'disabled' : ''}><i></i><b>${b.name}</b><span>${b.at > me.volts ? num(b.at) + ' volts' : i === me.bat ? 'In your hands' : 'Yours'}</span></button>`).join('')}</div>`); p.querySelectorAll<HTMLElement>('.bats button').forEach(b => press(b, () => { me.bat = Number(b.dataset.i); keepMe(); sfx('ok'); p.remove(); this.bats(); })); }
  private teams() { const p = this.panel('Your team', teamById(me.team).name, `<div class="teams">${TEAMS.map(t => `<button data-t="${t.id}" aria-label="${t.name}" class="${t.id === me.team ? 'on' : ''}" style="--a:${hex(t.kit.shirt)};--b:${hex(t.kit.shirt2)};--t:${lum(t.kit.shirt) > 140 ? '#070b1c' : '#fff'}">${t.code}</button>`).join('')}</div>`); p.querySelectorAll<HTMLElement>('.teams button').forEach(b => press(b, () => { me.team = b.dataset.t!; keepMe(); sfx('ok'); p.remove(); this.teams(); })); }
  key(e: KeyEv) { if (!e.down) return; const B = [...this.root.querySelectorAll<HTMLButtonElement>(this.root.querySelector('.sheet') ? '.sheet button' : this.root.querySelector('.panel') ? '.panel button' : 'button')].filter(b => !b.disabled), i = B.indexOf(document.activeElement as HTMLButtonElement); if (e.a === 'A') { (B[i] ?? this.root.querySelector<HTMLElement>('.sheet .go') ?? this.root.querySelector<HTMLElement>('.floors .now, .play1 .go') ?? B[0])?.click(); } else if (e.a === 'B' || e.a === 'pause') { const c = this.root.querySelector('.sheet') ?? this.root.querySelector('.panel'); if (c) { sfx('back'); c.remove(); } } else if (e.a === 'down' || e.a === 'right') B[(i + 1) % B.length]?.focus(); else if (e.a === 'up' || e.a === 'left') B[(i - 1 + B.length) % B.length]?.focus(); }
  update(dt: number) { this.flash -= dt; if (this.flash < 0 && !settings.still) { this.flash = 11 + Math.random() * 9; this.app.v3.world.city.strike(); this.app.v3.world.city.surge(0.4); } if (dayKey() !== this.day) { this.day = dayKey(); this.home(); } }
  picture(v: View3, dt: number) { arenaPicture(v, this.t, dt); }
  draw(fb: FB) { const g = fb.g, h = fb.fb - fb.ft, q = g.createLinearGradient(0, fb.ft, 0, fb.ft + h * 0.2); q.addColorStop(0, hexCss(0x050916, 0.55)); q.addColorStop(1, hexCss(0x050916, 0)); g.fillStyle = q; g.fillRect(fb.fl, fb.ft, fb.fr - fb.fl, h * 0.2); }
}
