import { SHORES } from '../three/water';
import { FB, INK, mixHex, rgb, W, WHITE } from '../engine/fb';
import { Act, KeyEv, keyFor, Pads, Scene } from '../engine/app';
import { gameSpeed, save, saveSettings, settings } from '../engine/store';
import { bigText, text } from '../engine/font';
import { cheer, hasClip, hush, loadVoices, playMusic, setCrowd, sfx, speak } from '../audio/audio';
import { say } from '../data/commentary';
import { Rng } from '../core/rng';
import type { BallOutcome, BallEvent, DeliveryPlan, SimInput } from '../core/types';
import { playerById, teamById } from '../data/teams';
import { BallSetup, BallSim } from '../sim/ball';
import { bowlerTravel, isSpin, phases, repertoire, variationName } from '../sim/bowling';
import { DT } from '../sim/env';
import { Preset } from '../sim/field';
import { aiPlan, aiPreset, chooseBowler, groundOf, Live, pitchNow, setupBall, startOver, tired, wantsDeclare } from '../sim/match';
import { applyMut, declare, followOnLead, howOutText, inn, newBallDue, nextDay, oversStr } from '../sim/rules';
import { SECTORS } from '../sim/shots';
import type { Signal } from '../art/poses';
import type { View3 } from '../three/view';
import { scene } from './scenery';
import { Cut, cutTo, Dress, lit, Look3, Shot } from './views';
import { airShot, clearSide, Director, FieldCam, Flight, isTrack, openShot, playShot, pushIn, replayCut, replayShot, speedAt, Take, TrackCam, fateOf, VIEWS, ViewId } from './film';
import { deliveryShot } from '../three/shot';
import * as Hud from './hud';
import { Tween } from './smooth';
import { AMBER, bar, CRIM, GOLD, GREEN, NAVY, RED, STEEL, TEAL } from './ui';
import { BowlerSelect, InningsBreak, PauseScene, StumpsScene } from './match-screens';

export interface Beat { cut?: Cut; view?: (v: View3) => Shot; d: number; draw: (fb: FB, t: number) => void; start?: () => void; done?: () => boolean; step?: (dt: number) => void }
export type Mode = 'chase' | 'quick' | 'test' | 'wc' | 'attract' | 'nets';
export interface MatchOpts { mode: Mode; onEnd: (L: Live) => void; onQuit: () => void; resumed?: boolean; nets?: NetsCfg }
export interface NetsCfg { role: 'bat' | 'bowl'; drill: 'free' | 'chase' | 'hunt' }
/** The stroke for an 8-way press (1 = up, clockwise). The pad points at the picture: the ball goes where the player presses.
 *  Facing the batter, down is straight, and for a right-hander left is the off side (down-left = cover) and right is the leg side.
 *  `behind`: the camera looks up the pitch from behind the batter, so up is straight and right is the off side. */
export function sectorOf(dir: number, hand: number, behind: boolean): number { if (!dir) return 0; let d = behind ? [0, 1, 8, 7, 6, 5, 4, 3, 2][dir] : [0, 5, 4, 3, 2, 1, 8, 7, 6][dir]; if (hand === -1 && d !== 1 && d !== 5) d = 10 - d; return d; }
const kn = (a: Act) => keyFor(a).replace(/^Key|^Digit/, '').toUpperCase();
const AZ = [0, 0, -48, -88, -135, 180, 138, 90, 46];

/** draws with the ball at a given place: between two steps of the simulation, or beyond the rope. The simulation gets its own numbers back. */
export const withBall = (sim: BallSim, at: [number, number, number] | undefined, f: () => void) => { if (!at) { f(); return; } const b = sim.ball, { x, y, z } = b; [b.x, b.y, b.z] = at; f(); b.x = x; b.y = y; b.z = z; };
/** Plays a ball again from its inputs, as a list of takes from different cameras. */
export class Replay {
  sim!: BallSim; t = 0; over = false; i = -1; private fc: FieldCam | null = null; private track: TrackCam | null = null; private fly = new Flight(); private side: 1 | -1 = 1; private from: [number, number, number] = [0, 0, 0]; at: [number, number, number] | undefined;
  constructor(readonly s: BallSetup, readonly ins: SimInput[], readonly takes: (Take | { cam: 'field'; a: number; b: number; slow: number; base: number; low: number })[], readonly film: boolean) { this.load(); this.cue(0); }
  private load() { this.sim = new BallSim(this.s); for (const i of this.ins) this.sim.input(i); const b = this.sim.ball; this.from = [b.x, b.y, b.z]; }
  private run() { const s = this.sim, b = s.ball; while (s.t < this.t && !s.done) { this.from = [b.x, b.y, b.z]; s.step(); } }
  private cue(i: number) {
    this.i = i; const k = this.takes[i]; this.fc = null; this.track = null; this.fly = new Flight(); if (this.sim.t > k.a) this.load(); if (k.cam === 'field') { const s = this.sim; this.fc = new FieldCam(); while (s.t < k.a && !s.done) { s.step(); if (s.liveT >= 0 && s.tick % 4 === 0) this.fc.update(s, 1 / 60); } }
    this.t = k.a; this.run(); this.place(0); if (isTrack(k.cam)) { this.track = new TrackCam(k.cam, this.sim, fateOf(this.sim), (k as Take).side); this.track.update(this.sim, 0, this.at); } else if (k.cam !== 'field') this.side = clearSide(k as Take, this.sim);
  }
  private place(dt: number) { const s = this.sim, b = s.ball, k = Math.max(0, Math.min(1, 1 - (s.t - this.t) / DT)), f = this.from; this.at = this.fly.step(s, dt) ?? (s.liveT >= 0 || s.t > 0 ? [f[0] + (b.x - f[0]) * k, f[1] + (b.y - f[1]) * k, f[2] + (b.z - f[2]) * k] : undefined); }
  step(dt: number) {
    if (this.over) return; const k = this.takes[this.i], d = dt * (this.film ? speedAt(k as Take, this.t) : Math.abs(this.t - k.slow) < 0.35 ? k.low : k.base); this.t += d;
    if (this.t >= k.b) { if (this.i + 1 < this.takes.length) { this.cue(this.i + 1); return; } this.over = true; this.t = k.b; } this.run(); this.place(d); this.fc?.update(this.sim, d); this.track?.update(this.sim, d, this.at);
  }
  shot(): Shot { const k = this.takes[this.i]; return this.track ? this.track.shot : this.fc ? this.fc.shot : replayShot(k.cam as Parameters<typeof replayShot>[0], this.sim, this.t, (this.t - k.a) / (k.b - k.a), this.side); }
  view(v: View3, look: Look3, dress: Dress): Shot { const c = this.shot(); withBall(this.sim, this.at, () => v.draw(this.sim, dress, { t: Math.min(this.t, Math.max(this.sim.t, 0)) }, look, c)); return c; }
  draw(fb: FB) { const x = fb.l + (fb.touch ? 34 : 8), y = fb.t + 8; fb.panel(x, y, 84, 13, 0xe03c34, 0xb02026, 2, 0.95); if (Math.floor(performance.now() / 450) & 1) fb.disc(x + 7, y + 6.5, 2.4, 2.4, WHITE); text(fb, 'Action replay', x + 14, y + 3.2, WHITE); Hud.logo(fb, fb.r - 16, fb.t + 8); }
}

