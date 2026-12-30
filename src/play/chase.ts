import { FB } from '../engine/fb';
import { KeyEv, Pads } from '../engine/app';
import { gameSpeed, settings } from '../engine/store';
import { cheer, hush, playMusic, setCrowd, sfx } from '../audio/audio';
import { teamById } from '../data/teams';
import { BallSim } from '../sim/ball';
import { isSpin, crossY } from '../sim/bowling';
import { DT } from '../sim/env';
import { canBowl, inn } from '../sim/rules';
import { applyMut } from '../sim/rules';
import { setupBall, startOver } from '../sim/match';
import type { BallOutcome } from '../core/types';
import type { View3 } from '../three/view';
import { fateOf, Flight } from '../game/film';
import { last, MatchScene, withBall, type Beat, type Replay } from '../game/match-scene';
import { lit, type Shot } from '../game/views';
import { scene } from '../game/scenery';
import { Hud } from './hud';
import { Chaser, settle, stance } from './cam';
import { Flick, NOTCH, Swipe } from './swipe';
import { ASSIST, SIGHT, attackOf, dayKey, parOver, Stage, stageMatch } from './stages';
import { BATS, me, record, Run } from './progress';
import { hex } from './dom';
import { pauseSheet, resultSheet } from './sheets';
// The chase: the last overs of a match, played with one finger from behind the bat. The ball, the bat and the fielders are the same
// simulation as everywhere else in the game; this file only gives it another camera, other controls and a reason to win.
export interface Go { home: () => void; play: (s: Stage) => void }
/** Ideal moment to flick, in seconds after release. */
export const pressAt = (s: BallSim) => s.tPlay - 0.12;
const KIND: Record<string, string> = { fast: 'Fast', fastmed: 'Fast-medium', med: 'Medium', off: 'Off spin', leg: 'Leg spin', slo: 'Left-arm spin', slw: 'Left-arm wrist spin' };

export class ChaseScene extends MatchScene {
  full = true; padded = false; readonly hud: Hud; private sw: Swipe; private shift = 0; private shiftNow = 0; private ch: Chaser | null = null; private from: Shot | null = null; private backT = 1; private power: number | null = null; private aimAt: number | null = null; private line: [number, number][] = [];
  charge = 0; volts = 0; marks: string[] = []; private paused = false; private ended = false; private overRuns = 0; private overNo = 1; private spark: { x: number; y: number; t: number; k: number } | null = null; private judged = false; private hitT = -1; private sixN = 0; private day = dayKey(); private lastTap = 0; private endT = 0; result: Run | null = null;
  constructor(readonly st: Stage, readonly go: Go) {
    super(stageMatch(st, me.team), { mode: 'chase', onEnd: () => { /* the sheet comes up by itself */ }, onQuit: () => go.home() });
    this.hud = new Hud({ pause: () => this.pause(), move: d => this.move(d) }); this.sw = new Swipe(this.hud.pad, { flick: f => this.flick(f), tap: t => this.block(t), touch: () => this.touchDown() });
  }
  get viewId() { return 3 as const; } get film() { return !settings.still; } get tall() { return window.innerHeight > window.innerWidth; }
  enter() { if (!this.hud.root.isConnected) this.app.root.appendChild(this.hud.root); this.hud.root.style.setProperty('--bat', hex(BATS[me.bat].c)); super.enter(); playMusic(null); }
  leave() { this.sw.free(); this.hud.root.remove(); this.app.v3.comet = null; this.app.v3.aura.k = 0; setCrowd(0); hush(); }
  veil(on: boolean) { this.hud.root.hidden = on; }
  pads(): Pads { return { A: '', B: '', C: '', run: '', back: '' }; }
  hide() { if (!this.ended) this.pause(); }
  store() { /* a chase is over in two minutes: nothing to keep */ }

