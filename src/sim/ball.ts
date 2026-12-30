import { clamp, DEG, datan2, dcos, dexp, dhypot, dsin, lerp, smooth } from '../core/dmath';
import { Rng } from '../core/rng';
import type { Air, BallEvent, BallOutcome, BallState, DeliveryPlan, Difficulty, Format, Ground, PitchState, Player, SimInput } from '../core/types';
import { aiBat, AiShot } from './ai-bat';
import { batSkill, BatResult, hitsStumps, judge, lbwCheck, playShot } from './batting';
import { bowlDelivery, bowlerAt, crossY, isSpin, Path, turnDir } from './bowling';
import { BALL_R, DT, PITCH_LEN, POP, STUMP_H } from './env';
import { clampRope, CY, fielderVmax, fieldPlaces, inRope, keeperDepth, Pred, predict, Preset, reachTime, runnerVmax, runTime, stepTurf, TAU_RUN } from './field';
import type { Ball } from './flight';
import { pickShot, SECTORS, SHOTS } from './shots';

export interface BallSetup {
  seed: number; innings: number; ballNo: number;
  bowler: Player; striker: Player; nonStriker: Player;
  fielders: Player[];           // eleven, including bowler and keeper
  keeper: Player;
  ground: Ground; air: Air; pitch: PitchState; ball: BallState;
  plan: DeliveryPlan; preset: Preset; maxDeep: number;
  humanBat: boolean; humanBowl: boolean; difficulty: Difficulty; autoRun: boolean;
  format: Format; freeHit: boolean; fatigue: number;
  aggression: number;           // 0..1, what the innings asks of a CPU batter
  faced: number; nsFaced: number; tail: number;
  must?: number;                // last ball: this many runs are needed, so there is nothing to lose by running
  sight?: number;               // helps the batter to see the line, 0..1
  assist?: number;              // how much of a timing error reaches the bat; unset = the difficulty's own
  shift?: number;               // the batter has moved across his crease before the ball, metres, + = towards off
}
/** the part of the field a line belongs to: 1 straight, 2 mid-wicket ... 8 cover */
export function sectorFor(az: number): number { const k = Math.round(az / 45); return [5, 4, 3, 2, 1, 8, 7, 6, 5][clamp(k, -4, 4) + 4]; }
/** the stroke's own line, bent towards the one the player asked for, as far as the stroke allows */
function towards(az: number, want: number, most: number): number { let d = want - az; while (d > 180) d -= 360; while (d < -180) d += 360; return az + clamp(d, -most, most); }
export interface Fielder {
  p: Player; pos: string; x: number; y: number; vx: number; vy: number; tx: number; ty: number;
  react: number; state: 'ready' | 'run' | 'dive' | 'gather' | 'throw' | 'catch' | 'still' | 'cheer'; since: number; face: number; run: number; // run = metres covered, drives the legs
}
export interface Runner { p: Player; y: number; x: number; v: number; dir: 0 | 1 | -1; home: 0 | 1; to: 0 | 1; done: number; dist: number; state: 'in' | 'run' | 'turn'; turnT: number }
export type Phase = 'flight' | 'live' | 'held' | 'throw' | 'dead';

const YS = POP, YN = PITCH_LEN - POP;                 // the two popping creases
const endY = (e: 0 | 1) => (e === 0 ? YS : YN);       // end 0 = striker's
const ASSIST = [0.27, 0.36, 0.5];                     // fraction of a human's timing error that reaches the bat
const AIBAT_ERR = [1.62, 1.08, 0.86];                  // CPU batters: error multiplier by difficulty

export class BallSim {
  tick = 0; phase: Phase = 'flight'; events: BallEvent[] = [];
  readonly path: Path; ball: Ball; readonly hand: 1 | -1;
  bat: BatResult | null = null; offered = false; shotAt = -1; padded = false; tipped = false;
  fielders: Fielder[] = []; runners: [Runner, Runner];
  chaser = -1; second = -1; pred: Pred | null = null; predT = 0; meetT = 0; meet = { x: 0, y: 0, z: 0, dive: false, air: false };
  holder = -1; holdT = 0; throwEnd: 0 | 1 = 1; aimEnd: 0 | 1 | -1 = -1; ns = 0; touched = false; bounced = false;
  stumpsDown: [number, number] = [-1, -1]; runs = 0; called = false; wantMore = false; bouncesLive = 0;
  outcome: BallOutcome; done = false; deadAt = -1; ai: AiShot | null = null; liveT = -1; safety = 0;
  readonly rng: Rng; private aiRng: Rng; private fRng: Rng; inputs: SimInput[] = []; private qi = 0;
  readonly stockDir: number; readonly spin: boolean; readonly read: boolean; settled: number; readonly kd: number; readonly tPlay: number;
  private boundaryRuns: 0 | 4 | 6 = 0; private wkt: BallOutcome['wicket'] = null; private wide = false; private nb: boolean; private hitPad = false; private stopped = false;
  private decided = -1; private anim = 0; private misjudge = 0; private keeperT = 0; private kx: number | null = null; private lob = false; private waited = 0;

  constructor(readonly s: BallSetup) {
    this.hand = s.striker.bat;
    this.rng = new Rng(s.seed, s.innings, s.ballNo, 1);
    this.aiRng = new Rng(s.seed, s.innings, s.ballNo, 2);
    this.fRng = new Rng(s.seed, s.innings, s.ballNo, 3);
    this.spin = isSpin(s.bowler.bowl);
    this.path = bowlDelivery({ bowler: s.bowler, plan: s.plan, air: s.air, pitch: s.pitch, ball: s.ball, fatigue: s.fatigue, rng: this.rng });
    this.stockDir = this.spin ? turnDir(s.bowler.bowl!) : 0;
    this.ball = { ...this.path.release };
    this.nb = this.path.noball;
    const sk = batSkill(s.striker, this.spin);
    const variety = s.plan.variation !== 'stock' && s.plan.variation !== 'offbreak' && s.plan.variation !== 'legbreak';
    this.read = !variety || this.rng.chance(0.55 + 0.4 * sk + 0.08 * smooth(0, 60, s.faced));
    // Playing himself in: the first 25-30 balls are the hardest.
    this.settled = lerp(1.32, 0.96, smooth(0, 38, s.faced)) * (s.humanBat ? [0.62, 0.8, 0.95][s.difficulty] : AIBAT_ERR[s.humanBowl ? s.difficulty : 1]);
    this.kd = keeperDepth(s.bowler, s.pitch.e);
    this.setField();
    const mk = (p: Player, home: 0 | 1): Runner => ({ p, y: endY(home), x: home === 0 ? 0 : -Math.sign(this.path.release.x) * 1.35, v: 0, dir: 0, home, to: home, done: 0, dist: 0, state: 'in', turnT: 0 });
    this.runners = [mk(s.striker, 0), mk(s.nonStriker, 1)];
    this.runners[0].y = 1.0;
    const c = crossY(this.path, 1.95); this.tPlay = c ? c.t : 1;
    if (!s.humanBat) this.ai = aiBat(this, this.aiRng);
    this.outcome = {
      runsBat: 0, extras: [], boundary: 0, wicket: null, legal: true, crossed: false, kmh: this.path.kmh, shot: null, timing: null, contact: 'none',
      length: this.path.bounces[0]?.y ?? -1, line: (this.path.bounces[0]?.x ?? 0) * this.hand, region: null, carry: 0, thirdUmpire: false, dropped: null,
      turn: this.path.bounces[0]?.turn ?? 0, swing: this.path.swing, zStumps: 9, xStumps: 9, lbw: null, exit: 0,
    };
    const c0 = crossY(this.path, 0); if (c0) { this.outcome.zStumps = c0.z; this.outcome.xStumps = c0.x * this.hand; }
    this.ev('release', { v: this.path.kmh });
  }