/** a player's name the way a commentator says it */
export const last = (id: string) => playerById(id).name.split(' ').slice(1).join(' ');
export class MatchScene extends Scene {
  padded = true; protected tween = new Tween(); get calm() { return this.phase !== 'live' && this.phase !== 'run'; }
  phase: 'pre' | 'run' | 'live' | 'beats' | 'wait' = 'wait'; sim!: BallSim; protected setup!: BallSetup; tr = 0; protected preT = 0; protected acc = 0; protected ei = 0; plan!: DeliveryPlan; preset: Preset = 'balanced';
  protected fc: Director | null = null; protected fly = new Flight(); protected fieldT = 0; protected opened = -1; protected openK = -1; protected openT = 0; protected wkT = 0; protected bars = 0; protected fours = 0; protected toast = { s: '', t: 0 }; protected evq: { act: string; down: boolean; t: number }[] = []; protected lastNow = 0; protected rng: Rng; protected beats: Beat[] = []; protected beatT = 0;
  cap: { v: 'B' | 'D'; s: string } | null = null; protected capT = 0; protected gun = 0; meterTap: number | null = null; protected pads0: Pads = { A: '', B: '', C: '', run: '', back: '' }; lastReplay: { s: BallSetup; ins: SimInput[]; o: BallOutcome } | null = null;
  protected excite = 0; protected flash: { ms: number; grade: string; t: number } | null = null; protected vi = 0; protected aim = { x: 0.2, y: 6.6, over: true, set: '' }; protected sayT = 0; netStat = { balls: 0, runs: 0, outs: 0 }; protected stepFoot = 0; protected wkRun: Record<string, number> = {}; protected inited = false; auto: ((s: MatchScene) => void) | null = null;
  constructor(public L: Live, readonly o: MatchOpts) { super(); this.rng = new Rng((L.m.cfg.seed ^ 0x5bd1) + L.m.totalBalls, 31); }

  get m() { return this.L.m; } get human() { return this.m.cfg.human; }
  get batting() { return this.human !== null && this.human === inn(this.m).bat; } get bowling() { return this.human !== null && this.human !== inn(this.m).bat; }
  /** film cameras are on, and the player has not asked for a calm picture */ get film() { return settings.film && !settings.still; }
  get viewId(): ViewId { return this.human === null ? ([0, 3, 1, 2] as const)[this.m.totalBalls % 4] : this.bowling && settings.view === 3 ? 0 : settings.view; }
  /** which angle of a close-up comes next */ protected angle(): number | undefined { return this.film ? this.cutN++ : undefined; } protected cutN = 0;
  /** the stroke for the direction held */ protected sector() { const d = this.app.dir8(), h = this.sim.hand; return sectorOf(d, h, this.viewId === 3); }
  changeView(d = 1) { const n = this.bowling ? 3 : 4; settings.view = ((((settings.view % n) + d + n) % n) as ViewId); saveSettings(); this.openK = -1; this.toast = { s: `CAMERA: ${VIEWS[settings.view]}`, t: this.t }; }
  get look(): Look3 { const c = this.m.cfg, g = groundOf(this.m); return { ground: g, pitchType: c.pitch ?? g.pitch, pitch: pitchNow(this.m), night: c.night, overcast: (c.weather ?? g.weather) === 'overcast', test: c.format === 'test', circle: c.format === 'od'}; }
  get dress(): Dress { const i = inn(this.m); return { bat: Hud.team(this.m, i.bat).kit, bowl: Hud.team(this.m, (1 - i.bat) as 0 | 1).kit, whites: this.m.cfg.format === 'test' }; }

  enter() { playMusic(null); setCrowd(1, 0.3); if (settings.voice) loadVoices(); if (this.phase === 'wait') { if (!this.inited) { this.inited = true; if (this.o.mode !== 'attract' && !this.o.resumed && this.m.totalBalls === 0) { this.talk('start'); sfx('clap'); sfx('play', 0.6); } } this.next(); } }
  leave() { setCrowd(0); hush(); }
  pads(): Pads {
    if (this.o.mode === 'attract') return { A: 'START', B: '', C: '', run: '', back: '' };
    if (this.phase === 'beats') return { ...this.pads0, A: 'SKIP' };
    if (this.batting) return { A: 'GROUND', B: 'LOFT', C: 'DEFEND', run: 'RUN', back: 'BACK' };
    if (this.bowling) return this.phase === 'live' ? { A: '', B: '', C: '', run: 'THROW \u25b2', back: 'THROW \u25bc' } : { A: 'BOWL', B: 'TYPE', C: this.aim.over ? 'OVER' : 'ROUND', run: 'FIELD', back: '' };
    return { A: 'SKIP', B: '', C: '', run: '', back: '' };
  }
  talk(k: string, v: Record<string, string | number> = {}) { const l = say(k, this.rng, v, hasClip); if (!l) return; this.cap = l; this.capT = 1.6 + l.s.length * 0.045; if (settings.voice && this.o.mode !== 'attract') { const d = speak(l.v, l.clips); if (d) this.capT = d + 0.7; } }

  // --- between balls --------------------------------------------------------------------------------------------
  next() {
    const m = this.m; this.fc = null; this.flash = null; this.beats = [];
    if (this.o.nets) { const i = inn(m); if (!i.bowler) { i.prev = null; const id = i.bowlOrder[0]; startOver(this.L, id); this.L.fat = {}; } this.pre(); return; }
    if (m.result) { this.phase = 'wait'; this.o.onEnd(this.L); return; }
    const i = inn(m);
    if (m.phase === 'stumps' && !i.done) { this.phase = 'wait'; this.store(); this.app.push(new StumpsScene(this.L, () => { this.L.m = nextDay(this.m); this.L.fat = {}; this.app.pop(true); }), true); return; }
    if (i.done) { this.phase = 'wait'; this.store(); this.app.push(new InningsBreak(this.L, () => this.app.pop(true)), true); return; }
    if (!i.bowler) {
      if (wantsDeclare(m) && this.human !== i.bat) { this.declareNow(); return; }
      if (newBallDue(i, m.cfg)) { i.ballAge = 0; this.beatNow({ d: 1.6, draw: (fb, t) => Hud.lowerThird(fb, 'NEW BALL TAKEN', `${Hud.team(m, (1 - i.bat) as 0 | 1).name.toUpperCase()} TAKE THE SECOND NEW BALL`, t, TEAL) }); }
      this.store();
      if (this.bowling && !this.auto) { this.phase = 'wait'; this.app.push(new BowlerSelect(this.L, this.preset, (id, p) => { this.preset = p; startOver(this.L, id); this.aim.set = ''; this.app.pop(); })); return; }
      startOver(this.L, chooseBowler(this.L, this.rng));
    }
    if (this.film && !i.balls && this.opened !== m.cur && this.o.mode !== 'attract' && !this.o.resumed) { this.opened = m.cur; this.pre(); const g = groundOf(m), n = m.cur % 2 ? 2 : 0; this.phase = 'beats'; this.beatT = 0; this.beats = [this.air(3.4, n, (fb, t) => Hud.lowerThird(fb, m.cur ? `${Hud.team(m, i.bat).name.toUpperCase()} START THEIR INNINGS` : g.name, m.cur ? Hud.situation(m) : `${g.city.toUpperCase()}    ${m.cfg.teams.map(t => teamById(t).name.toUpperCase()).join(' V ')}`, t, NAVY))]; return; }
    if (this.beats.length) { this.phase = 'beats'; this.beatT = 0; this.beats[0].start?.(); return; }
    this.pre();
  }
  /** the whole ground from the air */
  protected air(d: number, kind: number, draw: Beat['draw']): Beat { return { d, view: v => { const c = airShot(this.look.ground, this.beatT, kind); v.draw(this.sim, this.dress, { t: -0.6, idle: this.t }, this.look, c); return c; }, draw }; }
  declareNow() { this.L.m = declare(this.m); if (this.L.m.innings.length === 2 && this.L.m.innings[0].runs - this.L.m.innings[1].runs >= followOnLead(this.m.cfg)) this.L.m.canFollowOn = true; this.next(); }
  store() { if (this.o.mode === 'attract' || this.o.mode === 'nets') return; save('match', { L: this.L, mode: this.o.mode }); }
  protected beatNow(b: Beat) { this.beats.push(b); }

