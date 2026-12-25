import { FB, H, INK, rgb, W, WHITE } from '../engine/fb';
import { KeyEv, Pads, Scene } from '../engine/app';
import { settings } from '../engine/store';
import { bigText, text, textW } from '../engine/font';
import { playMusic, sfx } from '../audio/audio';
import { Rng } from '../core/rng';
import { playerById } from '../data/teams';
import { isSpin } from '../sim/bowling';
import type { Preset } from '../sim/field';
import { autoStep, bowlTeam, chooseBowler, Live, wantsFollowOn } from '../sim/match';
import { canBowl, inn, lead, MatchState, oversStr, quota, resultText, startNextMut } from '../sim/rules';
import * as Hud from './hud';
import { VIEWS } from './film';
import { AMBER, bar, btn, cyc, DIM, GOLD, GREEN, heading, Item, Menu, menuBg, NAVY, RED, STEEL } from './ui';
import type { MatchScene } from './match-scene';
import { SettingsScene } from './menus';

const STY: Record<string, string> = { fast: 'FAST', fastmed: 'FAST-MEDIUM', med: 'MEDIUM', off: 'OFF-SPIN', leg: 'LEG-SPIN', slo: 'LEFT-ARM SPIN', slw: 'LEFT WRIST-SPIN' };
export const styleName = (id: string) => { const p = playerById(id); return p.bowl ? (p.arm === -1 && !isSpin(p.bowl) ? 'LEFT-ARM ' : '') + STY[p.bowl] : 'PART-TIME'; };
const PRE: Preset[] = ['attack', 'balanced', 'defend'];

export class BowlerSelect extends Scene {
  menu: Menu; constructor(readonly L: Live, private preset: Preset, readonly pick: (id: string, p: Preset) => void) {
    super(); const m = L.m, i = inn(m), ids = m.xi[bowlTeam(m)].filter(id => playerById(id).bowl), best = chooseBowler(L, new Rng(m.totalBalls, 3)), q = quota(m.cfg);
    ids.sort((a, b) => (i.bowls[b]?.balls ?? 0) - (i.bowls[a]?.balls ?? 0)); if (!ids.some(id => canBowl(m, id))) ids.push(...m.xi[bowlTeam(m)].filter(id => !ids.includes(id) && canBowl(m, id)));
    this.menu = new Menu(ids.map((id): Item => ({ label: Hud.nm(id), off: () => !canBowl(m, id), go: () => pick(id, this.preset), value: () => '' })), 14, 58, 356, 7, 17); this.menu.sel = Math.max(0, ids.indexOf(best)); this.ids = ids; this.q = q;
  }
  private ids: string[]; private q: number;
  pads(): Pads { return { A: 'PICK', B: '', C: 'FIELD', run: '', back: '' }; }
  key(e: KeyEv) { if (e.down && (e.a === 'C' || e.a === 'left' || e.a === 'right')) { this.preset = cyc(PRE, this.preset, e.a === 'left' ? -1 : 1); sfx('move'); return; } this.menu.key(e); }
  draw(fb: FB) {
    menuBg(fb, this.t); const m = this.L.m, i = inn(m); heading(fb, 'CHOOSE YOUR BOWLER', `${Hud.team(m, i.bat).code} ${Hud.scoreStr(i)}  (${oversStr(i.balls)})`); text(fb, `ON STRIKE: ${Hud.nm(i.on[0])} ${i.bats[i.on[0]].r}   ${Hud.nm(i.on[1])} ${i.bats[i.on[1]].r}`, 14, 35, WHITE, { shadow: INK }); text(fb, Hud.situation(m), W - 14, 35, GOLD, { align: 2, shadow: INK });
    text(fb, 'BOWLER', 22, 48, DIM); text(fb, 'STYLE', 128, 48, DIM); text(fb, 'FIGURES', 262, 48, DIM, { align: 2 }); text(fb, 'LEFT', 296, 48, DIM, { align: 2 }); text(fb, 'STAMINA', 362, 48, DIM, { align: 2 });
    this.menu.draw(fb, this); this.ids.slice(this.menu.top, this.menu.top + 7).forEach((id, k) => { const y = 61 + k * 17, b = i.bowls[id], on = k + this.menu.top === this.menu.sel, off = !canBowl(m, id), c = off ? rgb(0x5c6488) : on ? INK : WHITE, o = { shadow: on ? null : INK } as const; text(fb, styleName(id), 128, y, c, o); text(fb, b ? `${oversStr(b.balls)}-${b.m}-${b.r}-${b.w}` : '-', 262, y, c, { ...o, align: 2 }); if (this.q < 99) text(fb, String(this.q - Math.ceil((b?.balls ?? 0) / 6)), 292, y, c, { ...o, align: 2 }); const f = 1 - (this.L.fat[id] ?? 0); fb.rect(320, y + 1, 42, 5, INK); fb.rect(321, y + 2, 40 * f, 3, f > 0.6 ? GREEN : f > 0.3 ? GOLD : RED); });
    bar(fb, 14, H - 31, 356, 16, ...STEEL); text(fb, 'FIELD', 22, H - 27, WHITE, { shadow: INK }); PRE.forEach((p, k) => { const x = 96 + k * 92, on = p === this.preset, l = ['ATTACKING', 'BALANCED', 'DEFENSIVE'][k]; if (on) fb.rect(x - 6, H - 29, textW(l) + 12, 12, rgb(0xf0b020)); text(fb, l, x, H - 26, on ? INK : WHITE, { shadow: on ? null : INK }); this.touch(x - 10, H - 34, 84, 20, () => { this.preset = p; sfx('move'); }); });
  }
}