  get t() { return this.tick * DT; }
  private ev(type: BallEvent['type'], o: Partial<BallEvent> = {}) { this.events.push({ t: this.t, type, x: this.ball.x, y: this.ball.y, z: this.ball.z, ...o }); }

  private setField() {
    const s = this.s, places = fieldPlaces(s.preset, s.bowler, this.kd, s.maxDeep, s.format === 'od');
    const rest = s.fielders.filter(p => p !== s.bowler && p !== s.keeper);
    const close = [...rest].sort((a, b) => b.r.catch - a.r.catch);
    const used = new Set<Player>();
    const take = (list: Player[]) => { const p = list.find(q => !used.has(q))!; used.add(p); return p; };
    const quick = [...rest].sort((a, b) => b.r.speed + b.r.field - a.r.speed - a.r.field);
    const who = new Map<string, Player>([['keeper', s.keeper], ['bowler', s.bowler]]);
    for (const [n] of places) if (/slip|gully|shortLeg|sillyPt/.test(n)) who.set(n, take(close));
    for (const [n] of places) if (!who.has(n)) who.set(n, take(quick));
    for (const [n, px, py] of places) {
      let x = px * this.hand, y = py;
      if (n === 'bowler') { x = this.path.release.x + s.bowler.arm * 0.35; y = this.path.release.y; }
      else [x, y] = clampRope(s.ground, x, y, 2.5);
      const near = /slip|gully|keeper|short|silly/.test(n);
      this.fielders.push({ p: who.get(n)!, pos: n, x, y, vx: 0, vy: 0, tx: x, ty: y, react: (near ? 0.2 : n === 'bowler' ? 0.62 : 0.4) - 0.0007 * who.get(n)!.r.field, state: 'ready', since: 0, face: datan2(-x, 1 - y), run: 0 });
    }
  }

  input(i: SimInput) { this.inputs.push(i); }

  // ------------------------------------------------------------------------------------------------
  step() {
    if (this.done) return;
    while (this.qi < this.inputs.length && this.inputs[this.qi].tick <= this.tick) this.handle(this.inputs[this.qi++]);
    if (this.phase === 'flight') this.stepFlight();
    else this.stepLive();
    if (this.hwAt > 0 && this.t >= this.hwAt) this.hitWicket();
    if (this.liveT >= 0) this.stepRunners();
    if (this.tick % 4 === 0) this.stepFielders(4 * DT);
    this.tick++;
    if (this.phase === 'dead' && this.t > this.deadAt) this.finish();
    if (this.tick > 240 * 28 && !this.done) this.finish();
  }
  runToEnd() { while (!this.done) this.step(); return this.outcome; }

  private handle(i: SimInput) {
    if (i.kind === 'shot' && this.shotAt < 0 && this.phase === 'flight' && this.s.humanBat) this.humanShot(i);
    else if (i.kind === 'run') { if (this.liveT >= 0 && this.phase !== 'dead') this.callRun(); }
    else if (i.kind === 'back') this.callBack();
    else if (i.kind === 'throwS') this.aimEnd = 0;
    else if (i.kind === 'throwN') this.aimEnd = 1;
  }

  /** Which shot does a direction + button mean for this ball? */
  chooseShot(sector: number, btn: 'ground' | 'loft' | 'defend') {
    const j = judge(this.path, 1.95, this.hand, this.stockDir, this.s.pitch, this.spin, this.read);
    const short = this.isShort();
    const jj = short ? judge(this.path, 1.05, this.hand, this.stockDir, this.s.pitch, this.spin, this.read) : j;
    return pickShot(sector, btn, short, this.spin, jj ? jj.x - (this.s.shift ?? 0) : 0, jj ? jj.z : 0.5);
  }
  isShort() { const y = this.path.bounces[0]?.y ?? -1; return this.spin ? y > 5.4 : y > 7.3; }

  private humanShot(i: SimInput) {
    this.shotAt = i.ref ?? this.tick; this.offered = true;
    let shot = this.chooseShot(i.aim === undefined ? i.sector ?? 0 : sectorFor(i.aim), i.btn ?? 'ground');
    const rings = i.aim !== undefined; if (rings && shot.foot === 'd') shot = shot.az > 20 ? SHOTS.loftC : SHOTS.loftS; // he stays at home, so that the one moment shown on the pitch is right for every stroke
    const c = crossY(this.path, shot.yc);
    if (!c) return;
    const raw = (rings ? this.tPlay - 0.12 : c.t - shot.tsw) - (i.ref ?? i.tick) * DT; // + = bat gets there early
    const a = this.s.assist ?? ASSIST[this.s.difficulty];
    const free = 0.004;                                // finer than a finger can feel
    let d = Math.sign(raw) * Math.max(0, Math.abs(raw) - free) * a;
    d += this.aiRng.gauss(0, 0.0022);
    const p = i.pow ?? 1; // a gentle push for a single, or everything
    this.swing(shot, d, i.pow === undefined || shot.soft || shot.V < 9 ? 1 : shot.el > 10 ? lerp(0.9, 1.03, p) : lerp(0.5, 1.03, p), i.aim);
  }
  private hwAt = 0;
  private hitWicket() {
    this.hwAt = 0; if (this.nb || this.wide || this.s.freeHit || this.phase === 'dead') return;
    this.wkt = { how: 'hitwicket', outStriker: true, fielder: null, bowlerCredit: true }; this.stumpsDown[0] = this.tick; this.ev('hitstumps', { tag: 'hit wicket' }); if (this.liveT < 0) this.goLive(); this.kill(1.7); this.standStill();
  }
  private swing(shot: ReturnType<typeof pickShot>, delta: number, scale = 1, aim?: number) {
    const s = this.s, sh = { ...shot, V: shot.V * scale, az: shot.soft ? shot.az : aim !== undefined ? towards(shot.az, aim, 24) : this.place(shot.az, shot.el > 10, scale < 1) };
    this.bat = playShot({ path: this.path, striker: s.striker, shot: sh, delta, pitch: s.pitch, spin: this.spin, read: this.read, spinDir: this.stockDir, settled: this.settled, rng: this.aiRng, pressure: 0, shift: s.shift ?? 0, sight: s.sight });
    this.offered = true;
    if (this.bat) { this.bat.shot = shot; this.outcome.shot = shot.name; this.outcome.timing = this.bat.grade; }
    this.ev('shot', { tag: shot.name });
    // hit wicket: deep in the crease, a full-blooded back-foot swing, and the follow-through brushes the bails. Very rare, as in life.
    if (shot.foot === 'b' && shot.V > 17 && !this.spin && this.fRng.chance(0.0006)) this.hwAt = this.tPlay + 0.14;
  }

