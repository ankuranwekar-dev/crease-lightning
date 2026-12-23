import { FB, H, INK, rgb, W, WHITE } from '../engine/fb';
import { Act, KeyEv, keyFor, Pads, Scene } from '../engine/app';
import { gameSpeed, save, saveSettings, settings } from '../engine/store';
import { bigText, text } from '../engine/font';
import { cheer, playMusic, setCrowd, sfx, speak } from '../audio/audio';
import { say } from '../data/commentary';
import { Rng } from '../core/rng';
import type { BallOutcome, BallEvent, DeliveryPlan, SimInput } from '../core/types';
import { playerById } from '../data/teams';
import { BallSetup, BallSim } from '../sim/ball';
import { bowlerTravel, isSpin, phases, repertoire, variationName } from '../sim/bowling';
import { DT } from '../sim/env';
import { Preset } from '../sim/field';
import { aiPlan, aiPreset, chooseBowler, groundOf, Live, pitchNow, setupBall, startOver, tired, wantsDeclare } from '../sim/match';
import { applyMut, declare, followOnLead, howOutText, inn, newBallDue, nextDay, oversStr } from '../sim/rules';
import { SECTORS } from '../sim/shots';
import { Camera } from '../engine/camera';
import type { Look2 } from '../art/ground';
import type { Signal } from '../art/poses';
import * as Pose from '../art/poses';
import { drawFigure } from '../art/rig';
import { deliveryBg, deliveryCam, Dress, drawPlay, fieldBg, FieldCam, replayCam, UMP } from './views';
import * as Hud from './hud';
import { AMBER, bar, CRIM, GOLD, GREEN, NAVY, RED, STEEL, TEAL } from './ui';
import { BowlerSelect, InningsBreak, PauseScene, StumpsScene } from './match-screens';

interface Beat { d: number; draw: (fb: FB, t: number) => void; start?: () => void; under?: boolean; done?: () => boolean; step?: (dt: number) => void }
export type Mode = 'quick' | 'test' | 'wc' | 'attract' | 'nets';
export interface MatchOpts { mode: Mode; onEnd: (L: Live) => void; onQuit: () => void; resumed?: boolean; nets?: NetsCfg }
export interface NetsCfg { role: 'bat' | 'bowl'; drill: 'free' | 'chase' | 'hunt' }
/** sector for an 8-way press, batter-relative. dir: 1 = up, clockwise. */
export function sectorOf(dir: number, hand: number, upStraight: boolean): number { if (!dir) return 0; let d = upStraight ? dir : [0, 5, 4, 3, 2, 1, 8, 7, 6][dir]; if (hand === -1 && d !== 1 && d !== 5) d = 10 - d; return d; }
const kn = (a: Act) => keyFor(a).replace(/^Key|^Digit/, '').toUpperCase();
const AZ = [0, 0, -48, -88, -135, 180, 138, 90, 46];

class Replay {
  sim: BallSim; t = -0.3; cam = new Camera(); fc: FieldCam | null = null; end: number; over = false; tl: number;
  constructor(readonly s: BallSetup, readonly ins: SimInput[], readonly kind: 'side' | 'keeper' | 'over' | 'field' | 'crease0' | 'crease1', readonly focus: number, len: number) {
    this.sim = new BallSim(s); for (const i of ins) this.sim.input(i); this.tl = this.sim.tPlay; if (kind === 'field') { this.fc = new FieldCam(); this.t = Math.max(-0.1, this.tl - 0.25); } if (kind.startsWith('crease')) this.t = Math.max(0, focus - 1.1); this.end = focus + len;
    while (this.sim.t < this.t && !this.sim.done) { this.sim.step(); if (this.fc && this.sim.tick % 4 === 0) this.fc.update(this.sim, 1 / 60); }
  }
  step(dt: number) {
    const near = Math.abs(this.t - this.focus) < 0.35, sp = this.kind === 'field' ? 1.05 : near ? 0.22 : 0.5; this.t += dt * sp; if (this.t > this.end) { this.over = true; this.t = this.end; }
    while (this.sim.t < this.t && !this.sim.done) { this.sim.step(); if (this.fc && this.sim.tick % 4 === 0) this.fc.update(this.sim, 1 / 60); }
  }
  draw(fb: FB, look: Look2, dress: Dress) {
    let c: Camera; if (this.fc) c = this.fc.cam; else if (this.kind.startsWith('crease')) { const y = this.kind === 'crease0' ? 0.9 : 19.2; c = this.cam.look(this.sim.runners[1].x > 0 ? -26 : 26, y, 3.1, 0, y, 0.8, 1500, 192, 116); } else c = replayCam(this.kind as 'side', this.sim, this.t, this.cam);
    fieldBg(fb, c, look); drawPlay(fb, c, this.sim, { t: Math.min(this.t, this.sim.t), dress, look, small: !!this.fc });
    const p = Math.floor(performance.now() / 400) & 1; bar(fb, 8, 8, 92, 14, ...CRIM); if (p) fb.disc(17, 15, 3, 3, WHITE); text(fb, 'ACTION REPLAY', 25, 12, WHITE, { shadow: INK }); Hud.logo(fb, W - 18, 8);
  }
}