/** Shows the scorecards, then (for a break) offers what happens next. */
export class CardScene extends Scene {
  page = 0; constructor(readonly m: MatchState, readonly done: () => void, readonly foot = 'A: NEXT') { super(); }
  get cards(): ((fb: FB) => void)[] { const c: ((fb: FB) => void)[] = []; const m = this.m; [...m.innings].reverse().forEach((i, k) => { c.push(fb => Hud.battingCard(fb, m, i), fb => Hud.bowlingCard(fb, m, i)); if (k === 0) c.push(fb => Hud.manhattan(fb, m, i, m.cfg.format === 'od' && m.innings.length === 2 ? m.innings[0] : undefined)); }); return c; }
  pads(): Pads { return { A: 'NEXT', B: 'CLOSE', C: '', run: '', back: '' }; }
  protected finish() { this.done(); }
  key(e: KeyEv) { if (!e.down) return; const n = this.cards.length; if (e.a === 'A' || e.a === 'right') { sfx('move'); if (++this.page >= n) { this.page = n - 1; if (e.a === 'A') this.finish(); } } else if (e.a === 'left') { this.page = Math.max(0, this.page - 1); sfx('move'); } else if (e.a === 'B' || e.a === 'pause') { sfx('back'); this.finish(); } }
  tapAny(x: number) { this.key({ a: x < W * 0.25 ? 'left' : 'A', down: true, t: 0 }); return true; }
  draw(fb: FB) { menuBg(fb, this.t); this.cards[this.page](fb); const n = this.cards.length; for (let i = 0; i < n; i++) fb.rect(W / 2 - n * 4 + i * 8, H - 6, 5, 3, i === this.page ? GOLD : rgb(0x40508c)); text(fb, this.foot.replace(/^A/, btn(this, 'A')), W - 8, H - 9, DIM, { align: 2 }); }
}