  /** Batters look for gaps: steer the intended line up to 17 degrees either way, away from fielders. */
  private place(az: number, loft: boolean, push: boolean): number {
    const sk = batSkill(this.s.striker, this.spin), f = this.fielders.filter((q, i) => i > 0).map(q => ({ a: datan2(q.x * this.hand, q.y - 1.5) / DEG, r: dhypot(q.x, q.y - 1.5) }));
    let best = az, bv = -1;
    for (let o = -17; o <= 17; o += 3.4) {
      let m = 60;
      for (const q of f) {
        let d = Math.abs(az + o - q.a); if (d > 180) d = 360 - d;
        const need = loft ? (q.r > 45 ? d * 1.0 : q.r < 20 ? 60 : d + 18) : q.r < 12 ? d * 2 : q.r > 45 ? d + (push ? 26 : 8) : d;
        if (need < m) m = need;
      }
      m -= Math.abs(o) * 0.25;
      if (m > bv) { bv = m; best = az + o; }
    }
    return lerp(az, best, clamp(0.4 + 0.55 * sk + this.aiRng.gauss(0, 0.15), 0, 1));
  }

  private stepFlight() {
    const P = this.path, i = this.tick;
    if (this.ai && this.shotAt < 0 && this.ai.shot) {
      const c = crossY(P, this.ai.shot.yc);
      const at = c ? c.t - this.ai.shot.tsw - this.ai.delta : 0;
      if (this.t >= at - DT) { this.shotAt = this.tick; this.swing(this.ai.shot, this.ai.delta, this.ai.scale); }
    }
    const k = Math.min(i, P.n - 1);
    this.ball.x = P.x[k]; this.ball.y = P.y[k]; this.ball.z = P.z[k]; this.ball.vx = P.vx[k]; this.ball.vy = P.vy[k]; this.ball.vz = P.vz[k];
    if (this.t > 0.12 && k < P.n - 1) { // the keeper moves across with the line of the ball
      const K = this.fielders[0]; if (this.kx === null) { const c = crossY(P, -this.kd + 0.2); this.kx = c ? clamp(c.x, -2.2, 2.2) : K.x; }
      const v = clamp((this.kx - K.x) * 5, -2.4, 2.4) * (this.spin ? 0.6 : 1); K.x += v * DT; K.vx = v;
    }
    if (this.ns < P.bounces.length && P.bounces[this.ns].i <= i) { const b = P.bounces[this.ns++]; this.ev('bounce', { x: b.x, y: b.y, z: 0 }); }
    // contact plane
    if (this.bat && !this.tipped && this.t >= this.bat.t) {
      this.tipped = true;
      const b = this.bat;
      if (b.ball) { this.contact(b); return; }
      this.ev('miss', { tag: b.shot.name });
    }
    if (!this.padded && this.ball.y < this.padPlane()) { this.padded = true; if (this.checkPad()) return; }
    if (this.ball.y <= 0.02) this.passStumps();
    else if (k === P.n - 1) this.passStumps();
  }
  private padPlane() { return this.bat ? this.bat.padY : 1.4; }
  private leavePad() { // no shot: does he let it go past, or is he in line?
    const j = judge(this.path, 1.95, this.hand, this.stockDir, this.s.pitch, this.spin, this.read);
    const m = this.s.shift ?? 0; return j ? clamp(j.x - 0.3, -0.3 + m, 0.05 + m) : m;
  }
  /** Ball against the pads or body. Returns true if it hit. */
  private checkPad(): boolean {
    const b = this.ball, x = b.x * this.hand, z = b.z;
    const px = this.bat ? this.bat.padX : this.leavePad();
    const r = z < 0.55 ? 0.112 : z < 0.85 ? 0.095 : 0;
    const foot = this.bat?.shot.foot;
    const body = foot === 'k' ? 0 : 0.17;
    const bx = this.bat ? (this.bat.shot.face === 'h' && foot === 'b' ? this.bat.padX - 0.02 : this.bat.padX - 0.12) : -0.22 + (this.s.shift ?? 0);
    const top = this.s.striker.look.height - 0.05;
    let hit = r > 0 && Math.abs(x - px) < r + BALL_R;
    let bodyHit = false;
    if (!hit && z >= 0.85 && z < top && body > 0 && Math.abs(x - bx) < (z > 1.5 ? 0.1 : body) + BALL_R) {
      if (!this.bat && z > 1.0 && this.rng.chance(0.75)) hit = false; // ducks or sways
      else bodyHit = hit = true;
    }
    if (!hit) return false;
    this.hitPad = true;
    this.ev(bodyHit ? 'body' : 'pad');
    if (this.outcome.contact === 'none') this.outcome.contact = 'pad';
    if (!bodyHit) {
      const L = lbwCheck(this.path, this.hand, x, b.y, this.offered, this.rng.gauss(0, 0.012));
      this.outcome.lbw = { pitch: L.pitch, impact: L.impact, hitting: L.hitting, out: L.out };
      const close = L.out || (L.hitting !== 'MISSING' && L.pitch !== 'OUTSIDE LEG') || (Math.abs(L.x0) < 0.25 && L.z0 < 0.95 && L.pitch !== 'OUTSIDE LEG');
      if (close) this.ev('appeal', { tag: 'lbw' });
      if (L.out && !this.nb) {
        this.wkt = { how: 'lbw', outStriker: true, fielder: null, bowlerCredit: true };
        this.pop(0.12); this.goLive(); this.kill(1.6); this.standStill(); return true;
      }
    }
    this.pop(bodyHit ? 0.2 : 0.17);
    this.goLive();
    return true;
  }
  /** Ball deadened by pad or body. */
  private pop(k: number) {
    const b = this.ball, r = this.fRng, v = dhypot(b.vx, b.vy);
    b.vx = r.gauss(0, 0.09) * v - this.hand * r.range(0, 0.12) * v; b.vy = b.vy * -k * r.range(-0.7, 1); b.vz = r.range(0.1, 1.6);
    b.wx = b.wy = b.wz = b.cs = 0;
  }