export class MatchScene extends Scene {
  phase: 'pre' | 'run' | 'live' | 'beats' | 'wait' = 'wait'; sim!: BallSim; private setup!: BallSetup; tr = 0; private preT = 0; private acc = 0; private ei = 0; plan!: DeliveryPlan; preset: Preset = 'balanced';
  private cam = deliveryCam(); private fc: FieldCam | null = null; private fieldT = 0; private evq: { act: string; down: boolean; t: number }[] = []; private lastNow = 0; private rng: Rng; private beats: Beat[] = []; private beatT = 0;
  cap: { v: 'B' | 'D'; s: string } | null = null; private capT = 0; private gun = 0; meterTap: number | null = null; private pads0: Pads = { A: '', B: '', C: '', run: '', back: '' }; lastReplay: { s: BallSetup; ins: SimInput[]; o: BallOutcome } | null = null;
  private excite = 0; private flash: { ms: number; grade: string; t: number } | null = null; private vi = 0; private aim = { x: 0.2, y: 6.6, over: true, set: '' }; private sayT = 0; netStat = { balls: 0, runs: 0, outs: 0 }; private stepFoot = 0; private wkRun: Record<string, number> = {}; private inited = false; auto: ((s: MatchScene) => void) | null = null;
  constructor(public L: Live, readonly o: MatchOpts) { super(); this.rng = new Rng((L.m.cfg.seed ^ 0x5bd1) + L.m.totalBalls, 31); }

  get m() { return this.L.m; } get human() { return this.m.cfg.human; }
  get batting() { return this.human !== null && this.human === inn(this.m).bat; } get bowling() { return this.human !== null && this.human !== inn(this.m).bat; }
  get look(): Look2 { const c = this.m.cfg, g = groundOf(this.m); return { ground: g, pitchType: c.pitch ?? g.pitch, pitch: pitchNow(this.m), night: c.night, overcast: (c.weather ?? g.weather) === 'overcast', test: c.format === 'test', circle: c.format === 'od', time: this.t, excite: this.excite }; }
  get dress(): Dress { const i = inn(this.m); return { bat: Hud.team(this.m, i.bat).kit, bowl: Hud.team(this.m, (1 - i.bat) as 0 | 1).kit, whites: this.m.cfg.format === 'test' }; }