export class InningsBreak extends CardScene {
  private ask: Menu | null = null; constructor(readonly L: Live, private go: () => void) { super(L.m, () => { /* replaced */ }); }
  enter() { playMusic('innings'); } leave() { playMusic(null); }
  protected finish() {
    const m = this.L.m; const cont = (fo: boolean) => { startNextMut(m, fo); for (const k of Object.keys(this.L.fat)) this.L.fat[k] *= 0.35; this.go(); };
    if (m.canFollowOn && m.cfg.human === m.innings[0].bat) { this.ask ??= new Menu([{ label: 'ENFORCE THE FOLLOW-ON', go: () => cont(true) }, { label: 'BAT AGAIN', go: () => cont(false) }], 92, 92, 200); return; }
    cont(m.canFollowOn && wantsFollowOn(m));
  }
  key(e: KeyEv) { if (this.ask) { this.ask.key(e); return; } super.key(e); }
  tapAny(x: number) { if (this.ask) return false; return super.tapAny(x); }
  draw(fb: FB) { super.draw(fb); const m = this.L.m; if (this.ask) { fb.shade(0, 0, W, H, INK, 0.6); bar(fb, 82, 62, 220, 74, ...NAVY); text(fb, `LEAD OF ${m.innings[0].runs - m.innings[1].runs}. FOLLOW-ON?`, W / 2, 72, GOLD, { align: 1, shadow: INK }); this.hot = []; this.ask.draw(fb, this); return; } if (m.cfg.format === 'od') { bar(fb, 60, H - 24, 264, 14, ...AMBER); text(fb, `${Hud.team(m, (1 - inn(m).bat) as 0 | 1).name.toUpperCase()} NEED ${inn(m).runs + 1} TO WIN`, W / 2, H - 20, INK, { align: 1, shadow: null }); } }
}

export class StumpsScene extends CardScene {
  constructor(readonly L: Live, go: () => void) { super(L.m, go); } enter() { playMusic('innings'); } leave() { playMusic(null); }
  draw(fb: FB) { super.draw(fb); const m = this.L.m, L = lead(m), i = inn(m); bar(fb, 60, H - 24, 264, 14, ...NAVY); text(fb, `STUMPS, DAY ${m.day}   ${Hud.team(m, i.bat).code} ${Hud.scoreStr(i)}${m.innings.length > 1 ? (L >= 0 ? `  LEAD ${L}` : `  TRAIL ${-L}`) : ''}`, W / 2, H - 20, GOLD, { align: 1, shadow: INK }); }
}

export type Until = 'over' | 'wicket' | 'session' | 'innings' | 'match';
/** Plays on with the same physics engine, unseen, a slice at a time so the screen keeps moving. */
export class SimScene extends Scene {
  private o0: number; private w0: number; private c0: number; private d0: number; private s0: number; private rng: Rng; stop = false;
  constructor(readonly L: Live, readonly until: Until, readonly done: () => void) { super(); const m = L.m, i = inn(m); this.o0 = i.overs.length; this.w0 = i.wkts; this.c0 = m.cur; this.d0 = m.day; this.s0 = this.sess(m); this.rng = new Rng(m.cfg.seed, m.totalBalls, 41); }
  private sess(m: MatchState) { return m.day * 3 + Math.min(2, Math.floor((m.dayBalls / (m.cfg.overs * 6)) * 3)); }
  private hit(): boolean { const m = this.L.m, i = inn(m); if (m.result) return true; switch (this.until) { case 'over': return i.overs.length > this.o0 || m.cur !== this.c0 || !!i.done; case 'wicket': return i.wkts > this.w0 || !!i.done; case 'session': return !!i.done || (this.sess(m) !== this.s0 || m.day !== this.d0 || m.phase === 'stumps') && (i.bowler === null); case 'innings': return !!i.done; default: return false; } }
  pads(): Pads { return { A: '', B: 'STOP', C: '', run: '', back: '' }; }
  key(e: KeyEv) { if (e.down && (e.a === 'B' || e.a === 'pause')) this.stop = true; }
  update() { const t = performance.now(); while (performance.now() - t < 14) { if (this.hit() || (this.stop && inn(this.L.m).bowler === null)) { this.done(); return; } autoStep(this.L, this.rng, this.until === 'match' || this.until === 'innings' || this.until === 'session'); } }
  draw(fb: FB) { menuBg(fb, this.t); heading(fb, 'PLAY CONTINUES'); const m = this.L.m, i = inn(m), t = Hud.team(m, i.bat); bigText(fb, `${t.code} ${Hud.scoreStr(i)}`, W / 2, 54, 0xffffff, 0x90b0ff, 1, { align: 1, sp: 3 }); text(fb, `${oversStr(i.balls)} OVERS   ${Hud.situation(m)}`, W / 2, 78, GOLD, { align: 1, shadow: INK }); i.on.forEach((id, k) => { if (id) { text(fb, Hud.nm(id), 110, 98 + k * 12, WHITE, { shadow: INK }); text(fb, `${i.bats[id].r} (${i.bats[id].b})`, 274, 98 + k * 12, GOLD, { align: 2, shadow: INK }); } }); if (i.bowler) { const b = i.bowls[i.bowler]; text(fb, Hud.nm(i.bowler), 110, 128, rgb(0x80e0f8), { shadow: INK }); text(fb, `${oversStr(b.balls)}-${b.m}-${b.r}-${b.w}`, 274, 128, WHITE, { align: 2, shadow: INK }); } const n = Math.floor(this.t * 8) % 12; for (let k = 0; k < 12; k++) fb.rect(W / 2 - 48 + k * 8, 154, 6, 3, k === n ? GOLD : rgb(0x40508c)); }
}