  private contact(r: BatResult) {
    this.ball = { ...r.ball! };
    this.outcome.contact = r.kind; this.outcome.exit = r.speed * 3.6;
    const edge = r.kind === 'edge' || r.kind === 'inside-edge' || r.kind === 'top-edge' || r.kind === 'glove';
    this.ev(edge ? 'edge' : 'contact', { v: r.speed, tag: r.kind });
    // region by true direction
    const az = r.az, a = Math.abs(az);
    this.outcome.region = a < 20 ? 'STRAIGHT' : a > 158 ? 'FINE' : SECTORS[az > 0 ? (a < 66 ? 8 : a < 112 ? 7 : 6) : a < 66 ? 2 : a < 110 ? 3 : 4];
    // squeezed off the inside edge into the pad?
    if (this.ball.vy < -2) {
      const b = this.ball, dt = (r.padY - b.y) / b.vy, xp = (b.x + b.vx * dt) * this.hand, zp = b.z + b.vz * dt - 4.9 * dt * dt;
      if (dt > 0 && zp > 0 && zp < 0.6 && Math.abs(xp - r.padX) < 0.13) { this.ev('pad'); this.hitPad = true; this.pop(0.15); this.padded = true; this.goLive(); return; }
      // played on?
      const ds = -b.y / b.vy, xs = b.x + b.vx * ds; let zs = b.z + b.vz * ds - 4.9 * ds * ds;
      if (zs < BALL_R) zs = clamp(-zs * 0.5, BALL_R, 0.5);
      if (ds > 0 && ds < 0.6 && hitsStumps(xs, zs)) {
        b.x = xs; b.y = 0.05; b.z = zs;
        this.bowledNow('played on'); return;
      }
    }
    this.goLive();
  }
  private bowledNow(tag: string) {
    this.stumpsDown[0] = this.tick;
    this.ev('hitstumps', { tag });
    const b = this.ball; b.vx = b.vx * 0.3 + this.fRng.gauss(0, 1.2); b.vy *= 0.35; b.vz = this.fRng.range(0.5, 2.5); b.cs = 0;
    if (!this.nb && !this.s.freeHit) { this.ev('bowled', { tag }); this.wkt = { how: 'bowled', outStriker: true, fielder: null, bowlerCredit: true }; this.goLive(); this.kill(1.7); this.standStill(); } else this.goLive();
  }
  private passStumps() {
    const b = this.ball;
    if (hitsStumps(b.x, b.z)) { this.bowledNow('clean'); return; }
    if (!this.offered) this.ev('leave');
    this.judgeWide();
    this.goLive();
    // stumped: down the pitch or dragged forward, beaten, keeper standing up
    if (this.spin && this.offered && this.bat && !this.bat.ball) {
      const f = this.bat.shot.foot, k = this.fielders[0].p.r;
      const outOf = f === 'd' ? 0.93 : f === 'f' && !this.bat.shot.soft ? 0.12 : this.bat.shot.soft && f === 'f' ? 0.035 : 0.02;
      if (this.rng.chance(outOf) && Math.abs(b.x) < 1.0 && b.z < 1.6) {
        const clean = this.fRng.chance(0.55 + 0.4 * (k.catch / 100));
        const quick = this.fRng.range(0.22, 0.42) - 0.08 * (k.catch / 100);
        const back = f === 'd' ? this.fRng.range(0.45, 0.8) : this.fRng.range(0.18, 0.5); // time to get back
        if (clean && quick < back) this.keeperT = this.t + 0.06 + quick;
      }
    }
  }
  private judgeWide() {
    if (this.bat?.ball || this.hitPad) return;
    const c = crossY(this.path, 1.2); if (!c) return;
    const x = c.x * this.hand, od = this.s.format === 'od';
    if (c.z > this.s.striker.look.height + 0.12 && this.path.bounces.length && this.path.bounces[0].t < c.t) this.wide = true; // over the head
    else if (x > (od ? 0.95 : 1.25)) this.wide = true;
    else if (x < (od ? -0.42 : -0.95) && !(this.bat && this.bat.shot.x[1] < 0.2 && od && x > -0.5)) this.wide = true;
    if (!this.path.bounces.length || this.path.bounces[0].t > c.t) if (c.z > 1.1) { this.nb = true; this.wide = false; } // waist-high full toss
    if (this.nb) this.wide = false;
  }

  // --- the ball is live ----------------------------------------------------------------------------------
  private goLive() {
    this.phase = 'live'; this.liveT = this.t; this.bounced = this.ball.z <= BALL_R + 0.005;
    if (!this.bat?.ball && !this.hitPad) this.bounced = true; // nothing to catch
    if (this.hitPad && !(this.bat?.ball)) this.bounced = true;
    this.decided = -1;
    this.misjudge = this.fRng.gauss(0, 0.27);
    // everyone walks in with the bowler; the bowler is still running through
    this.fielders.forEach((F, f) => { const d = dhypot(F.x, F.y - 1) || 1, v = f === 1 ? (this.spin ? 1.4 : 3.2) : /slip|gully|keeper|short|silly/.test(F.pos) ? 0 : 1.3; F.vx = (-F.x / d) * v; F.vy = (-(F.y - 1) / d) * v; if (f === 1) { const a = bowlerAt(this.s.bowler, this.path.release.x, this.t), b = bowlerAt(this.s.bowler, this.path.release.x, this.t + 0.05); F.x = a.x; F.y = a.y; F.vx = (b.x - a.x) / 0.05; F.vy = (b.y - a.y) / 0.05; } });
    this.plan();
  }
  private kill(delay = 0.8) { if (this.phase !== 'dead') { this.phase = 'dead'; this.deadAt = this.t + delay; this.ev('dead'); } }