  pre() {
    const m = this.m, i = inn(m), b = playerById(i.bowler!), st = playerById(i.on[0]);
    this.phase = 'pre'; this.preT = 0; this.meterTap = null; this.evq = []; this.acc = 0; this.ei = 0; this.gun = 0; this.fc = null;
    if (this.bowling) {
      const key = b.id + st.bat; if (this.aim.set !== key) { const spin = isSpin(b.bowl); this.aim = { x: (spin ? 0.2 : 0.3) * st.bat, y: spin ? 4.4 : 6.8, over: true, set: key }; this.vi = 0; }
      this.plan = { variation: repertoire(b)[this.vi % repertoire(b).length], x: this.aim.x, y: this.aim.y, over: this.aim.over, meter: 0 };
    } else { this.plan = aiPlan(this.L, new Rng(m.cfg.seed, m.totalBalls, i.ballNo, 5)); this.preset = aiPreset(m); }
    this.build(); this.openT = this.wkT = 0; this.openK = this.film && !this.bowling && (i.balls % 6 === 0 || !i.bats[i.on[0]].b || this.human === null) ? m.totalBalls % 3 : -1; if (this.o.mode !== 'attract' && this.t > 4) { const c = m.cfg, left = i.target !== null && c.format === 'od' ? c.overs * 6 - i.balls : 999; setCrowd(1, this.o.nets ? 0 : Math.min(1, 0.25 + (left < 30 ? 0.45 : 0) + (i.wkts > 7 ? 0.15 : 0) + this.excite * 0.2)); if (i.over.at(-1) === '0' && this.rng.chance(0.4)) sfx('chat', 0.8, this.rng.next() - 0.5); }
    if (!i.over.length && !i.bats[i.on[0]].b && i.balls % 6 === 0 && this.t > 5 && this.o.mode !== 'nets' && !this.cap) this.talk('newBat', { b: last(i.on[0]) });
  }
  protected build() { const s = setupBall(this.L, { plan: { ...this.plan }, preset: this.preset, autoRun: settings.autoRun }); if (this.human === null) { s.humanBat = s.humanBowl = false; } if (this.o.nets) s.maxDeep = 4; this.setup = s; this.sim = new BallSim(s); this.tr = -(isSpin(s.bowler.bowl) ? 2.15 : 2.35); }

  key(e: KeyEv) {
    if (this.o.mode === 'attract') { if (e.down) this.o.onQuit(); return; }
    if (e.down && e.a === 'pause') { if (this.app.top === this) { sfx('move'); this.app.push(new PauseScene(this)); } return; }
    if (e.a === 'cam') { if (e.down && this.phase !== 'live') { sfx('move'); this.changeView(); } return; }
    if (e.down && e.a === 'replay' && this.phase !== 'live' && this.phase !== 'run') { this.showReplay(); return; }
    if (this.phase === 'beats') { if (e.down && e.a === 'A' && this.beatT > 0.25) this.endBeat(true); return; }
    this.evq.push({ act: e.a, down: e.down, t: e.t });
  }
  hide() { if (this.o.mode !== 'attract' && this.phase !== 'wait' && this.app.top === this) this.app.push(new PauseScene(this)); }
  tapAny() { if (this.o.mode === 'attract') { this.o.onQuit(); return true; } if (this.phase === 'beats' && this.beatT > 0.3) { this.endBeat(true); return true; } return false; }

  // --- time ---------------------------------------------------------------------------------------------------------
  update(dt: number, now: number) {
    this.auto?.(this);
    const prev = this.lastNow || now - dt * 1000; this.lastNow = now; this.capT -= dt; if (this.capT <= 0) this.cap = null; this.excite = Math.max(0, this.excite - dt * 0.45); this.sayT -= dt;
    const evs = this.evq; this.evq = [];
    switch (this.phase) {
      case 'pre': {
        this.preT += dt; this.openT += dt; const d = this.app.held;
        if (this.bowling) {
          const vx = (d.has('left') ? 1 : 0) - (d.has('right') ? 1 : 0), vy = (d.has('down') ? 1 : 0) - (d.has('up') ? 1 : 0); this.aim.x = Math.max(-1.1, Math.min(1.1, this.aim.x + vx * dt * 0.8)); this.aim.y = Math.max(0.4, Math.min(13, this.aim.y + vy * dt * 4.6)); this.plan.x = this.aim.x; this.plan.y = this.aim.y;
          for (const e of evs) if (e.down) {
            const rep = repertoire(this.setup.bowler);
            if (e.act === 'B') { this.vi = (this.vi + 1) % rep.length; this.plan.variation = rep[this.vi]; sfx('move'); this.build(); } else if (e.act === 'C') { this.aim.over = !this.aim.over; this.plan.over = this.aim.over; sfx('move'); this.build(); }
            else if (e.act === 'run') { this.preset = (['attack', 'balanced', 'defend'] as Preset[])[((['attack', 'balanced', 'defend'] as Preset[]).indexOf(this.preset) + 1) % 3]; sfx('move'); this.build(); } else if (e.act === 'A' && this.preT > 0.2) { sfx('ok'); this.phase = 'run'; return; }
          }
        } else if (this.preT > (this.human === null ? 0.35 : 0.85) || (evs.some(e => e.down && e.act === 'A') && this.preT > 0.15)) this.phase = 'run';
        break;
      }
      case 'run': {
        const b = this.setup.bowler, q = phases(b), t0 = this.tr; this.tr += dt * (this.bowling ? 0.85 : 0.95); this.openT += dt;
        for (const e of evs) if (e.down && e.act === 'A' && this.bowling && this.meterTap === null) { const at = t0 + ((e.t - settings.lag - prev) / 1000) * 0.85, [a, z] = this.sweet(); const d = at - q.ffc; if (d > -0.6) { this.meterTap = d < a ? Math.max(-1, (d - a) / 0.24) : d > z ? Math.min(1, (d - z) / 0.075) : 0; this.tapAt = d; sfx('tick'); } }
        const f = Math.floor(bowlerTravel(b, this.tr) / 1.7); if (f !== this.stepFoot && this.tr < q.jump) sfx('step', 0.9); this.stepFoot = f;
        if (this.tr >= 0) this.release(); break;
      }
      case 'live': this.runLive(dt, now, prev, evs); break;
      case 'beats': { const b = this.beats[0]; if (!b) { this.next(); break; } this.beatT += dt; b.step?.(dt); if (!b.view && !b.cut) this.stepUnder(dt); if (this.beatT >= b.d || b.done?.()) this.endBeat(false); break; }
      default:
    }
  }
  protected tapAt = 0; protected seenN = 0;
  /** Sweet zone around front-foot landing, seconds. Shrinks with low skill, tiredness and the effort ball. */
  sweet(): [number, number] { const b = this.setup.bowler, w = (0.026 + 0.03 * (b.r.acc / 100)) * [1.35, 1.1, 0.9][this.m.cfg.difficulty] * (1 - 0.35 * tired(this.L, b.id)) * (this.plan.variation === 'effort' ? 0.68 : 1); return [-w * 1.15, w * 0.85]; }
  protected release() {
    if (this.bowling) { this.plan.meter = this.meterTap ?? 1; const s = setupBall(this.L, { plan: { ...this.plan }, preset: this.preset }); if (this.o.nets) s.maxDeep = 4; this.setup = s; this.sim = new BallSim(s); }
    this.phase = 'live'; this.called = 0; this.mine = false; this.ei = 0; this.acc = 0; this.gun = 0.01; this.fieldT = 0;
  }
  protected rate() { const s = this.sim, d = this.human === null ? 0.8 : gameSpeed(this.m.cfg.difficulty); if (s.liveT < 0) return d; if (s.phase === 'dead' && !this.fc) return 1.25; return 1; }
  protected runLive(dt: number, now: number, prev: number, evs: { act: string; down: boolean; t: number }[]) {
    const s = this.sim, sp = this.rate(), base = s.tick + this.acc;
    for (const e of evs) {
      if (!e.down) continue; const ref = Math.round(base + ((e.t - settings.lag - prev) / 1000) * sp * 240), tick = s.tick;
      if (this.batting) { const btn = e.act === 'A' ? 'ground' : e.act === 'B' ? 'loft' : e.act === 'C' ? 'defend' : null; if (btn && s.shotAt < 0 && s.phase === 'flight') { s.input({ tick, ref, kind: 'shot', sector: this.sector(), btn }); sfx('swish', 0.7); } if (e.act === 'run') s.input({ tick, kind: 'run' }); if (e.act === 'back') s.input({ tick, kind: 'back' }); }
      else if (this.bowling) { if (e.act === 'run' || e.act === 'up') s.input({ tick, kind: 'throwS' }); if (e.act === 'back' || e.act === 'down') s.input({ tick, kind: 'throwN' }); }
    }
    void now; if (this.hold > 0) this.hold -= dt; else this.acc += dt * sp * 240; while (this.acc >= 1 && !s.done) { this.tween.mark(s); s.step(); this.acc--; if (s.phase !== 'flight' && this.rate() !== sp) { /* speed changes from the next frame */ } }
    this.gun += dt; this.events(); this.calls();
    const b = s.ball, hit = !!s.bat?.ball && s.liveT >= 0;
    if (!this.fc && s.liveT >= 0 && s.t - s.liveT > 0.2 && s.phase !== 'dead') { const far = Math.hypot(b.x, b.y - 1.5); if ((hit && far > 7) || (!hit && (far > 22 || (s.runners[0].state !== 'in' && far > 3)))) { this.fly = new Flight(); this.fc = new Director(this.film, this.m.totalBalls * 5 + this.m.cfg.seed, this.human === null || (this.batting && settings.autoRun), this.viewId === 3 ? -1 : 1); this.fc.update(s, 0); } }
    if (this.fc) { this.fc.update(s, this.hold > 0 ? 0 : dt * sp, this.flyAt = this.fly.step(s, dt) ?? this.tween.ball(s, this.acc)); this.fieldT += dt; }
    if (s.done) this.finishBall();
  }
  protected flyAt: [number, number, number] | undefined;
  /** the camera finishes its move under the graphics */
  protected stepUnder(dt: number) { if (this.fc) this.fc.update(this.sim, dt, this.flyAt = this.fly.step(this.sim, dt) ?? this.flyAt); }