  // --- input -------------------------------------------------------------------------------------------------------------
  private pause() { if (this.paused || this.ended) return; this.paused = true; sfx('move'); this.hud.open(pauseSheet(this.st, { resume: () => { this.paused = false; this.hud.close(); }, again: () => this.go.play(this.st), home: () => this.quit() })); }
  /** walking away from tonight's chase uses up a try, like losing it */ private quit() { if (this.st.kind === 'daily' && this.marks.length && !this.ended) { const i = inn(this.m); this.ended = true; record('daily', { won: false, runs: i.runs, wkts: i.wkts, used: i.balls, left: this.left, stars: 0, volts: this.volts, marks: this.marks }, { day: this.day }); } this.go.home(); }
  /** true = this touch only skipped something */
  private touchDown(): boolean { if (this.paused || this.ended) return true; if (this.phase === 'beats' && this.beatT > 0.25) { this.lastTap = performance.now(); this.endBeat(true); return true; } return performance.now() - this.lastTap < 90; }
  private move(d: number) { if (this.phase !== 'pre' && this.phase !== 'run') return; const n = Math.max(-0.3, Math.min(0.3, this.shift + d * 0.15 * this.sim.hand)); if (Math.abs(n - this.shift) < 0.01) return; this.shift = n; sfx('step', 0.7); this.setup.shift = n; this.sim = new BallSim(this.setup); }
  private refOf(t: number) { return Math.round(this.sim.tick + this.acc + ((t - settings.lag - this.lastNow) / 1000) * this.rate() * 240); }
  private canHit(ref: number) { const s = this.sim; if (this.phase === 'live' && s.shotAt < 0 && s.phase === 'flight' && ref > 8) return true; if (this.phase === 'run' || (this.phase === 'live' && ref <= 8)) this.hud.say('Too soon: wait for the rings to meet', 'low'); return false; }
  private flick(f: Flick) {
    if (this.paused) return; const ref = this.refOf(f.t); if (!this.canHit(ref)) return; const air = f.pow > NOTCH, pow = air ? (f.pow - NOTCH) / (1 - NOTCH) : f.pow / NOTCH; let az = f.dir * this.sim.hand; az = az > 180 ? az - 360 : az < -180 ? az + 360 : az;
    this.sim.input({ tick: this.sim.tick, ref, kind: 'shot', btn: air ? 'loft' : 'ground', aim: Math.round(az), pow: Math.round(pow * 100) / 100 }); this.power = f.pow; this.aimAt = f.dir; this.after(ref); sfx('swish', 0.5 + f.pow * 0.5);
  }
  private block(t: number) { if (this.paused) return; const ref = this.refOf(t); if (!this.canHit(ref)) return; this.sim.input({ tick: this.sim.tick, ref, kind: 'shot', sector: 0, btn: 'defend' }); this.power = 0; this.aimAt = null; this.after(ref); }
  /** how the moment compared with the ideal one */ private off = 0; private after(ref: number) { this.off = ref * DT - pressAt(this.sim); this.app.buzz(8); }
  key(e: KeyEv) {
    if (this.ended) { if (e.down && e.a === 'A') this.hud.sheet.querySelector<HTMLElement>('.go')?.click(); if (e.down && e.a === 'pause') this.go.home(); return; }
    if (this.paused) { if (e.down && (e.a === 'A' || e.a === 'pause')) this.hud.sheet.querySelector<HTMLElement>('.go')?.click(); return; }
    if (e.down && e.a === 'pause') { this.pause(); return; } if (this.phase === 'beats') { if (e.down && e.a === 'A' && this.beatT > 0.25) this.endBeat(true); return; }
    if (e.a === 'run' || e.a === 'back') { if (e.down) this.move(e.a === 'run' ? 1 : -1); return; }
    if (e.down && (e.a === 'A' || e.a === 'B' || e.a === 'C')) { const ref = this.refOf(e.t); if (!this.canHit(ref)) return; const d = this.app.dir8(); if (e.a === 'C') { this.block(e.t); return; } this.flick({ dir: d ? [0, 0, 45, 90, 135, 180, -135, -90, -45][d] : 0, pow: e.a === 'B' ? 0.95 : 0.45, t: e.t }); }
  }
  tapAny() { return false; }

