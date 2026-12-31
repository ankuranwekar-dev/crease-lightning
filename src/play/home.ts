import { KeyEv, Pads, Scene } from '../engine/app';
import { FB, hexCss } from '../engine/fb';
import { settings } from '../engine/store';
import { playMusic, setCrowd, sfx } from '../audio/audio';
import { ARENA, groundById } from '../data/grounds';
import { TEAMS, teamById } from '../data/teams';
import { pitchAt } from '../sim/env';
import type { View3 } from '../three/view';
import { ChaseScene, type Go } from './chase';
import { bolt, el, hex, num, press, put, star } from './dom';
import { goals, starRow, tourGoals } from './sheets';
import { bowling, brief, MISSIONS, missionStage, PITCH_OF, STOPS, type Mission } from './tour';
import { POWERS } from './powers';
import { have, jobOpen, nextJob, stopOpen, stopStars, tourStars, trophies } from './progress';
import { BATS, floorsWon, keepMe, me, nextBat, starsOf, streakNow, today, topFloor, TRIES } from './progress';
import { daily, dayKey, floor, FLOORS, LEVELS, matchStage, OVERS, Stage, sudden } from './stages';
import type { App } from '../engine/app';
// Home: tonight's chase first, then the tower, sudden death, and the full game behind them.
const lum = (h: number) => 0.3 * ((h >> 16) & 255) + 0.59 * ((h >> 8) & 255) + 0.11 * (h & 255);
const gear = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M10.2 2h3.6l.5 2.7 1.6.7 2.3-1.6 2.5 2.5-1.6 2.3.7 1.6 2.7.5v3.6l-2.7.5-.7 1.6 1.6 2.3-2.5 2.5-2.3-1.6-1.6.7-.5 2.7h-3.6l-.5-2.7-1.6-.7-2.3 1.6-2.5-2.5 1.6-2.3-.7-1.6-2.7-.5v-3.6l2.7-.5.7-1.6-1.6-2.3 2.5-2.5 2.3 1.6 1.6-.7zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>';
const LOOK = { ground: ARENA, pitchType: 'flat' as const, pitch: pitchAt('flat', 4), night: true, overcast: false, test: false, circle: true };
/** a slow flight round the arena at dusk */
export function arenaPicture(v: View3, t: number, dt: number, at: string = ARENA.id) {
  const tall = window.innerHeight > window.innerWidth, a = settings.still ? 3.05 : 3.0 + Math.sin(t * 0.07) * 0.32, R = 46; const k = teamById(me.team).kit, C = v.world.city; C.climbed = floorsWon() / FLOORS;
  const g = at === ARENA.id ? null : groundById(at), look = g ? { ...LOOK, ground: g, night: at === 'snowline', overcast: g.weather === 'overcast', pitchType: PITCH_OF[at], pitch: pitchAt(PITCH_OF[at], 1) } : LOOK; // a look round a tour ground: standing just off the middle and turning slowly, horizon high so the cards can sit below
  if (g) { const b = settings.still ? 2.4 : 2.4 + t * 0.055, sx = Math.sin(b), cy = Math.cos(b); v.cut([], { bat: k, bowl: k, whites: false }, look, { x: -sx * 12, y: 10 - cy * 12, z: 9, tx: sx * 80, ty: 10 + cy * 80, tz: tall ? -10 : 0, fov: tall ? 64 : 48, exact: true }, t); v.render(dt, 0, 10, 30); return; }
  v.cut([], { bat: k, bowl: k, whites: false }, look, tall ? { x: Math.sin(a) * R, y: 8 + Math.cos(a) * R, z: 7.5, tx: 4, ty: 60, tz: 8, fov: 62, exact: true } : { x: Math.sin(a) * R, y: 8 + Math.cos(a) * R, z: 6.5, tx: 38, ty: 60, tz: 17, fov: 46, exact: true }, t); v.render(dt, 0, 10, 30);
}
export const go = (app: App): Go => ({ home: () => app.set(new HomeScene()), tour: stop => app.set(new HomeScene(stop)), play: s => app.set(new ChaseScene(s.kind === 'tower' ? floor(s.floor!, 1 + Math.floor(Math.random() * 5000)) : s, go(app))) }); // a floor is never the same twice; the daily chase always is
let full: () => Scene, setup: () => Scene; /** the older menus tell this file about themselves, so that neither has to load the other first */ export const link = (a: () => Scene, b: () => Scene) => { full = a; setup = b; };
export class HomeScene extends Scene {
  full = true; private root = el('<div class="homes"></div>'); private day = dayKey(); private flash = 6; /** the stadium being looked at behind a tour screen */ private look: string = ARENA.id;
  constructor(private back?: number) { super(); }
  enter() { if (!this.root.isConnected) this.app.root.appendChild(this.root); this.home(); if (this.back !== undefined) { this.map(); this.stop(this.back); this.back = undefined; } this.app.v3.lens.crisp = true; playMusic('menu'); setCrowd(1, 0); this.app.v3.world.city.write(String(daily(this.day).need)); this.app.v3.world.city.ribbon('CREASE LIGHTNING', 'SKYLINE ARENA'); }
  leave() { this.root.remove(); this.app.v3.lens.crisp = false; setCrowd(0); } veil(on: boolean) { this.root.hidden = on; } pads(): Pads { return { A: '', B: '', C: '', run: '', back: '' }; }
  private start(s: Stage) { sfx('ok'); go(this.app).play(s); }
  private home() {
    const d = daily(this.day), T = today(this.day), left = TRIES - T.tries, s = streakNow(this.day), f = topFloor(), F = floor(f), won = floorsWon(), doneAll = left <= 0 || T.best?.stars === 3, P = me.pick, q = (x: string) => this.root.querySelector<HTMLElement>(x)!;
    const seg = (n: string, L: readonly (string | number)[], on: number) => `<div class="seg ${n}" role="radiogroup">${L.map((t, i) => `<button role="radio" aria-checked="${i === on}" data-i="${i}" class="${i === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const nj = nextJob(), stars = tourStars(), ground = STOPS.slice(0, 9).find(p => p.ground === me.home && stopOpen(STOPS.indexOf(p))) ?? STOPS[0]; this.look = ARENA.id;
    this.root.innerHTML = `<div class="top"><h1 class="mark">Crease <b>Lightning</b></h1><div class="quick"><button class="badge c" aria-label="Your team: ${teamById(me.team).name}. Change team" style="--a:${hex(teamById(me.team).kit.shirt)};--b:${hex(teamById(me.team).kit.shirt2)};--t:${lum(teamById(me.team).kit.shirt) > 140 ? '#070b1c' : '#fff'}">${teamById(me.team).code}</button><button class="chip b" aria-label="${num(me.volts)} volts. Choose your bat">${bolt}<span>${num(me.volts)}</span><small>Bats</small></button><button class="gear o" aria-label="Settings">${gear}</button></div></div>
      <div class="main"><button class="box tourcard" style="--a:${hex(STOPS[nj.stop].tint[0])};--b:${hex(STOPS[nj.stop].tint[1])}"><h2>World Tour</h2><p></p><span class="stat">${stars}<i>&#9733;</i></span><u><s style="width:${Math.round((stars / (MISSIONS.length * 3)) * 100)}%"></s></u></button><section class="box play1"><div class="row"><h2>Play a match</h2><span class="rec"></span></div><div class="opts"><label>Overs</label>${seg('ov', OVERS, OVERS.indexOf(P.overs as 2))}<label>Level</label>${seg('lv', LEVELS, P.level)}<label>First</label>${seg('st', ['Batting', 'Bowling'], P.bat ? 0 : 1)}<label>Ground</label><button class="ground"></button></div><button class="go">Play</button><button class="more m">World Cup, Tests and Nets</button></section>
      <div class="trio"><button class="box d"><h3>Tonight's chase</h3><p></p><span class="stat"></span></button><button class="box t"><h3>The Tower</h3><p></p><span class="stat">Floor ${f}</span></button><button class="box s"><h3>Sudden Death</h3><p>One wicket</p><span class="stat">${me.sudden.runs ? 'Best ' + me.sudden.runs : 'New'}</span></button></div></div>`;
    const rec = () => { const r = me.matches[`${me.pick.level}-${me.pick.overs}`]; put(q('.rec'), r ? `Won ${r.w} of ${r.w + r.l}` : 'Not played yet'); }; rec();
    const pick = (n: string, set: (i: number) => void) => this.root.querySelectorAll<HTMLElement>(`.${n} button`).forEach(b => press(b, () => { set(Number(b.dataset.i)); keepMe(); sfx('move'); this.root.querySelectorAll(`.${n} button`).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); rec(); }));
    pick('ov', i => { me.pick.overs = OVERS[i]; }); pick('lv', i => { me.pick.level = i as 0 | 1 | 2; }); pick('st', i => { me.pick.bat = i === 0; });
    press(q('.play1 .go'), () => { const s = matchStage(me.pick.level, me.pick.overs, me.pick.bat, 1 + Math.floor(Math.random() * 9e5), me.team); this.start(ground.ground === ARENA.id ? s : { ...s, ground: ground.ground, night: false, pitch: PITCH_OF[ground.ground] }); });
    // the stadiums opened on the tour can be played on here too
    put(q('.ground'), ground.name); press(q('.ground'), () => { const open = STOPS.slice(0, 9).filter((_, i) => stopOpen(i)); if (open.length < 2) { sfx('back'); put(q('.ground'), 'More open on the World Tour'); return; } me.home = open[(open.indexOf(ground) + 1) % open.length].ground; keepMe(); sfx('move'); this.home(); });
    put(q('.tourcard p'), stars || me.tour[nj.id] ? `${STOPS[nj.stop].name}: ${nj.name}` : 'Ten stadiums. Thirty jobs. Powers to win'); press(q('.tourcard'), () => { sfx('ok'); this.map(); });
    put(q('.d p'), doneAll ? (T.best?.won ? 'Won. Back tomorrow' : 'Back tomorrow') : `${d.need} from ${d.balls} balls`); put(q('.d .stat'), s > 0 ? `${s} day${s === 1 ? '' : 's'}` : `${left} tries`); put(q('.t p'), won ? `${won} of ${FLOORS} lit` : 'Fifty floors');
    press(q('.d'), () => { if (doneAll) this.start(F); else this.start(d); }); press(q('.t'), () => { sfx('ok'); this.tower(); }); press(q('.s'), () => this.start(sudden(1 + Math.floor(Math.random() * 9e5)))); press(q('.b'), () => { sfx('move'); this.bats(); }); press(q('.c'), () => { sfx('move'); this.teams(); }); press(q('.m'), () => { sfx('ok'); this.app.set(full()); }); press(q('.o'), () => { sfx('ok'); this.app.push(setup(), true); });
  }
  private panel(h: string, lead: string, body: string, back?: () => void): HTMLElement { const p = el(`<div class="panel" role="dialog"><div><h2></h2><p class="lead"></p>${body}<button class="alt">Back</button></div></div>`); put(p.querySelector('h2'), h); put(p.querySelector('.lead'), lead); press(p.querySelector(':scope > div > .alt'), () => { sfx('back'); (back ?? (() => this.home()))(); }); this.root.appendChild(p); return p; }
  private tower() {
    const top = topFloor(), rows: number[] = []; for (let r = 9; r >= 0; r--) for (let c = 1; c <= 5; c++) rows.push(r * 5 + c); const wide = window.innerWidth > window.innerHeight; if (wide) { rows.length = 0; for (let r = 4; r >= 0; r--) for (let c = 1; c <= 10; c++) rows.push(r * 10 + c); }
    const p = this.panel('The Tower', `${floorsWon()} of ${FLOORS} floors lit, ${starsOf()} stars. Every fifth floor has a boss.`, `<div class="floors">${rows.map(n => `<button data-n="${n}" class="${n === top && !me.floors[n]?.s ? 'now' : me.floors[n]?.s ? 'won' : ''}${n % 5 === 0 ? ' boss' : ''}" ${n > top ? 'disabled' : ''}>${n}<small>${'<i></i>'.repeat(me.floors[n]?.s ?? 0)}</small></button>`).join('')}</div>`);
    p.querySelectorAll<HTMLElement>('.floors button').forEach(b => press(b, () => { sfx('move'); this.brief(floor(Number(b.dataset.n))); }));
  }
  private brief(s: Stage) { const e = el(`<div class="sheet"><div class="card"><h2></h2><p class="l"></p><p><b class="n"></b></p>${starRow(me.floors[s.floor!]?.s ?? 0)}<ul class="goals">${goals(s).map(g => `<li>${star}<span>${g}</span></li>`).join('')}</ul><button class="go">Play</button><button class="alt">Back</button></div></div>`); put(e.querySelector('h2'), `${s.floor}. ${s.name}`); put(e.querySelector('.l'), s.line); put(e.querySelector('.n'), `${s.need} from ${s.balls} balls, ${s.wkts} wickets`); press(e.querySelector('.go'), () => this.start(s)); press(e.querySelector('.alt'), () => e.remove()); this.root.appendChild(e); }
  // --- the World Tour --------------------------------------------------------------------------------------------------------
  private clear() { this.root.querySelectorAll('.panel, .sheet').forEach(e => e.remove()); }
  private map() {
    this.clear(); this.look = ARENA.id; const nj = nextJob(), stars = tourStars(), got = trophies().filter(t => t.got).length;
    const p = this.panel('World Tour', `${stars} of ${MISSIONS.length * 3} stars. Stars open stadiums and powers.`, `<button class="go resume"></button><div class="stops">${STOPS.map((s, i) => `<button data-i="${i}" style="--a:${hex(s.tint[0])};--b:${hex(s.tint[1])}" class="${stopOpen(i) ? (stopStars(i) === 9 ? 'full' : '') : 'shut'}"><b></b><span></span></button>`).join('')}</div><div class="two"><button class="alt pbtn">Powers</button><button class="alt tbtn">Trophies ${got}/${trophies().length}</button></div>`);
    p.classList.add('tourp'); put(p.querySelector('.resume'), `Play: ${nj.name}`); press(p.querySelector('.resume'), () => { sfx('ok'); this.job(nj); });
    p.querySelectorAll<HTMLElement>('.stops button').forEach(b => { const i = Number(b.dataset.i), s = STOPS[i]; put(b.querySelector('b'), s.name); put(b.querySelector('span'), stopOpen(i) ? '\u2605'.repeat(Math.min(9, stopStars(i))) + '\u2606'.repeat(9 - Math.min(9, stopStars(i))) : `Opens at ${s.need} \u2605`); press(b, () => { if (!stopOpen(i)) { sfx('back'); return; } sfx('move'); this.stop(i); }); });
    press(p.querySelector('.pbtn'), () => { sfx('move'); this.powersPanel(); }); press(p.querySelector('.tbtn'), () => { sfx('move'); this.trophyPanel(); });
  }
  private stop(i: number) {
    this.clear(); const s = STOPS[i], J = MISSIONS.filter(m => m.stop === i); this.look = s.ground; const C = this.app.v3.world.city; C.ribbon(s.name.toUpperCase(), s.trait.toUpperCase());
    const p = this.panel(s.name, s.trait, `<div class="jobs">${J.map((m, k) => `<button data-k="${k}" class="${jobOpen(m.id) ? '' : 'shut'}${m.boss ? ' boss' : ''}"><em>${m.boss ? '\u2694' : k + 1}</em><b></b><span></span>${starRow(me.tour[m.id] ?? 0)}</button>`).join('')}</div>`, () => this.map());
    p.classList.add('see'); p.style.setProperty('--a', hex(s.tint[0]));
    p.querySelectorAll<HTMLElement>('.jobs button').forEach(b => { const m = J[Number(b.dataset.k)]; put(b.querySelector('b'), m.name); put(b.querySelector('span'), jobOpen(m.id) ? brief(m) : 'Finish the job above first'); press(b, () => { if (!jobOpen(m.id)) { sfx('back'); return; } sfx('move'); this.job(m); }); });
  }
  private job(m: Mission) {
    const s = STOPS[m.stop], side = bowling(m.goal) ? 'bowl' : 'bat', mine = POWERS.filter(p => p.side === side && tourStars() >= p.at && have(p.id) > 0);
    const e = el(`<div class="sheet"><div class="card jobcard"><p class="l"></p><h2></h2><p><b class="n"></b></p><ul class="goals">${tourGoals(m).map((g, i) => `<li class="${i < (me.tour[m.id] ?? 0) ? 'on' : ''}">${star}<span>${g}</span></li>`).join('')}</ul><p class="pow"></p><button class="go">Play</button><button class="alt">Back</button></div></div>`);
    put(e.querySelector('.l'), m.boss ? `${s.name}. Beat ${m.boss}` : s.name); put(e.querySelector('h2'), m.name); put(e.querySelector('.n'), `${brief(m)}. ${m.wkts} wicket${m.wkts === 1 ? '' : 's'}.`); put(e.querySelector('.pow'), mine.length ? `In your bag: ${mine.map(p => `${p.name} \u00d7${have(p.id)}`).join(', ')}` : '');
    press(e.querySelector('.go'), () => this.start(missionStage(m, 1 + Math.floor(Math.random() * 9e5)))); press(e.querySelector('.alt'), () => e.remove()); this.root.appendChild(e);
  }
  private powersPanel() {
    this.clear(); const stars = tourStars(), p = this.panel('Powers', 'Spend one before a ball. It lasts six balls.', `<div class="list">${POWERS.map(w => `<div class="${stars >= w.at ? '' : 'shut'}" style="--c:${hex(w.c)}">${w.icon}<b></b><span></span><em>${stars >= w.at ? '\u00d7' + have(w.id) : w.at + ' \u2605'}</em></div>`).join('')}</div><p class="lead">Every new job pays a charge. So does a supply drone, if you hit it.</p>`, () => this.map());
    p.classList.add('sub'); p.querySelectorAll<HTMLElement>('.list > div').forEach((d, i) => { const w = POWERS[i]; put(d.querySelector('b'), `${w.name}${w.side === 'bowl' ? ' (bowling)' : ''}`); put(d.querySelector('span'), w.line); });
  }
  private trophyPanel() {
    this.clear(); const T = trophies(), p = this.panel('Trophies', `${T.filter(t => t.got).length} of ${T.length} won.`, `<div class="shelf">${T.map(t => `<div class="${t.got ? 'got' : ''}"><b></b><span></span></div>`).join('')}</div>`, () => this.map());
    p.classList.add('sub'); p.querySelectorAll<HTMLElement>('.shelf > div').forEach((d, i) => { put(d.querySelector('b'), T[i].name); put(d.querySelector('span'), T[i].line); });
  }
  private bats() { const n = nextBat(), p = this.panel('Bats', n ? `${num(n.at - me.volts)} more volts for ${n.name}.` : 'You have them all.', `<div class="bats">${BATS.map((b, i) => `<button data-i="${i}" style="--c:${hex(b.c)}" class="${i === me.bat ? 'on' : ''}" ${b.at > me.volts ? 'disabled' : ''}><i></i><b>${b.name}</b><span>${b.at > me.volts ? num(b.at) + ' volts' : i === me.bat ? 'In your hands' : 'Yours'}</span></button>`).join('')}</div>`); p.querySelectorAll<HTMLElement>('.bats button').forEach(b => press(b, () => { me.bat = Number(b.dataset.i); keepMe(); sfx('ok'); p.remove(); this.bats(); })); }
  private teams() { const p = this.panel('Your team', teamById(me.team).name, `<div class="teams">${TEAMS.map(t => `<button data-t="${t.id}" aria-label="${t.name}" class="${t.id === me.team ? 'on' : ''}" style="--a:${hex(t.kit.shirt)};--b:${hex(t.kit.shirt2)};--t:${lum(t.kit.shirt) > 140 ? '#070b1c' : '#fff'}">${t.code}</button>`).join('')}</div>`); p.querySelectorAll<HTMLElement>('.teams button').forEach(b => press(b, () => { me.team = b.dataset.t!; keepMe(); sfx('ok'); p.remove(); this.teams(); })); }
  key(e: KeyEv) { if (!e.down) return; const B = [...this.root.querySelectorAll<HTMLButtonElement>(this.root.querySelector('.sheet') ? '.sheet button' : this.root.querySelector('.panel') ? '.panel button' : 'button')].filter(b => !b.disabled), i = B.indexOf(document.activeElement as HTMLButtonElement); if (e.a === 'A') { (B[i] ?? this.root.querySelector<HTMLElement>('.sheet .go') ?? this.root.querySelector<HTMLElement>('.floors .now, .play1 .go') ?? B[0])?.click(); } else if (e.a === 'B' || e.a === 'pause') { const c = this.root.querySelector('.sheet') ?? this.root.querySelector('.panel'); if (c) { sfx('back'); if (c.classList.contains('see') || c.classList.contains('sub')) this.map(); else { c.remove(); if (c.classList.contains('tourp')) this.home(); } } } else if (e.a === 'down' || e.a === 'right') B[(i + 1) % B.length]?.focus(); else if (e.a === 'up' || e.a === 'left') B[(i - 1 + B.length) % B.length]?.focus(); }
  update(dt: number) { this.flash -= dt; if (this.flash < 0 && !settings.still) { this.flash = 11 + Math.random() * 9; this.app.v3.world.city.strike(); this.app.v3.world.city.surge(0.4); } if (dayKey() !== this.day) { this.day = dayKey(); this.home(); } }
  picture(v: View3, dt: number) { arenaPicture(v, this.t, dt, this.look); }
  draw(fb: FB) { const g = fb.g, h = fb.fb - fb.ft, q = g.createLinearGradient(0, fb.ft, 0, fb.ft + h * 0.2); q.addColorStop(0, hexCss(0x050916, 0.55)); q.addColorStop(1, hexCss(0x050916, 0)); g.fillStyle = q; g.fillRect(fb.fl, fb.ft, fb.fr - fb.fl, h * 0.2); }
}
