import { FB, H, INK, mixHex, ramp, rgb, W, WHITE } from '../engine/fb';
import { bigText, bigW, text, textW, wrap } from '../engine/font';
import { AMBER, bar, CRIM, CYAN, DIM, GOLD, GREEN, logo, NAVY, RED, STEEL, TEAL } from './ui';
import { VOICES } from '../data/commentary';
import { playerById, teamById } from '../data/teams';
import type { BallSim } from '../sim/ball';
import { CY } from '../sim/field';
import { howOutText, inn, Innings, lead, MatchState, oversStr } from '../sim/rules';

export const team = (m: MatchState, i: 0 | 1) => teamById(m.cfg.teams[i]);
export const nm = (id: string) => playerById(id).short;
export const sur = (id: string) => { const s = playerById(id).name.split(' '); return s.slice(1).join(' ').toUpperCase(); };
export const scoreStr = (i: Innings) => `${i.runs}-${i.wkts}${i.done === 'declared' ? ' DEC' : ''}`;
const rate = (r: number, b: number) => (b ? ((r / b) * 6).toFixed(2) : '0.00');

/** The permanent score strip along the bottom. */
export function scoreBar(fb: FB, m: MatchState) {
  const i = inn(m), t = team(m, i.bat), y = H - 15; bar(fb, 0, y, W, 15, 0x34406c, 0x10162e, false); fb.rect(0, y - 1, W, 1, rgb(0xf0b020));
  bar(fb, 0, y, 88, 15, t.kit.shirt === 0x1d2228 ? 0x3cc0b4 : t.kit.shirt, mixHex(t.kit.shirt === 0x1d2228 ? 0x3cc0b4 : t.kit.shirt, 0x000000, 0.45), false);
  text(fb, `${t.code} ${scoreStr(i)}`, 5, y + 4, WHITE, { shadow: INK }); text(fb, oversStr(i.balls), 85, y + 4, WHITE, { align: 2, shadow: INK });
  const one = (id: string, x: number, on: boolean) => { if (!id) return; const b = i.bats[id]; let s = sur(id); while (textW(s) > 62) s = s.slice(0, -1); if (on) text(fb, '>', x - 5, y + 4, GOLD); const w = text(fb, s, x + 1, y + 4, on ? WHITE : rgb(0xb8c0dc), { shadow: INK }); text(fb, String(b.r), x + w + 5, y + 4, on ? GOLD : rgb(0xd0c080), { shadow: INK }); };
  one(i.on[0], 98, true); one(i.on[1], 186, false);
  if (i.bowler) { const b = i.bowls[i.bowler]; let s = sur(i.bowler); while (textW(s) > 66) s = s.slice(0, -1); fb.rect(273, y + 2, 1, 11, rgb(0x5868a0)); const w = text(fb, s, 278, y + 4, CYAN, { shadow: INK }); text(fb, `${b.w}-${b.r}`, 278 + w + 4, y + 4, WHITE, { shadow: INK }); }
}
/** This over, ball by ball, just above the strip. */
export function overTag(fb: FB, m: MatchState) { const o = inn(m).over.slice(-9); if (!o.length) return; const w = o.reduce((a, s) => a + textW(s) + 5, 0) + 6, y = H - 29; let x = W - 4 - w; bar(fb, x, y, w, 11, ...STEEL); x += 6; for (const s of o) { text(fb, s, x, y + 2, s === 'W' ? RED : s === '4' || s === '6' ? GOLD : s === '0' ? rgb(0xa8b0d0) : WHITE, { shadow: INK }); x += textW(s) + 5; } }
/** Chase, lead or day information above the strip. */
export function situation(m: MatchState): string {
  const i = inn(m);
  if (m.cfg.format === 'od') { if (i.target === null) return i.balls > 5 ? `RUN RATE ${rate(i.runs, i.balls)}` : ''; const need = i.target - i.runs, left = m.cfg.overs * 6 - i.balls; return need > 0 ? `NEED ${need} OFF ${left}  RATE ${rate(need, left)}` : ''; }
  const L = lead(m), d = `DAY ${m.day}`; if (i.target !== null) return `${d}  NEED ${Math.max(0, i.target - i.runs)} TO WIN`; if (m.innings.length === 1) return d; return `${d}  ${L === 0 ? 'SCORES LEVEL' : L > 0 ? `LEAD BY ${L}` : `TRAIL BY ${-L}`}`;
}
export function tag(fb: FB, s: string, x: number, y: number, c: [number, number] = STEEL, align: 0 | 1 | 2 = 0) { if (!s) return; const w = textW(s) + 10; x = align === 2 ? x - w : align === 1 ? x - w / 2 : x; bar(fb, Math.round(x), y, w, 11, ...c); text(fb, s, Math.round(x) + 5, y + 2, WHITE, { shadow: INK }); }
export function speedGun(fb: FB, kmh: number, k: number) { // k: 0..1 slide in
  const x = W - 88 * Math.min(1, k * 4); bar(fb, x, 40, 84, 22, 0x282c38, 0x0c0e16); text(fb, 'SPEED', x + 5, 43, DIM); const s = kmh.toFixed(0); bigText(fb, s, x + 79 - bigW(s), 43, 0xff7030, 0xff3010, 1, { shadow: false, edge: rgb(0x201008) }); text(fb, `${(kmh / 1.609).toFixed(0)} MPH`, x + 5, 52, rgb(0xff9060));
}
export function caption(fb: FB, l: { v: 'B' | 'D'; s: string }, y: number, right = 0) {
  const ls = wrap(l.s, 330 - right).slice(0, 2), h = 13 + ls.length * 9; y += (2 - ls.length) * 9; fb.shade(14, y - 5, W - 28 - right, h, rgb(0x080c20), 0.72); fb.rect(14, y - 5, 2, h, l.v === 'B' ? CYAN : GOLD); text(fb, VOICES[l.v], 21, y - 3, l.v === 'B' ? CYAN : GOLD);
  ls.forEach((s, i) => text(fb, s, 21, y + 7 + i * 9 - 1, WHITE, { shadow: INK }));
}
export function banner(fb: FB, s: string, t: number, c: [number, number], sub = '') {
  const k = Math.min(1, t * 5), y = 74, w = W * k; fb.shade(0, y + 4, w, 36, INK, 0.35); fb.grad((W - w) / 2, y, w, 36, ...c, 6); fb.rect((W - w) / 2, y, w, 2, rgb(0xfff0b0)); fb.rect((W - w) / 2, y + 34, w, 2, rgb(0xfff0b0)); if (k < 1) return;
  const z = t < 0.35 ? 1 : 0; void z; const sh = Math.sin(t * 30) * Math.max(0, 3 - t * 8); bigText(fb, s, W / 2, y + (sub ? 5 : 11) + sh, 0xffffff, 0xffe060, 1, { align: 1, sp: 4 }); if (sub) text(fb, sub, W / 2, y + 24, WHITE, { align: 1, shadow: INK });
}
export function lowerThird(fb: FB, title: string, sub: string, t: number, c: [number, number] = NAVY, right = '') { const k = Math.min(1, t * 4), x = -330 + 350 * (1 - (1 - k) ** 3); bar(fb, x, 160, 324, 17, ...c); text(fb, title, x + 10, 165, WHITE, { shadow: INK }); if (right) text(fb, right, x + 314, 165, GOLD, { align: 2, shadow: INK }); bar(fb, x, 178, 324, 14, 0xe8e8f0, 0xa8acc0); text(fb, sub, x + 10, 181, INK, { shadow: null }); fb.rect(x - 4, 160, 3, 32, rgb(0xf0b020)); }
/** Overhead map with every fielder: small, but you always know where the gaps are. */
export function radar(fb: FB, sim: BallSim, x = W - 62, y = 6, r = 27) {
  const g = sim.s.ground, k = r / Math.max(g.rx, g.ry); fb.disc(x + r, y + r, g.rx * k + 2, g.ry * k + 2, rgb(0x081018), 0.7); fb.disc(x + r, y + r, g.rx * k, g.ry * k, rgb(0x3c8034)); fb.rect(x + r - 1, y + r - 10.06 * k, 2, 20.12 * k, rgb(0xd8c48c));
  const P = (wx: number, wy: number): [number, number] => [x + r - wx * k, y + r + (wy - CY) * k]; for (const f of sim.fielders) { const [a, b] = P(f.x, f.y); fb.rect(a, b, 2, 2, rgb(0xf8e060)); } for (const q of sim.runners) { const [a, b] = P(0, q.y); fb.rect(a, b, 2, 2, rgb(0x60c0ff)); } const [a, b] = P(sim.ball.x, sim.ball.y); fb.rect(a - 1, b - 1, 3, 3, INK); fb.rect(a, b, 2, 2, WHITE);
}
/** Rhythm meter. pos and sweet zone in -1..1 across the bar. */
export function meter(fb: FB, pos: number, a: number, b: number, tapped: number | null) {
  const x = 92, y = H - 34, w = 200, X = (v: number) => x + ((v + 1) / 2) * w; bar(fb, x - 3, y - 3, w + 6, 15, 0x202840, 0x0a0e1c); fb.grad(x, y, w, 9, 0x5878b8, 0x283c70, 4); fb.rect(X(b), y, X(1) - X(b), 9, rgb(0xb02c20));
  fb.rect(X(a) - 8, y, X(b) - X(a) + 16, 9, rgb(0xe8b030)); fb.rect(X(a), y, X(b) - X(a), 9, rgb(0x50d060)); text(fb, 'NO BALL', X(1) + 6, y + 1, RED, { shadow: INK }); const p = tapped ?? pos; fb.rect(X(p) - 1, y - 4, 3, 17, INK); fb.rect(X(p), y - 3, 1, 15, WHITE); fb.rect(X(p) - 1, y - 4, 3, 2, tapped === null ? WHITE : GOLD);
}
export function timingBar(fb: FB, ms: number, good: number, perfect: number, grade: string) { // how the last press compared with the ball
  const w = 120, x = W / 2 - w / 2, y = H - 30, R = good * 2.2, X = (v: number) => x + w / 2 + (Math.max(-R, Math.min(R, v)) / R) * (w / 2); bar(fb, x - 3, y - 2, w + 6, 11, 0x202840, 0x0a0e1c); fb.rect(x, y, w, 7, rgb(0x803028)); fb.rect(X(-good), y, X(good) - X(-good), 7, rgb(0xc8a030)); fb.rect(X(-perfect), y, X(perfect) - X(-perfect), 7, rgb(0x48c058)); fb.rect(X(-ms) - 1, y - 3, 3, 13, INK); fb.rect(X(-ms), y - 2, 1, 11, WHITE);
  fb.shade(W / 2 - 34, y - 14, 68, 10, INK, 0.55); text(fb, 'EARLY', x - 8, y, DIM, { align: 2, shadow: INK }); text(fb, 'LATE', x + w + 8, y, DIM, { shadow: INK }); text(fb, grade.toUpperCase(), W / 2, y - 12, grade === 'perfect' ? GREEN : grade === 'good' ? GOLD : RED, { align: 1, shadow: INK });
}
export function safety(fb: FB, s: number, running: boolean) { const c = s > 0.45 ? 0x40d050 : s > 0.05 ? 0xf0b020 : 0xe03828, l = s > 0.45 ? 'SAFE' : s > 0.05 ? 'RISKY' : 'NO!'; bar(fb, W / 2 - 34, H - 32, 68, 13, 0x202840, 0x0a0e1c); fb.disc(W / 2 - 24, H - 25.5, 4, 4, rgb(c)); text(fb, `${running ? 'AGAIN' : 'RUN'}: ${l}`, W / 2 - 16, H - 29, rgb(c), { shadow: INK }); }