  // --- from ball to ball ----------------------------------------------------------------------------------------------------
  get need() { const i = inn(this.m); return this.st.kind === 'sudden' ? parOver(this.overNo) - this.overRuns : i.target! - i.runs; }
  get left() { const i = inn(this.m); return this.st.kind === 'sudden' ? 6 - (i.balls % 6) : this.st.balls - i.balls; }
  next() {
    const m = this.m, i = inn(m); this.fc = null; this.beats = []; if (this.ended) return; if (this.isOver()) { this.finish(); return; }
    if (!i.bowler) { const L = attackOf(this.st), n = Math.floor(i.balls / 6), pool = L.slice(0, Math.min(4, L.length)), b = [...pool.slice(n % pool.length), ...pool, ...L].find(p => p.id !== i.prev && canBowl(m, p.id)) ?? L.find(p => p.id !== i.prev)!; startOver(this.L, b.id); }
    this.pre();
  }
  private isOver() { const i = inn(this.m); if (this.st.kind === 'sudden') return this.lost; return i.wkts >= this.st.wkts || i.balls >= this.st.balls || i.runs >= i.target!; } private lost = false;
  pre() { const c = this.ch; this.from = c ? c.shot : null; this.backT = c ? 0 : 1; this.ch = null; this.power = null; this.aimAt = null; this.judged = false; this.line = []; this.hitT = -1; this.spark = null; super.pre(); this.app.v3.world.city.write(String(Math.max(0, this.need)), this.need <= this.left ? 0x8fffb0 : this.need > this.left * 2 ? 0xff7a5a : 0xffd84a); this.guide(); }
  protected build() { const s = setupBall(this.L, { plan: { ...this.plan }, preset: this.st.field, autoRun: true, aggr: this.left <= 2 || this.need <= this.left ? 0.9 : 0.75 }); s.maxDeep = this.st.deep; s.assist = ASSIST[this.st.difficulty]; s.sight = SIGHT[this.st.difficulty]; if (this.left === 1) s.must = this.need; s.shift = this.shift; this.setup = s; this.sim = new BallSim(s); this.tr = -(isSpin(s.bowler.bowl) ? 1.4 : 1.65); }
  private guide() { const n = this.marks.length, first = !me.taught; this.hud.say(first ? ['Flick when the white ring meets the gold one', 'The ball goes where you flick', 'A short flick keeps it on the ground. A long one goes in the air', 'Look at the map: flick between the men', 'Tap to block a good ball', 'Move across with the arrows'][n] ?? '' : this.left === 1 ? 'Last ball' : ''); }
  protected rate() { const s = this.sim, d = gameSpeed(this.m.cfg.difficulty); if (s.liveT < 0) return d; const v = s.bat?.speed ?? 0, t = s.t - s.liveT; if (s.bat?.ball && v > 19 && t < 0.34 && !settings.still) { const k = Math.max(0, Math.min(1, (t - 0.03) / 0.3)); return 0.22 + (1 - 0.22) * k * k; } if (s.liveT >= 0 && t > 0.5) { const still = s.runners.every(r => r.state === 'in'), aloft = !s.bounced && s.ball.z > 1.6 && !!s.bat?.ball; if (still && (s.holder >= 0 || s.phase === 'dead') && !s.outcome.wicket) return 2.6; /* nothing more can happen */ if (!aloft && s.phase !== 'dead') return 1.3; } return s.phase === 'dead' && !this.ch ? 1.6 : 1; }
  protected runLive(dt: number) {
    const s = this.sim, sp = this.rate(); if (this.hold > 0) this.hold -= dt; else this.acc += dt * sp * 240; while (this.acc >= 1 && !s.done) { s.step(); this.acc--; } this.gun += dt; this.events(); this.calls();
    const b = s.ball, hit = !!s.bat?.ball && s.liveT >= 0; if (hit && this.hitT < 0) this.struck();
    if (!this.judged && s.bat && (hit || s.bat.grade === 'miss') && s.t > s.bat.t) this.verdictOf();
    if (hit && this.line.length < 400) this.line.push([b.x, b.y]);
    if (!this.ch && s.liveT >= 0 && s.phase !== 'dead') { const far = Math.hypot(b.x, b.y - 1.5); if ((hit && far > 2.2 && (s.bat!.speed > 6 || far > 5)) || (!hit && far > 24)) { this.fly = new Flight(); this.ch = new Chaser(stance(s.hand, this.tall), this.tall, window.innerWidth / window.innerHeight); } }
    if (this.ch) this.ch.update(s, this.hold > 0 ? 0 : dt * sp, (this.flyAt = this.fly.step(s, dt))); if (s.done) this.finishBall();
  }
  protected stepUnder(dt: number) { if (this.ch) this.ch.update(this.sim, dt, (this.flyAt = this.fly.step(this.sim, dt))); }
  /** the instant of contact */
  private struck() { const s = this.sim, r = s.bat!, W = this.app.v3.world; this.hitT = this.t; const p = this.app.v3.project(r.bx * s.hand, r.yc, Math.max(0.1, r.bz)); const k = r.grade === 'perfect' ? 1 : r.grade === 'good' ? 0.55 : 0; if (k && r.speed > 9) { this.spark = { x: p[0], y: p[1], t: this.t, k }; if (this.charge >= 5) { W.city.strike(settings.still); W.city.surge(0.8); } } if (r.speed > 26 && k) this.app.v3.trauma = Math.max(this.app.v3.trauma, 0.3); }
  private verdictOf() { this.judged = true; const b = this.sim.bat!, ms = Math.round((Math.abs(this.off) * 1000) / gameSpeed(this.m.cfg.difficulty)), late = this.off > 0; const soft = !!b.shot.soft; if (soft) this.hud.say(b.ball ? 'Blocked' : ''); else if (!b.ball && b.grade !== 'miss') { const x = b.bx + b.dx, L = b.shot.x, side = x > L[1] + (this.sim.s.shift ?? 0) ? 1 : x < L[0] + (this.sim.s.shift ?? 0) ? -1 : 0; this.hud.say(this.sim.outcome.extras.some(e => e.kind === 'wide') ? 'Too wide to reach' : side && Math.sign(b.shot.az || 1) !== side ? 'Right moment, wrong side for that line' : side ? 'Right moment, out of reach. Move across' : 'Right moment, but it beat the bat', 'low'); }
    else if (b.grade === 'perfect') this.hud.say('Perfect timing', 'good'); else if (b.grade === 'good') this.hud.say(ms > 30 ? (late ? 'Good, a touch late' : 'Good, a touch early') : 'Good timing', 'good'); else this.hud.say(`${late ? 'Late' : 'Early'} by ${ms} ms`, 'low'); }

