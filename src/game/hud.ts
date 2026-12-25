import { FB, hexCss, INK, mixHex, rgb, W, WHITE } from '../engine/fb';
import { bigText, text, textW, wrap } from '../engine/font';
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

const shirt = (h: number) => (h === 0x1d2228 ? 0x2a8f88 : h), lum = (h: number) => 0.3 * ((h >> 16) & 255) + 0.59 * ((h >> 8) & 255) + 0.11 * (h & 255);
/** The score strip: along the bottom, or along the top when thumbs need the bottom. */
export function scoreBar(fb: FB, m: MatchState, up = false) {
  const i = inn(m), t = team(m, i.bat), y = up ? fb.t + 3 : fb.b - 18, x = W / 2 - 190, w = 380, h = 15, c = shirt(t.kit.shirt), ink = lum(c) > 150 ? INK : WHITE; fb.panel(x, y, w, h, 0x18254a, 0x0a1126, 3, 0.94);
  fb.clip(x, y, w, h); fb.poly([x, y, x + 95, y, x + 89, y + h, x, y + h], rgb(c)); fb.poly([x + 95, y, x + 97, y, x + 91, y + h, x + 89, y + h], rgb(0xffd21e)); fb.clip(); text(fb, t.code, x + 6, y + 4, ink, { weight: 700 }); text(fb, scoreStr(i), x + 28, y + 2.7, ink, { size: 12.4, weight: 700 }); text(fb, oversStr(i.balls), x + 86, y + 4.4, ink, { align: 2, size: 8.4 });
  const one = (id: string, X: number, on: boolean) => { if (!id) return; const b = i.bats[id]; if (on) fb.poly([X - 5, y + 5, X - 1.5, y + 7.5, X - 5, y + 10], GOLD); const W1 = text(fb, sur(id), X + 1, y + 4, on ? WHITE : rgb(0xaab4d2), { max: 58 }); const w2 = text(fb, String(b.r), X + W1 + 5, y + 4, on ? GOLD : rgb(0xd8cf9a), { weight: 700 }); text(fb, String(b.b), X + W1 + 7 + w2, y + 5.6, rgb(0x93a0c4), { size: 7 }); };
  one(i.on[0], x + 105, true); one(i.on[1], x + 194, false);
  if (i.bowler) { const b = i.bowls[i.bowler]; fb.rect(x + 281, y + 3, 0.6, 9, rgb(0x4a5a90)); const w1 = text(fb, sur(i.bowler), x + 287, y + 4, CYAN, { max: 54 }); text(fb, `${b.w}-${b.r}`, x + 292 + w1, y + 4, WHITE, { weight: 700 }); }
}
/** This over, ball by ball. */
export function overTag(fb: FB, m: MatchState, up = false) { const o = inn(m).over.slice(-9); if (!o.length) return; const d = 10.5, w = o.length * d, y = up ? fb.t + 26 : fb.b - 25.5; let x = W / 2 + 190 - w + d / 2 - 1; for (const s of o) { const k = s === 'W' ? 0xd42a34 : s === '4' ? 0x1c7fd0 : s === '6' ? 0x7a3cc8 : 0x141d38; fb.disc(x, y, 4.7, 4.7, rgb(k), 0.95); text(fb, s === '0' ? '\u2022' : s, x + 0.1, y - 2.7, s === '0' ? rgb(0x93a0c4) : WHITE, { align: 1, size: s.length > 1 ? 6 : 7.6, weight: 700, raw: true }); x += d; } }
/** Chase, lead or day information above the strip. */
export function situation(m: MatchState): string {
  const i = inn(m);
  if (m.cfg.format === 'od') { if (i.target === null) return i.balls > 5 ? `RUN RATE ${rate(i.runs, i.balls)}` : ''; const need = i.target - i.runs, left = m.cfg.overs * 6 - i.balls; return need > 0 ? `NEED ${need} OFF ${left}  RATE ${rate(need, left)}` : ''; }
  const L = lead(m), d = `DAY ${m.day}`; if (i.target !== null) return `${d}  NEED ${Math.max(0, i.target - i.runs)} TO WIN`; if (m.innings.length === 1) return d; return `${d}  ${L === 0 ? 'SCORES LEVEL' : L > 0 ? `LEAD BY ${L}` : `TRAIL BY ${-L}`}`;
}
export function tag(fb: FB, s: string, x: number, y: number, c: [number, number] = STEEL, align: 0 | 1 | 2 = 0) { if (!s) return; const w = textW(s, { size: 8.6 }) + 12; x = align === 2 ? x - w : align === 1 ? x - w / 2 : x; bar(fb, x, y, w, 11, ...c); text(fb, s, x + 6, y + 2.5, WHITE, { size: 8.6 }); }
export function speedGun(fb: FB, kmh: number, k: number) { const e = 1 - (1 - Math.min(1, k * 4)) ** 3, x = fb.r - 78 * e, y = 40; bar(fb, x, y, 70, 24, 0x18254a, 0x0a1126); text(fb, 'KM/H', x + 64, y + 3.4, DIM, { align: 2, size: 7 }); bigText(fb, kmh.toFixed(0), x + 7, y + 5, 0xffffff, 0xffd21e, 1, { shadow: false }); text(fb, `${(kmh / 1.609).toFixed(0)} MPH`, x + 64, y + 13, rgb(0xd0d8ee), { align: 2, size: 8 }); }
export function caption(fb: FB, l: { v: 'B' | 'D'; s: string }, y: number) { const o = { raw: true, size: 9.4, weight: 500 } as const, ls = wrap(l.s, 250, o).slice(0, 2), w = Math.max(...ls.map(s => textW(s, o)), 60) + 18, x = W / 2 - w / 2, h = 13.5 + ls.length * 10.2; fb.panel(x, y, w, h, 0x070b16, 0x070b16, 3, 0.66); text(fb, VOICES[l.v], W / 2, y + 3.4, l.v === 'B' ? CYAN : GOLD, { align: 1, size: 6.8 }); ls.forEach((s, i) => text(fb, s, W / 2, y + 12 + i * 10.2, WHITE, { ...o, align: 1 })); }
export function banner(fb: FB, s: string, t: number, c: [number, number], sub = '') {
  const e = 1 - (1 - Math.min(1, t * 4)) ** 3, y = 80, h = 40, cx = W / 2, w = (fb.fr - fb.fl) * e; fb.shade(cx - w / 2, y + h, w, 3, INK, 0.25); fb.grad(cx - w / 2, y, w, h, ...c, 0, 0.92); fb.rect(cx - w / 2, y, w, 0.9, rgb(0xffd21e)); fb.rect(cx - w / 2, y + h - 0.9, w, 0.9, rgb(0xffd21e)); if (e < 0.5) return; const pop = 1 + 0.5 * Math.max(0, 1 - t * 5) ** 2, g = fb.g; g.save(); g.translate(cx, y + h / 2); g.scale(pop, pop); g.translate(-cx, -(y + h / 2)); bigText(fb, s, cx, y + (sub ? 5 : 9), 0xffffff, 0xfff0b0, 1.55, { align: 1 }); g.restore(); fb.setFont({ size: 1 }); if (sub) text(fb, sub, cx, y + 29.5, WHITE, { align: 1 });
}
export function lowerThird(fb: FB, title: string, sub: string, t: number, c: [number, number] = NAVY, right = '') { const e = 1 - (1 - Math.min(1, t * 3.4)) ** 3, x = W / 2 - 165 - 60 * (1 - e), y = fb.touch ? 150 : 156, g = fb.g; g.globalAlpha = e; fb.panel(x, y, 330, 18, ...c, 2.5, 0.96); fb.poly([x, y, x + 5, y, x + 5, y + 33, x, y + 33], rgb(0xffd21e)); text(fb, title, x + 13, y + 4.3, WHITE, { size: 12, weight: 700, max: right ? 210 : 306 }); if (right) text(fb, right, x + 322, y + 5.4, GOLD, { align: 2 }); fb.panel(x + 5, y + 18, 325, 15, 0xf4f6fb, 0xe2e7f2, 1.5, 0.97); text(fb, sub, x + 13, y + 22, INK, { max: 306 }); g.globalAlpha = 1; }
/** Overhead map with every fielder: small, but you always know where the gaps are. */
export function radar(fb: FB, sim: BallSim, x = W - 62, y = 6, r = 27) {
  const g = sim.s.ground, k = r / Math.max(g.rx, g.ry); fb.disc(x + r, y + r, g.rx * k + 2.4, g.ry * k + 2.4, rgb(0x070b16), 0.6); fb.disc(x + r, y + r, g.rx * k, g.ry * k, rgb(0x2f6b34), 0.92); fb.ring(x + r, y + r, 27.4 * k, 33 * k, WHITE, 0.4, 0.4); fb.rect(x + r - 0.9, y + r - 10.06 * k, 1.8, 20.12 * k, rgb(0xd8c79c));
  const P = (wx: number, wy: number): [number, number] => [x + r - wx * k, y + r + (wy - CY) * k]; for (const f of sim.fielders) { const [a, b] = P(f.x, f.y); fb.disc(a, b, 1.25, 1.25, rgb(0xffd21e)); } for (const q of sim.runners) { const [a, b] = P(0, q.y); fb.disc(a, b, 1.2, 1.2, rgb(0x6cc8ff)); } const [a, b] = P(sim.ball.x, sim.ball.y); fb.disc(a, b, 1.7, 1.7, INK); fb.disc(a, b, 1.15, 1.15, WHITE);
}
/** Rhythm meter. pos and sweet zone in -1..1 across the bar. */
export function meter(fb: FB, pos: number, a: number, b: number, tapped: number | null) {
  const w = 200, x = W / 2 - w / 2, y = fb.touch ? 160 : fb.b - 38, X = (v: number) => x + ((v + 1) / 2) * w; fb.panel(x - 4, y - 4, w + 8, 17, 0x0a1126, 0x0a1126, 4, 0.88); fb.panel(x, y, w, 9, 0x2a3a6a, 0x1c2850, 2); fb.rect(X(b), y, X(1) - X(b), 9, rgb(0xb82a34)); fb.rect(X(a) - 9, y, X(b) - X(a) + 18, 9, rgb(0xf2b312)); fb.rect(X(a), y, X(b) - X(a), 9, rgb(0x3fcf74)); text(fb, 'NO BALL', X(1) - 3, y + 1.4, WHITE, { align: 2, size: 7.4 }); const p = tapped ?? pos; fb.panel(X(p) - 1.6, y - 3.5, 3.2, 16, 0xffffff, tapped === null ? 0xffffff : 0xffd21e, 1.4);
}
export function timingBar(fb: FB, ms: number, good: number, perfect: number, grade: string) { // how the last press compared with the ball
  const w = 124, x = W / 2 - w / 2, y = fb.touch ? 178 : fb.b - 34, R = good * 2.2, X = (v: number) => x + w / 2 + (Math.max(-R, Math.min(R, v)) / R) * (w / 2); fb.panel(x - 28, y - 14, w + 56, 25, 0x0a1126, 0x0a1126, 4, 0.82); fb.panel(x, y, w, 6, 0x8a2a34, 0x8a2a34, 2); fb.rect(X(-good), y, X(good) - X(-good), 6, rgb(0xf2b312)); fb.rect(X(-perfect), y, X(perfect) - X(-perfect), 6, rgb(0x3fcf74)); fb.panel(X(-ms) - 1.3, y - 2.5, 2.6, 11, 0xffffff, 0xffffff, 1.2);
  text(fb, 'EARLY', x - 4, y - 0.2, DIM, { align: 2, size: 7.6 }); text(fb, 'LATE', x + w + 4, y - 0.2, DIM, { size: 7.6 }); text(fb, grade.toUpperCase(), W / 2, y - 10.5, grade === 'perfect' ? GREEN : grade === 'good' ? GOLD : RED, { align: 1, weight: 700 });
}
export function safety(fb: FB, s: number, running: boolean) { const c = s > 0.45 ? 0x3fcf74 : s > 0.05 ? 0xf2b312 : 0xe03c34, l = s > 0.45 ? 'SAFE' : s > 0.05 ? 'RISKY' : 'NO!', y = fb.touch ? 186 : fb.b - 36; fb.panel(W / 2 - 38, y, 76, 14, 0x0a1126, 0x0a1126, 4, 0.88); fb.disc(W / 2 - 28, y + 7, 3.6, 3.6, rgb(c)); text(fb, `${running ? 'AGAIN' : 'RUN'}: ${l}`, W / 2 - 20, y + 3.6, rgb(c), { weight: 700 }); }
/** The big screen at the ground. */
export function board(c: HTMLCanvasElement, m: MatchState, shout: string) {
  const g = c.getContext('2d')!, i = inn(m), t = team(m, i.bat), F = (s: number, w = 700, it = false) => `${it ? 'italic ' : ''}${w} ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`, w = c.width, h = c.height; g.fillStyle = '#060a18'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle';
  if (shout) { g.fillStyle = shout === 'SIX!' ? '#c02430' : '#15766f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd21e'; g.font = F(340, 700, true); g.textAlign = 'center'; g.fillText(shout, w / 2, h / 2 + 14); return; }
  g.fillStyle = hexCss(shirt(t.kit.shirt)); g.fillRect(0, 0, w, 120); g.fillStyle = lum(shirt(t.kit.shirt)) > 150 ? '#070b16' : '#fff'; g.font = F(86); g.textAlign = 'left'; g.fillText(t.name.toUpperCase(), 34, 66); g.textAlign = 'right'; g.fillText(scoreStr(i), w - 34, 66); g.fillStyle = '#ffd21e'; g.fillRect(0, 120, w, 8);
  g.font = F(62, 600); const row = (id: string, y: number, on: boolean) => { if (!id) return; g.fillStyle = on ? '#fff' : '#a8b4d4'; g.textAlign = 'left'; g.fillText(sur(id), 34, y); g.textAlign = 'right'; g.fillText(`${i.bats[id].r}  (${i.bats[id].b})`, w - 34, y); }; row(i.on[0], 186, true); row(i.on[1], 262, false); if (i.bowler) { const b = i.bowls[i.bowler]; g.fillStyle = '#86dcff'; g.textAlign = 'left'; g.fillText(sur(i.bowler), 34, 344); g.textAlign = 'right'; g.fillText(`${b.w}-${b.r}`, w - 34, 344); } g.fillStyle = '#ffd21e'; g.textAlign = 'left'; g.fillText(`OVERS ${oversStr(i.balls)}`, 34, 430); g.textAlign = 'right'; g.fillText(i.target !== null ? `TARGET ${i.target}` : `RATE ${rate(i.runs, i.balls)}`, w - 34, 430);
}