  /** Every fielder works out the earliest point where he can meet the ball. */
  private plan() {
    this.pred = predict(this.ball, this.s.air, this.s.ground, this.s.pitch.e, !this.bat?.ball && !this.hitPad && this.t < this.liveT + 0.1 ? 2.5 : 9); this.predT = this.t;
    const Q = this.pred, elapsed = this.t - this.liveT;
    let bestC = -1, bestCk = 0, bestCm = -1, bestCd = false;
    let g1 = -1, g1t = 1e9, g1k = 0, g1d = false, g2 = -1, g2t = 1e9;
    for (let f = 0; f < this.fielders.length; f++) {
      const F = this.fielders[f];
      // a man on the ground has to get up first; then the ball he let slip is usually still his
      const down = this.down(F), react = down || Math.max(0, F.react - (elapsed > 0.3 ? F.react : 0));
      if (!this.bounced) { // a catch?
        let cm = -1, ck = 0, cd = false;
        for (let k = 1; k < Q.air && k < Q.n; k += k < 12 ? 1 : 2) {
          if (Q.z[k] > 2.45 || Q.z[k] < 0.06) continue;
          const d = dhypot(Q.x[k] - F.x, Q.y[k] - F.y);
          if (d > 60) continue;
          const need = this.reach(f, d, react), slack = k * Q.dt - need.t;
          if (slack >= 0) { const m = Math.min(slack, 0.9) - (need.dive ? 0.5 : 0) - Math.abs(Q.z[k] - 1.3) * 0.08 + 1; if (m > cm) { cm = m; ck = k; cd = need.dive; } }
        }
        if (cm > bestCm && (bestC < 0 || cm > bestCm + 0.05)) { bestC = f; bestCm = cm; bestCk = ck; bestCd = cd; }
      }
      for (let k = 1; k < Q.n; k += k < 12 ? 1 : 2) {
        if (Q.z[k] > 1.9) continue;
        if (!inRope(this.s.ground, Q.x[k], Q.y[k], 0.4)) break;
        const d = dhypot(Q.x[k] - F.x, Q.y[k] - F.y);
        const need = this.reach(f, d, react);
        if (k * Q.dt >= need.t) {
          const tt = k * Q.dt + (need.dive ? 0.3 : 0);
          if (tt < g1t) { g2 = g1; g2t = g1t; g1 = f; g1t = tt; g1k = k; g1d = need.dive; } else if (tt < g2t) { g2 = f; g2t = tt; }
          break;
        }
      }
    }
    if (bestC >= 0) { this.chaser = bestC; this.second = g1 === bestC ? g2 : g1; this.setMeet(bestCk, bestCd, true); }
    else if (g1 >= 0) { this.chaser = g1; this.second = g2; this.setMeet(g1k, g1d, false); }
    else if (inRope(this.s.ground, Q.x[Q.n - 1], Q.y[Q.n - 1], 0.4)) { // it stops in the field before anybody is there: the first man to the place picks it up
      let bt = 1e9; const e = Q.n - 1; this.second = -1;
      this.fielders.forEach((F, f) => { const down = this.down(F), t = this.reach(f, dhypot(Q.x[e] - F.x, Q.y[e] - F.y), down || (elapsed > 0.3 ? 0 : F.react)).t; if (t < bt) { bt = t; this.chaser = f; } });
      this.setMeet(e, false, false); this.meetT = Math.max(this.meetT, this.predT + bt, this.t + 0.1);
    } else { // nobody cuts it off before the rope: nearest man chases in hope
      let bd = 1e9; const e = Q.n - 1;
      this.fielders.forEach((F, f) => { if (f < 2) return; const d = dhypot(Q.x[e] - F.x, Q.y[e] - F.y); if (d < bd) { bd = d; this.chaser = f; } });
      this.second = -1; this.setMeet(e, false, false); this.meetT = 1e9;
    }
    this.assign();
  }
  private reach(f: number, d: number, react: number) {
    const F = this.fielders[f], n = reachTime(F.p, d, react, dhypot(F.vx, F.vy));
    if (f === 1 && this.t - this.liveT < 0.8) return { t: n.t + (d < 0.6 ? 0.12 : 0.3), dive: n.dive }; // still in his follow-through
    if (f !== 0 || this.t - this.liveT > 0.6 || F.state === 'dive') return n;
    if (!this.bat?.ball && !this.hitPad) { // the keeper has watched it all the way from the hand
      if (d < 1.0) return { t: 0.02, dive: false };
      if (d < 1.5) return { t: 0.05, dive: false };
      return { t: Math.max(0.05, n.t - 0.4), dive: d > 1.9 };
    }
    return d < 0.32 ? { t: 0.03 + 0.1 * d, dive: false } : n; // gloves already behind the line for a thin edge
  }
  /** seconds until a man who has thrown himself down is on his feet again */
  private down(F: Fielder) { return F.state === 'dive' ? Math.max(0, 0.9 - (this.t - F.since)) + 0.15 : 0; }
  private setMeet(k: number, dive: boolean, air: boolean) {
    const Q = this.pred!; this.meet = { x: Q.x[k], y: Q.y[k], z: Q.z[k], dive, air }; this.meetT = this.predT + k * Q.dt;
  }
  private assign() {
    this.fielders.forEach((F, f) => {
      if (F.state === 'dive' && f !== this.chaser) return;
      if (f === this.chaser) { [F.tx, F.ty] = clampRope(this.s.ground, this.meet.x, this.meet.y, 0.3); return; }
      if (f === this.second && f > 1) { // back up behind the ball's line
        const m = this.meet, d = dhypot(m.x, m.y - 1) || 1; [F.tx, F.ty] = clampRope(this.s.ground, m.x + (m.x / d) * 8, m.y + ((m.y - 1) / d) * 8, 0.5); return;
      }
      if (f === 0) { F.tx = this.meet.x * 0.012; F.ty = this.meet.y > 0 ? -0.55 : -0.45; return; }
      if (f === 1) { F.tx = this.meet.x * 0.015; F.ty = this.meet.y > 20 ? 19.7 : 20.75; return; }
      F.tx = F.x + clamp((this.meet.x - F.x) * 0.12, -4, 4); F.ty = F.y + clamp((this.meet.y - F.y) * 0.12, -4, 4);
    });
    if (this.chaser === 1) { const o = this.nearest(0, 20.8, [0, 1, this.chaser]); if (o >= 0) { this.fielders[o].tx = 0.2; this.fielders[o].ty = 20.8; } }
    if (this.chaser === 0) { const o = this.nearest(0, -0.6, [0, 1]); if (o >= 0) { this.fielders[o].tx = 0.2; this.fielders[o].ty = -0.6; } }
  }
  private nearest(x: number, y: number, not: number[]) {
    let b = -1, bd = 1e9; this.fielders.forEach((F, f) => { if (not.includes(f)) return; const d = dhypot(F.x - x, F.y - y); if (d < bd) { bd = d; b = f; } }); return b;
  }

  private stepFielders(dt: number) {
    if (this.liveT < 0) return;
    const el = this.t - this.liveT;
    for (let f = 0; f < this.fielders.length; f++) {
      const F = this.fielders[f];
      if ((F.state === 'dive' && this.t - F.since > 0.9 || F.state === 'throw' && this.t - F.since > 0.5 || F.state === 'gather' && f !== this.holder) && this.phase !== 'dead') F.state = 'still';
      if (F.state === 'dive' || F.state === 'gather' || F.state === 'throw' || F.state === 'cheer' || F.state === 'catch') continue;
      if (el < F.react) { F.x += F.vx * dt; F.y += F.vy * dt; continue; }
      let gx = F.tx, gy = F.ty; if (f === 0 && F.y < 0.3 && F.ty > 0.3 && Math.abs(F.x) < 0.8) { gx = this.ball.x >= 0 ? 0.95 : -0.95; gy = F.y + 0.5; } // the keeper goes round the stumps, not through them
      const dx = gx - F.x, dy = gy - F.y, d = dhypot(dx, dy);
      const vmax = fielderVmax(F.p) * (f === this.chaser || f < 2 ? 1 : f === this.second ? 0.9 : 0.35);
      const want = d < 0.25 ? 0 : Math.min(vmax, d * 3.2);
      const wx = d > 0.01 ? (dx / d) * want : 0, wy = d > 0.01 ? (dy / d) * want : 0;
      const k = 1 - dexp(-dt / (want < 0.1 ? 0.2 : TAU_RUN * 0.92));
      F.vx += (wx - F.vx) * k; F.vy += (wy - F.vy) * k;
      F.x += F.vx * dt; F.y += F.vy * dt;
      const sp = dhypot(F.vx, F.vy); F.run += sp * dt;
      F.state = sp > 0.6 ? 'run' : 'still';
      F.face = sp > 1 ? datan2(F.vx, F.vy) : datan2(this.ball.x - F.x, this.ball.y - F.y);
    }
  }

  /** Out bowled or lbw: nobody chases the ball, they appeal. */
  private standStill() { this.fielders.forEach((F, f) => { if (f !== 1) { F.tx = F.x; F.ty = F.y; } }); }

  private stepLive() {
    if (this.keeperT > 0 && this.t >= this.keeperT) {
      this.keeperT = 0;
      if (!this.nb && this.phase !== 'dead') {
        this.holder = 0; this.ball.x = 0; this.ball.y = -0.1; this.ball.z = 0.7;
        this.wkt = { how: 'stumped', outStriker: true, fielder: this.fielders[0].p.id, bowlerCredit: true };
        this.stumpsDown[0] = this.tick; this.ev('stumps', { who: 0, tag: 'stumped' }); this.outcome.thirdUmpire = this.fRng.chance(0.5); this.kill(1.6); return;
      }
    }
    if (this.phase === 'held') { this.stepHeld(); return; }
    if (this.phase === 'dead') {
      if (this.holder < 0 && inRope(this.s.ground, this.ball.x, this.ball.y, -4)) stepTurf(this.ball, this.s.air, this.s.ground, DT, this.s.pitch.e);
      return;
    }
    const b = this.ball, py = b.y, px = b.x;
    if (stepTurf(b, this.s.air, this.s.ground, DT, this.s.pitch.e)) {
      if (!this.bounced && !this.outcome.carry) this.outcome.carry = dhypot(b.x, b.y - 1.5);
      this.bounced = true; if (Math.abs(b.vz) > 0.8) this.ev('bounce', { z: 0 });
    }
    // over the rope
    if (!inRope(this.s.ground, b.x, b.y)) {
      const six = !this.bounced && !this.touched && !!this.bat?.ball && this.phase === 'live' && !this.hitPad;
      this.boundaryRuns = six ? 6 : 4;
      if (six) this.outcome.carry = this.projectCarry();
      this.ev(six ? 'six' : 'four'); this.kill(1.4); return;
    }
    if (this.phase === 'throw') { this.stepThrow(px, py); return; }
    if (this.t >= this.meetT) this.attempt();
    this.decide();
  }
  private projectCarry() { const b = { ...this.ball }; for (let i = 0; i < 2000 && b.z > BALL_R; i++) { stepTurf(b, this.s.air, { ...this.s.ground, rx: 999, ry: 999 }, DT, 0.4); if (b.vz >= 0 && b.z < 0.05) break; } return dhypot(b.x, b.y - 1.5); }