  enter() { playMusic(null); setCrowd(1, 0.3); if (this.phase === 'wait') { if (!this.inited) { this.inited = true; if (this.o.mode !== 'attract' && !this.o.resumed && this.m.totalBalls === 0) { this.talk('start'); sfx('clap'); } } this.next(); } }
  leave() { setCrowd(0); }
  pads(): Pads {
    if (this.o.mode === 'attract') return { A: 'START', B: '', C: '', run: '', back: '' };
    if (this.phase === 'beats') return { ...this.pads0, A: 'SKIP' };
    if (this.batting) return { A: 'GROUND', B: 'LOFT', C: 'DEFEND', run: 'RUN', back: 'BACK' };
    if (this.bowling) return this.phase === 'live' ? { A: '', B: '', C: '', run: 'THROW \u25b2', back: 'THROW \u25bc' } : { A: 'BOWL', B: 'TYPE', C: this.aim.over ? 'OVER' : 'ROUND', run: 'FIELD', back: '' };
    return { A: 'SKIP', B: '', C: '', run: '', back: '' };
  }
  talk(k: string, v: Record<string, string | number> = {}) { const l = say(k, this.rng, v); if (!l) return; this.cap = l; this.capT = 1.6 + l.s.length * 0.045; if (settings.voice && this.o.mode !== 'attract') speak(l.s, l.v); }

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
    if (this.beats.length) { this.phase = 'beats'; this.beatT = 0; this.beats[0].start?.(); return; }
    this.pre();
  }
  declareNow() { this.L.m = declare(this.m); if (this.L.m.innings.length === 2 && this.L.m.innings[0].runs - this.L.m.innings[1].runs >= followOnLead(this.m.cfg)) this.L.m.canFollowOn = true; this.next(); }
  store() { if (this.o.mode === 'attract' || this.o.mode === 'nets') return; save('match', { L: this.L, mode: this.o.mode }); }
  private beatNow(b: Beat) { this.beats.push(b); }

  pre() {
    const m = this.m, i = inn(m), b = playerById(i.bowler!), st = playerById(i.on[0]);
    this.phase = 'pre'; this.preT = 0; this.meterTap = null; this.evq = []; this.acc = 0; this.ei = 0; this.gun = 0; this.fc = null;
    if (this.bowling) {
      const key = b.id + st.bat; if (this.aim.set !== key) { const spin = isSpin(b.bowl); this.aim = { x: (spin ? 0.2 : 0.3) * st.bat, y: spin ? 4.4 : 6.8, over: true, set: key }; this.vi = 0; }
      this.plan = { variation: repertoire(b)[this.vi % repertoire(b).length], x: this.aim.x, y: this.aim.y, over: this.aim.over, meter: 0 };
    } else { this.plan = aiPlan(this.L, new Rng(m.cfg.seed, m.totalBalls, i.ballNo, 5)); this.preset = aiPreset(m); }
    this.build();
    if (!i.over.length && !i.bats[i.on[0]].b && i.balls % 6 === 0 && this.t > 5 && this.o.mode !== 'nets' && !this.cap) this.talk('newBat', { b: Hud.sur(i.on[0]) });
  }
  private build() { const s = setupBall(this.L, { plan: { ...this.plan }, preset: this.preset, autoRun: settings.autoRun }); if (this.human === null) { s.humanBat = s.humanBowl = false; } if (this.o.nets) s.maxDeep = 4; this.setup = s; this.sim = new BallSim(s); this.tr = -(isSpin(s.bowler.bowl) ? 2.15 : 2.35); }

  key(e: KeyEv) {
    if (this.o.mode === 'attract') { if (e.down) this.o.onQuit(); return; }
    if (e.down && e.a === 'pause') { if (this.app.top === this) { sfx('move'); this.app.push(new PauseScene(this)); } return; }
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
        this.preT += dt; const d = this.app.held;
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
        const b = this.setup.bowler, q = phases(b), t0 = this.tr; this.tr += dt * (this.bowling ? 0.85 : 0.95);
        for (const e of evs) if (e.down && e.act === 'A' && this.bowling && this.meterTap === null) { const at = t0 + ((e.t - settings.lag - prev) / 1000) * 0.85, [a, z] = this.sweet(); const d = at - q.ffc; if (d > -0.6) { this.meterTap = d < a ? Math.max(-1, (d - a) / 0.24) : d > z ? Math.min(1, (d - z) / 0.075) : 0; this.tapAt = d; sfx('tick'); } }
        const f = Math.floor(bowlerTravel(b, this.tr) / 1.7); if (f !== this.stepFoot && this.tr < q.jump) sfx('step', 0.9); this.stepFoot = f;
        if (this.tr >= 0) this.release(); break;
      }
      case 'live': this.runLive(dt, now, prev, evs); break;
      case 'beats': { const b = this.beats[0]; if (!b) { this.next(); break; } this.beatT += dt; b.step?.(dt); if (b.under) this.stepUnder(dt); if (this.beatT >= b.d || b.done?.()) this.endBeat(false); break; }
      default:
    }
  }
  private tapAt = 0; private seenN = 0;
  /** Sweet zone around front-foot landing, seconds. Shrinks with low skill, tiredness and the effort ball. */
  sweet(): [number, number] { const b = this.setup.bowler, w = (0.026 + 0.03 * (b.r.acc / 100)) * [1.35, 1.1, 0.9][this.m.cfg.difficulty] * (1 - 0.35 * tired(this.L, b.id)) * (this.plan.variation === 'effort' ? 0.68 : 1); return [-w * 1.15, w * 0.85]; }
  private release() {
    if (this.bowling) { this.plan.meter = this.meterTap ?? 1; const s = setupBall(this.L, { plan: { ...this.plan }, preset: this.preset }); if (this.o.nets) s.maxDeep = 4; this.setup = s; this.sim = new BallSim(s); }
    this.phase = 'live'; this.ei = 0; this.acc = 0; this.gun = 0.01; this.fieldT = 0;
  }
  private rate() { const s = this.sim, d = this.human === null ? 0.8 : gameSpeed(this.m.cfg.difficulty); if (s.liveT < 0) return d; if (s.phase === 'dead' && !this.fc) return 1.25; return 1; }
  private runLive(dt: number, now: number, prev: number, evs: { act: string; down: boolean; t: number }[]) {
    const s = this.sim, sp = this.rate(), hand = s.hand, base = s.tick + this.acc;
    for (const e of evs) {
      if (!e.down) continue; const ref = Math.round(base + ((e.t - settings.lag - prev) / 1000) * sp * 240), tick = s.tick;
      if (this.batting) { const btn = e.act === 'A' ? 'ground' : e.act === 'B' ? 'loft' : e.act === 'C' ? 'defend' : null; if (btn && s.shotAt < 0 && s.phase === 'flight') { s.input({ tick, ref, kind: 'shot', sector: sectorOf(this.app.dir8(), hand, settings.upStraight), btn }); sfx('swish', 0.7); } if (e.act === 'run') s.input({ tick, kind: 'run' }); if (e.act === 'back') s.input({ tick, kind: 'back' }); }
      else if (this.bowling) { if (e.act === 'run' || e.act === 'up') s.input({ tick, kind: 'throwS' }); if (e.act === 'back' || e.act === 'down') s.input({ tick, kind: 'throwN' }); }
    }
    void now; this.acc += dt * sp * 240; while (this.acc >= 1 && !s.done) { s.step(); this.acc--; if (s.phase !== 'flight' && this.rate() !== sp) { /* speed changes from the next frame */ } }
    this.gun += dt; this.events();
    const b = s.ball, hit = !!s.bat?.ball && s.liveT >= 0;
    if (!this.fc && s.liveT >= 0 && s.t - s.liveT > 0.2 && s.phase !== 'dead') { const far = Math.hypot(b.x, b.y - 1.5); if ((hit && far > 7) || (!hit && (far > 22 || (s.runners[0].state !== 'in' && far > 3)))) { this.fc = new FieldCam(); this.fc.update(s, 0); } }
    if (this.fc) { this.fc.update(s, dt); this.fieldT += dt; }
    if (s.done) this.finishBall();
  }
  private stepUnder(_dt: number) { /* the picture holds under graphics */ }

  /** Sounds, crowd and quick reactions, driven by what the simulation reports. */
  private events() {
    const s = this.sim, od = this.m.cfg.format === 'od'; void od;
    for (; this.ei < s.events.length; this.ei++) {
      const e: BallEvent = s.events[this.ei];
      switch (e.type) {
        case 'bounce': sfx('bounce', s.liveT < 0 ? 1 : 0.3); break;
        case 'contact': sfx(s.bat!.speed < 9 ? 'batsoft' : 'bat', Math.min(1, 0.45 + s.bat!.speed / 45)); if (s.bat!.speed > 24) { this.excite = Math.max(this.excite, 0.35); cheer(0.35); } if (this.batting) this.app.buzz(12); break;
        case 'edge': sfx('edge'); cheer(0.4); if (this.batting) this.app.buzz(25); break; case 'miss': cheer(0.25); break; case 'pad': case 'body': sfx('pad'); break;
        case 'appeal': sfx('appeal'); break; case 'hitstumps': sfx('stumps'); break; case 'stumps': sfx('stumps'); break;
        case 'keeper': sfx('gloves'); break; case 'stop': sfx('catch', 0.6); if (e.tag === 'dive') { cheer(0.5); sfx('clap', 0.6); } break; case 'catch': sfx('catch'); break; case 'throw': sfx('throw'); break; case 'drop': sfx('groan'); break;
        case 'four': sfx('four'); sfx('roar', 0.8); this.excite = 0.8; this.app.buzz([30, 40, 30]); break; case 'six': sfx('six'); sfx('roar', 1); this.excite = 1; this.app.buzz([40, 40, 40, 40, 80]); break; default:
      }
      if (['hitstumps', 'catch', 'stumps'].includes(e.type) && s.phase === 'dead' && s.outcome && (e.type !== 'hitstumps' || s.outcome.wicket || s.events.some(q => q.type === 'bowled' || q.tag === 'hit wicket'))) { sfx('roar', 1); this.excite = 1; this.app.buzz([80, 40, 120]); }
      if (this.batting && e.type === 'shot' && s.bat) { const c = s.bat.t, press = s.shotAt * DT + s.bat.shot.tsw; this.flash = { ms: ((c - press) * 1000) / gameSpeed(this.m.cfg.difficulty), grade: s.bat.grade, t: this.t }; }
    }
  }

  // --- after the ball --------------------------------------------------------------------------------------------------
  private finishBall() {
    if (!settings.seen && this.human !== null && ++this.seenN > 5) { settings.seen = true; saveSettings(); }
    const s = this.sim, o = s.outcome, m = this.m, i = inn(m), sid = i.on[0], nid = i.on[1], bid = i.bowler!, before = i.bats[sid].r, bw = i.bowls[bid], w0 = bw.w; this.lastReplay = { s: this.setup, ins: [...s.inputs], o };
    const target = i.target; if (this.o.nets) { this.netBall(o); return; }
    applyMut(m, o); const st = i.bats[sid], tot = o.runsBat + o.extras.reduce((a, e) => a + e.runs, 0), B: Beat[] = [], bt = Hud.team(m, i.bat);
    const v = { b: Hud.sur(sid), w: Hud.sur(bid), f: o.wicket?.fielder ? Hud.sur(o.wicket.fielder) : o.dropped ? Hud.sur(o.dropped) : 'THE FIELDER', s: `${bt.name} ${Hud.scoreStr(i)}`, t: bt.name, n: st.r, r: (o.region ?? 'the leg side').toLowerCase(), k: o.kmh.toFixed(0), x: (o.shot ?? '').toLowerCase() };
    // commentary
    const wk = o.wicket; let key = 'dot'; const ev = (t: string) => s.events.find(e => e.type === t);
    if (wk) { const f = s.fielders.find(q => q.p.id === wk.fielder)?.pos ?? ''; key = wk.how === 'bowled' ? (ev('hitstumps')?.tag === 'played on' ? 'playedOn' : 'bowled') : wk.how === 'caught' ? (f === 'keeper' ? 'caughtBehind' : /slip|gully/.test(f) ? 'caughtSlip' : 'caught') : wk.how; v.b = Hud.sur(wk.outStriker ? sid : nid); v.n = i.bats[wk.outStriker ? sid : nid].r; }
    else if (o.boundary === 6) { key = 'six'; v.n = Math.round(o.carry); } else if (o.dropped) key = 'drop'; else if (o.boundary === 4) key = /edge|glove/.test(o.contact) ? 'fourEdge' : 'four';
    else if (o.extras.some(e => e.kind === 'wide')) key = 'wide'; else if (o.extras.some(e => e.kind === 'noball')) { key = 'noball'; sfx('siren'); } else if (o.extras.some(e => e.kind === 'bye')) key = 'bye'; else if (ev('appeal')) key = 'lbwNo'; else if (o.extras.some(e => e.kind === 'legbye')) key = 'legbye';
    else if (ev('misfield') && tot) key = 'misfield'; else if (s.events.some(e => e.type === 'stop' && e.tag === 'dive') && (s.bat?.speed ?? 0) > 22) key = 'greatStop'; else if (tot === 3) key = 'three'; else if (tot === 2) key = 'two'; else if (tot === 1) key = 'single';
    else if (!o.shot) key = o.length > 9.5 && this.rng.chance(0.6) ? 'bouncer' : 'leave'; else if (o.contact === 'none') key = 'beaten'; else if (o.length < 2.2 && !isSpin(this.setup.bowler.bowl)) key = 'yorker'; else if (o.kmh > 147 && this.rng.chance(0.5)) key = 'fast'; else if (isSpin(this.setup.bowler.bowl) && Math.abs(o.turn) > 5.5 && this.rng.chance(0.5)) key = 'spinGood';
    const big = !!wk || o.boundary || o.dropped || ['noball', 'lbwNo', 'beaten', 'greatStop', 'misfield'].includes(key); if (big || this.sayT <= 0 || this.rng.chance(0.3)) { this.talk(key, v); this.sayT = 7; }
    // signals and graphics
    const sig: Signal = wk && ['lbw', 'caught', 'stumped', 'hitwicket'].includes(wk.how) ? 'out' : o.boundary === 6 ? 'six' : o.boundary === 4 ? 'four' : key === 'wide' ? 'wide' : key === 'noball' ? 'noball' : key === 'bye' ? 'bye' : key === 'legbye' ? 'legbye' : 'none';
    if (ev('appeal') && wk?.how !== 'lbw') B.push({ d: 0.9, draw: (fb, t) => this.umpBox(fb, 'notout', t, 'NOT OUT', GREEN) });
    if (o.thirdUmpire && (!wk || wk.how === 'runout' || wk.how === 'stumped')) this.thirdUmpire(B, !!wk, s.stumpsDown[1] >= 0 ? 1 : 0);
    if (o.boundary && !wk) B.push({ d: o.boundary === 6 ? 1.5 : 1.15, draw: (fb, t) => { Hud.banner(fb, o.boundary === 6 ? 'SIX!' : 'FOUR!', t, o.boundary === 6 ? CRIM : TEAL, o.boundary === 6 ? `${Math.round(o.carry)} METRES` : ''); if (t > 0.2) this.umpBox(fb, sig, t - 0.2, '', GOLD); } });
    else if (sig !== 'none' && !(o.thirdUmpire && wk)) B.push({ d: wk ? 1.2 : 0.85, draw: (fb, t) => this.umpBox(fb, sig, t, sig === 'out' ? 'OUT' : sig === 'noball' ? 'NO BALL' : sig === 'legbye' ? 'LEG BYE' : sig.toUpperCase(), sig === 'out' ? RED : GOLD) });
    if (wk) {
      const id = wk.outStriker ? sid : nid, b = i.bats[id]; if (!o.thirdUmpire) this.addReplay(B, o); else this.addReplay(B, o, true);
      const how = howOutText(b, Hud.sur); B.push({ d: 2.6, start: () => { this.talkOnce(); }, draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(id), how, t, CRIM, `${b.r} (${b.b})   ${b.f4} X 4   ${b.f6} X 6`) });
      if (w0 < 5 && bw.w === 5) B.push({ d: 1.8, start: () => this.talk('fifer', v), draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(bid), `FIVE WICKETS  ${bw.w}-${bw.r}`, t, TEAL) });
    } else if (o.boundary === 6 || o.dropped) this.addReplay(B, o);
    for (const [n, k] of [[50, 'fifty'], [100, 'hundred'], [150, 'hundred'], [200, 'hundred']] as [number, string][]) if (before < n && st.r >= n) { sfx('clap'); B.push({ d: 2.2, start: () => { this.talk(k, v); cheer(1); this.excite = 0.9; }, draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(sid), `${n} RUNS   ${st.b} BALLS   ${st.f4} FOURS   ${st.f6} SIXES`, t, AMBER) }); }
    { // a hat-trick is three in a row by one bowler, across overs if need be
      const key = `${m.cur}${bid}`, run = (this.wkRun[key] = wk?.bowlerCredit ? (this.wkRun[key] ?? 0) + 1 : 0);
      if (run === 3) B.push({ d: 2, start: () => this.talk('hatDone', v), draw: (fb, t) => Hud.banner(fb, 'HAT-TRICK!', t, AMBER, Hud.nm(bid)) }); else if (run === 2 && !i.done) B.push({ d: 1.4, start: () => this.talk('hatTrick', v), draw: (fb, t) => Hud.lowerThird(fb, Hud.nm(bid), 'ON A HAT-TRICK', t, AMBER) });
    }
    const endOver = o.legal && i.balls % 6 === 0 && !i.done;
    if (endOver) { const n = i.overs[i.overs.length - 1]; B.push({ d: 1.7, start: () => { if (!big) { this.talk(bw.overR === 0 ? 'maiden' : n >= 14 ? 'bigOver' : target !== null && m.cfg.format === 'od' && m.cfg.overs * 6 - i.balls <= 18 && target - i.runs < 25 ? 'chaseTight' : 'overQuiet', { ...v, n, w: Hud.sur(bid) }); } this.session(); }, draw: (fb, t) => Hud.lowerThird(fb, `END OF OVER ${i.balls / 6}   ${bt.code} ${Hud.scoreStr(i)}`, `${Hud.nm(bid)}  ${oversStr(bw.balls)}-${bw.m}-${bw.r}-${bw.w}    ${Hud.situation(m)}`, t, NAVY, `${n} RUN${n === 1 ? '' : 'S'}`) }); }
    if (i.done && m.result) { sfx('roar', 1); this.excite = 1; }
    if (wk && !i.done) { const nb = i.on.find(q => q && i.bats[q].b === 0 && i.bats[q].r === 0 && q !== sid && q !== nid); if (nb) { const p = playerById(nb); B.push({ d: 1.5, draw: (fb, t) => Hud.lowerThird(fb, `NEW BATTER   ${p.short}`, `${p.bat === 1 ? 'RIGHT' : 'LEFT'}-HAND BAT    ${bt.name.toUpperCase()} ${Hud.scoreStr(i)}`, t, STEEL), start: () => this.talk('newBat', { b: Hud.sur(nb) }) }); } }
    this.queue(B);
  }
  private talkOnce() { /* the wicket line is already on screen */ }
  private queue(B: Beat[]) {
    if (this.o.mode === 'attract') B = B.filter(b => b.d < 2.5);
    this.beats = B.length ? B : [{ d: this.batting || this.bowling ? 0.4 : 0.3, draw: () => { /* hold */ } }]; this.phase = 'beats'; this.beatT = 0; this.beats[0].start?.();
  }
  private endBeat(skip: boolean) { if (skip) sfx('move'); this.beats.shift(); this.beatT = 0; if (this.beats.length) this.beats[0].start?.(); else this.next(); }
  private session() { const m = this.m; if (m.cfg.format !== 'test') return; const d = m.dayBalls / (m.cfg.overs * 6), p = (m.dayBalls - 6) / (m.cfg.overs * 6); for (const [f, s] of [[1 / 3, 'lunch'], [2 / 3, 'tea']] as [number, string][]) if (p < f && d >= f) { this.L.fat = {}; this.talk(s, { s: Hud.scoreStr(inn(m)) }); this.beats.push({ d: 2.4, draw: (fb, t) => Hud.banner(fb, s.toUpperCase(), t, NAVY, `DAY ${m.day}   ${Hud.team(m, inn(m).bat).code} ${Hud.scoreStr(inn(m))}`) }); } }

  private umpBox(fb: FB, sig: Signal, t: number, label: string, c: number) {
    const x = 14, y = 62, w = 74, h = 86; bar(fb, x, y, w, h, 0x5aa648, 0x2c6a28); fb.clip(x, y, w, h); const cam = new Camera().look(0, 14, 1.5, 0, 0, 1.12, 560, x + w / 2, y + h / 2 + 6); drawFigure(fb, cam, Pose.umpirePose(0, 0, 0, 1.78, sig, t), 1.78, UMP); fb.clip(); fb.frame(x, y, w, h, rgb(0xf0f0f8)); if (label) { bar(fb, x, y + h, w, 13, ...NAVY); text(fb, label, x + w / 2, y + h + 3, c, { align: 1, shadow: INK }); }
  }
  private mkReplay(o: BallOutcome, crease?: 0 | 1): Replay {
    const L = this.lastReplay!, s = this.sim, ev = (t: string) => s.events.find(e => e.type === t); let kind: Replay['kind'] = 'side', f = s.bat?.t ?? s.tPlay, len = 0.9;
    if (crease !== undefined) { const e = s.stumpsDown[crease]; return new Replay(L.s, L.ins, crease ? 'crease1' : 'crease0', e >= 0 ? e * DT : s.t - 1, 0.35); }
    const w = o.wicket, pos = w ? s.fielders.find(q => q.p.id === w.fielder)?.pos ?? '' : '';
    if (w?.how === 'bowled') { f = ev('hitstumps')?.t ?? f; kind = this.rng.chance(0.5) ? 'keeper' : 'side'; len = 0.8; } else if (w?.how === 'lbw') { f = ev('pad')?.t ?? f; kind = 'side'; len = 0.5; } else if (w?.how === 'caught') { const c = ev('catch')!.t; if (/keeper|slip|gully|short|silly/.test(pos)) { kind = 'keeper'; len = c - f + 0.4; } else { kind = 'field'; f = c; len = 0.5; } }
    else if (w?.how === 'hitwicket') { kind = 'side'; f = ev('hitstumps')!.t; len = 0.6; } else if (w?.how === 'stumped') { kind = 'side'; f = ev('stumps')!.t; len = 0.4; } else if (w?.how === 'runout') { kind = s.stumpsDown[1] >= 0 ? 'crease1' : 'crease0'; f = ev('stumps')!.t; len = 0.4; } else if (o.boundary === 6) { kind = 'field'; f = ev('six')!.t; len = 0.2; } else if (o.dropped) { kind = 'field'; f = ev('drop')!.t; len = 0.7; } else if (o.boundary) { kind = 'field'; f = ev('four')!.t; len = 0.1; } else len = 1.1;
    return new Replay(L.s, L.ins, kind, f, len);
  }
  private addReplay(B: Beat[], o: BallOutcome, short = false) { void short; let r: Replay | null = null; const lb = o.wicket?.how === 'lbw' ? o.lbw : null; B.push({ d: 9, start: () => { sfx('wipe'); r = this.mkReplay(o); }, step: dt => r!.step(dt), done: () => r!.over, draw: fb => { r!.draw(fb, this.look, this.dress); if (lb) Hud.lowerThird(fb, 'LBW', `PITCHED ${lb.pitch}   STRUCK ${lb.impact}   ${lb.hitting}`, 1, STEEL); } }); }
  private thirdUmpire(B: Beat[], out: boolean, end: 0 | 1) {
    let r: Replay | null = null, t2 = 0; const o = this.sim.outcome;
    B.push({ d: 14, start: () => { sfx('wipe'); r = this.mkReplay(o, end); }, step: dt => { r!.step(dt); if (r!.over) t2 += dt; }, done: () => t2 > 2.6, draw: fb => { r!.draw(fb, this.look, this.dress); bar(fb, W / 2 - 66, 180, 132, 32, 0x282c3c, 0x080a12); text(fb, 'THIRD UMPIRE', W / 2, 184, GOLD, { align: 1, shadow: INK }); if (t2 > 1.2) { fb.grad(W / 2 - 60, 193, 120, 16, ...(out ? CRIM : [0x50d060, 0x107028] as [number, number])); bigText(fb, out ? 'OUT' : 'NOT OUT', W / 2, 194, 0xffffff, 0xf0f0f0, 1, { align: 1, shadow: false }); } else text(fb, 'DECISION PENDING' + '...'.slice(0, 1 + (Math.floor(this.t * 3) % 3)), W / 2, 198, WHITE, { align: 1 }); } });
  }
  showReplay() { if (!this.lastReplay || this.phase === 'live' || this.phase === 'run') return; const o = this.lastReplay.o; const old = this.beats, was = this.phase, keep = this.sim; const s2 = new BallSim(this.lastReplay.s); for (const i of this.lastReplay.ins) s2.input(i); s2.runToEnd(); this.sim = s2; let r: Replay | null = this.mkReplay(o); this.sim = keep; this.phase = 'beats'; this.beatT = 0; const rest = was === 'beats' ? old : []; this.beats = [{ d: 9, start: () => sfx('wipe'), step: dt => r!.step(dt), done: () => r!.over, draw: fb => r!.draw(fb, this.look, this.dress) }, ...rest]; this.beats[0].start!(); void r; r = this.beats.length ? r : null; }

  private netBall(o: BallOutcome) {
    const i = inn(this.m), n = this.netStat; if (o.legal) n.balls++; n.runs += o.runsBat; if (o.wicket) n.outs++; const snap = structuredClone(this.m); applyMut(this.m, o); if (o.wicket) { const b = snap.innings[snap.cur]; b.balls = i.balls % 6 ? b.balls + (o.legal ? 1 : 0) : 0; b.ballNo++; b.over = [...b.over, 'W'].slice(-6); snap.totalBalls++; this.L.m = snap; } const c = inn(this.m); c.bats[c.on[0]].b = Math.min(c.bats[c.on[0]].b, 40); if (c.balls >= 60) c.balls = 0;
    if (!c.bats[c.on[0]] || c.on[0] !== i.order[0]) c.on = [i.order[0], i.order[1]];
    const v = { b: Hud.sur(i.order[0]), w: Hud.sur(i.bowlOrder[0]), f: 'THE FIELDER', s: '', t: '', n: Math.round(o.carry), r: (o.region ?? '').toLowerCase(), k: o.kmh.toFixed(0) }; const wk = o.wicket; this.talk(wk ? (wk.how === 'caught' ? 'caught' : wk.how) : o.boundary === 6 ? 'six' : o.boundary === 4 ? 'four' : o.contact === 'none' && o.shot ? 'beaten' : !o.shot ? 'leave' : o.runsBat ? 'single' : 'dot', v);
    const B: Beat[] = []; if (wk) B.push({ d: 1.1, draw: (fb, t) => Hud.banner(fb, 'OUT!', t, CRIM, wk.how.toUpperCase()) }); else if (o.boundary) B.push({ d: 0.9, draw: (fb, t) => Hud.banner(fb, o.boundary === 6 ? 'SIX!' : 'FOUR!', t, o.boundary === 6 ? CRIM : TEAL) });
    const dr = this.o.nets!.drill, over = n.balls >= 12 || (dr === 'chase' && n.runs >= 24) || (dr === 'hunt' && n.outs >= 2); if (dr !== 'free' && over) { const ok = dr === 'chase' ? n.runs >= 24 : n.outs >= 2; B.push({ d: 3, start: () => { sfx(ok ? 'roar' : 'groan'); this.netStat = { balls: 0, runs: 0, outs: 0 }; }, draw: (fb, t) => Hud.banner(fb, ok ? 'DRILL PASSED!' : 'TRY AGAIN', t, ok ? AMBER : STEEL, dr === 'chase' ? 'SCORE 24 OFF 12 BALLS' : 'TAKE 2 WICKETS IN 12 BALLS') }); }
    this.queue(B);
  }

  // --- picture --------------------------------------------------------------------------------------------------------------
  draw(fb: FB) {
    if (!this.sim) { fb.clear(rgb(0x101830)); return; }
    const beat = this.phase === 'beats' ? this.beats[0] : null, look = this.look, dress = this.dress, s = this.sim, t = this.phase === 'live' || this.phase === 'beats' ? Math.max(0, s.t) : this.tr;
    const wk = s.outcome.wicket && s.phase === 'dead', cel = wk && s.t > s.deadAt - 1.35 ? s.t - (s.deadAt - 1.35) : undefined, app = !wk && s.events.some(e => e.type === 'appeal') && s.liveT >= 0 && s.t - s.liveT < 1.2 ? s.t - s.liveT : undefined;
    const o = { t, dress, look, cheer: cel, appeal: app };
    if (this.fc && (this.phase === 'live' || this.phase === 'beats')) { fieldBg(fb, this.fc.cam, look); drawPlay(fb, this.fc.cam, s, { ...o, small: true }); Hud.radar(fb, s); }
    else { deliveryBg(fb, this.cam, look); this.overlay(fb, true); drawPlay(fb, this.cam, s, o); this.overlay(fb, false); }
    if (this.phase === 'live' && this.gun > 0.35 && this.gun < 2.6 && !this.fc) Hud.speedGun(fb, s.path.kmh, this.gun - 0.35);
    const nets = this.o.nets; if (nets) this.netBar(fb); else { Hud.scoreBar(fb, this.m); if (this.phase !== 'run' && (this.phase !== 'live' || !this.fc)) Hud.overTag(fb, this.m); if (this.phase !== 'live' || !this.fc) Hud.tag(fb, Hud.situation(this.m), 4, H - 29); if (inn(this.m).freeHit && this.phase !== 'beats') Hud.tag(fb, 'FREE HIT', W / 2, 40, CRIM, 1); }
    if (this.batting && s.liveT >= 0 && this.phase === 'live' && s.phase !== 'dead' && this.fc && !settings.autoRun && this.m.cfg.difficulty < 2) { const running = s.runners[0].state !== 'in'; if (!running || Math.max(...s.runners.map(r => Math.abs((r.to ? 18.9 : 1.22) - r.y))) < 7.5) Hud.safety(fb, s.safety, running); }
    if (this.flash && this.t - this.flash.t < 1.7 && this.phase !== 'pre' && (!this.fc || nets) && !(beat && beat.d > 1)) { const d = this.m.cfg.difficulty, g = [110, 80, 55][d], p = [45, 30, 20][d]; Hud.timingBar(fb, this.flash.ms, g, p, this.flash.grade === 'miss' ? (this.flash.ms > 0 ? 'too early' : 'too late') : this.flash.grade); }
    beat?.draw(fb, this.beatT);
    if (this.cap && !(beat && beat.d > 2.0 && beat.d < 4) && this.phase !== 'run') { const low = this.phase === 'pre' && this.bowling; if (!low) Hud.caption(fb, this.cap, 26, this.fc && !(beat && beat.step) ? 68 : 0); }
    if (this.o.mode === 'attract') { fb.shade(0, 0, W, 22, INK, 0.5); text(fb, 'DEMONSTRATION', 8, 8, GOLD, { shadow: INK }); if (Math.floor(this.t * 2) & 1) bigText(fb, 'PRESS START', W / 2, 150, 0xffe070, 0xf08020, 1, { align: 1, sp: 3 }); }
    if (!settings.seen && this.phase === 'pre' && this.human !== null && this.o.mode !== 'attract') this.hint(fb);
  }
  private hint(fb: FB) { const T = this.app.touchUI, g = T ? 'GROUND' : kn('A'), lf = T ? 'LOFT' : kn('B'), bo = T ? 'BOWL' : kn('A'), l = this.batting ? `HOLD A DIRECTION, THEN PRESS ${g} (OR ${lf} TO LOFT) AS THE BALL ARRIVES` : `MOVE THE MARKER, PRESS ${bo}, THEN ${bo} AGAIN AS HIS FRONT FOOT LANDS`; fb.shade(0, 60, W, 13, INK, 0.6); text(fb, l, W / 2, 63, GOLD, { align: 1 }); }
  private netBar(fb: FB) { const n = this.netStat, d = this.o.nets!.drill, y = H - 15; bar(fb, 0, y, W, 15, 0x34406c, 0x10162e, false); fb.rect(0, y - 1, W, 1, rgb(0xf0b020)); text(fb, 'NETS', 6, y + 4, GOLD, { shadow: INK }); text(fb, `BALLS ${n.balls}   RUNS ${n.runs}   OUT ${n.outs}`, 46, y + 4, WHITE, { shadow: INK }); const o = this.lastReplay?.o; text(fb, d === 'chase' ? 'DRILL: 24 OFF 12' : d === 'hunt' ? 'DRILL: 2 WICKETS IN 12' : o ? `${o.kmh.toFixed(0)} KM/H  ${Math.abs(o.length).toFixed(1)}M  ${Math.abs(o.turn) > 1.2 ? Math.abs(o.turn).toFixed(1) + ' DEG' : ''}` : '', W - 6, y + 4, WHITE, { align: 2, shadow: INK }); }
  private p = [0, 0, 0];
  /** Pitch marker, landing marker, shot arrow (under the players) and the bowling panel (over them). */
  private overlay(fb: FB, under: boolean) {
    const c = this.cam, s = this.sim, p = this.p, d = this.m.cfg.difficulty;
    const ring = (x: number, y: number, col: number, r = 0.26) => { if (!c.p(x, y, 0, p)) return; const k = c.scale(p[2]), q = Math.max(2, r * k * 0.2); for (let a = 0; a < 40; a++) { const t = (a / 40) * Math.PI * 2; fb.px(p[0] + Math.cos(t) * r * k, p[1] + Math.sin(t) * q, col); } fb.rect(p[0] - 1, p[1], 2, 1, col); };
    if (under) {
      if (this.bowling && (this.phase === 'pre' || this.phase === 'run')) { const col = Math.floor(this.t * 6) & 1 ? WHITE : GOLD; ring(this.aim.x, this.aim.y, INK, 0.3); ring(this.aim.x, this.aim.y, col); }
      if (this.batting && this.phase === 'live' && s.liveT < 0 && d < 2) { const b = s.path.bounces[0]; if (b && (d === 0 || s.t < 0.2)) ring(b.x, b.y, rgb(0xff5040), 0.22); }
      if (this.batting && (this.phase === 'pre' || this.phase === 'run' || (this.phase === 'live' && s.liveT < 0))) { const sec = sectorOf(this.app.dir8(), s.hand, settings.upStraight); if (sec) { const a = (AZ[sec] * Math.PI) / 180, dx = Math.sin(a) * s.hand, dy = Math.cos(a); for (let r = 1.2; r < 4.6; r += 0.12) if (Math.floor(r * 4 - this.t * 6) & 1 && c.p(dx * r, 1.5 + dy * r * 1.5, 0, p)) fb.rect(p[0] - 1, p[1], 2, 2, GOLD); if (c.p(dx * 5, 1.5 + dy * 7.4, 0, p)) text(fb, SECTORS[sec], Math.max(40, Math.min(W - 40, p[0])), p[1] - 3, GOLD, { align: 1, outline: INK }); } }
      return;
    }
    if (this.bowling && this.phase === 'pre') {
      const b = this.setup.bowler, rep = repertoire(b), h = this.setup.striker.bat; bar(fb, 4, 34, 92, 15 + rep.length * 10, ...STEEL); text(fb, 'DELIVERY', 9, 37, GOLD, { shadow: INK }); rep.forEach((v, k) => { const on = v === this.plan.variation, y = 48 + k * 10; if (on) fb.rect(6, y - 2, 88, 10, rgb(0xf0b020)); text(fb, variationName(v, b.bowl, h), 11, y - 1, on ? INK : WHITE, { shadow: on ? null : INK }); this.touch(4, y - 3, 92, 10, () => { this.vi = k; this.plan.variation = v; sfx('move'); this.build(); }); });
      const len = this.aim.y, sp = isSpin(b.bowl), L = sp ? (len < 2 ? 'YORKER' : len < 3.4 ? 'FULL' : len < 5.3 ? 'GOOD LENGTH' : 'SHORT') : len < 2 ? 'YORKER' : len < 5 ? 'HALF-VOLLEY' : len < 6 ? 'FULL' : len < 8 ? 'GOOD LENGTH' : len < 9 ? 'BACK OF A LENGTH' : len < 11 ? 'SHORT' : 'BOUNCER';
      bar(fb, W - 104, 34, 100, 46, ...STEEL); text(fb, L, W - 54, 38, WHITE, { align: 1, shadow: INK }); text(fb, `FIELD: ${this.preset === 'defend' ? 'DEFENSIVE' : this.preset === 'attack' ? 'ATTACKING' : 'BALANCED'}`, W - 54, 49, GOLD, { align: 1, shadow: INK }); text(fb, this.aim.over ? 'OVER THE WICKET' : 'ROUND THE WICKET', W - 54, 59, WHITE, { align: 1, shadow: INK }); const f = 1 - (this.L.fat[b.id] ?? 0); text(fb, 'STAMINA', W - 98, 69, WHITE, { shadow: INK }); fb.rect(W - 56, 70, 46, 5, INK); fb.rect(W - 55, 71, 44 * f, 3, f > 0.6 ? GREEN : f > 0.3 ? GOLD : RED); Hud.radar(fb, s, W - 60, 84, 26);
      if (this.app.touchUI === false) fb.shade(0, 21, W, 11, INK, 0.7); if (this.app.touchUI === false) text(fb, `ARROWS: AIM   ${kn('A')}: BOWL   ${kn('B')}: TYPE   ${kn('C')}: OVER/ROUND   ${kn('run')}: FIELD`, W / 2, 24, rgb(0xd0d8f0), { align: 1 });
    }
    if (this.bowling && this.phase === 'run') { const q = phases(this.setup.bowler), [a, z] = this.sweet(), k = 0.34, X = (v: number) => Math.max(-1, Math.min(1, v / k)); if (this.tr > q.ffc - k) Hud.meter(fb, X(this.tr - q.ffc), X(a), X(z), this.meterTap === null ? null : X(this.tapAt)); else Hud.meter(fb, -1, X(a), X(z), null); }
  }
}