// --- full-screen cards ----------------------------------------------------------------------------------------
const head = (fb: FB, m: MatchState, i: Innings, s: string) => { const t = team(m, i.bat), hx = t.kit.shirt === 0x1d2228 ? 0x2c4a54 : t.kit.shirt; bar(fb, 14, 6, W - 28, 16, mixHex(hx, 0xffffff, 0.1), mixHex(hx, 0x000000, 0.55)); text(fb, t.name.toUpperCase() + s, 22, 11, WHITE, { shadow: INK }); text(fb, `${scoreStr(i)}  (${oversStr(i.balls)})`, W - 22, 11, WHITE, { align: 2, shadow: INK }); };
export function battingCard(fb: FB, m: MatchState, i: Innings) {
  head(fb, m, i, m.innings.filter(q => q.bat === i.bat).indexOf(i) ? ' - 2ND INNINGS' : ''); let y = 26; const hl = i.on;
  for (const id of i.order) { const b = i.bats[id], live = !i.done && hl.includes(id); fb.shade(14, y, W - 28, 12, rgb(live ? 0x3858b0 : 0x0c1434), 0.78); const c = b.out ? rgb(0xc0c8e0) : b.in ? WHITE : rgb(0x7078a0); text(fb, nm(id), 20, y + 3, c, { shadow: INK }); let h = howOutText(b, sur); while (textW(h) > 148) h = h.slice(0, -1); text(fb, h, 148, y + 3, b.out ? DIM : GREEN, { shadow: INK }); if (b.in) { text(fb, String(b.r), 330, y + 3, GOLD, { align: 2, shadow: INK }); text(fb, String(b.b), W - 20, y + 3, DIM, { align: 2, shadow: INK }); } y += 13; }
  const e = i.ex, T = e.wide + e.noball + e.bye + e.legbye; text(fb, `EXTRAS ${T}  (B${e.bye} LB${e.legbye} W${e.wide} NB${e.noball})`, 20, y + 4, DIM, { shadow: INK }); text(fb, `RATE ${rate(i.runs, i.balls)}`, W - 20, y + 4, DIM, { align: 2, shadow: INK });
  if (i.fow.length) { let s = 'FALL: ' + i.fow.map(f => `${f.w}-${f.r}`).join('  '); while (textW(s) > W - 44) s = s.slice(0, -1); text(fb, s, 20, y + 15, rgb(0x90a0d0), { shadow: INK }); }
}
export function bowlingCard(fb: FB, m: MatchState, i: Innings) {
  const f = team(m, (1 - i.bat) as 0 | 1); head(fb, m, i, ''); bar(fb, 14, 26, W - 28, 13, ...TEAL); text(fb, `${f.name.toUpperCase()} BOWLING`, 22, 29, WHITE, { shadow: INK }); const cx = [222, 250, 284, 314, 358]; ['O', 'M', 'R', 'W', 'ECON'].forEach((s, k) => text(fb, s, cx[k], 29, GOLD, { align: 2, shadow: INK }));
  let y = 43; for (const id of i.bowlOrder.slice(0, 9)) { const b = i.bowls[id]; fb.shade(14, y, W - 28, 13, rgb(id === i.bowler ? 0x3858b0 : 0x0c1434), 0.78); text(fb, nm(id), 20, y + 3, WHITE, { shadow: INK }); [oversStr(b.balls), String(b.m), String(b.r), String(b.w), rate(b.r, b.balls)].forEach((s, k) => text(fb, s, cx[k], y + 3, k === 3 ? GOLD : WHITE, { align: 2, shadow: INK })); y += 14; }
  if (i.fow.length) { text(fb, 'FALL OF WICKETS', 20, y + 6, GOLD, { shadow: INK }); i.fow.forEach((q, k) => text(fb, `${q.w}-${q.r} ${sur(q.id).slice(0, 9)}`, 20 + (k % 4) * 88, y + 17 + Math.floor(k / 4) * 10, DIM, { shadow: INK })); }
}
export function manhattan(fb: FB, m: MatchState, i: Innings, prev?: Innings) {
  head(fb, m, i, '  RUNS PER OVER'); const n = Math.max(10, m.cfg.format === 'od' ? m.cfg.overs : i.overs.length), w = Math.min(22, (W - 60) / n), base = 182, mx = Math.max(12, ...i.overs, ...(prev?.overs ?? [])), k = 128 / mx;
  for (let r = 0; r <= mx; r += mx > 24 ? 10 : 5) { fb.rect(34, base - r * k, W - 54, 1, rgb(0x2c3868)); text(fb, String(r), 30, base - r * k - 3, DIM, { align: 2 }); }
  let b = 0; i.overs.forEach((r, o) => { const x = 36 + o * w; if (prev?.overs[o] !== undefined) fb.rect(x + w * 0.55, base - prev.overs[o] * k, Math.max(1, w * 0.35), prev.overs[o] * k, rgb(0x6878a8)); const h = r * k; if (h > 0) fb.grad(x, base - h, Math.max(1, w * (prev ? 0.5 : 0.8)), h, 0xffd860, 0xd06818, 4); b += 6; i.fow.filter(f => Math.floor((f.balls - 1) / 6) === o).forEach((_, q) => { fb.disc(x + w * 0.35, base - h - 5 - q * 6, 2.6, 2.6, rgb(0xf04030)); }); }); fb.rect(34, base, W - 54, 1, WHITE); text(fb, 'OVERS', W / 2, base + 5, DIM, { align: 1 }); if (prev) text(fb, `GREY: ${team(m, prev.bat).code}`, W - 22, base + 5, rgb(0x8898c8), { align: 2 }); void b;
}
export { AMBER, CRIM, logo, ramp };