  /** The ground belongs to somebody: the same boundary is a roar for one side and a groan for the other. */
  protected crowd(k: 'four' | 'six' | 'wicket', side: 0 | 1) { const c = this.m.cfg, h = teamById(c.teams[side]).home === c.ground, a = teamById(c.teams[1 - side]).home === c.ground; sfx(k, h ? 1 : a ? 0.45 : 0.8); if (a) sfx('groan', 0.8); if (h && k !== 'four' && this.rng.chance(0.5)) sfx('drum', 0.8); }
  /** the picture holds for a moment on a big hit or a broken wicket; the ball's own physics are not touched */ protected hold = 0;
  protected called = 0; protected mine = false;
  /** the players talk to each other */
  protected calls() {
    const s = this.sim, r = s.runners[0], hit = s.liveT >= 0; if (!hit) return; const pan = -r.x / 20; if (r.state === 'run' && this.called === 0) { this.called = 1; sfx('yes', 0.75, pan); } else if (r.state === 'turn' && this.called === 1) { this.called = 2; } else if (r.state === 'run' && this.called === 2) { this.called = 3; sfx('two', 0.75, pan); }
    if (!this.called && s.bat?.ball && s.t - s.liveT > 0.55 && s.phase !== 'dead' && Math.hypot(s.ball.x, s.ball.y) < 32) { this.called = 9; if (this.rng.chance(0.55)) sfx('no', 0.7, pan); }
    if (!this.mine && s.chaser >= 0 && s.ball.z > 5 && s.ball.vz < 0 && s.t - s.liveT > 0.9 && !s.events.some(e => e.type === 'bounce' && e.t > s.liveT)) { this.mine = true; const f = s.fielders[s.chaser]; if (Math.hypot(f.x - s.ball.x, f.y - s.ball.y) < 18) sfx('mine', 0.75, -f.x / 55); }
  }
  /** Sounds, crowd and quick reactions, driven by what the simulation reports. */
  protected events() {
    const s = this.sim, od = this.m.cfg.format === 'od'; void od;
    for (; this.ei < s.events.length; this.ei++) {
      const e: BallEvent = s.events[this.ei], pan = Math.max(-0.7, Math.min(0.7, -s.ball.x / 55)), bs = inn(this.m).bat;
      switch (e.type) {
        case 'bounce': sfx('bounce', s.liveT < 0 ? 1 : Math.min(0.5, Math.hypot(s.ball.vx, s.ball.vy) / 50), pan); break;
        case 'contact': { const v = s.bat!.speed; sfx(v < 9 ? 'batsoft' : s.bat!.grade === 'perfect' || s.bat!.grade === 'good' ? 'bat' : 'toe', Math.min(1, 0.4 + v / 42)); if (v > 24) { this.app.v3.trauma = Math.max(this.app.v3.trauma, 0.2); if (v > 31) this.hold = 0.045; this.excite = Math.max(this.excite, 0.35); cheer(0.45); } if (this.batting) this.app.buzz(12); break; }
        case 'edge': sfx('edge'); cheer(0.5); if (this.batting) this.app.buzz(25); break; case 'miss': if (Math.abs(s.ball.x) < 0.45 && this.rng.chance(0.75)) sfx('ooh', 0.55 + this.rng.next() * 0.35); break; case 'pad': case 'body': sfx('pad'); break;
        case 'appeal': sfx('appeal'); break; case 'hitstumps': case 'stumps': sfx('stumps'); this.app.v3.trauma = Math.max(this.app.v3.trauma, 0.4); this.hold = Math.max(this.hold, 0.09); break;
        case 'keeper': sfx('gloves'); break; case 'stop': sfx('catch', 0.6, pan); if (e.tag === 'dive') { cheer(0.5); sfx('clap', 0.9); } break; case 'catch': sfx('catch', 1, pan); break; case 'throw': sfx('throw', 0.7, pan); break; case 'drop': sfx('groan', 1); break;
        case 'four': sfx('rope', 0.5, pan); this.crowd('four', bs); this.excite = 0.8; this.app.buzz([30, 40, 30]); break; case 'six': this.crowd('six', bs); this.excite = 1; this.app.v3.trauma = 0.45; this.app.buzz([40, 40, 40, 40, 80]); break; default:
      }
      if (['hitstumps', 'catch', 'stumps'].includes(e.type) && s.phase === 'dead' && s.outcome && (e.type !== 'hitstumps' || s.outcome.wicket || s.events.some(q => q.type === 'bowled' || q.tag === 'hit wicket'))) { sfx('joy'); this.crowd('wicket', (1 - bs) as 0 | 1); this.excite = 1; this.app.v3.trauma = 0.6; this.app.buzz([80, 40, 120]); }
      if (this.batting && e.type === 'shot' && s.bat) { const c = s.bat.t, press = s.shotAt * DT + s.bat.shot.tsw; this.flash = { ms: ((c - press) * 1000) / gameSpeed(this.m.cfg.difficulty), grade: s.bat.grade, t: this.t }; }
    }
  }