export class PauseScene extends Scene {
  menu: Menu; constructor(readonly ms: MatchScene) {
    super(); const m = ms.m, test = m.cfg.format === 'test', nets = ms.o.mode === 'nets', i = inn(m), can = ms.phase !== 'live';
    const sim = (u: Until) => () => this.app.push(new SimScene(ms.L, u, () => { this.app.pop(); this.app.pop(true); ms.next(); }), true);
    const it: Item[] = [{ label: 'RESUME', go: () => this.app.pop() }, { label: 'REPLAY LAST BALL', off: () => !ms.lastReplay || !can || ms.phase === 'run', go: () => { this.app.pop(); ms.showReplay(); } }];
    if (!nets) { it.push({ label: 'SCORECARD', go: () => this.app.push(new CardScene(m, () => this.app.pop())) });
      it.push({ label: 'PLAY ON TO END OF OVER', off: () => !can, go: sim('over'), hint: 'THE COMPUTER PLAYS BOTH SIDES UNTIL THEN' }, { label: 'PLAY ON TO NEXT WICKET', off: () => !can, go: sim('wicket') }); if (test) it.push({ label: 'PLAY ON TO END OF SESSION', off: () => !can, go: sim('session') }); it.push({ label: 'PLAY ON TO END OF INNINGS', off: () => !can, go: sim('innings') }, { label: 'PLAY OUT THE MATCH', off: () => !can, go: sim('match') });
      if (test && m.cfg.human === i.bat && !i.done) it.push({ label: 'DECLARE THE INNINGS', off: () => !can, go: () => { this.app.pop(true); ms.declareNow(); } }); }
    it.push({ label: 'CAMERA', value: () => VIEWS[ms.viewId], lr: d => ms.changeView(d), hint: ms.batting ? "BATTER'S EYE LOOKS UP THE PITCH FROM BEHIND THE BATTER" : undefined }, { label: 'SETTINGS', go: () => this.app.push(new SettingsScene()) }, { label: nets ? 'LEAVE THE NETS' : 'SAVE AND QUIT', color: rgb(0xffa090), go: () => { ms.store(); ms.o.onQuit(); } }); this.menu = new Menu(it, 82, 36, 220, 10, 16);
  }
  key(e: KeyEv) { this.menu.key(e, () => this.app.pop()); }
  draw(fb: FB) { menuBg(fb, this.t); heading(fb, 'PAUSED', this.ms.o.mode === 'nets' ? 'NETS' : `${Hud.team(this.ms.m, inn(this.ms.m).bat).code} ${Hud.scoreStr(inn(this.ms.m))}`); this.menu.draw(fb, this); void settings; }
}

