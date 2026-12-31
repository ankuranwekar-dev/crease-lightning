import { kindOf, type Go } from './chase';
import type { Player } from '../core/types';
import type { Live } from '../sim/match';
import { inn, oversStr } from '../sim/rules';
import { playerById, teamById } from '../data/teams';
import { bolt, el, hex, num, press, put, star } from './dom';
import { BATS, jobOpen, keepMe, me, Run, TourNews, streakNow, today, topFloor, TRIES, type Bat } from './progress';
import { daily, dayNo, floor, FLOORS, LEVELS, matchStage, OVERS, Stage, sudden } from './stages';
import { sfx } from '../audio/audio';
import { brief, missionById, MISSIONS, missionStage, plural, starsFor, STOPS, type Mission, type Verdict } from './tour';
import { powerById } from './powers';
// The cards that come up over the picture: paused, and how it went.
const LINK = 'https://ankuranwekar-dev.github.io/crease-lightning/';
export const starRow = (n: number, of = 3) => `<span class="stars" aria-label="${n} of ${of} stars">${Array.from({ length: of }, (_, i) => star.replace('class="star"', `class="star${i < n ? ' on' : ''}"`)).join('')}</span>`;
export const goals = (s: Stage) => (s.kind === 'sudden' || s.kind === 'match' ? [] : s.kind === 'tour' ? tourGoals(missionById(s.mission!)) : ['Win the chase', 'Lose no wicket', `Win with ${s.spare} ball${s.spare === 1 ? '' : 's'} left`]);
export function pauseSheet(st: Stage, f: { resume: () => void; again: () => void; home: () => void }): HTMLElement {
  const e = el(`<div class="card pause-card"><h2>Paused</h2><p class="nm"></p><ul class="goals">${goals(st).map(g => `<li>${star}<span>${g}</span></li>`).join('')}</ul><button class="go">Carry on</button><button class="alt again">Start again</button><button class="alt home">Leave</button></div>`); put(e.querySelector('.nm'), st.name);
  press(e.querySelector('.go'), f.resume); press(e.querySelector('.again'), f.again); press(e.querySelector('.home'), f.home); if (st.kind === 'daily') e.querySelector('.again')!.remove(); if (st.kind === 'tour') put(e.querySelector('.nm'), brief(missionById(st.mission!))); return e;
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

// --- matches ----------------------------------------------------------------------------------------------------------------------
const last = (id: string) => playerById(id).name.split(' ').slice(1).join(' '), many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** both sides' cards in four lines: best two with the bat, best two with the ball */
function card(L: Live, k: number): string {
  const i = L.m.innings[k]; if (!i) return ''; const t = teamById(L.m.cfg.teams[i.bat]), B = Object.values(i.bats).filter(b => b.b || b.out).sort((a, b) => b.r - a.r).slice(0, 2), W = Object.values(i.bowls).filter(b => b.balls).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 2);
  return `<section class="inn"><header><b>${t.name}</b><strong>${i.runs}/${i.wkts}</strong><span>${oversStr(i.balls)} ov</span></header><div><ul>${B.map(b => `<li><span>${last(b.id)}</span><b>${b.r}${b.out ? '' : '*'}</b><small>${b.b}</small></li>`).join('')}</ul><ul>${W.map(b => `<li><span>${last(b.id)}</span><b>${b.w}-${b.r}</b><small>${oversStr(b.balls)}</small></li>`).join('')}</ul></div></section>`;
}
export function breakSheet(L: Live, on: () => void): HTMLElement {
  const i = inn(L.m), next = L.m.cfg.teams[1 - i.bat], mine = 1 - i.bat === L.m.cfg.human, e = el(`<div class="card brk"><h2></h2><p class="what"></p>${card(L, 0)}<button class="go"></button></div>`); put(e.querySelector('h2'), `${i.runs + 1} to win`); put(e.querySelector('.what'), mine ? `You bat now. ${many(L.m.cfg.overs, 'over')}, ${many(L.m.cfg.wickets ?? 10, 'wicket')}.` : `Now bowl. Keep ${teamById(next).name} to ${i.runs} or fewer.`); put(e.querySelector('.go'), mine ? 'Bat' : 'Bowl'); press(e.querySelector('.go'), on); return e;
}
export function bowlerSheet(L: Live, list: Player[], on: (id: string) => void): HTMLElement {
  const i = inn(L.m), n = Math.floor(i.balls / 6) + 1, e = el(`<div class="card pick"><h2></h2><div class="men"></div></div>`), M = e.querySelector('.men')!; put(e.querySelector('h2'), n === 1 ? 'Who opens the bowling?' : `Who bowls over ${n}?`);
  list.forEach((p, k) => { const b = i.bowls[p.id], q = el(`<button class="${k === 0 ? 'go' : ''} man"><b></b><span></span><small></small></button>`); put(q.querySelector('b'), last(p.id)); put(q.querySelector('span'), `${kindOf(p.bowl)}, ${p.r.kmh.toFixed(0)} km/h`); put(q.querySelector('small'), b ? `${b.w}-${b.r}` : ''); press(q, () => on(p.id)); M.appendChild(q); }); return e;
}
export function matchSheet(L: Live, st: Stage, r: Run, n: { best: boolean; bat: Bat | null }, go: Go): HTMLElement {
  const m = L.m, w = m.result!, them = teamById(st.op).name, title = w.winner === null ? 'A tie' : r.won ? (w.type === 'runs' ? `Won by ${many(w.margin, 'run')}` : `Won by ${many(w.margin, 'wicket')}`) : w.type === 'runs' ? `Lost by ${many(w.margin, 'run')}` : `Lost by ${many(w.margin, 'wicket')}`, lv = st.difficulty, k = OVERS.indexOf(st.overs as 2);
  const e = el(`<div class="card res mres ${r.won ? 'won' : 'lost'}"><h2></h2><p class="what"></p>${card(L, 0)}${card(L, 1)}<p class="volts">${bolt}<b></b><span>volts</span></p><div class="news"></div><button class="go"></button><div class="two"><button class="alt again"></button><button class="alt home">Home</button></div></div>`); put(e.querySelector('h2'), title); put(e.querySelector('.what'), `${st.name.charAt(0).toUpperCase() + st.name.slice(1)}, against ${them}`); put(e.querySelector('.volts b'), num(r.volts)); if (n.bat) e.querySelector('.news')!.appendChild(el(`<p style="--c:${hex(n.bat.c)}"><i></i>New bat: ${n.bat.name}</p>`)); if (n.best) e.querySelector('.news')!.appendChild(el('<p style="--c:#ffd21e"><i></i>Your best score at this length</p>'));
  const at = (s: Stage) => ({ ...s, ground: st.ground, night: st.night, pitch: st.ground ? st.pitch : s.pitch }), seed = () => 1 + Math.floor(Math.random() * 9e5), up = r.won ? (k < OVERS.length - 1 ? matchStage(lv, OVERS[k + 1], !!st.batFirst, seed(), me.team) : lv < 2 ? matchStage((lv + 1) as 1 | 2, 2, !!st.batFirst, seed(), me.team) : null) : null, same = () => go.play(at(matchStage(lv, st.overs!, !!st.batFirst, seed(), me.team)));
  const G = e.querySelector('.go')!, A = e.querySelector('.again')!; if (up) { G.textContent = `Next: ${up.overs} overs, ${LEVELS[up.difficulty].toLowerCase()}`; press(G, () => { me.pick = { ...me.pick, level: up.difficulty, overs: up.overs! }; keepMe(); sfx('ok'); go.play(at(up)); }); A.textContent = 'Play again'; press(A, same); } else { G.textContent = 'Play again'; press(G, () => { sfx('ok'); same(); }); A.textContent = st.batFirst ? 'Bowl first' : 'Bat first'; press(A, () => go.play(at(matchStage(lv, st.overs!, !st.batFirst, seed(), me.team)))); } press(e.querySelector('.home'), go.home); return e;
}