// --- full-screen cards ----------------------------------------------------------------------------------------
const head = (fb: FB, m: MatchState, i: Innings, s: string) => { const t = team(m, i.bat), hx = mixHex(shirt(t.kit.shirt), 0x0a1126, 0.35); bar(fb, 14, 6, W - 28, 16, hx, mixHex(hx, 0x000000, 0.4)); text(fb, t.name.toUpperCase() + s, 22, 11, WHITE, { shadow: INK }); text(fb, `${scoreStr(i)}  (${oversStr(i.balls)})`, W - 22, 11, WHITE, { align: 2, shadow: INK }); };
export function battingCard(fb: FB, m: MatchState, i: Innings) {
  head(fb, m, i, m.innings.filter(q => q.bat === i.bat).indexOf(i) ? ' - 2ND INNINGS' : ''); let y = 26; const hl = i.on;
  for (const id of i.order) { const b = i.bats[id], live = !i.done && hl.includes(id); fb.panel(14, y, W - 28, 12, live ? 0x2a4488 : 0x0c1430, live ? 0x2a4488 : 0x0c1430, 1.5, 0.82); const c = b.out ? rgb(0xc0c8e0) : b.in ? WHITE : rgb(0x7078a0); text(fb, nm(id), 20, y + 3, c, { shadow: INK }); text(fb, howOutText(b, sur), 140, y + 2.8, b.out ? DIM : GREEN, { max: 156, size: 8.8 }); if (b.in) { text(fb, String(b.r), 330, y + 3, GOLD, { align: 2, shadow: INK }); text(fb, String(b.b), W - 20, y + 3, DIM, { align: 2, shadow: INK }); } y += 13; }
  const e = i.ex, T = e.wide + e.noball + e.bye + e.legbye; text(fb, `EXTRAS ${T}  (B${e.bye} LB${e.legbye} W${e.wide} NB${e.noball})`, 20, y + 4, DIM, { shadow: INK }); text(fb, `RATE ${rate(i.runs, i.balls)}`, W - 20, y + 4, DIM, { align: 2, shadow: INK });
  if (i.fow.length) { text(fb, 'FALL: ' + i.fow.map(f => `${f.w}-${f.r}`).join('  '), 20, y + 15, rgb(0x9fabc8), { max: W - 44 }); }
}
export function bowlingCard(fb: FB, m: MatchState, i: Innings) {
  const f = team(m, (1 - i.bat) as 0 | 1); head(fb, m, i, ''); bar(fb, 14, 26, W - 28, 13, ...TEAL); text(fb, `${f.name.toUpperCase()} BOWLING`, 22, 29, WHITE, { shadow: INK }); const cx = [222, 250, 284, 314, 358]; ['O', 'M', 'R', 'W', 'ECON'].forEach((s, k) => text(fb, s, cx[k], 29, GOLD, { align: 2, shadow: INK }));
  let y = 43; for (const id of i.bowlOrder.slice(0, 9)) { const b = i.bowls[id]; fb.panel(14, y, W - 28, 13, id === i.bowler ? 0x2a4488 : 0x0c1430, id === i.bowler ? 0x2a4488 : 0x0c1430, 1.5, 0.82); text(fb, nm(id), 20, y + 3, WHITE, { shadow: INK }); [oversStr(b.balls), String(b.m), String(b.r), String(b.w), rate(b.r, b.balls)].forEach((s, k) => text(fb, s, cx[k], y + 3, k === 3 ? GOLD : WHITE, { align: 2, shadow: INK })); y += 14; }
  if (i.fow.length) { text(fb, 'FALL OF WICKETS', 20, y + 6, GOLD, { shadow: INK }); i.fow.forEach((q, k) => text(fb, `${q.w}-${q.r} ${sur(q.id).slice(0, 9)}`, 20 + (k % 4) * 88, y + 17 + Math.floor(k / 4) * 10, DIM, { shadow: INK })); }
}
export function manhattan(fb: FB, m: MatchState, i: Innings, prev?: Innings) {
  head(fb, m, i, '  RUNS PER OVER'); const n = Math.max(10, m.cfg.format === 'od' ? m.cfg.overs : i.overs.length), w = Math.min(22, (W - 60) / n), base = 182, mx = Math.max(12, ...i.overs, ...(prev?.overs ?? [])), k = 128 / mx;
  for (let r = 0; r <= mx; r += mx > 24 ? 10 : 5) { fb.rect(34, base - r * k, W - 54, 1, rgb(0x2c3868)); text(fb, String(r), 30, base - r * k - 3, DIM, { align: 2 }); }
  let b = 0; i.overs.forEach((r, o) => { const x = 36 + o * w; if (prev?.overs[o] !== undefined) fb.rect(x + w * 0.55, base - prev.overs[o] * k, Math.max(1, w * 0.35), prev.overs[o] * k, rgb(0x6878a8)); const h = r * k; if (h > 0) fb.grad(x, base - h, Math.max(1, w * (prev ? 0.5 : 0.8)), h, 0xffd860, 0xd06818, 4); b += 6; i.fow.filter(f => Math.floor((f.balls - 1) / 6) === o).forEach((_, q) => { fb.disc(x + w * 0.35, base - h - 5 - q * 6, 2.6, 2.6, rgb(0xf04030)); }); }); fb.rect(34, base, W - 54, 1, WHITE); text(fb, 'OVERS', W / 2, base + 5, DIM, { align: 1 }); if (prev) text(fb, `GREY: ${team(m, prev.bat).code}`, W - 22, base + 5, rgb(0x8898c8), { align: 2 }); void b;
}
export { AMBER, CRIM, logo };