export class ResultScene extends Scene {
  private won: boolean | null; constructor(readonly L: Live, readonly done: () => void) { super(); const m = L.m; this.won = m.cfg.human === null || m.result!.winner === null ? null : m.result!.winner === m.cfg.human; }
  enter() { playMusic(this.won === false ? 'loss' : 'win'); if (this.won !== false) sfx('roar'); } leave() { playMusic(null); }
  static best(m: MatchState): { id: string; s: string } { let b = { id: m.xi[0][0], s: '', v: -1 }; for (const id of [...m.xi[0], ...m.xi[1]]) { let r = 0, bl = 0, w = 0, c = 0; for (const i of m.innings) { if (i.bats[id]) { r += i.bats[id].r; bl += i.bats[id].b; } if (i.bowls[id]) { w += i.bowls[id].w; c += i.bowls[id].r; } } const tm = m.xi[0].includes(id) ? 0 : 1, v = r + w * (m.cfg.format === 'od' && m.cfg.overs < 30 ? 16 : 24) + (m.result?.winner === tm ? 12 : 0); if (v > b.v) b = { id, v, s: [r || bl ? `${r} (${bl})` : '', w ? `${w}-${c}` : ''].filter(Boolean).join('  &  ') }; } return b; }
  key(e: KeyEv) { if (e.down && (e.a === 'A' || e.a === 'pause') && this.t > 0.6) { sfx('ok'); this.done(); } else if (e.down && e.a === 'B') this.app.push(new CardScene(this.L.m, () => this.app.pop())); }
  tapAny(_x: number, y: number) { this.key({ a: y > H - 40 && _x < W / 2 ? 'B' : 'A', down: true, t: 0 }); return true; }
  pads(): Pads { return { A: 'NEXT', B: 'CARDS', C: '', run: '', back: '' }; }
  draw(fb: FB) {
    menuBg(fb, this.t); const m = this.L.m, r = m.result!, n = [Hud.team(m, 0).name, Hud.team(m, 1).name] as [string, string]; heading(fb, m.cfg.label ?? 'RESULT'); const head = this.won === true ? 'VICTORY!' : this.won === false ? 'DEFEAT' : r.winner === null ? r.text.replace('MATCH ', '') + '!' : 'FULL TIME'; bigText(fb, head, W / 2, 40, this.won === false ? 0xc0c8e0 : 0xfff0a0, this.won === false ? 0x5060a0 : 0xf08020, 1, { align: 1, sp: 4 });
    text(fb, resultText(m, n), W / 2, 62, WHITE, { align: 1, shadow: INK }); let y = 78; for (const i of m.innings) { const t = Hud.team(m, i.bat), w = r.winner === i.bat; bar(fb, 62, y, 260, 15, ...(w ? AMBER : STEEL)); text(fb, t.name.toUpperCase(), 72, y + 4, w ? INK : WHITE, { shadow: w ? null : INK }); text(fb, `${Hud.scoreStr(i)}  (${oversStr(i.balls)})`, 312, y + 4, w ? INK : WHITE, { align: 2, shadow: w ? null : INK }); y += 18; }
    const b = ResultScene.best(m); text(fb, 'PLAYER OF THE MATCH', W / 2, y + 6, GOLD, { align: 1, shadow: INK }); text(fb, `${Hud.nm(b.id)}   ${b.s}`, W / 2, y + 18, WHITE, { align: 1, shadow: INK }); text(fb, `${btn(this, 'B')}: SCORECARDS`, 14, H - 12, DIM); text(fb, `${btn(this, 'A')}: CONTINUE`, W - 14, H - 12, DIM, { align: 2 });
  }
}