// --- World Tour ----------------------------------------------------------------------------------------------------------------
export const tourGoals = (m: Mission): string[] => starsFor(m);
const salt = () => 1 + Math.floor(Math.random() * 9e5);
export function missionSheet(m: Mission, V: Verdict, r: Run, n: TourNews, go: Go): HTMLElement {
  const won = V.done, at = MISSIONS.indexOf(m), next = MISSIONS[at + 1];
  const e = el(`<div class="card res job ${won ? 'won' : 'lost'}"><h2></h2>${starRow(r.stars)}<p class="what"></p><div class="marks">${r.marks.slice(-30).map(k => `<i class="${k === 'W' ? 'w' : k === '4' ? 'f' : k === '6' ? 's' : k === '0' ? 'z' : 'r'}">${k === '0' ? '' : k}</i>`).join('')}</div>
    <ul class="goals">${tourGoals(m).map((g, i) => `<li class="${i < r.stars ? 'on' : ''}">${star}<span>${g}</span></li>`).join('')}</ul>
    <p class="volts">${bolt}<b></b><span>volts</span></p><div class="news"></div><button class="go"></button><div class="two"><button class="alt again">Again</button><button class="alt home">Tour map</button></div></div>`);
  put(e.querySelector('h2'), won ? (m.boss ? `${m.boss} is beaten` : 'Job done') : 'Not this time'); put(e.querySelector('.what'), won ? m.name : `${m.name}. ${m.goal.k === 'defend' ? `They got there with ${V.have}` : m.goal.k === 'survive' ? `Out after ${plural(V.have, 'ball')}` : `${V.have} of ${V.of} done`}`); put(e.querySelector('.volts b'), num(r.volts));
  const N = e.querySelector('.news')!, tell = (c: string, t: string) => { const p = el(`<p style="--c:${c}"><i></i></p>`); p.appendChild(document.createTextNode(t)); N.appendChild(p); };
  for (const s of n.stops) tell('#5affa8', `New stadium open: ${STOPS[s].name}`);
  for (const p of n.powers) tell(hex(powerById(p.id).c), p.isNew ? `New power: ${powerById(p.id).name}. ${powerById(p.id).line}` : `+${p.n} ${powerById(p.id).name}`);
  for (const t of n.trophies) tell('#ffd21e', `Trophy: ${t}`);
  const G = e.querySelector<HTMLElement>('.go')!, onward = won && next && jobOpen(next.id); G.textContent = onward ? 'Next job' : won ? 'Tour map' : 'Try again';
  press(G, () => { sfx('ok'); if (onward) go.play(missionStage(next, salt())); else if (won) go.home(); else go.play(missionStage(m, salt())); }); press(e.querySelector('.again'), () => go.play(missionStage(m, salt()))); press(e.querySelector('.home'), go.home); if (!won) e.querySelector('.again')!.remove();
  let k = 0; e.querySelectorAll<HTMLElement>('.res > .stars .star.on').forEach((s, i) => { s.style.animationDelay = `${0.35 + i * 0.28}s`; k++; }); for (let i = 0; i < k; i++) setTimeout(() => sfx('tick', 1), 380 + i * 280); return e;
}