  /** The chaser arrives: catch it, stop it, or not. */
  private attempt() {
    const F = this.fielders[this.chaser], b = this.ball, r = this.fRng;
    const d = dhypot(b.x - F.x, b.y - F.y), v = dhypot(b.vx, b.vy, b.vz), el = this.t - this.liveT;
    const m = this.meet;
    if (d > 2.6) { if (el > 14) { this.kill(); return; } this.plan(); if (this.meetT <= this.t) this.meetT = this.t + 0.12; return; }
    const user = this.s.humanBowl ? [0.35, 0.1, 0][this.s.difficulty] : 0;
    if (!this.bounced && this.bat?.ball) {
      const c = F.p.r.catch / 100;
      let p = lerp(0.86, 0.985, c);
      const wk = this.chaser === 0;
      if (m.dive) p -= wk ? 0.16 : 0.3;
      p -= 0.26 * (1 - smooth(0.24, 0.62, el)) * (wk ? 0.55 : 1);
      p -= 0.14 * smooth(24, 40, v);
      if (b.z < 0.2) p -= 0.1;
      if (b.z > 2.1) p -= 0.08;
      if (el > 3.2) p -= 0.05;
      p = p + (1 - p) * user;
      F.x = lerp(F.x, b.x, 0.5); F.y = lerp(F.y, b.y, 0.5);
      if (r.chance(p)) {
        this.holder = this.chaser; F.state = m.dive ? 'dive' : 'catch'; F.since = this.t; F.vx = F.vy = 0;
        if (this.nb || this.s.freeHit) { this.ev('stop', { who: this.chaser }); this.touched = true; this.phase = 'held'; this.holdT = this.t + 0.5; return; }
        this.outcome.carry = dhypot(b.x, b.y - 1.5);
        this.wkt = { how: 'caught', outStriker: true, fielder: F.p.id, bowlerCredit: true };
        this.ev('catch', { who: this.chaser, tag: m.dive ? 'dive' : '' }); this.runs = 0; this.kill(1.7); return;
      }
      this.outcome.dropped = F.p.id;
      this.ev('drop', { who: this.chaser }); this.touched = true; this.bounced = true;
      F.state = 'dive'; F.since = this.t; b.vx = b.vx * 0.18 + r.gauss(0, 1.4); b.vy = b.vy * 0.18 + r.gauss(0, 1.4); b.vz = r.range(0, 1.5);
      this.plan(); return;
    }
    const g = F.p.r.field / 100, wk = this.chaser === 0;
    let p = lerp(0.955, 0.995, g);
    if (m.dive) p -= wk ? 0.2 : 0.24;
    p -= 0.16 * smooth(17, 36, v) * (el < 1.3 ? 1 : 0.4);
    if (wk && !m.dive) p = 0.985 - (this.spin ? 0.03 : 0.008) - 0.1 * smooth(0.4, 1.4, Math.abs(b.x));
    p = p + (1 - p) * user;
    F.x = lerp(F.x, b.x, 0.6); F.y = lerp(F.y, b.y, 0.6);
    if (r.chance(p)) {
      const wide = this.stretch();
      this.holder = this.chaser; F.state = m.dive ? 'dive' : 'gather'; F.since = this.t; F.vx *= 0.2; F.vy *= 0.2;
      this.touched = true; this.phase = 'held';
      const chase = v > 1 && (F.vx * b.vx + F.vy * b.vy) > 0 ? 0.25 : 0; // had to turn round
      this.holdT = this.t + (m.dive ? 0.95 : lerp(0.62, 0.4, g)) + chase + wide + r.range(0, 0.15);
      this.ev(this.chaser === 0 && !this.bat?.ball && !this.hitPad ? 'keeper' : 'stop', { who: this.chaser, tag: m.dive ? 'dive' : '' });
    } else {
      this.ev('misfield', { who: this.chaser }); F.state = 'dive'; F.since = this.t; this.touched = true;
      const k = r.range(0.2, 0.75), a = r.gauss(0, 0.35), c = dcos(a), s = dsin(a), vx = b.vx * k, vy = b.vy * k;
      b.vx = vx * c - vy * s; b.vy = vx * s + vy * c; b.wx = b.wy = b.wz = 0; this.plan();
      if (this.meetT <= this.t + 0.1) this.meetT = this.t + 0.5;
    }
  }