  // --- after the ball --------------------------------------------------------------------------------------------------
  protected finishBall() {
    if (!settings.seen && this.human !== null && ++this.seenN > 5) { settings.seen = true; saveSettings(); }
    const s = this.sim, o = s.outcome, m = this.m, i = inn(m), sid = i.on[0], nid = i.on[1], bid = i.bowler!, before = i.bats[sid].r, bw = i.bowls[bid], w0 = bw.w; this.lastReplay = { s: this.setup, ins: [...s.inputs], o };
    const target = i.target; if (this.o.nets) { this.netBall(o); return; }
    applyMut(m, o); const st = i.bats[sid], tot = o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0), B: Beat[] = [], bt = Hud.team(m, i.bat);
    const v = { b: last(sid), w: last(bid), f: o.wicket?.fielder ? last(o.wicket.fielder) : o.dropped ? last(o.dropped) : 'the fielder', s: `${bt.name} ${Hud.scoreStr(i)}`, t: bt.name, n: st.r, r: o.region ?? 'STRAIGHT', k: o.kmh.toFixed(0), x: (o.shot ?? '').toLowerCase() };
    // commentary
    const wk = o.wicket; let key = 'dot'; const ev = (t: string) => s.events.find(e => e.type === t);
    if (wk) { const f = s.fielders.find(q => q.p.id === wk.fielder)?.pos ?? ''; key = wk.how === 'bowled' ? (ev('hitstumps')?.tag === 'played on' ? 'playedOn' : 'bowled') : wk.how === 'caught' ? (f === 'keeper' ? 'caughtBehind' : /slip|gully/.test(f) ? 'caughtSlip' : 'caught') : wk.how; v.b = last(wk.outStriker ? sid : nid); v.n = i.bats[wk.outStriker ? sid : nid].r; }
    else if (o.boundary === 6) { key = 'six'; v.n = Math.round(o.carry); } else if (o.dropped) key = 'drop'; else if (o.boundary === 4) key = /edge|glove/.test(o.contact) ? 'fourEdge' : 'four';
    else if (o.extras.some(e => e.kind === 'wide')) { key = 'wide'; sfx('wide'); } else if (o.extras.some(e => e.kind === 'noball')) { key = 'noball'; sfx('noball'); } else if (o.extras.some(e => e.kind === 'bye')) key = 'bye'; else if (ev('appeal')) key = 'lbwNo'; else if (o.extras.some(e => e.kind === 'legbye')) key = 'legbye';
    else if (ev('misfield') && tot) key = 'misfield'; else if (s.events.some(e => e.type === 'stop' && e.tag === 'dive') && (s.bat?.speed ?? 0) > 22) key = 'greatStop'; else if (tot === 3) key = 'three'; else if (tot === 2) key = 'two'; else if (tot === 1) key = 'single';
    else if (!o.shot) key = o.length > 9.5 && this.rng.chance(0.6) ? 'bouncer' : 'leave'; else if (o.contact === 'none') key = 'beaten'; else if (o.length < 2.2 && !isSpin(this.setup.bowler.bowl)) key = 'yorker'; else if (o.kmh > 147 && this.rng.chance(0.5)) key = 'fast'; else if (isSpin(this.setup.bowler.bowl) && Math.abs(o.turn) > 5.5 && this.rng.chance(0.5)) key = 'spinGood';
    const big = !!wk || o.boundary || o.dropped || ['noball', 'lbwNo', 'beaten', 'greatStop', 'misfield'].includes(key); if (big || this.sayT <= 0 || this.rng.chance(0.3)) { this.talk(key, v); this.sayT = 7; }
    // signals and graphics
    const sig: Signal = wk && ['lbw', 'caught', 'stumped', 'hitwicket'].includes(wk.how) ? 'out' : o.boundary === 6 ? 'six' : o.boundary === 4 ? 'four' : key === 'wide' ? 'wide' : key === 'noball' ? 'noball' : key === 'bye' ? 'bye' : key === 'legbye' ? 'legbye' : 'none';
    if (ev('appeal') && wk?.how !== 'lbw') B.push({ d: 1.1, cut: { kind: 'umpire', signal: 'notout', v: this.angle() }, draw: (fb, t) => this.verdict(fb, 'Not out', t, 0x1f7a4a) });
    if (o.thirdUmpire && (!wk || wk.how === 'runout' || wk.how === 'stumped')) this.thirdUmpire(B, !!wk, s.stumpsDown[1] >= 0 ? 1 : 0);
    if (o.boundary && !wk) B.push({ d: o.boundary === 6 ? 1.5 : 1.15, draw: (fb, t) => { Hud.banner(fb, o.boundary === 6 ? 'SIX!' : 'FOUR!', t, o.boundary === 6 ? CRIM : TEAL, o.boundary === 6 ? `${Math.round(o.carry)} METRES` : ''); } }, { d: 1.15, cut: { kind: 'umpire', signal: sig, v: this.angle() }, draw: (fb, t) => this.verdict(fb, o.boundary === 6 ? 'Six runs' : 'Four runs', t, 0x18254a) });
    else if (sig !== 'none' && !(o.thirdUmpire && wk)) B.push({ d: wk ? 1.5 : 1.1, cut: { kind: 'umpire', signal: sig, v: this.angle() }, draw: (fb, t) => this.verdict(fb, sig === 'out' ? 'Out' : sig === 'noball' ? 'No ball' : sig === 'legbye' ? 'Leg bye' : sig, t, sig === 'out' ? 0xc02430 : 0x18254a) });
    if (wk) {
      const id = wk.outStriker ? sid : nid, b = i.bats[id]; if (!o.thirdUmpire) this.addReplay(B, o); else this.addReplay(B, o, true);
      const how = howOutText(b, Hud.sur); B.push({ d: 2.8, cut: { kind: 'walkoff', p: playerById(id), q: this.setup.bowler, v: this.angle() }, start: () => { this.talkOnce(); }, draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(id), how, t, CRIM, `${b.r} (${b.b})   ${b.f4} X 4   ${b.f6} X 6`) });
      if (w0 < 5 && bw.w === 5) B.push({ d: 2.2, cut: { kind: 'cheer', p: this.setup.bowler, q: this.setup.keeper, v: this.angle() }, start: () => this.talk('fifer', v), draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(bid), `FIVE WICKETS  ${bw.w}-${bw.r}`, t, TEAL) });
    } else if (o.boundary === 6 || o.dropped || (o.boundary === 4 && this.film && this.fours++ % 3 === 0)) this.addReplay(B, o);
    for (const [n, k] of [[50, 'fifty'], [100, 'hundred'], [150, 'hundred'], [200, 'hundred']] as [number, string][]) if (before < n && st.r >= n) { sfx('ovation'); B.push({ d: 2.6, cut: { kind: 'raise', p: this.setup.striker, v: this.angle() }, start: () => { this.talk(k, v); cheer(1); this.excite = 0.9; }, draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(sid), `${n} RUNS   ${st.b} BALLS   ${st.f4} FOURS   ${st.f6} SIXES`, t, AMBER) }); }
    { // a hat-trick is three in a row by one bowler, across overs if need be
      const key = `${m.cur}${bid}`, run = (this.wkRun[key] = wk?.bowlerCredit ? (this.wkRun[key] ?? 0) + 1 : 0);
      if (run === 3) B.push({ d: 2.4, cut: { kind: 'cheer', p: this.setup.bowler, q: this.setup.keeper, v: this.angle() }, start: () => this.talk('hatDone', v), draw: (fb, t) => Hud.banner(fb, 'HAT-TRICK!', t, AMBER, Hud.nm(bid)) }); else if (run === 2 && !i.done) B.push({ d: 1.4, start: () => this.talk('hatTrick', v), draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(bid), 'ON A HAT-TRICK', t, AMBER) });
    }
    const endOver = o.legal && i.balls % 6 === 0 && !i.done;
    if (endOver) { const n = i.overs[i.overs.length - 1]; const ov = i.overs.length, sea = SHORES[m.cfg.ground] && ov % 3 === 1, top = this.film && !wk && !sea && ov % 3 === 2; B.push({ d: 2.0, ...(top ? { view: this.air(0, (ov / 3) % 2 < 1 ? 0 : 2, () => { /* */ }).view } : {}), cut: wk || top ? undefined : sea ? { kind: 'sea' } : { kind: 'bowler', p: this.setup.bowler, v: this.angle() }, start: () => { sfx('over', 0.8); if (!big) { this.talk(bw.overR === 0 ? 'maiden' : n >= 14 ? 'bigOver' : target !== null && m.cfg.format === 'od' && m.cfg.overs * 6 - i.balls <= 18 && target - i.runs < 25 ? 'chaseTight' : 'overQuiet', { ...v, n, w: last(bid) }); } this.session(); }, draw: (fb, t) => Hud.lowerThird(fb, `END OF OVER ${i.balls / 6}   ${bt.code} ${Hud.scoreStr(i)}`, `${Hud.nm(bid)}  ${oversStr(bw.balls)}-${bw.m}-${bw.r}-${bw.w}    ${Hud.situation(m)}`, t, NAVY, `${n} RUN${n === 1 ? '' : 'S'}`) }); }
    if (i.done && m.result) { sfx('roar', 1); this.excite = 1; }
    if (wk && !i.done) { const nb = i.on.find(q => q && i.bats[q].b === 0 && i.bats[q].r === 0 && q !== sid && q !== nid); if (nb) { const p = playerById(nb); B.push({ d: 2.2, cut: { kind: 'walkon', p, v: this.angle() }, draw: (fb, t) => Hud.lowerThird(fb, `NEW BATTER   ${p.short}`, `${p.bat === 1 ? 'RIGHT' : 'LEFT'}-HAND BAT    ${bt.name.toUpperCase()} ${Hud.scoreStr(i)}`, t, STEEL), start: () => this.talk('newBat', { b: last(nb) }) }); } }
    this.queue(B);
  }
  protected talkOnce() { /* the wicket line is already on screen */ }
  protected queue(B: Beat[]) {
    if (this.o.mode === 'attract') B = B.filter(b => b.d < 2.5);
    this.beats = B.length ? B : [{ d: this.batting || this.bowling ? 0.4 : 0.3, draw: () => { /* hold */ } }]; this.phase = 'beats'; this.beatT = 0; this.beats[0].start?.();
  }
  protected endBeat(skip: boolean) { if (skip) sfx('move'); this.beats.shift(); this.beatT = 0; if (this.beats.length) this.beats[0].start?.(); else this.next(); }
  protected session() { const m = this.m; if (m.cfg.format !== 'test') return; const d = m.dayBalls / (m.cfg.overs * 6), p = (m.dayBalls - 6) / (m.cfg.overs * 6); for (const [f, s] of [[1 / 3, 'lunch'], [2 / 3, 'tea']] as [number, string][]) if (p < f && d >= f) { this.L.fat = {}; this.talk(s, { s: Hud.scoreStr(inn(m)) }); this.beats.push({ d: 2.4, draw: (fb, t) => Hud.banner(fb, s.toUpperCase(), t, NAVY, `DAY ${m.day}   ${Hud.team(m, inn(m).bat).code} ${Hud.scoreStr(inn(m))}`) }); } }

  /** the umpire's decision, over his close-up */
  protected verdict(fb: FB, label: string, t: number, c: number) { const k = Math.min(1, t * 5), w = 120 * (1 - (1 - k) ** 3); fb.panel(W / 2 - w / 2, 170, w, 24, c, mixHex(c, 0, 0.35), 3, 0.95); if (k >= 1) bigText(fb, label, W / 2, 175, 0xffffff, 0xf0f2fa, 0.8, { align: 1, shadow: false }); }
  protected mkReplay(o: BallOutcome, crease?: 0 | 1): Replay {
    const L = this.lastReplay!, s = this.sim, ev = (t: string) => s.events.find(e => e.type === t); if (this.film) return new Replay(L.s, L.ins, replayCut(s, o, this.rng, crease), true);
    let kind: Take['cam'] | 'field' = 'side', f = s.bat?.t ?? s.tPlay, len = 0.9; const w = o.wicket, pos = w ? s.fielders.find(q => q.p.id === w.fielder)?.pos ?? '' : '';
    if (crease !== undefined) { const e = s.stumpsDown[crease]; kind = crease ? 'crease1' : 'crease0'; f = e >= 0 ? e * DT : s.t - 1; len = 0.35; }
    else if (w?.how === 'bowled') { f = ev('hitstumps')?.t ?? f; kind = this.rng.pick(['stump', 'side', 'keeper'] as const); len = 0.9; } else if (w?.how === 'lbw') { f = ev('pad')?.t ?? f; kind = 'side'; len = 0.5; } else if (w?.how === 'caught') { const c = ev('catch')!.t; if (/keeper|slip|gully|short|silly/.test(pos)) { kind = 'keeper'; len = c - f + 0.4; } else { kind = 'field'; f = c; len = 0.5; } }
    else if (w?.how === 'hitwicket') { kind = 'side'; f = ev('hitstumps')!.t; len = 0.6; } else if (w?.how === 'stumped') { kind = 'side'; f = ev('stumps')!.t; len = 0.4; } else if (w?.how === 'runout') { kind = s.stumpsDown[1] >= 0 ? 'crease1' : 'crease0'; f = ev('stumps')!.t; len = 0.4; } else if (o.boundary === 6) { kind = 'field'; f = ev('six')!.t; len = 0.2; } else if (o.dropped) { kind = 'field'; f = ev('drop')!.t; len = 0.7; } else if (o.boundary) { kind = 'field'; f = ev('four')!.t; len = 0.1; } else len = 1.1;
    const tl = s.tPlay, T = kind === 'field' ? [{ cam: 'stroke' as const, a: Math.max(-0.1, tl - 0.34), b: tl + 0.16, slow: tl, base: 0.24, low: 0.24 }, { cam: 'field' as const, a: tl + 0.16, b: f + len, slow: -9, base: 1.05, low: 1.05 }] : [{ cam: kind, a: /crease/.test(kind) ? Math.max(0, f - 1.1) : -0.1, b: f + len, slow: f, base: 0.5, low: 0.2 }];
    return new Replay(L.s, L.ins, T, false);
  }
  protected addReplay(B: Beat[], o: BallOutcome, short = false) { void short; let r: Replay | null = null; const lb = o.wicket?.how === 'lbw' ? o.lbw : null; B.push({ d: 12, start: () => { sfx('wipe'); r = this.mkReplay(o); }, step: dt => r!.step(dt), done: () => r!.over, view: v => r!.view(v, this.look, this.dress), draw: fb => { r!.draw(fb); if (lb) Hud.lowerThird(fb, 'LBW', `PITCHED ${lb.pitch}   STRUCK ${lb.impact}   ${lb.hitting}`, 1, STEEL); } }); }
  protected thirdUmpire(B: Beat[], out: boolean, end: 0 | 1) {
    let r: Replay | null = null, t2 = 0; const o = this.sim.outcome;
    B.push({ d: 14, start: () => { sfx('wipe'); r = this.mkReplay(o, end); }, step: dt => { r!.step(dt); if (r!.over) t2 += dt; }, done: () => t2 > 2.6, view: v => r!.view(v, this.look, this.dress), draw: fb => { r!.draw(fb); fb.panel(W / 2 - 66, 172, 132, 34, 0x18254a, 0x0a1126, 3, 0.95); text(fb, 'THIRD UMPIRE', W / 2, 176, GOLD, { align: 1 }); if (t2 > 1.2) { fb.panel(W / 2 - 62, 186, 124, 17, ...(out ? CRIM : [0x2fae5c, 0x147038] as [number, number]), 2); bigText(fb, out ? 'OUT' : 'NOT OUT', W / 2, 188.5, 0xffffff, 0xf0f0f0, 0.8, { align: 1, shadow: false }); } else text(fb, 'DECISION PENDING' + '...'.slice(0, 1 + (Math.floor(this.t * 3) % 3)), W / 2, 190, WHITE, { align: 1 }); } });
  }
  showReplay() { if (!this.lastReplay || this.phase === 'live' || this.phase === 'run') return; const o = this.lastReplay.o; const old = this.beats, was = this.phase, keep = this.sim; const s2 = new BallSim(this.lastReplay.s); for (const i of this.lastReplay.ins) s2.input(i); s2.runToEnd(); this.sim = s2; let r: Replay | null = this.mkReplay(o); this.sim = keep; this.phase = 'beats'; this.beatT = 0; const rest = was === 'beats' ? old : []; this.beats = [{ d: 12, start: () => sfx('wipe'), step: dt => r!.step(dt), done: () => r!.over, view: v => r!.view(v, this.look, this.dress), draw: fb => r!.draw(fb) }, ...rest]; this.beats[0].start!(); void r; r = this.beats.length ? r : null; }

  protected netBall(o: BallOutcome) {
    const i = inn(this.m), n = this.netStat; if (o.legal) n.balls++; n.runs += o.runsBat; if (o.wicket) n.outs++; const snap = structuredClone(this.m); applyMut(this.m, o); if (o.wicket) { const b = snap.innings[snap.cur]; b.balls = i.balls % 6 ? b.balls + (o.legal ? 1 : 0) : 0; b.ballNo++; b.over = [...b.over, 'W'].slice(-6); snap.totalBalls++; this.L.m = snap; } const c = inn(this.m); c.bats[c.on[0]].b = Math.min(c.bats[c.on[0]].b, 40); if (c.balls >= 60) c.balls = 0;
    if (!c.bats[c.on[0]] || c.on[0] !== i.order[0]) c.on = [i.order[0], i.order[1]];
    const v = { b: last(i.order[0]), w: last(i.bowlOrder[0]), f: 'the fielder', s: '', t: '', n: Math.round(o.carry), r: o.region ?? 'STRAIGHT', k: o.kmh.toFixed(0) }; const wk = o.wicket; this.talk(wk ? (wk.how === 'caught' ? 'caught' : wk.how) : o.boundary === 6 ? 'six' : o.boundary === 4 ? 'four' : o.contact === 'none' && o.shot ? 'beaten' : !o.shot ? 'leave' : o.runsBat ? 'single' : 'dot', v);
    const B: Beat[] = []; if (wk) B.push({ d: 1.1, draw: (fb, t) => Hud.banner(fb, 'OUT!', t, CRIM, wk.how.toUpperCase()) }); else if (o.boundary) B.push({ d: 0.9, draw: (fb, t) => Hud.banner(fb, o.boundary === 6 ? 'SIX!' : 'FOUR!', t, o.boundary === 6 ? CRIM : TEAL) });
    const dr = this.o.nets!.drill, over = n.balls >= 12 || (dr === 'chase' && n.runs >= 24) || (dr === 'hunt' && n.outs >= 2); if (dr !== 'free' && over) { const ok = dr === 'chase' ? n.runs >= 24 : n.outs >= 2; B.push({ d: 3, start: () => { sfx(ok ? 'roar' : 'groan'); this.netStat = { balls: 0, runs: 0, outs: 0 }; }, draw: (fb, t) => Hud.banner(fb, ok ? 'DRILL PASSED!' : 'TRY AGAIN', t, ok ? AMBER : STEEL, dr === 'chase' ? 'SCORE 24 OFF 12 BALLS' : 'TAKE 2 WICKETS IN 12 BALLS') }); }
    this.queue(B);
  }

  // --- picture --------------------------------------------------------------------------------------------------------------
  picture(v: View3, dt: number) { scene.look = this.look;
    if (!this.sim) { this.app.backdrop(v, dt); return; } v.world.excite = Math.max(v.world.excite, this.excite * 0.9); this.drawBoard(v);
    const beat = this.phase === 'beats' ? this.beats[0] : null, look = this.look, dress = this.dress, s = this.sim, t = this.phase === 'live' || this.phase === 'beats' ? Math.max(0, s.t) : this.tr; let shot: Shot;
    if (beat?.view) shot = beat.view(v); else if (beat?.cut) { cutTo(v, beat.cut, this.beatT, look, dress); shot = { ...deliveryShot(), x: v.cam.position.x, y: -v.cam.position.z, tx: beat.cut.kind === 'umpire' ? 0 : v.cam.position.x, ty: beat.cut.kind === 'umpire' ? 24 : -v.cam.position.z - 4, fov: 26 }; v.render(dt, ...(beat.cut.kind === 'umpire' ? [0, 24, 6] : [v.figs[beat.cut.kind === 'cheer' || beat.cut.kind === 'bowler' ? 1 : 11].rig.pos[0].x, v.figs[beat.cut.kind === 'cheer' || beat.cut.kind === 'bowler' ? 1 : 11].rig.pos[0].y, 6]) as [number, number, number]); return; }
    else {
      const wk = s.outcome.wicket && s.phase === 'dead', cel = wk && s.t > s.deadAt - 1.35 ? s.t - (s.deadAt - 1.35) : undefined, app = !wk && s.events.some(e => e.type === 'appeal') && s.liveT >= 0 && s.t - s.liveT < 1.2 ? s.t - s.liveT : undefined; shot = this.playCam(dt, !!wk); const between = this.phase === 'live' && !s.done; withBall(s, between ? (this.fc ? this.flyAt : undefined) ?? this.tween.ball(s, this.acc) : this.fc ? this.flyAt : undefined, () => { const go = () => v.draw(s, dress, { t: between ? this.tween.time(s, this.acc) : t, cheer: cel, appeal: app, idle: this.t }, look, shot); if (between) this.tween.lend(s, this.acc, go); else go(); });
      const d = this.m.cfg.difficulty, flight = this.phase === 'live' && s.liveT < 0, sec = this.batting && (this.phase === 'pre' || this.phase === 'run' || flight) ? this.sector() : 0, a = (AZ[sec] * Math.PI) / 180, b0 = s.path.bounces[0];
      v.marks({ t: this.t, aim: this.bowling && (this.phase === 'pre' || this.phase === 'run') ? [this.aim.x, this.aim.y] : undefined, land: this.batting && flight && d < 2 && b0 && (d === 0 || s.t < 0.2) ? [b0.x, b0.y] : undefined, arrow: sec ? [Math.sin(a) * s.hand, Math.cos(a)] : undefined }); if (sec) { const r = this.viewId === 3 ? 0.6 : 1, q = v.project(Math.sin(a) * s.hand * 5 * r, 1.5 + Math.cos(a) * 5.6 * r, 0); this.arrowAt = [q[0], q[1], sec]; } else this.arrowAt = null;
    }
    v.render(dt, ...lit(shot));
  }
  /** the camera for the ball in play */
  protected playCam(dt: number, wk: boolean): Shot {
    const s = this.sim; if (this.fc && (this.phase === 'live' || this.phase === 'beats')) return this.fc.shot; const base = playShot(this.viewId, s.hand); if (!this.film) return base;
    if (wk) { this.wkT += dt; return pushIn(base, s, this.wkT / 0.9); }
    if (this.openK >= 0 && (this.phase === 'pre' || this.phase === 'run')) { const t0 = isSpin(this.setup.bowler.bowl) ? -2.15 : -2.35; return openShot(this.openK, base, this.viewId, Math.max(this.openT / 1.9, (this.tr - t0) / 1.15)); }
    return base;
  }
  protected arrowAt: [number, number, number] | null = null; protected boardKey = '';
  protected drawBoard(v: View3) { const i = inn(this.m), k = [this.o.mode, i.runs, i.wkts, i.balls, i.on.join(), i.bowler, this.excite > 0.7].join(); if (k === this.boardKey) return; this.boardKey = k; Hud.board(v.world.boardCanvas, this.m, this.excite > 0.7 && this.lastReplay?.o.boundary ? (this.lastReplay.o.boundary === 6 ? 'SIX!' : 'FOUR!') : ''); v.world.drawBoard(); }
  draw(fb: FB) {
    if (!this.sim) return; const beat = this.phase === 'beats' ? this.beats[0] : null, s = this.sim, full = !!beat && (!!beat.view || !!beat.cut), nets = this.o.nets, up = fb.touch;
    this.bars += ((full && this.film ? 1 : 0) - this.bars) * 0.16; if (this.bars > 0.02) { const h = 12 * this.bars; fb.rect(fb.fl, fb.ft, fb.fr - fb.fl, h, INK); fb.rect(fb.fl, fb.fb - h, fb.fr - fb.fl, h, INK); }
    if (this.toast.s && this.t - this.toast.t < 1.6 && !full) Hud.tag(fb, this.toast.s, W / 2, 22, NAVY, 1);
    if (!full) { if (this.fc && (this.phase === 'live' || this.phase === 'beats')) Hud.radar(fb, s, fb.r - 60, fb.t + 7); else this.overlay(fb); if (this.phase === 'live' && this.gun > 0.35 && this.gun < 2.6 && !this.fc) Hud.speedGun(fb, s.path.kmh, this.gun - 0.35); }
    if (nets) this.netBar(fb); else if (!beat?.view) { Hud.scoreBar(fb, this.m, up); if (!full && this.phase !== 'run' && (this.phase !== 'live' || !this.fc)) Hud.overTag(fb, this.m, up); if (!full && (this.phase !== 'live' || !this.fc)) Hud.tag(fb, Hud.situation(this.m), up ? W / 2 - 190 : W / 2 - 190, up ? fb.t + 21 : fb.b - 31); if (inn(this.m).freeHit && this.phase !== 'beats') Hud.tag(fb, 'FREE HIT', W / 2, 40, CRIM, 1); }
    if (this.batting && s.liveT >= 0 && this.phase === 'live' && s.phase !== 'dead' && this.fc && !settings.autoRun && this.m.cfg.difficulty < 2) { const running = s.runners[0].state !== 'in'; if (!running || Math.max(...s.runners.map(r => Math.abs((r.to ? 18.9 : 1.22) - r.y))) < 7.5) Hud.safety(fb, s.safety, running); }
    if (this.flash && this.t - this.flash.t < 1.7 && this.phase !== 'pre' && (!this.fc || nets) && !full && !(beat && beat.d > 1)) { const d = this.m.cfg.difficulty, g = [110, 80, 55][d], p = [45, 30, 20][d]; Hud.timingBar(fb, this.flash.ms, g, p, this.flash.grade === 'miss' ? (this.flash.ms > 0 ? 'too early' : 'too late') : this.flash.grade); }
    beat?.draw(fb, this.beatT);
    if (this.cap && settings.captions && !(beat && beat.d > 2.0 && beat.d < 4) && this.phase !== 'run') { const low = this.phase === 'pre' && this.bowling; if (!low) Hud.caption(fb, this.cap, beat?.view ? fb.b - 29 : up ? fb.t + 36 : fb.t + 10); }
    if (this.o.mode === 'attract') { fb.shade(fb.fl, fb.ft, fb.fr - fb.fl, 20 - fb.ft, INK, 0.5); text(fb, 'DEMONSTRATION', fb.l + 8, fb.t + 6, GOLD); if (Math.floor(this.t * 1.6) & 1) bigText(fb, 'PRESS START', W / 2, 150, 0xffffff, 0xffd21e, 1, { align: 1 }); }
    if (!settings.seen && this.phase === 'pre' && this.human !== null && this.o.mode !== 'attract') this.hint(fb);
  }
  protected hint(fb: FB) { const T = this.app.touchUI, g = T ? 'GROUND' : kn('A'), lf = T ? 'LOFT' : kn('B'), bo = T ? 'BOWL' : kn('A'), l = this.batting ? `HOLD A DIRECTION, THEN PRESS ${g} (OR ${lf} TO LOFT) AS THE BALL ARRIVES` : `MOVE THE MARKER, PRESS ${bo}, THEN ${bo} AGAIN AS HIS FRONT FOOT LANDS`; fb.panel(W / 2 - 172, 58, 344, 15, 0x070b16, 0x070b16, 3, 0.72); text(fb, l, W / 2, 62.2, GOLD, { align: 1, max: 336 }); }
  protected netBar(fb: FB) { const n = this.netStat, d = this.o.nets!.drill, y = fb.touch ? fb.t + 3 : fb.b - 17; fb.panel(W / 2 - 188, y, 376, 14, 0x18254a, 0x0c1430, 3, 0.92); text(fb, 'NETS', 12, y + 3.6, GOLD); text(fb, `BALLS ${n.balls}   RUNS ${n.runs}   OUT ${n.outs}`, 48, y + 3.6, WHITE); const o = this.lastReplay?.o; text(fb, d === 'chase' ? 'DRILL: 24 OFF 12' : d === 'hunt' ? 'DRILL: 2 WICKETS IN 12' : o ? `${o.kmh.toFixed(0)} KM/H  ${Math.abs(o.length).toFixed(1)}M  ${Math.abs(o.turn) > 1.2 ? Math.abs(o.turn).toFixed(1) + ' DEG' : ''}` : '', W - 12, y + 3.6, WHITE, { align: 2 }); }
  /** The bowling panel, stroke label and rhythm meter. */
  protected overlay(fb: FB) {
    const s = this.sim; if (this.arrowAt) { const [u, v, sec] = this.arrowAt; text(fb, SECTORS[sec], Math.max(40, Math.min(W - 40, fb.fl + u * (fb.fr - fb.fl))), Math.min(fb.b - 30, fb.ft + v * (fb.fb - fb.ft) - 4), GOLD, { align: 1, outline: INK }); }
    if (this.bowling && this.phase === 'pre') {
      const b = this.setup.bowler, rep = repertoire(b), h = this.setup.striker.bat; const X0 = fb.l + 6 + (fb.touch && fb.l > -30 ? 26 : 0); bar(fb, X0, 34, 88, 16 + rep.length * 10.5, ...STEEL); text(fb, 'DELIVERY', X0 + 6, 38, GOLD); rep.forEach((v, k) => { const on = v === this.plan.variation, y = 48.5 + k * 10.5; if (on) fb.panel(X0 + 3, y - 1.6, 82, 10, 0xffd21e, 0xf2b312, 1.6); text(fb, variationName(v, b.bowl, h), X0 + 7, y, on ? INK : WHITE); this.touch(X0, y - 2, 92, 10.5, () => { this.vi = k; this.plan.variation = v; sfx('move'); this.build(); }); });
      const len = this.aim.y, sp = isSpin(b.bowl), L = sp ? (len < 2 ? 'YORKER' : len < 3.4 ? 'FULL' : len < 5.3 ? 'GOOD LENGTH' : 'SHORT') : len < 2 ? 'YORKER' : len < 5 ? 'HALF-VOLLEY' : len < 6 ? 'FULL' : len < 8 ? 'GOOD LENGTH' : len < 9 ? 'BACK OF A LENGTH' : len < 11 ? 'SHORT' : 'BOUNCER';
      const X1 = fb.r - 50; bar(fb, X1 - 48, 34, 92, 47, ...STEEL); text(fb, L, X1 - 2, 38, WHITE, { align: 1 }); text(fb, `FIELD: ${this.preset === 'defend' ? 'DEFENSIVE' : this.preset === 'attack' ? 'ATTACKING' : 'BALANCED'}`, X1 - 2, 49, GOLD, { align: 1, shadow: INK }); text(fb, this.aim.over ? 'OVER THE WICKET' : 'ROUND THE WICKET', X1 - 2, 59, WHITE, { align: 1, shadow: INK }); const f = 1 - (this.L.fat[b.id] ?? 0); text(fb, 'STAMINA', X1 - 42, 69, WHITE, { shadow: INK }); fb.panel(X1 - 6, 70.5, 44, 4, 0x0a0f20, 0x0a0f20, 2); fb.rect(X1 - 5, 71.5, 42 * f, 2, f > 0.6 ? GREEN : f > 0.3 ? GOLD : RED); Hud.radar(fb, s, fb.touch ? X1 - 104 : fb.r - 60, fb.touch ? 34 : 86, 25);
      if (this.app.touchUI === false) fb.panel(W / 2 - 160, fb.t + 8, 320, 13, 0x070b16, 0x070b16, 3, 0.72); if (this.app.touchUI === false) text(fb, `ARROWS: AIM   ${kn('A')}: BOWL   ${kn('B')}: TYPE   ${kn('C')}: OVER/ROUND   ${kn('run')}: FIELD`, W / 2, fb.t + 11.3, rgb(0xd0d8f0), { align: 1 });
    }
    if (this.bowling && this.phase === 'run') { const q = phases(this.setup.bowler), [a, z] = this.sweet(), k = 0.34, X = (v: number) => Math.max(-1, Math.min(1, v / k)); if (this.tr > q.ffc - k) Hud.meter(fb, X(this.tr - q.ffc), X(a), X(z), this.meterTap === null ? null : X(this.tapAt)); else Hud.meter(fb, -1, X(a), X(z), null); }
  }
}
