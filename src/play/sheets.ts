import type { Go } from './chase';
import { bolt, el, hex, num, press, put, star } from './dom';
import { BATS, me, Run, streakNow, today, topFloor, TRIES, type Bat } from './progress';
import { daily, dayNo, floor, FLOORS, Stage, sudden } from './stages';
import { sfx } from '../audio/audio';
// The cards that come up over the picture: paused, and how it went.
const LINK = 'https://ankuranwekar-dev.github.io/crease-lightning/';
export const starRow = (n: number, of = 3) => `<span class="stars" aria-label="${n} of ${of} stars">${Array.from({ length: of }, (_, i) => star.replace('class="star"', `class="star${i < n ? ' on' : ''}"`)).join('')}</span>`;
export const goals = (s: Stage) => (s.kind === 'sudden' ? [] : ['Win the chase', 'Lose no wicket', `Win with ${s.spare} ball${s.spare === 1 ? '' : 's'} left`]);
export function pauseSheet(st: Stage, f: { resume: () => void; again: () => void; home: () => void }): HTMLElement {
  const e = el(`<div class="card pause-card"><h2>Paused</h2><p class="nm"></p><ul class="goals">${goals(st).map(g => `<li>${star}<span>${g}</span></li>`).join('')}</ul><button class="go">Carry on</button><button class="alt again">Start again</button><button class="alt home">Leave</button></div>`); put(e.querySelector('.nm'), st.name);
  press(e.querySelector('.go'), f.resume); press(e.querySelector('.again'), f.again); press(e.querySelector('.home'), f.home); if (st.kind === 'daily') e.querySelector('.again')!.remove(); return e;
}
export interface News { short: number; team: string; overs: number; day: string; first: boolean; news: { best: boolean; bat: Bat | null; streak: boolean } }
const SYM: Record<string, string> = { '0': '⚫', '1': '🔵', '2': '🔵', '3': '🔵', '4': '🟢', '6': '🟡', W: '🔴' };
export function shareText(st: Stage, r: Run, n: News): string {
  const head = st.kind === 'daily' ? `Crease Lightning, day ${dayNo(n.day)}` : st.kind === 'tower' ? `Crease Lightning, floor ${st.floor} of ${FLOORS}` : 'Crease Lightning, Sudden Death', what = st.kind === 'sudden' ? `${r.runs} runs, ${n.overs} over${n.overs === 1 ? '' : 's'} survived` : r.won ? `Won it with ${r.left} ball${r.left === 1 ? '' : 's'} left ${'⭐'.repeat(r.stars)}` : `${n.short} short of ${st.need}`;
  return `${head}\n${what}\n${r.marks.map(m => SYM[m] ?? '⚪').join('')}\n${streakNow(n.day) > 1 && st.kind === 'daily' ? `⚡ ${streakNow(n.day)} days in a row\n` : ''}${LINK}`;
}
export async function share(text: string, say: (s: string) => void) { try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); say('Copied'); } catch (e) { if ((e as Error).name !== 'AbortError') say('Could not copy here'); } }
export function resultSheet(st: Stage, r: Run, n: News, go: Go): HTMLElement {
  const sd = st.kind === 'sudden', won = r.won, left = st.kind === 'daily' ? TRIES - today(n.day).tries : 0, title = sd ? `${r.runs} runs` : won ? (r.left ? `Won with ${r.left} ball${r.left === 1 ? '' : 's'} left` : 'Won off the last ball') : n.short === 1 ? 'One run short' : `${n.short} runs short`;
  const what = sd ? (n.news.best ? `Your best yet. You lasted ${n.overs} full over${n.overs === 1 ? '' : 's'}` : `You lasted ${n.overs} full over${n.overs === 1 ? '' : 's'}. Your best is ${me.sudden.runs}`) : st.kind === 'tower' ? (won ? (st.floor === FLOORS ? 'You are at the top of the tower' : `Floor ${st.floor} is lit`) : `Floor ${st.floor} stays dark for now`) : won ? 'Come back tomorrow for the next one' : left > 0 ? `${left} ${left === 1 ? 'try' : 'tries'} left today` : 'A new chase starts at midnight';
  const e = el(`<div class="card res ${won || (sd && n.news.best) ? 'won' : 'lost'}"><h2></h2>${sd ? '' : starRow(r.stars)}<p class="what"></p><div class="marks">${r.marks.map(m => `<i class="${m === 'W' ? 'w' : m === '4' ? 'f' : m === '6' ? 's' : m === '0' ? 'z' : 'r'}">${m === '0' ? '' : m}</i>`).join('')}</div>
    ${sd ? '' : `<ul class="goals">${goals(st).map((g, i) => `<li class="${(i === 0 ? won : i === 1 ? won && r.wkts === 0 : won && r.left >= st.spare) ? 'on' : ''}">${star}<span>${g}</span></li>`).join('')}</ul>`}
    <p class="volts">${bolt}<b></b><span>volts</span></p><div class="news"></div><button class="go"></button><div class="two"><button class="alt share">Share</button><button class="alt home">Home</button></div></div>`);
  put(e.querySelector('h2'), title); put(e.querySelector('.what'), what); put(e.querySelector('.volts b'), num(r.volts)); const N = e.querySelector('.news')!; if (n.news.bat) N.appendChild(el(`<p style="--c:${hex(n.news.bat.c)}"><i></i>New bat: ${n.news.bat.name}</p>`)); if (n.news.streak && me.streak.n > 1) N.appendChild(el(`<p style="--c:#ffd21e"><i></i>${me.streak.n} days in a row</p>`)); if (n.first && st.boss) N.appendChild(el('<p style="--c:#ff6a4a"><i></i>Boss beaten</p>'));
  const G = e.querySelector<HTMLElement>('.go')!; let next: () => void;
  if (sd) { G.textContent = 'Go again'; next = () => go.play(sudden(1 + Math.floor(Math.random() * 9e5))); } else if (st.kind === 'tower') { if (won && st.floor! < FLOORS) { G.textContent = `Floor ${st.floor! + 1}`; next = () => go.play(floor(st.floor! + 1)); } else { G.textContent = won ? 'Play it again' : 'Try again'; next = () => go.play(st); } }
  else if (left > 0 && !(won && r.stars === 3)) { G.textContent = won ? 'Improve it' : 'Try again'; next = () => go.play(daily(n.day)); } else { const t = topFloor(); G.textContent = `Tower, floor ${t}`; next = () => go.play(floor(t)); }
  press(G, () => { sfx('ok'); next(); }); press(e.querySelector('.home'), go.home); const S = e.querySelector('.share')!; press(S, () => { void share(shareText(st, r, n), s => { put(S, s); setTimeout(() => put(S, 'Share'), 1600); }); });
  let k = 0; e.querySelectorAll<HTMLElement>('.res > .stars .star.on').forEach((s, i) => { s.style.animationDelay = `${0.35 + i * 0.28}s`; k++; }); for (let i = 0; i < k; i++) setTimeout(() => sfx('tick', 1), 380 + i * 280); void BATS; return e;
}