  private stepHeld() {
    const F = this.fielders[this.holder];
    this.ball.x = F.x; this.ball.y = F.y; this.ball.z = F.state === 'dive' ? 0.3 : 1.0; this.ball.vx = this.ball.vy = this.ball.vz = 0;
    if (F.state === 'dive' && this.t - F.since > 0.7) { F.state = 'gather'; F.since = this.t; }
    this.decide();
    if (this.t < this.holdT) return;
    const moving = this.runners.some(r => r.state !== 'in');
    // keeper or bowler already at a wicket
    for (const e of [0, 1] as const) {
      if (dhypot(F.x, F.y - (e === 0 ? 0 : PITCH_LEN)) < 1.7) {
        const risk = this.nearestTo(e);
        if (moving && !this.grounded(risk, e) && this.stumpsDown[e] < 0) { this.breakWicket(e, this.holder); return; }
        if (!moving) { this.kill(0.7); return; }
      }
    }
    if (moving && this.lob && this.chance(F, this.pickEnd(F)) < -0.3 && this.aimEnd < 0) { if (this.t - this.holdT > 6) this.kill(0.3); return; } // no run-out on: keep hold of it
    if (!moving) { // no run on: lob it back
      if (dhypot(F.x, F.y - 10) < 32 || this.lob) { this.kill(0.75); return; }
      this.lob = true;
    }
    this.throwBall(F);
  }
  /** Seconds by which a throw to this end would beat the runner (negative = he is home). */
  private chance(F: Fielder, e: 0 | 1): number {
    const r = this.nearestTo(e); if (r.state === 'in') return -9;
    const d = dhypot(F.x, F.y - (e === 0 ? 0 : PITCH_LEN)), left = Math.abs(endY(r.to) - r.y);
    return left / runnerVmax(r.p) - d / 27;
  }
  private pickEnd(F: Fielder): 0 | 1 {
    if (this.aimEnd >= 0) return this.aimEnd as 0 | 1;
    const m = ([0, 1] as const).map(e => this.chance(F, e));
    return Math.abs(m[0] - m[1]) < 0.05 ? (Math.abs(F.y) < Math.abs(F.y - PITCH_LEN) ? 0 : 1) : m[0] > m[1] ? 0 : 1;
  }
  private throwBall(F: Fielder) {
    const e = this.pickEnd(F), r = this.fRng, th = F.p.r.throw / 100;
    const ty = e === 0 ? 0 : PITCH_LEN, dx = 0 - F.x, dy = ty - F.y, d = dhypot(dx, dy);
    const me = this.fielders.indexOf(F);
    let R = this.fielders[e === 0 ? 0 : 1];
    if (F === R || dhypot(R.x, R.y - ty) > 6) R = this.fielders[this.nearest(0, ty, [me])];
    R.tx = 0; R.ty = e === 0 ? -0.5 : PITCH_LEN + 0.5;
    const late = dhypot(R.x, R.y - R.ty) / 6.5 - d / 26;
    if (late > 0.15 && this.waited < 1.6 && this.chance(F, e) < 0.25) { this.waited += 0.1; this.holdT = this.t + 0.1; if (R.state !== 'dive') R.state = 'run'; return; } // nobody there yet: hold the throw
    this.waited = 0; this.throwEnd = e;
    const sp = Math.min(lerp(25, 34, th), 11 + d * 0.95) * (this.lob ? 0.8 : 1);
    const sd = lerp(2.3, 1.05, th) * DEG * (this.lob ? 0.6 : 1), az = datan2(dx, dy) + r.gauss(0, sd);
    // elevation that lands it bail-high, allowing for drag
    const eff = sp * (1 - 0.0034 * d), t = d / eff;
    const vz = (0.55 - 1.7) / t + 4.905 * t + r.gauss(0, 0.35);
    this.ball = { x: F.x, y: F.y, z: 1.7, vx: dsin(az) * sp, vy: dcos(az) * sp, vz: Math.min(vz, 11), wx: 0, wy: 0, wz: 0, cs: 0 };
    F.state = 'throw'; F.since = this.t; this.holder = -1; this.phase = 'throw'; this.bounced = true;
    F.face = datan2(dx, dy);
    this.chaser = this.fielders.indexOf(R); R.ty = e === 0 ? -0.5 : PITCH_LEN + 0.5;
    const cx = Math.abs(dy) > 3 ? F.x + (dsin(az) / dcos(az)) * (R.ty - F.y) : 0;      // where the throw will really arrive
    R.tx = clamp(cx, -3.2, 3.2);
    const bk = this.nearest((-dx / (d || 1)) * -14, ty + (dy / (d || 1)) * 14, [this.fielders.indexOf(F), this.chaser]); // someone always backs up
    if (bk >= 0) { this.second = bk; const B = this.fielders[bk]; B.tx = (dx / (d || 1)) * 14 + cx; B.ty = ty + (dy / (d || 1)) * 14; }
    R.state = 'run';
    this.ev('throw', { who: this.fielders.indexOf(F) });
  }
  private stepThrow(px: number, py: number) {
    const b = this.ball, e = this.throwEnd, ty = e === 0 ? 0 : PITCH_LEN;
    this.decide();
    const risk = this.nearestTo(e), moving = this.runners.some(q => q.state !== 'in');
    // direct hit
    if (this.stumpsDown[e] < 0 && b.z < STUMP_H + 0.03) {
      const vx = b.x - px, vy = b.y - py, L = vx * vx + vy * vy;
      const u = L > 0 ? clamp(((0 - px) * vx + (ty - py) * vy) / L, 0, 1) : 0;
      if (dhypot(px + vx * u, py + vy * u - ty) < 0.13 && moving) {
        this.stumpsDown[e] = this.tick; this.ev('stumps', { tag: 'direct' });
        if (this.tryRunOut(risk, e, null)) return;
        b.vx *= -0.2; b.vy *= 0.3; b.vz = 1; this.phase = 'live'; this.plan(); return;
      }
    }
    const R = this.fielders[this.chaser], d = dhypot(b.x - R.x, b.y - R.y);
    const dNow = dhypot(b.x - 0, b.y - ty);
    if (d < 1.5 && b.z < 2.5 && (dNow < 2.2 || d < 0.9)) {
      this.holder = this.chaser; R.state = 'gather'; R.since = this.t; this.phase = 'held';
      const near = dhypot(R.x, R.y - ty);
      this.holdT = this.t + 0.16 + 0.12 * near + 0.1 * d; this.lob = true;
      return;
    }
    // missed everyone: overthrow
    const past = (b.x - 0) * b.vx + (b.y - ty) * b.vy;
    if (past > 0 && dNow > 2.4) { this.phase = 'live'; this.liveT = Math.min(this.liveT, this.t - 1); this.touched = true; this.plan(); if (this.meetT < this.t + 0.2) this.meetT = this.t + 0.2; }
  }

  // --- running between the wickets ---------------------------------------------------------------------------
  private nearestTo(e: 0 | 1): Runner { const y = endY(e); return Math.abs(this.runners[0].y - y) <= Math.abs(this.runners[1].y - y) ? this.runners[0] : this.runners[1]; }
  private grounded(r: Runner, e: 0 | 1) { return e === 0 ? r.y <= YS + 0.02 : r.y >= YN - 0.02; }
  private breakWicket(e: 0 | 1, who: number) {
    this.stumpsDown[e] = this.tick; this.ev('stumps', { who });
    this.tryRunOut(this.nearestTo(e), e, this.fielders[who].p.id);
    if (this.phase !== 'dead') this.kill(0.8);
  }
  private tryRunOut(r: Runner, e: 0 | 1, fielder: string | null): boolean {
    const gap = e === 0 ? r.y - YS : YN - r.y;
    this.outcome.thirdUmpire = Math.abs(gap) < 0.9;
    if (this.grounded(r, e)) return false;
    const F = fielder ?? (this.fielders.find(q => q.state === 'throw')?.p.id ?? null);
    this.wkt = { how: 'runout', outStriker: r === this.runners[0], fielder: F, bowlerCredit: false };
    this.kill(1.6); return true;
  }
  private callRun() {
    const [a, b] = this.runners;
    if (a.state === 'in' && b.state === 'in') {
      if (this.wide && this.phase === 'dead') return;
      this.called = true;
      for (const r of this.runners) { r.to = (1 - r.home) as 0 | 1; r.dir = r.to === 1 ? 1 : -1; r.state = 'run'; }
      if (b.v < 3) b.v = 3.2; // the non-striker was already backing up
      this.ev('run');
    } else if (Math.max(this.remain(a), this.remain(b)) < 7.5) this.wantMore = true;
  }
  private callBack() {
    this.wantMore = false;
    const [a, b] = this.runners;
    if (a.state === 'run' && b.state === 'run') { // turn round, unless nearly there
      const prog = Math.min(...this.runners.map(r => Math.abs(r.y - endY(r.home))));
      if (prog > 11) return;
      for (const r of this.runners) { r.to = r.home; r.dir = r.to === 1 ? 1 : -1; r.v *= -0.4; if (r.v < 0) { r.turnT = 0.28; r.state = 'turn'; r.v = 0; } }
      this.called = false;
    }
  }
  private remain(r: Runner) { return Math.abs(endY(r.to) - r.y); }
  private stepRunners() {
    if (this.phase === 'dead' && this.wkt && this.wkt.how !== 'runout') return;
    if (this.phase === 'dead' && this.boundaryRuns) { for (const r of this.runners) r.v *= 0.99; return; }
    for (const r of this.runners) {
      if (r.state === 'in') { if (r.v > 0.2) { r.v *= 0.985; } continue; }
      if (r.state === 'turn') { r.turnT -= DT; if (r.turnT <= 0) r.state = 'run'; continue; }
      const vm = runnerVmax(r.p);
      r.v += (vm - r.v) * (DT / TAU_RUN);
      r.y += r.dir * r.v * DT; r.dist += r.v * DT;
    }
    const inn = (r: Runner) => r.state !== 'in' && r.state !== 'turn' && this.remain(r) < 0.03 + r.v * DT || (r.dir === 1 ? r.y >= YN : r.y <= YS) && r.state === 'run';
    for (const r of this.runners) if (r.state === 'run' && inn(r)) {
      r.y = endY(r.to);
      if (r.to !== r.home) r.done++;
      r.home = r.to;
      if (this.wantMore) { r.to = (1 - r.home) as 0 | 1; r.dir = r.to === 1 ? 1 : -1; r.state = 'turn'; r.turnT = 0.34; r.v = 1.2; }
      else { r.state = 'in'; r.dir = 0; }
    }
    const both = Math.min(this.runners[0].done, this.runners[1].done);
    if (both > this.runs) { this.runs = both; if (this.runners.every(r => r.state === 'in')) this.called = false; else this.wantMore = false; }
  }