  protected finishBall() {
    const s = this.sim, o = s.outcome, m = this.m, i = inn(m), sid = i.on[0], bid = i.bowler!, tot = o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0), wk = o.wicket; this.lastReplay = { s: this.setup, ins: [...s.inputs], o }; applyMut(m, o); if (!me.taught && this.marks.length >= 5) me.taught = true;
    // charge: clean hits build it, a miss or an edge spends it
    const g = s.bat?.grade, clean = !!s.bat?.ball && !s.bat.shot.soft && (g === 'perfect' || g === 'good'), mult = this.charge >= 5 ? 3 : this.charge >= 3 ? 2 : 1; const got = Math.round((tot * 10 + (clean ? (g === 'perfect' ? 10 : 4) : 0)) * mult); this.volts += got; const was = this.charge; if (wk) this.charge = 0; else if (clean) this.charge = Math.min(5, this.charge + (g === 'perfect' ? 2 : 1)); else if (s.bat && !s.bat.shot.soft) this.charge = Math.max(0, this.charge - 2); if (this.charge >= 5 && was < 5) { sfx('drum', 0.9); cheer(0.7); this.app.v3.world.city.surge(0.7); }
    this.marks.push(wk ? 'W' : o.extras.some(e => e.kind === 'wide') ? 'wd' : o.extras.some(e => e.kind === 'noball') ? 'nb' : String(tot)); this.overRuns += tot; const legalEnd = o.legal && i.balls % 6 === 0, C = this.app.v3.world.city, H = this.hud, B: Beat[] = [], hold = (d: number): Beat => ({ d, draw: () => { /* the page shows it */ } });
    let sub = got ? `+${got} volts${mult > 1 ? ` ×${mult}` : ''}` : ''; const won = this.st.kind !== 'sudden' && i.runs >= i.target!;
    if (this.st.kind === 'sudden') { if (wk || (legalEnd && this.overRuns < parOver(this.overNo))) this.lost = true; }
    this.speak(o, tot, last(sid), last(bid));
    if (wk) { H.pop('OUT', this.howOut(o), 'out'); C.write('OUT', 0xff5a4a); B.push(hold(0.9)); this.addReplay(B, o); if (!this.isOver()) { B.push({ d: 1.1, start: () => H.pop(last(i.on.find(q => i.bats[q].b === 0) ?? i.on[0]), `${this.st.wkts - i.wkts} wicket${this.st.wkts - i.wkts === 1 ? '' : 's'} left`, 'info'), draw: () => { /* */ } }); this.shift = 0; } }
    else if (o.boundary === 6) { this.sixN++; H.pop('SIX', `${Math.round(o.carry)} metres${sub ? '  ' + sub : ''}`, 'six'); C.write('6', 0xff6aa0); C.fireworks(4); if (!settings.still) C.strike(); C.surge(1); B.push(hold(1.35)); if (won || this.sixN % 2 === 1) this.addReplay(B, o); }
    else if (o.boundary === 4) { H.pop('FOUR', sub, 'four'); C.write('4', 0x7fd8ff); C.surge(0.6); B.push(hold(1.15)); if (won) this.addReplay(B, o); }
    else { if (tot) H.pop(String(tot), sub, 'run'); else if (s.bat && !s.bat.ball && !s.bat.shot.soft) sub = ''; B.push(hold(tot ? 0.55 : 0.3)); }
    if (this.charge >= 5 && was < 5 && !wk && !this.isOver()) B.push({ d: 1.0, start: () => H.pop('CHARGED', 'Runs count three times until you miss one', 'charge'), draw: () => { /* */ } });
    if (legalEnd && !this.isOver()) { const n = this.overRuns; if (this.st.kind === 'sudden') { this.overNo++; B.push({ d: 1.5, start: () => { H.pop(`${parOver(this.overNo)} to stay in`, `Over ${this.overNo}. You made ${n}`, 'info'); sfx('over', 0.8); }, draw: () => { /* */ } }); } this.overRuns = 0; }
    this.excite = Math.max(this.excite, o.boundary || wk ? 1 : 0.2); this.queue(B);
  }
  protected endBeat(skip: boolean) { this.hud.clearPop(skip ? 0 : 500); super.endBeat(skip); }
  private howOut(o: BallOutcome) { const w = o.wicket!, f = w.fielder ? last(w.fielder) : ''; return w.how === 'bowled' ? 'Bowled' : w.how === 'lbw' ? 'Leg before' : w.how === 'caught' ? `Caught ${f}` : w.how === 'runout' ? 'Run out' : w.how === 'stumped' ? 'Stumped' : 'Hit wicket'; }
  private speak(o: BallOutcome, tot: number, b: string, w: string) { const s = this.sim, k = o.wicket ? (o.wicket.how === 'caught' ? 'caught' : o.wicket.how) : o.boundary === 6 ? 'six' : o.dropped ? 'drop' : o.boundary === 4 ? (/edge|glove/.test(o.contact) ? 'fourEdge' : 'four') : o.extras.some(e => e.kind === 'wide') ? 'wide' : o.extras.some(e => e.kind === 'noball') ? 'noball' : tot === 3 ? 'three' : tot === 2 ? 'two' : tot === 1 ? 'single' : o.contact === 'none' && o.shot ? 'beaten' : 'dot'; if (o.extras.some(e => e.kind === 'wide')) sfx('wide'); if (o.extras.some(e => e.kind === 'noball')) sfx('noball'); if (['single', 'dot', 'two'].includes(k) && this.sayT > 0) return; this.sayT = 6; this.talk(k, { b, w, f: o.wicket?.fielder ? last(o.wicket.fielder) : o.dropped ? last(o.dropped) : 'the fielder', s: '', t: '', n: o.boundary === 6 ? Math.round(o.carry) : inn(this.m).runs, r: o.region ?? 'STRAIGHT', k: o.kmh.toFixed(0), x: (o.shot ?? '').toLowerCase() }); void s; }

  // --- the end -----------------------------------------------------------------------------------------------------------------
  private finish() {
    this.ended = true; this.endT = this.t; this.phase = 'wait'; const i = inn(this.m), st = this.st, won = st.kind === 'sudden' ? false : i.runs >= i.target!, used = i.balls, left = Math.max(0, st.balls - i.balls), stars = won ? 1 + (i.wkts === 0 ? 1 : 0) + (left >= st.spare ? 1 : 0) : 0, C = this.app.v3.world.city;
    const r: Run = { won, runs: i.runs, wkts: i.wkts, used, left, stars, volts: this.volts + (won ? 100 + stars * 60 : 0) + (st.kind === 'sudden' ? (this.overNo - 1) * 40 : 0), marks: this.marks }; this.result = r; const had = st.floor ? !!me.floors[st.floor]?.s : false, news = record(st.kind, r, { floor: st.floor, day: this.day, overs: this.overNo - 1 });
    const good = won || (st.kind === 'sudden' && news.best); if (good) { C.fireworks(9); C.write(won ? 'WON' : String(i.runs), 0x8fffb0); C.surge(1); sfx('roar', 1); playMusic('win'); this.app.buzz([60, 40, 60, 40, 160]); } else { C.write(st.kind === 'sudden' ? String(i.runs) : 'OUT', 0xff7a5a); sfx('groan', 1); playMusic('loss'); }
    C.ribbon(good ? 'WHAT A FINISH' : 'SO CLOSE', st.name.toUpperCase()); this.hud.mode('end'); this.hud.say(''); this.hud.clearPop(); this.hud.open(resultSheet(st, r, { short: Math.max(0, this.need), team: teamById(me.team).name, news, overs: this.overNo - 1, day: this.day, first: won && !had }, this.go)); if (st.kind === 'tower' && won) C.climbed = (st.floor ?? 0) / 50;
  }

  // --- time and picture ------------------------------------------------------------------------------------------------------------
  update(dt: number, now: number) {
    if (this.paused) { this.lastNow = now; return; } if (this.ended) { this.lastNow = now; return; }
    if (this.phase === 'live' && this.evq.length) this.evq = []; if (this.phase === 'pre') this.preT += dt * 1.1; super.update(dt, now); this.backT = Math.min(1, this.backT + dt / 0.6); this.shiftNow += (this.shift - this.shiftNow) * Math.min(1, dt * 9);
    const s = this.sim, i = inn(this.m), st = this.st, b = this.beats[0], full = this.phase === 'beats' && !!b?.view, sd = st.kind === 'sudden', bw = this.setup?.bowler; if (!s || this.ended) return;
    this.hud.mode(full ? 'cut' : this.phase === 'beats' || (this.phase === 'live' && s.liveT >= 0) ? 'look' : 'bat');
    const need = this.need, kmh = this.phase === 'live' || this.phase === 'beats' ? `${s.path.kmh.toFixed(0)} km/h` : ''; const sym = this.marks.slice(sd ? -(i.balls % 6 || 6) : -18);
    this.hud.strip({ code: teamById(me.team).code, score: sd ? String(i.runs) : `${i.runs}/${i.wkts}`, overs: sd ? `Over ${this.overNo}` : `${st.wkts - i.wkts} wicket${st.wkts - i.wkts === 1 ? '' : 's'} left`, need, left: this.left, label: `from ${this.left} ball${this.left === 1 ? '' : 's'}`, part: sd ? this.overRuns / parOver(this.overNo) : i.runs / (i.target! - 0), time: sd ? (i.balls % 6) / 6 : i.balls / st.balls, pips: sd && i.balls % 6 === 0 && this.phase !== 'beats' ? [] : sym, slots: sd ? 6 : st.balls, bowler: last(bw.id), kind: [KIND[bw.bowl!.replace(/^[RL]/, '').toLowerCase()] ?? '', kmh].filter(Boolean).join('  ') });
    this.hud.charge(this.charge, this.charge >= 5 ? 3 : this.charge >= 3 ? 2 : 1); this.hud.power(this.power); if (this.app.frames % 2 === 0) this.hud.map(s, { aim: this.phase === 'live' ? this.aimAt : null, line: this.line });
    const A = this.app.v3.aura; A.color.setHex(this.charge >= 5 ? 0xffe27a : BATS[me.bat].c); A.k += ((me.bat ? 0.16 : 0.05) + (this.charge / 5) * (this.charge >= 5 ? 1.0 + 0.2 * Math.sin(this.t * 14) : 0.45) - A.k) * Math.min(1, dt * 5);
    this.app.v3.world.city.ribbon(sd ? `NEED ${Math.max(0, need)} THIS OVER` : `NEED ${Math.max(0, need)} FROM ${this.left}`, this.charge >= 5 ? 'FULLY CHARGED' : st.name.toUpperCase());
  }
  picture(v: View3, dt: number) {
    scene.look = this.look; if (!this.sim) { this.app.backdrop(v, dt); return; } if (this.paused) dt = 0; v.world.excite = Math.max(v.world.excite, this.excite * 0.9);
    const beat = this.phase === 'beats' ? this.beats[0] : null, s = this.sim, live = this.phase === 'live' || this.phase === 'beats' || this.phase === 'wait', t = live ? Math.max(0, s.t) : this.tr, home = stance(s.hand, this.tall); let shot: Shot, at: [number, number, number] | undefined;
    if (beat?.view) { v.target(null); shot = beat.view(v); v.marks({}); v.render(dt, ...lit(shot)); return; }
    if (this.ended) { const a = 3.0 + Math.min(1.2, (this.t - this.endT) * 0.035); shot = { x: Math.sin(a) * 30, y: 6 + Math.cos(a) * 34, z: 5.5, tx: 0, ty: 26, tz: this.tall ? 4.5 : 9, fov: this.tall ? 52 : 40, exact: true }; } else if (this.ch && live) { shot = this.ch.shot; at = this.flyAt; } else shot = this.from && this.backT < 1 && !settings.still ? settle(this.from, home, this.backT) : home;
    const wk = s.outcome.wicket && s.phase === 'dead', cel = wk && s.t > s.deadAt - 1.35 ? s.t - (s.deadAt - 1.35) : undefined, app = !wk && s.events.some(e => e.type === 'appeal') && s.liveT >= 0 && s.t - s.liveT < 1.2 ? s.t - s.liveT : undefined;
    v.comet = s.bat?.ball ? (this.charge >= 5 ? 0xffd84a : BATS[me.bat].c) : null; withBall(s, at, () => v.draw(s, this.dress, { t, cheer: cel, appeal: app, idle: this.t, shift: s.shotAt < 0 ? this.shiftNow : undefined }, this.look, shot)); const F = this.ch && live && s.liveT >= 0 && !s.bounced && s.ball.z > 2.5 && s.ball.vz < 6 && s.holder < 0 ? fateOf(s) : null; v.marks(F && F.kind === 'catch' ? { land: [F.x, F.y], big: 6, t: this.t } : {});
    const flight = this.phase === 'live' && s.liveT < 0 && s.phase === 'flight', b0 = s.path.bounces[0], T = pressAt(s), d = this.m.cfg.difficulty; if (flight && s.t < T + 0.3) { const c = crossY(s.path, 2.4), y = b0 ? Math.max(b0.y, 2.4) : 3.2, x = b0 ? b0.x : c?.x ?? 0; v.target({ x, y, k: s.t / T, shown: Math.min(1, s.t / 0.06) * (s.shotAt >= 0 ? 0.5 : 1) * (d === 2 ? 0.8 : 1), hot: Math.abs(s.t - T) < 0.035 ? 1 : 0 }); } else v.target(null);
    v.render(dt, ...((shot.near || !this.ch) && !this.ended ? ([0, 9, 17] as [number, number, number]) : lit(shot)));
  }
  /** the finger's line, and the spark of a clean hit */
  draw(fb: FB) {
    const [ox, oy] = this.app.grid(0, 0), k = this.app.scale, g = fb.g, now = performance.now(), T = this.sw.trail.filter(p => now - p.t < 260), c = hex(this.charge >= 5 ? 0xffe27a : BATS[me.bat].c); this.sw.trail = T;
    if (T.length > 1 && !this.paused && !this.ended) { g.save(); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter'; for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i], f = Math.min(1, 1 - (now - b.t) / 260) * (i / T.length); for (const [w, al, col] of [[15, 0.22, c], [6, 0.65, c], [2, 1, '#ffffff']] as [number, number, string][]) { g.globalAlpha = f * al; g.strokeStyle = col; g.lineWidth = (w * (0.4 + f * 0.6)) / k; g.beginPath(); g.moveTo((a.x - ox) / k, (a.y - oy) / k); g.lineTo((b.x - ox) / k, (b.y - oy) / k); g.stroke(); } } g.restore(); }
    const s = this.spark; if (s && !settings.still) { const q = (this.t - s.t) / 0.32; if (q >= 1) this.spark = null; else { const x = fb.fl + s.x * (fb.fr - fb.fl), y = fb.ft + s.y * (fb.fb - fb.ft), R = (52 + 90 * s.k) / k; g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = c; let sd = Math.floor(s.t * 977) || 1; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) { const a = r() * 6.283, l = R * (0.5 + r() * 0.7), e = 1 - (1 - q) ** 3; g.globalAlpha = (1 - q) * 0.95; for (const [w, col] of [[5, c], [1.8, '#fff']] as [number, string][]) { g.lineWidth = w / k; g.strokeStyle = col; g.beginPath(); let px = x + Math.cos(a) * l * e * 0.35, py = y + Math.sin(a) * l * e * 0.35; g.moveTo(px, py); let sq = sd; const r2 = () => (sq = (sq * 16807) % 2147483647) / 2147483647; for (let j = 1; j < 5; j++) { px = x + Math.cos(a) * l * e * (0.35 + j * 0.16) + ((r2() - 0.5) * 16) / k; py = y + Math.sin(a) * l * e * (0.35 + j * 0.16) + ((r2() - 0.5) * 16) / k; g.lineTo(px, py); } g.stroke(); } } g.restore(); } }
  }
  protected mkReplay(o: BallOutcome, crease?: 0 | 1): Replay { return super.mkReplay(o, crease); }
}
