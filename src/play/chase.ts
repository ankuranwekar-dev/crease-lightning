import { FB } from '../engine/fb';
import { KeyEv, Pads } from '../engine/app';
import { gameSpeed, settings } from '../engine/store';
import { cheer, hush, playMusic, setCrowd, sfx } from '../audio/audio';
import { teamById } from '../data/teams';
import { ARENA, groundById } from '../data/grounds';
import { BallSim } from '../sim/ball';
import { crossY, isSpin, phases, repertoire, variationName } from '../sim/bowling';
import { DT } from '../sim/env';
import type { Preset } from '../sim/field';
import { applyMut, canBowl, inn, startNextMut } from '../sim/rules';
import { aggression, bowlersOf, chooseBowler, setupBall, startOver } from '../sim/match';
import type { BallOutcome } from '../core/types';
import type { View3 } from '../three/view';
import { fateOf, Flight } from '../game/film';
import { last, MatchScene, withBall, type Beat } from '../game/match-scene';
import { lit, type Shot } from '../game/views';
import { scene } from '../game/scenery';
import { Hud } from './hud';
import { BOWL_VIEWS, Chaser, flickToField, headingOf, mark, settle, stance, VIEWS, Wings } from './cam';
import { Flick, NOTCH, Swipe } from './swipe';
import { ASSIST, attackOf, dayKey, goHard, MATCH_ASSIST, MATCH_SIGHT, parOver, SIGHT, Stage, stageMatch } from './stages';
import { BATS, give, have, keepMe, me, record, recordTour, Run, spend, unlocked } from './progress';
import { bowlAggr, cleanHit, judge, missionById, spotAt, starsWon, through, type Mission, type Verdict, STOPS, brief } from './tour';
import { CLOCK, empower, powerById, type PowerId } from './powers';
import type { Entry } from './tour';
import { CY } from '../sim/field';
import { Rng } from '../core/rng';
import { Props, type Drone, type Mark } from '../three/props';
import { missionSheet } from './sheets';
import { hex } from './dom';
import { bowlerSheet, breakSheet, matchSheet, pauseSheet, resultSheet } from './sheets';
// The arena: a match or the last overs of one, played with one finger. The ball, the bat and the fielders are the same simulation
// as everywhere else in the game; this file only gives it other cameras, other controls and a reason to win.
export interface Go { home: () => void; tour: (stop: number) => void; play: (s: Stage) => void }
/** Ideal moment to flick, in seconds after release. */
export const pressAt = (s: BallSim) => s.tPlay - 0.12;
export const KIND: Record<string, string> = { fast: 'Fast', fastmed: 'Fast-medium', med: 'Medium', off: 'Off spin', leg: 'Leg spin', slo: 'Left-arm spin', slw: 'Left-arm wrist spin' };
export const kindOf = (bowl: string | null) => KIND[(bowl ?? '').replace(/^[RL]/, '').toLowerCase()] ?? '';
let props: Props | null = null;
/** how long the fly-over lasts, and the jobs already shown it since the game was opened */
const FLY = 3.6, flown = new Set<string>();
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`, FIELD: Record<Preset, string> = { attack: 'Attacking', balanced: 'Balanced', defend: 'Defensive' };

export class ChaseScene extends MatchScene {
  full = true; padded = false; readonly hud: Hud; private sw: Swipe; private shift = 0; private shiftNow = 0; private ch: Chaser | null = null; private from: Shot | null = null; private backT = 1; private power: number | null = null; private aimAt: number | null = null; private line: [number, number][] = [];
  charge = 0; volts = 0; marks: string[] = []; private paused = false; private ended = false; private asking = false; private overRuns = 0; private overNo = 1; private spark: { x: number; y: number; t: number; k: number } | null = null; private judged = false; private hitT = -1; private sixN = 0; private day = dayKey(); private lastTap = 0; private endT = 0; result: Run | null = null; private wings = new Wings(); private spd = 1; private bowled = 0; private grab: { id: number; g: [number, number]; x: number; y: number } | null = null; private chipKey = '';
  /** the World Tour job being played, if any; its balls so far; the powers running and for how long */
  readonly job: Mission | null = null; log: Entry[] = []; running = new Map<PowerId, number>(); lives = 0; marksOn: Mark[] = []; drone: Drone | null = null; private zoneHit = -1; private droneHit = false; private droneBalls = 0; private loft = false; private markN = 0; private seen = 0;
  constructor(readonly st: Stage, readonly go: Go) {
    super(stageMatch(st, me.team), { mode: 'chase', onEnd: () => { /* the sheet comes up by itself */ }, onQuit: () => go.home() });
    this.hud = new Hud({ pause: () => this.pause(), move: d => this.move(d), view: () => this.nextView(), bowl: () => this.runIn(), field: () => this.nextField(), side: () => this.nextSide(), type: i => this.pickType(i), power: id => this.usePower(id) }); if (st.mission) { this.job = missionById(st.mission); if (st.bowl) this.preset = st.field; } this.sw = new Swipe(this.hud.pad, { flick: f => this.flick(f), tap: t => this.tapped(t), touch: e => this.touchDown(e) });
    this.hud.pad.addEventListener('pointermove', this.dragAim); this.hud.pad.addEventListener('pointerup', this.dropAim); this.hud.pad.addEventListener('pointercancel', this.dropAim);
  }
  /** seconds of fly-over still to come */ private fly0 = 0;
  /** A ride in from high over the ground to behind the bowler's arm, so that the place is seen before it is played in. */
  private flight(k: number): Shot {
    const e = k * k * (3 - 2 * k), g = this.sim.s.ground, m = (a: number, b: number) => a + (b - a) * e, a = -2.5 * (1 - e), R = m(Math.max(34, g.rx * 0.85), 30);
    return { x: Math.sin(a) * R, y: 8 + Math.cos(a) * R, z: m(21, 6.5), tx: 0, ty: m(12, 3), tz: m(2, 1.2), fov: this.tall ? m(66, 30) : m(46, 22), exact: true, ball: 2.8 };
  }
  /** the fly-over is done, or was tapped away: glide on to the chosen camera */
  private landed() { if (this.fly0 <= 0) return; this.from = this.flight(1 - this.fly0 / FLY); this.fly0 = 0; this.backT = 0; this.hud.intro(null); }
  get match() { return this.st.kind === 'match'; } get wickets() { return this.st.wkts + this.lives; }
  get goalNow(): Verdict | null { return this.job ? judge(this.job, this.log, this.lives) : null; } get chasing() { return inn(this.m).target !== null; }
  get viewId() { return this.bowling ? (0 as const) : me.view === 3 ? (0 as const) : (3 as const); } get film() { return !settings.still; } get tall() { return window.innerHeight > window.innerWidth; } get heading(): 1 | -1 { return this.bowling ? -1 : headingOf(me.view); }
  private get home(): Shot { return this.bowling ? mark(me.bowlView, this.tall) : stance(me.view, this.sim.hand, this.tall, this.sim.spin); }
  get calm() { return this.paused || this.ended || this.asking || this.phase === 'beats' || this.phase === 'wait'; }
  enter() { if (!this.hud.root.isConnected) this.app.root.appendChild(this.hud.root); this.hud.root.style.setProperty('--bat', hex(BATS[me.bat].c)); this.app.v3.lens.crisp = true; if (!props) { props = new Props(); this.app.v3.world.root.add(props.root); } props.clear(); super.enter(); playMusic(null);
    const J = this.job; if (J && !settings.still && !flown.has(J.id)) { flown.add(J.id); this.fly0 = FLY; const S = STOPS[J.stop]; this.hud.mode('cut'); this.hud.intro({ ground: S.name, job: J.name, ask: brief(J), tint: S.tint[0] }); sfx('over', 0.7); } }
  leave() { props?.clear(); this.sw.free(); this.hud.root.remove(); const v = this.app.v3; v.comet = null; v.aura.k = 0; v.hidden = null; v.lens.crisp = false; v.world.city.face(1); setCrowd(0); hush(); }
  veil(on: boolean) { this.hud.root.hidden = on; }
  pads(): Pads { return { A: '', B: '', C: '', run: '', back: '' }; }
  hide() { if (!this.ended && !this.asking) this.pause(); }
  store() { /* short games: nothing to keep */ }

  // --- input -------------------------------------------------------------------------------------------------------------
  private pause() { if (this.paused || this.ended || this.asking) return; this.paused = true; sfx('move'); this.hud.open(pauseSheet(this.st, { resume: () => { this.paused = false; this.hud.close(); }, again: () => this.go.play(this.st), home: () => this.quit() })); }
  /** walking away from tonight's chase uses up a try, like losing it */ private quit() { if (this.st.kind === 'daily' && this.marks.length && !this.ended) { const i = inn(this.m); this.ended = true; record('daily', { won: false, runs: i.runs, wkts: i.wkts, used: i.balls, left: this.left, stars: 0, volts: this.volts, marks: this.marks }, { day: this.day }); } this.job ? this.go.tour(this.job.stop) : this.go.home(); }
  /** true = this touch is used up */
  private touchDown(e: PointerEvent): boolean {
    if (this.paused || this.ended || this.asking) return true; if (this.fly0 > 0) { this.lastTap = performance.now(); this.landed(); return true; } if (this.phase === 'beats' && this.beatT > 0.25) { this.lastTap = performance.now(); this.endBeat(true); return true; } if (performance.now() - this.lastTap < 90) return true;
    if (this.bowling) { if (this.phase === 'live' && this.meterTap === null && this.gun < 0.45) { this.hud.say('Too late. Tap when the rings meet', 'low'); return true; } if (this.phase === 'run') { this.evq.push({ act: 'A', down: true, t: e.timeStamp }); return true; } if (this.phase === 'pre') { const g = this.app.v3.ground(e.clientX / window.innerWidth, e.clientY / window.innerHeight); if (g) this.grab = { id: e.pointerId, g, x: this.aim.x, y: this.aim.y }; } return true; } return false;
  }
  /** the target follows the finger, but from beside it, so that the finger does not cover it */
  private dragAim = (e: PointerEvent) => { const q = this.grab; if (!q || e.pointerId !== q.id || this.phase !== 'pre') return; const g = this.app.v3.ground(e.clientX / window.innerWidth, e.clientY / window.innerHeight); if (!g) return; this.aim.x = Math.max(-1.1, Math.min(1.1, q.x + g[0] - q.g[0])); this.aim.y = Math.max(0.4, Math.min(13, q.y + (g[1] - q.g[1]) * 0.8)); };
  private dropAim = (e: PointerEvent) => { if (this.grab?.id !== e.pointerId) return; this.grab = null; if (this.phase === 'pre' && this.bowling) this.warnWide(); };
  /** a ball aimed where the umpire will call it: say so before it is bowled */
  private warnWide() { this.build(); const c = crossY(this.sim.path, 1.2), x = (c?.x ?? 0) * this.sim.hand; this.hud.say(x > 0.9 ? 'That is wide of the off stump: a wide' : x < -0.34 ? 'That goes down the leg side: a wide' : ''); }
  private move(d: number) { if (this.bowling || (this.phase !== 'pre' && this.phase !== 'run')) return; const n = Math.max(-0.3, Math.min(0.3, this.shift + d * 0.15 * this.sim.hand * this.heading)); if (Math.abs(n - this.shift) < 0.01) return; this.shift = n; sfx('step', 0.7); this.setup.shift = n; this.sim = new BallSim(this.setup); }
  private nextView() { if (this.phase === 'live' || this.ended) return; const from = this.home; if (this.bowling) me.bowlView = (me.bowlView + 1) % BOWL_VIEWS.length; else me.view = (me.view + 1) % VIEWS.length; keepMe(); sfx('move'); this.from = from; this.backT = headingOf(me.view) === this.heading && !settings.still && Math.abs(from.y - this.home.y) < 20 ? 0 : 1; this.hud.camera(this.bowling ? BOWL_VIEWS[me.bowlView] : VIEWS[me.view]); }
  private runIn() { if (this.phase !== 'pre' || !this.bowling) return; this.evq.push({ act: 'A', down: true, t: performance.now() }); this.preT = Math.max(this.preT, 0.21); this.grab = null; this.hud.say(this.bowled < 4 ? 'Tap when the rings meet' : ''); }
  private nextField() { if (this.phase !== 'pre' || !this.bowling) return; this.evq.push({ act: 'run', down: true, t: performance.now() }); }
  private nextSide() { if (this.phase !== 'pre' || !this.bowling) return; this.evq.push({ act: 'C', down: true, t: performance.now() }); }
  private pickType(i: number) { if (this.phase !== 'pre' || !this.bowling) return; this.vi = i; this.plan.variation = repertoire(this.setup.bowler)[i]; sfx('move'); this.build(); }
  private refOf(t: number) { return Math.round(this.sim.tick + this.acc + ((t - settings.lag - this.lastNow) / 1000) * this.rate() * 240); }
  private canHit(ref: number) { const s = this.sim; if (this.phase === 'live' && s.shotAt < 0 && s.phase === 'flight' && ref > 8) return true; if (this.phase === 'run' || (this.phase === 'live' && ref <= 8)) this.hud.say('Too soon: wait for the rings to meet', 'low'); return false; }
  private flick(f: Flick) {
    if (this.paused || this.bowling) return; const ref = this.refOf(f.t); if (!this.canHit(ref)) return; const air = f.pow > NOTCH, pow = air ? (f.pow - NOTCH) / (1 - NOTCH) : f.pow / NOTCH, w = flickToField(f.dir, this.heading), az = w * this.sim.hand;
    this.sim.input({ tick: this.sim.tick, ref, kind: 'shot', btn: (this.loft = air) ? 'loft' : 'ground', aim: Math.round(az), pow: Math.round(pow * 100) / 100 }); this.power = f.pow; this.aimAt = w; this.after(ref); sfx('swish', 0.5 + f.pow * 0.5);
  }
  private tapped(t: number) { if (!this.bowling) this.block(t); }
  private block(t: number) { if (this.paused) return; const ref = this.refOf(t); if (!this.canHit(ref)) return; this.sim.input({ tick: this.sim.tick, ref, kind: 'shot', sector: 0, btn: 'defend' }); this.loft = false; this.power = 0; this.aimAt = null; this.after(ref); }
  /** how the moment compared with the ideal one */ private off = 0; private after(ref: number) { this.off = ref * DT - pressAt(this.sim); this.app.buzz(8); }
  key(e: KeyEv) {
    if (this.ended || this.asking) { if (e.down && e.a === 'A') this.hud.sheet.querySelector<HTMLElement>('.go')?.click(); if (this.ended && e.down && e.a === 'pause') (this.job ? this.go.tour(this.job.stop) : this.go.home()); return; }
    if (this.fly0 > 0 && !this.paused) { if (e.down) this.landed(); return; }
    if (this.paused) { if (e.down && (e.a === 'A' || e.a === 'pause')) this.hud.sheet.querySelector<HTMLElement>('.go')?.click(); return; }
    if (e.down && e.a === 'pause') { this.pause(); return; } if (e.a === 'cam') { if (e.down) this.nextView(); return; } if (this.phase === 'beats') { if (e.down && e.a === 'A' && this.beatT > 0.25) this.endBeat(true); return; }
    if (this.bowling) { this.evq.push({ act: e.a, down: e.down, t: e.t }); return; }
    if (e.a === 'run' || e.a === 'back') { if (e.down) this.move(e.a === 'run' ? 1 : -1); return; }
    if (e.down && (e.a === 'A' || e.a === 'B' || e.a === 'C')) { const ref = this.refOf(e.t); if (!this.canHit(ref)) return; const d = this.app.dir8(); if (e.a === 'C') { this.block(e.t); return; } this.flick({ dir: d ? [0, 0, 45, 90, 135, 180, -135, -90, -45][d] : this.heading === 1 ? 0 : 180, pow: e.a === 'B' ? 0.95 : 0.45, t: e.t }); }
  }
  tapAny() { return false; }

  // --- powers, circles and the drone --------------------------------------------------------------------------------------
  /** which powers may be used now, with how many are in the bag */
  private powerButtons() { const side = this.bowling ? 'bowl' : 'bat', U = this.st.kind === 'daily' ? [] : unlocked().filter(p => p.side === side && (p.id !== 'life' || !!this.job)); return U.map(p => ({ id: p.id, name: p.name, n: have(p.id), left: p.id === 'life' ? 0 : this.running.get(p.id) ?? 0, icon: p.icon, c: p.c })); }
  usePower(id: PowerId) {
    if (this.paused || this.ended || this.asking || (this.phase !== 'pre' && !(this.phase === 'run' && this.batting))) { this.hud.say('Use a power before the bowler runs in', 'low'); return; }
    const p = powerById(id); if (this.running.has(id) || have(id) < 1) { this.hud.say(have(id) < 1 ? `No ${p.name} left. Finish jobs or catch drones` : `${p.name} is already on`, 'low'); return; }
    if (this.st.kind === 'daily' || (p.side === 'bowl') !== this.bowling) return; spend(id); if (id === 'life') this.lives++; else this.running.set(id, 6); sfx('drum', 0.9); cheer(0.4); this.hud.pop(p.name.toUpperCase(), p.line, 'charge'); if (this.phase === 'pre') { this.build(); this.signs(); }
  }
  /** a lit circle in open grass, somewhere a stroke can reach */
  private newMark(): Mark {
    const g = this.sim?.s.ground ?? groundById(this.st.ground ?? ARENA.id);
    const men = this.sim ? this.sim.fielders.filter((_, i) => i > 1).map(p => ({ x: p.x * this.sim.hand, y: p.y })) : [];
    return { ...spotAt(this.st.seed, this.markN++, g.rx, g.ry, men), lit: false };
  }
  private callDrone() {
    if (this.st.kind === 'daily' || !this.batting) { this.drone = null; return; } if (this.drone && ++this.droneBalls < 3) return; this.drone = null;
    const n = this.m.totalBalls, r = new Rng(this.st.seed, 57, n); if (n - this.seen < 4 || r.next() > 0.22 || !unlocked().some(p => p.side === 'bat')) return;
    const g = this.sim.s.ground, az = (r.range(-70, 70) * Math.PI) / 180, f = r.range(0.45, 0.66); this.drone = { x: Math.sin(az) * g.rx * f, y: CY + Math.cos(az) * g.ry * f, age: 0 }; this.droneBalls = 0; this.seen = n; sfx('chat', 0.7); this.hud.say('Supply drone! Hit it through its beam', 'good');
  }
  /** has the ball gone through anything that is lit? Looked at every step of the ball */
  private lightUp(s: BallSim) {
    if (s.liveT < 0 || !s.bat?.ball || !this.batting) return; const b = s.ball, h = s.hand;
    if (this.zoneHit < 0) for (const [i, m] of this.marksOn.entries()) if (through(b, m, h)) { this.zoneHit = i; m.lit = true; props?.burst(b.x, b.y, 0.3, [0xffd21e, 0x5affa8, 0xffffff]); sfx('chat', 0.9); cheer(0.6); this.app.buzz(30); break; }
    if (this.drone && !this.droneHit && b.z < 14 && Math.hypot(b.x - this.drone.x * h, b.y - this.drone.y) < 2.6) { this.droneHit = true; props?.burst(b.x, b.y, Math.max(1, b.z), [0x58f0ff, 0xc98a2e, 0xffffff, 0xffd21e]); this.drone = null; me.drones++; const U = unlocked().filter(p => p.side === 'bat'), p = U[me.drones % U.length]; give(p.id); this.volts += 120; sfx('roar', 0.8); this.app.buzz([30, 30, 60]); this.hud.pop('CAUGHT IT', `${p.name} and 120 volts`, 'charge'); }
  }
  /** where a struck ball went, in the batter's view */
  private headed(s: BallSim): number | null { const p = this.line.find(([x, y]) => Math.hypot(x, y - 1.5) > 18) ?? this.line[this.line.length - 1]; return s.bat?.ball && p ? (Math.atan2(p[0] * s.hand, p[1] - 1.5) * 180) / Math.PI : null; }

  // --- from ball to ball ----------------------------------------------------------------------------------------------------
  /** runs wanted: by the player when he bats, by the others when he bowls. In a first innings there is nothing to want. */
  get need() { const i = inn(this.m); return this.st.kind === 'sudden' ? parOver(this.overNo) - this.overRuns : i.target === null ? 0 : i.target - i.runs; }
  get left() { const i = inn(this.m); return this.st.kind === 'sudden' ? 6 - (i.balls % 6) : this.st.balls - i.balls; }
  next() {
    const m = this.m, i = inn(m); this.fc = null; this.beats = []; if (this.ended) return; if (this.isOver()) { this.finish(); return; }
    if (i.done) { this.phase = 'wait'; this.ask(breakSheet(this.L, () => { this.answered(); startNextMut(this.m); this.overRuns = 0; this.ch = null; this.from = null; this.marks = []; this.next(); })); sfx('over', 0.8); return; }
    if (!i.bowler) {
      if (this.match && this.bowling) { const L = bowlersOf(m.xi[(1 - i.bat) as 0 | 1]).filter(p => canBowl(m, p.id)).slice(0, 5); this.phase = 'wait'; this.ask(bowlerSheet(this.L, L, id => { this.answered(); startOver(this.L, id); this.aim.set = ''; this.pre(); })); return; }
      if (this.match) startOver(this.L, chooseBowler(this.L, this.rng));
      else { const L = attackOf(this.bowling && !this.match ? { ...this.st, op: me.team, difficulty: 1 } : this.match ? this.st : { ...this.st, op: this.m.cfg.teams[1 - this.human!] }), n = Math.floor(i.balls / 6), pool = L.slice(0, Math.min(4, L.length)), b = [...pool.slice(n % pool.length), ...pool, ...L].find(p => p.id !== i.prev && canBowl(m, p.id)) ?? L.find(p => p.id !== i.prev)!; startOver(this.L, b.id); }
    }
    this.pre();
  }
  private ask(e: HTMLElement) { this.asking = true; this.hud.clearPop(); this.hud.say(''); this.hud.mode('end'); this.hud.open(e); } private answered() { this.asking = false; this.hud.close(); sfx('ok'); }
  private isOver() { const i = inn(this.m); if (this.match) return !!this.m.result; if (this.st.kind === 'sudden') return this.lost; const V = this.goalNow; if (V) return V.done || V.failed; return i.wkts >= this.st.wkts || i.balls >= this.st.balls || i.runs >= i.target!; } private lost = false;
  private signs() { const C = this.app.v3.world.city, V = this.goalNow; if (V && this.job) { const left = Math.max(0, V.of - V.have); C.face(this.heading); C.write(String(left), 0xffd84a); C.ribbon(`${left} ${V.label.toUpperCase()}`, this.job.name.toUpperCase()); return; } const n = Math.max(0, this.need), i = inn(this.m), chase = this.chasing || this.st.kind === 'sudden'; C.face(this.heading); C.write(String(chase ? n : i.runs), !chase ? 0x9fe6ff : this.bowling ? 0xffd84a : n <= this.left ? 0x8fffb0 : n > this.left * 2 ? 0xff7a5a : 0xffd84a); C.ribbon(chase ? (this.st.kind === 'sudden' ? `NEED ${n} THIS OVER` : `NEED ${n} FROM ${this.left}`) : `${teamById(this.m.cfg.teams[i.bat]).code} ${i.runs}-${i.wkts}`, this.charge >= 5 && this.batting ? 'FULLY CHARGED' : this.st.name.toUpperCase()); }
  pre() { const c = this.ch; this.from = c && c.heading === this.heading ? c.shot : null; this.backT = this.from ? 0 : 1; this.ch = null; this.power = null; this.aimAt = null; this.judged = false; this.line = []; this.hitT = -1; this.spark = null; this.grab = null; this.zoneHit = -1; this.droneHit = false; super.pre(); if (this.job?.goal.k === 'targets') while (this.marksOn.length < 2) this.marksOn.push(this.newMark()); this.callDrone(); this.signs(); this.guide(); }
  protected build() {
    const st = this.st, d = st.difficulty, bat = this.batting; const job = this.job; if (bat && !this.match) this.preset = st.field; const s = empower(setupBall(this.L, { plan: { ...this.plan }, preset: this.preset, autoRun: true, ...(bat ? { aggr: this.chasing && (this.left <= 2 || this.need <= this.left) ? 0.9 : 0.75 } : { aggr: job && job.goal.k !== 'defend' ? bowlAggr(job.goal, d) : goHard(d, st.overs ?? 2, aggression(this.m)) }) }), new Set(this.running.keys()));
    if (bat) { if (!this.match) s.maxDeep = st.deep; s.assist = (this.match ? MATCH_ASSIST : ASSIST)[d] * (this.running.has('sweet') ? 0.55 : 1); s.sight = (this.match ? MATCH_SIGHT : SIGHT)[d]; if (this.chasing && this.left === 1 && (!job || job.goal.k === 'chase')) s.must = this.need; s.shift = this.shift; } else if (job) s.maxDeep = st.deep;
    this.setup = s; this.sim = new BallSim(s); if (this.phase !== 'run') this.tr = this.bowling ? -(isSpin(s.bowler.bowl) ? 1.7 : 1.95) : -(isSpin(s.bowler.bowl) ? 1.4 : 1.65);
  }
  /** a kinder rhythm than in a long match: a thumb on glass has no key to feel */
  sweet(): [number, number] { const [a, z] = super.sweet(), k = [1.9, 1.5, 1.2][this.m.cfg.difficulty] * (this.running.has('pin') ? 2.2 : 1); return [a * k, z * k]; }
  protected release() {
    if (this.bowling) { const m = this.meterTap ?? [0.35, 0.6, 1][this.m.cfg.difficulty]; this.plan.meter = m; this.build(); this.hud.say(this.meterTap === null ? 'No tap: the ball drifts' : m === 0 ? 'Perfect rhythm' : m < 0 ? 'Early: it loses pace' : m >= 1 ? 'Overstepped' : 'Late: it loses its line', m === 0 ? 'good' : 'low'); }
    this.phase = 'live'; this.called = 0; this.mine = false; this.ei = 0; this.acc = 0; this.gun = 0.01; this.fieldT = 0; this.spd = this.rate();
  }
  private guide() {
    if (this.bowling) { this.hud.say(['Drag the gold ring to where the ball should pitch', 'Press Bowl. Tap when the rings meet', 'Change the ball and the field below'][this.bowled] ?? ''); return; }
    const n = this.marks.length, up = this.heading === 1; this.hud.say(!me.taught ? ['Flick when the white ring meets the gold one', up ? 'The ball goes where you flick' : 'The ball goes where you flick. Down is straight', 'A short flick keeps it on the ground. A long one goes in the air', 'Look at the map: flick between the men', 'Tap to block a good ball', 'Move across with the arrows'][n] ?? '' : this.chasing && this.left === 1 ? 'Last ball' : '');
  }
  /** real pace while the ball is on its way; a short breath on a clean hit; quicker when nothing more can happen */
  protected rate() { const s = this.sim; if (s.liveT < 0) return this.bowling ? 0.8 : gameSpeed(this.m.cfg.difficulty) * (this.running.has('clock') ? CLOCK : 1); const v = s.bat?.speed ?? 0, t = s.t - s.liveT; if (s.bat?.ball && v > 19 && t < 0.3 && !settings.still) return 0.6; if (t > 0.5) { const still = s.runners.every(r => r.state === 'in'), aloft = !s.bounced && s.ball.z > 1.6 && !!s.bat?.ball; if (still && (s.holder >= 0 || s.phase === 'dead') && !s.outcome.wicket) return 2.2; if (!aloft && s.phase !== 'dead') return 1.25; } return s.phase === 'dead' && !this.ch ? 1.5 : 1; }
  protected runLive(dt: number) {
    const s = this.sim, want = this.rate(); this.spd = s.liveT < 0 ? want : this.spd + (want - this.spd) * Math.min(1, dt * 7); const sp = this.spd; this.acc += dt * sp * 240; while (this.acc >= 1 && !s.done) { this.tween.mark(s); s.step(); this.acc--; this.lightUp(s); } this.hold = 0; this.gun += dt; this.events(); this.calls();
    const b = s.ball, hit = !!s.bat?.ball && s.liveT >= 0; if (hit && this.hitT < 0) this.struck();
    if (this.batting && !this.judged && s.bat && (hit || s.bat.grade === 'miss') && s.t > s.bat.t) this.verdictOf();
    if (hit && this.line.length < 400) this.line.push([b.x, b.y]);
    if (!this.ch && s.liveT >= 0 && s.phase !== 'dead') { const far = Math.hypot(b.x, b.y - 1.5); if ((hit && far > 2.2 && (s.bat!.speed > 6 || far > 5)) || (!hit && far > 24)) { this.fly = new Flight(); this.ch = new Chaser(this.home, this.tall, window.innerWidth / window.innerHeight, this.heading); } }
    if (this.ch) this.ch.update(s, dt * sp, (this.flyAt = this.fly.step(s, dt) ?? this.tween.ball(s, this.acc))); if (s.done) this.finishBall();
  }
  protected stepUnder(dt: number) { if (this.ch) this.ch.update(this.sim, dt, (this.flyAt = this.fly.step(this.sim, dt) ?? this.flyAt)); }
  /** the instant of contact */
  private struck() { const s = this.sim, r = s.bat!, W = this.app.v3.world; this.hitT = this.t; if (!this.batting) return; const p = this.app.v3.project(r.bx * s.hand, r.yc, Math.max(0.1, r.bz)), k = r.grade === 'perfect' ? 1 : r.grade === 'good' ? 0.55 : 0; if (k && r.speed > 9) { this.spark = { x: p[0], y: p[1], t: this.t, k }; if (this.charge >= 5) { W.city.strike(settings.still); W.city.surge(0.6); } } }
  private verdictOf() {
    this.judged = true; const b = this.sim.bat!, ms = Math.round((Math.abs(this.off) * 1000) / gameSpeed(this.m.cfg.difficulty)), late = this.off > 0; if (b.shot.soft) this.hud.say(b.ball ? 'Blocked' : '');
    else if (!b.ball && b.grade !== 'miss') { const x = b.bx + b.dx, L = b.shot.x, side = x > L[1] + (this.sim.s.shift ?? 0) ? 1 : x < L[0] + (this.sim.s.shift ?? 0) ? -1 : 0; this.hud.say(this.sim.outcome.extras.some(e => e.kind === 'wide') ? 'Too wide to reach' : side && Math.sign(b.shot.az || 1) !== side ? 'Right moment, wrong side for that line' : side ? 'Right moment, out of reach. Move across' : 'Right moment, but it beat the bat', 'low'); }
    else if (b.grade === 'perfect') this.hud.say('Perfect timing', 'good'); else if (b.grade === 'good') this.hud.say(ms > 30 ? (late ? 'Good, a touch late' : 'Good, a touch early') : 'Good timing', 'good'); else this.hud.say(`${late ? 'Late' : 'Early'} by ${ms} ms`, 'low');
  }

  protected finishBall() {
    const s = this.sim, o = s.outcome, m = this.m, i = inn(m), sid = i.on[0], bid = i.bowler!, tot = o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0), wk = o.wicket, bat = this.batting, C = this.app.v3.world.city, H = this.hud; this.lastReplay = { s: this.setup, ins: [...s.inputs], o }; applyMut(m, o);
    this.log.push({ runs: tot, off: o.runsBat, four: o.boundary === 4, six: o.boundary === 6, wicket: !!wk, legal: o.legal, loft: this.loft, clean: cleanHit(s), zone: this.zoneHit >= 0, az: this.headed(s) }); this.loft = false; if (o.legal) for (const [k, v] of this.running) { if (v <= 1) this.running.delete(k); else this.running.set(k, v - 1); }
    const glass = bat && o.boundary === 6 && this.sim.s.ground.landmark === 'gully' && Math.abs(Math.abs(this.log[this.log.length - 1].az ?? 0) - 90) < 55; if (glass) { me.windows++; keepMe(); props?.burst(s.ball.x, s.ball.y, Math.max(2, s.ball.z), [0xbfeaff, 0xffffff, 0x7fd8ff]); } if (bat && !me.taught && this.marks.length >= 5) me.taught = true; if (!bat) this.bowled++;
    let sub = '';
    if (bat) { // charge: clean hits build it, a miss or an edge spends it
      const g = s.bat?.grade, clean = !!s.bat?.ball && !s.bat.shot.soft && (g === 'perfect' || g === 'good'), mult = this.charge >= 5 ? 3 : this.charge >= 3 ? 2 : 1, got = Math.round((tot * 10 + (clean ? (g === 'perfect' ? 10 : 4) : 0)) * mult), was = this.charge; this.volts += got; if (wk) this.charge = 0; else if (clean) this.charge = Math.min(5, this.charge + (g === 'perfect' ? 2 : 1)); else if (s.bat && !s.bat.shot.soft) this.charge = Math.max(0, this.charge - 2); if (this.charge >= 5 && was < 5) { sfx('drum', 0.9); cheer(0.7); C.surge(0.6); this.full5 = true; } sub = got ? `+${got} volts${mult > 1 ? ` ×${mult}` : ''}` : '';
    } else { const got = wk ? 50 : tot === 0 ? 8 : 0; this.volts += got; sub = got ? `+${got} volts` : ''; }
    this.marks.push(wk ? 'W' : o.extras.some(e => e.kind === 'wide') ? 'wd' : o.extras.some(e => e.kind === 'noball') ? 'nb' : String(tot)); this.overRuns += tot; const legalEnd = o.legal && i.balls % 6 === 0, B: Beat[] = [], hold = (d: number): Beat => ({ d, draw: () => { /* the page shows it */ } }), won = bat && this.chasing && this.st.kind !== 'sudden' && i.runs >= i.target!, W = this.match ? m.cfg.wickets ?? 10 : this.wickets;
    if (this.st.kind === 'sudden') { if (wk || (legalEnd && this.overRuns < parOver(this.overNo))) this.lost = true; }
    this.speak(o, tot, last(sid), last(bid)); const more = this.match ? !i.done : !this.isOver();
    if (wk) { H.pop(bat ? 'OUT' : 'WICKET', this.howOut(o), bat ? 'out' : 'got'); C.write('OUT', bat ? 0xff5a4a : 0x8fffb0); if (!bat) { C.fireworks(4); C.surge(0.8); } B.push(hold(1.0)); this.addReplay(B, o); if (more) { B.push({ d: 1.1, start: () => H.pop(last(i.on.find(q => i.bats[q].b === 0) ?? i.on[0]), `${plural(W - i.wkts, 'wicket')} left`, 'info'), draw: () => { /* */ } }); this.shift = 0; } }
    else if (o.boundary === 6) { this.sixN++; if (glass) this.volts += 60; H.pop('SIX', glass ? 'Somebody\u2019s window!  +60 volts' : `${Math.round(o.carry)} metres${sub ? '  ' + sub : ''}`, bat ? 'six' : 'them'); if (bat) { C.write('6', 0xff6aa0); C.fireworks(4); if (!settings.still) C.strike(); C.surge(0.8); } B.push(hold(1.35)); if (won || (bat && this.sixN % 2 === 1)) this.addReplay(B, o); }
    else if (o.boundary === 4) { H.pop('FOUR', sub, bat ? 'four' : 'them'); if (bat) { C.write('4', 0x7fd8ff); C.surge(0.4); } B.push(hold(1.15)); if (won) this.addReplay(B, o); }
    else { if (tot) H.pop(String(tot), sub, bat ? 'run' : 'run them'); else if (!bat && sub) H.pop('Dot ball', sub, 'info small'); B.push(hold(tot ? 0.6 : 0.4)); }
    if (this.full5 && more) B.push({ d: 1.0, start: () => H.pop('CHARGED', 'Volts count three times until you miss one', 'charge'), draw: () => { /* */ } }); this.full5 = false;
    if (legalEnd && more) { const n = this.overRuns; if (this.st.kind === 'sudden') { this.overNo++; B.push({ d: 1.5, start: () => { H.pop(`${parOver(this.overNo)} to stay in`, `Over ${this.overNo}. You made ${n}`, 'info'); sfx('over', 0.8); }, draw: () => { /* */ } }); } else if (this.match) B.push({ d: 1.4, start: () => { H.pop(`${teamById(m.cfg.teams[i.bat]).code} ${i.runs}/${i.wkts}`, `${plural(n, 'run')} from the over`, 'info'); sfx('over', 0.8); }, draw: () => { /* */ } }); this.overRuns = 0; if (this.match) this.fresh = true; }
    if (this.zoneHit >= 0) { const at = this.zoneHit; B.push({ d: 0.9, start: () => { H.pop('CIRCLE LIT', '+80 volts', 'charge'); this.marksOn[at] = this.newMark(); }, draw: () => { /* */ } }); this.volts += 80; }
    this.excite = Math.max(this.excite, o.boundary || wk || this.zoneHit >= 0 ? 1 : 0.2); this.queue(B);
  } private full5 = false; /** a new over: clear the dots when the next ball is ready */ private fresh = false;
  protected endBeat(skip: boolean) { this.hud.clearPop(skip ? 0 : 500); super.endBeat(skip); }
  private howOut(o: BallOutcome) { const w = o.wicket!, f = w.fielder ? last(w.fielder) : ''; return w.how === 'bowled' ? 'Bowled' : w.how === 'lbw' ? 'Leg before' : w.how === 'caught' ? `Caught ${f}` : w.how === 'runout' ? 'Run out' : w.how === 'stumped' ? 'Stumped' : 'Hit wicket'; }
  private speak(o: BallOutcome, tot: number, b: string, w: string) { const k = o.wicket ? (o.wicket.how === 'caught' ? 'caught' : o.wicket.how) : o.boundary === 6 ? 'six' : o.dropped ? 'drop' : o.boundary === 4 ? (/edge|glove/.test(o.contact) ? 'fourEdge' : 'four') : o.extras.some(e => e.kind === 'wide') ? 'wide' : o.extras.some(e => e.kind === 'noball') ? 'noball' : tot === 3 ? 'three' : tot === 2 ? 'two' : tot === 1 ? 'single' : o.contact === 'none' && o.shot ? 'beaten' : 'dot'; if (o.extras.some(e => e.kind === 'wide')) sfx('wide'); if (o.extras.some(e => e.kind === 'noball')) sfx('noball'); if (['single', 'dot', 'two'].includes(k) && this.sayT > 0) return; this.sayT = 6; this.talk(k, { b, w, f: o.wicket?.fielder ? last(o.wicket.fielder) : o.dropped ? last(o.dropped) : 'the fielder', s: '', t: '', n: o.boundary === 6 ? Math.round(o.carry) : inn(this.m).runs, r: o.region ?? 'STRAIGHT', k: o.kmh.toFixed(0), x: (o.shot ?? '').toLowerCase() }); }

  // --- the end -----------------------------------------------------------------------------------------------------------------
  private finish() {
    this.ended = true; this.endT = this.t; this.phase = 'wait'; const st = this.st, C = this.app.v3.world.city, m = this.m, mine = m.innings.find(q => q.bat === this.human) ?? inn(m), i = this.match ? mine : inn(m); let r: Run, good: boolean, sheet: HTMLElement; C.face(1);
    if (this.job) {
      const V = this.goalNow!, stars = starsWon(this.job, this.log, this.lives), won = V.done; r = { won, runs: inn(m).runs, wkts: inn(m).wkts, used: inn(m).balls, left: Math.max(0, st.balls - inn(m).balls), stars, volts: this.volts + (won ? 150 + stars * 80 : 30), marks: this.marks }; const news = recordTour(this.job.id, stars, r.volts, this.marks.filter(k => k === '6').length);
      good = won; C.write(won ? 'WON' : 'OUT', won ? 0x8fffb0 : 0xff7a5a); sheet = missionSheet(this.job, V, r, news, { ...this.go, home: () => this.go.tour(this.job!.stop) });
    } else if (this.match) { const won = m.result!.winner === this.human; r = { won, runs: i.runs, wkts: i.wkts, used: i.balls, left: Math.max(0, st.balls - inn(m).balls), stars: 0, volts: this.volts + (won ? 150 + st.overs! * 25 : 40) * (1 + st.difficulty * 0.5), marks: this.marks }; const news = record('match', r, { match: `${st.difficulty}-${st.overs}` }); good = won; C.write(won ? 'WON' : m.result!.winner === null ? 'TIED' : 'LOST', won ? 0x8fffb0 : 0xff7a5a); sheet = matchSheet(this.L, st, r, news, this.go); }
    else {
      const won = st.kind === 'sudden' ? false : i.runs >= i.target!, left = Math.max(0, st.balls - i.balls), stars = won ? 1 + (i.wkts === 0 ? 1 : 0) + (left >= st.spare ? 1 : 0) : 0; r = { won, runs: i.runs, wkts: i.wkts, used: i.balls, left, stars, volts: this.volts + (won ? 100 + stars * 60 : 0) + (st.kind === 'sudden' ? (this.overNo - 1) * 40 : 0), marks: this.marks }; const had = st.floor ? !!me.floors[st.floor]?.s : false, news = record(st.kind as 'daily' | 'tower' | 'sudden', r, { floor: st.floor, day: this.day, overs: this.overNo - 1 });
      good = won || (st.kind === 'sudden' && news.best); C.write(won ? 'WON' : st.kind === 'sudden' ? String(i.runs) : 'OUT', good ? 0x8fffb0 : 0xff7a5a); sheet = resultSheet(st, r, { short: Math.max(0, this.need), team: teamById(me.team).name, news, overs: this.overNo - 1, day: this.day, first: won && !had }, this.go); if (st.kind === 'tower' && won) C.climbed = (st.floor ?? 0) / 50;
    }
    this.result = r; if (good) { C.fireworks(9); C.surge(0.8); sfx('roar', 1); playMusic('win'); this.app.buzz([60, 40, 60, 40, 160]); } else { sfx('groan', 1); playMusic('loss'); }
    C.ribbon(good ? 'WHAT A FINISH' : 'SO CLOSE', st.name.toUpperCase()); this.hud.mode('end'); this.hud.say(''); this.hud.clearPop(); this.hud.open(sheet);
  }

  // --- time and picture ------------------------------------------------------------------------------------------------------------
  update(dt: number, now: number) {
    if (this.paused || this.ended || this.asking) { this.lastNow = now; return; }
    if (this.fly0 > 0) { this.lastNow = now; this.evq = []; this.t += dt; if (this.fly0 <= dt) this.landed(); else this.fly0 -= dt; return; }
    if (this.batting && (this.phase === 'live' || this.phase === 'pre') && this.evq.length) this.evq = []; if (this.batting && this.phase === 'pre') this.preT += dt * 1.1; if (this.fresh && this.phase !== 'beats') { this.fresh = false; this.marks = []; } super.update(dt, now); this.backT = Math.min(1, this.backT + dt / 0.6); this.shiftNow += (this.shift - this.shiftNow) * Math.min(1, dt * 9);
    if (this.paused || this.ended || this.asking) return; const s = this.sim, i = inn(this.m), st = this.st, b = this.beats[0], full = this.phase === 'beats' && !!b?.view, sd = st.kind === 'sudden', bw = this.setup?.bowler, bat = this.batting; if (!s || !bw) return;
    this.hud.mode(full ? 'cut' : this.phase === 'beats' || (this.phase === 'live' && (s.liveT >= 0 || !bat)) ? 'look' : bat ? 'bat' : this.phase === 'pre' ? 'bowl' : 'tap');
    const V = this.goalNow, need = V ? Math.max(0, V.of - V.have) : this.need, chase = !!V || this.chasing || sd, kmh = this.phase === 'live' || this.phase === 'beats' ? `${s.path.kmh.toFixed(0)} km/h` : '', code = teamById(this.m.cfg.teams[i.bat]).code, W = this.match ? this.m.cfg.wickets ?? 10 : this.wickets, ov = `${Math.floor(i.balls / 6)}.${i.balls % 6}`, dots = this.match || sd ? this.marks.slice(-9) : st.balls > 12 ? this.marks.slice(-11) : this.marks.slice(-18);
    this.hud.strip({ code, score: sd ? String(i.runs) : `${i.runs}/${i.wkts}`, overs: sd ? `Over ${this.overNo}` : this.match ? `${ov} of ${plural(st.overs!, 'over')}` : `${plural(W - i.wkts, 'wicket')} left`, need: chase ? need : this.left, left: this.left, label: V ? V.label : chase ? `from ${plural(this.left, 'ball')}` : 'balls left', part: V ? V.have / V.of : sd ? this.overRuns / parOver(this.overNo) : chase ? i.runs / i.target! : i.balls / st.balls, time: sd ? (i.balls % 6) / 6 : i.balls / st.balls, pips: sd && i.balls % 6 === 0 && this.phase !== 'beats' ? [] : dots, slots: this.match || sd ? 6 : Math.min(12, st.balls), bowler: last(bw.id), kind: kmh || kindOf(bw.bowl), hot: chase && bat && need > this.left * 2, them: !bat });
    this.hud.camera(this.bowling ? BOWL_VIEWS[me.bowlView] : VIEWS[me.view]); this.hud.powers(this.powerButtons()); this.hud.wind(this.sim.s.air.wx ?? 0, this.sim.s.air.wy ?? 0, this.heading); this.hud.charge(this.charge, this.charge >= 5 ? 3 : this.charge >= 3 ? 2 : 1); this.hud.power(this.power); if (this.app.frames % 2 === 0) this.hud.map(s, { aim: this.phase === 'live' && bat ? this.aimAt : null, line: this.line, heading: this.heading, marks: this.marksOn, drone: this.drone });
    if (!bat) { const rep = repertoire(bw), k = [bw.id, this.plan.variation, this.preset, this.aim.over, s.hand].join(); if (k !== this.chipKey) { this.chipKey = k; this.hud.balls(rep.map(v => variationName(v, bw.bowl, s.hand as 1 | -1)), rep.indexOf(this.plan.variation), FIELD[this.preset], this.aim.over ? 'Over the wicket' : 'Round the wicket'); } }
    const A = this.app.v3.aura; A.color.setHex(this.charge >= 5 ? 0xffe27a : BATS[me.bat].c); A.k = bat ? A.k + ((me.bat ? 0.16 : 0.05) + (this.charge / 5) * (this.charge >= 5 ? 1.0 : 0.45) - A.k) * Math.min(1, dt * 5) : 0; if (this.app.frames % 20 === 0) this.app.v3.world.city.face(this.heading);
  }
  picture(v: View3, dt: number) {
    scene.look = this.look; if (!this.sim) { this.app.backdrop(v, dt); return; } if (this.paused) dt = 0; v.world.excite = Math.max(v.world.excite, this.excite * 0.9);
    const beat = this.phase === 'beats' ? this.beats[0] : null, s = this.sim, live = this.phase === 'live' || this.phase === 'beats' || this.phase === 'wait', between = this.phase === 'live' && !s.done, t = between ? this.tween.time(s, this.acc) : live ? Math.max(0, s.t) : this.tr, home = this.home, asp = window.innerWidth / window.innerHeight; let shot: Shot, at: [number, number, number] | undefined = between ? this.tween.ball(s, this.acc) : undefined;
    props?.set(this.ended ? [] : this.marksOn.map(k => ({ ...k, x: k.x * s.hand })), this.drone && !this.ended ? { ...this.drone, x: this.drone.x * s.hand } : null, dt); if (this.drone) this.drone.age += dt;
    if (beat?.view) { v.target(null); v.hidden = null; shot = beat.view(v); v.marks({}); v.render(dt, ...lit(shot)); return; }
    if (this.ended || this.asking) { const a = 3.0 + Math.min(1.2, (this.t - this.endT) * 0.035); shot = { x: Math.sin(a) * 30, y: 6 + Math.cos(a) * 34, z: 5.5, tx: 0, ty: 26, tz: this.tall ? 4.5 : 9, fov: this.tall ? 52 : 40, exact: true }; } else if (this.fly0 > 0) shot = this.flight(1 - this.fly0 / FLY); else if (this.ch && live) { shot = this.ch.shot; at = this.flyAt; } else shot = this.from && this.backT < 1 && !settings.still ? settle(this.from, home, this.backT) : home;
    const low = this.batting && me.view !== 3; v.hidden = this.ended || this.asking || this.fly0 > 0 ? null : this.wings.ids(s, shot, asp, low && !this.ch);
    const wk = s.outcome.wicket && s.phase === 'dead', cel = wk && s.t > s.deadAt - 1.35 ? s.t - (s.deadAt - 1.35) : undefined, app = !wk && s.events.some(e => e.type === 'appeal') && s.liveT >= 0 && s.t - s.liveT < 1.2 ? s.t - s.liveT : undefined;
    v.comet = s.bat?.ball ? (!this.batting ? 0xffffff : this.charge >= 5 ? 0xffd84a : BATS[me.bat].c) : null; const go = () => withBall(s, at, () => v.draw(s, this.dress, { t, cheer: cel, appeal: app, idle: this.t, shift: this.batting && s.shotAt < 0 ? this.shiftNow : undefined }, this.look, shot)); if (between) this.tween.lend(s, this.acc, go); else go();
    const F = this.ch && live && s.liveT >= 0 && !s.bounced && s.ball.z > 2.5 && s.ball.vz < 6 && s.holder < 0 ? fateOf(s) : null; v.marks(F && F.kind === 'catch' ? { land: [F.x, F.y], big: 6, t: this.t } : {});
    const flight = this.phase === 'live' && s.liveT < 0 && s.phase === 'flight', b0 = s.path.bounces[0], T = pressAt(s), d = this.m.cfg.difficulty, far = this.heading === -1 ? 1.35 : 1;
    if (this.bowling && (this.phase === 'pre' || this.phase === 'run')) { const q = phases(this.setup.bowler).ffc, k = this.phase === 'pre' ? 0.35 : Math.max(0, Math.min(1.4, 1 + (this.tr - q) / 1.1)); v.target({ x: this.aim.x, y: this.aim.y, k, shown: 1, hot: this.meterTap === 0 || (this.phase === 'run' && Math.abs(this.tr - q) < 0.05) ? 1 : 0, size: 1.25 }); }
    else if (this.fly0 > 0) v.target(null); else if (this.batting && flight && s.t < T + 0.3) { const c = crossY(s.path, 2.4), y = b0 ? Math.max(b0.y, 2.4) : 3.2, x = b0 ? b0.x : c?.x ?? 0; v.target({ x, y, k: t / T, shown: Math.min(1, s.t / 0.06) * (s.shotAt >= 0 ? 0.5 : 1) * (d === 2 ? 0.8 : 1), hot: Math.abs(s.t - T) < 0.035 ? 1 : 0, size: far }); } else v.target(null);
    v.render(dt, ...(!this.ch && !this.ended && !this.asking ? (this.heading === 1 ? ([0, 9, 17] as [number, number, number]) : ([0, 11, 17] as [number, number, number])) : lit(shot)));
  }
  /** the finger's line, and the spark of a clean hit */
  draw(fb: FB) {
    const [ox, oy] = this.app.grid(0, 0), k = this.app.scale, g = fb.g, now = performance.now(), T = this.sw.trail.filter(p => now - p.t < 260), c = hex(this.charge >= 5 ? 0xffe27a : BATS[me.bat].c); this.sw.trail = T;
    if (T.length > 1 && !this.paused && !this.ended && this.batting) { g.save(); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter'; for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i], f = Math.min(1, 1 - (now - b.t) / 260) * (i / T.length); for (const [w, al, col] of [[15, 0.22, c], [6, 0.65, c], [2, 1, '#ffffff']] as [number, number, string][]) { g.globalAlpha = f * al; g.strokeStyle = col; g.lineWidth = (w * (0.4 + f * 0.6)) / k; g.beginPath(); g.moveTo((a.x - ox) / k, (a.y - oy) / k); g.lineTo((b.x - ox) / k, (b.y - oy) / k); g.stroke(); } } g.restore(); }
    const s = this.spark; if (s && !settings.still) { const q = (this.t - s.t) / 0.32; if (q >= 1) this.spark = null; else { const x = fb.fl + s.x * (fb.fr - fb.fl), y = fb.ft + s.y * (fb.fb - fb.ft), R = (52 + 90 * s.k) / k; g.save(); g.globalCompositeOperation = 'lighter'; let sd = Math.floor(s.t * 977) || 1; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) { const a = r() * 6.283, l = R * (0.5 + r() * 0.7), e = 1 - (1 - q) ** 3; g.globalAlpha = (1 - q) * 0.95; for (const [w, col] of [[5, c], [1.8, '#fff']] as [number, string][]) { g.lineWidth = w / k; g.strokeStyle = col; g.beginPath(); let px = x + Math.cos(a) * l * e * 0.35, py = y + Math.sin(a) * l * e * 0.35; g.moveTo(px, py); let sq = sd; const r2 = () => (sq = (sq * 16807) % 2147483647) / 2147483647; for (let j = 1; j < 5; j++) { px = x + Math.cos(a) * l * e * (0.35 + j * 0.16) + ((r2() - 0.5) * 16) / k; py = y + Math.sin(a) * l * e * (0.35 + j * 0.16) + ((r2() - 0.5) * 16) / k; g.lineTo(px, py); } g.stroke(); } } g.restore(); } }
  }
}