  /** Seconds in hand if they set off now (negative = suicidal). Used by CPU runners and the player's safety light. */
  runMargin(second: boolean): number {
    if (this.phase === 'dead') return -9;
    const [a, b] = this.runners;
    let field: number, x: number, y: number;
    if (this.phase === 'held') { const F = this.fielders[this.holder]; field = Math.max(0.15, this.holdT - this.t); x = F.x; y = F.y; }
    else if (this.phase === 'throw') return -9;
    else { if (this.meetT > 1e8) return 9; field = this.meetT - this.t + (this.meet.dive ? 0.95 : 0.52) + this.stretch(); x = this.meet.x; y = this.meet.y; }
    const ends = [0, 1].map(e => dhypot(x, y - (e ? PITCH_LEN : 0)));
    const thr = (d: number) => (d < 1.7 ? 0.05 : 0.12 + d / 25.5 + 0.2);
    const need = Math.max(...[a, b].map(r => (second ? this.remain(r) / runnerVmax(r.p) + 0.34 + runTime(runnerVmax(r.p), 17.68) - 0.1 : runTime(runnerVmax(r.p), 17.68) - (r === b ? 0.42 : -0.05))));
    const close = this.phase === 'live' ? 0.45 * (1 - smooth(8, 15, dhypot(x, y - 1.5))) : 0; // under the bowler's or keeper's nose: don't chance it
    return field + Math.min(thr(ends[0]), thr(ends[1])) - need - close;
  }
  /** Picking up on the run, side-on, takes longer than a ball straight at you. */
  private stretch() {
    const F = this.fielders[this.chaser]; if (this.chaser < 1) return 0;
    const dx = this.meet.x - F.x, dy = this.meet.y - F.y, m = dhypot(this.meet.x, this.meet.y - 1.5) || 1;
    const v = dhypot(F.vx, F.vy), side = this.t >= this.meetT - 0.02 ? (v > 1 ? Math.abs(F.vx * (this.meet.y - 1.5) - F.vy * this.meet.x) / (m * 6) : 0) : (Math.abs(dx * (this.meet.y - 1.5) - dy * this.meet.x) / m) / 7;
    return 0.38 * clamp(side, 0, 1);
  }
  private decide() {
    if (this.tick % 12 !== 0) return;
    const el = this.t - this.liveT, inn = this.runners.every(r => r.state === 'in');
    this.safety = inn ? this.runMargin(false) : this.runMargin(true);
    if (this.s.humanBat && !this.s.autoRun) return;
    if (el < 0.22 || this.wantMore) return;
    if (!this.bat?.ball && !(this.hitPad && this.offered) && this.holder < 0 && this.chaser === 0) return;
    if (!this.bounced && this.meet.air) { if (el < 1.4) return; } // watch the catch
    const nerve = lerp(0.62, 0.22, clamp(this.s.aggression, 0, 1)) + this.misjudge;
    const push = (this.s.must ?? 0) > this.runs;
    if (inn) {
      if (push || (this.runs === 0 ? this.safety > nerve * 0.8 : this.safety > nerve + 0.35)) this.callRun();
    } else if (Math.max(this.remain(this.runners[0]), this.remain(this.runners[1])) < 6 && this.called && this.runs < (this.events.some(e => e.type === 'throw') ? 5 : 3)) {
      if (push ? (this.s.must ?? 0) > this.runs + 1 : this.safety > nerve * 0.9) { this.wantMore = true; }
    }
    void this.decided; void this.anim; void this.stopped;
  }

  // ------------------------------------------------------------------------------------------------------------
  private finish() {
    this.done = true;
    const o = this.outcome, hit = !!this.bat?.ball && this.bat.kind !== 'none';
    let run = this.runs;
    if (this.boundaryRuns) {
      if (this.runs > 0 && this.touched && this.phase === 'dead' && this.events.some(e => e.type === 'throw')) run = this.runs + 4; // overthrows
      else run = this.boundaryRuns;
      o.boundary = this.boundaryRuns;
    }
    if (this.wkt && this.wkt.how !== 'runout') run = this.wkt.how === 'stumped' && this.wide ? 0 : 0;
    o.wicket = this.wkt;
    o.legal = !(this.wide || this.nb);
    if (this.wide) o.extras.push({ kind: 'wide', runs: 1 + run });
    else {
      if (this.nb) o.extras.push({ kind: 'noball', runs: 1 });
      if (hit) o.runsBat = run;
      else if (run > 0) { if (this.hitPad) { if (this.offered) o.extras.push({ kind: 'legbye', runs: run }); else run = 0; } else o.extras.push({ kind: 'bye', runs: run }); }
    }
    o.crossed = o.boundary ? false : this.runs % 2 === 1;
    if (this.wkt?.how === 'runout') { // the survivor's end decides who is on strike
      const surv = this.runners[this.wkt.outStriker ? 1 : 0];
      const at = surv.state === 'in' ? surv.home : Math.abs(surv.y - YS) < Math.abs(surv.y - YN) ? 0 : 1;
      o.crossed = this.wkt.outStriker ? at === 0 : at === 1;
    }
  }
  /** Compact fingerprint used by the determinism tests and by future multiplayer. */
  hash(): string {
    let h = 2166136261; const f = new Float64Array(1), u = new Uint32Array(f.buffer);
    const add = (v: number) => { f[0] = v; h = Math.imul(h ^ u[0], 16777619); h = Math.imul(h ^ u[1], 16777619); };
    [this.ball.x, this.ball.y, this.ball.z, this.tick, this.runs, this.outcome.runsBat, ...this.fielders.flatMap(q => [q.x, q.y])].forEach(add);
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  readonly cy = CY;
}
