import { phases } from './sim/bowling';
import { App } from './engine/app';
import * as menus from './game/menus';
import * as screens from './game/match-screens';
import { MatchScene } from './game/match-scene';
import { crane, paint } from './game/scenery';
import * as wc from './game/wc';
import * as store from './engine/store';
import { autoStep, createMatch, setupBall } from './sim/match';
import { BallSim } from './sim/ball';
import { Rng } from './core/rng';
import { View3 } from './three/view';
import { goldenHashes } from '../tools/golden';
import * as audio from './audio/audio';
import * as P from './art/poses';
import { TEAMS } from './data/teams';
import * as scenery from './game/scenery';
import * as arena from './play/home';
import * as chase from './play/chase';
import * as stages from './play/stages';
import * as progress from './play/progress';
import * as tour from './play/tour';
import * as powers from './play/powers';
import * as grounds from './data/grounds';
import './style.css';
import './play/play.css';

menus.door.home = () => new arena.HomeScene(); arena.link(() => new menus.MainMenu(), () => new menus.SettingsScene());
const root = document.getElementById('game')!, load = document.getElementById('load')!, bar = load.querySelector('i')!, say = load.querySelector('p')!;
// the physics must be the same in every browser, with or without a graphics card: the browser tests ask for it here
Object.assign(window, { __physics: goldenHashes });
async function boot() {
  audio.preload();
  let v3: View3; try { v3 = new View3(document.createElement('canvas')); } catch (e) { console.error(e); say.textContent = 'This game draws in 3D, and this browser has 3D graphics switched off. Turn on hardware acceleration, or try another browser.'; return; }
  const F = document.fonts, fonts = Promise.all(['500 20px', '600 20px', '700 20px', 'italic 700 20px'].map(f => F.load(`${f} "Barlow Condensed"`).catch(() => null))), tick = setInterval(() => { bar.style.width = `${Math.round(8 + v3.progress * 84)}%`; }, 60);
  try { await fonts; await v3.loading; } catch (e) { console.error(e); clearInterval(tick); say.textContent = 'Some of the game did not arrive. Check your connection, then reload the page.'; return; }
  clearInterval(tick); bar.style.width = '96%'; const app = new App(root, v3); app.requality(); app.backdrop = v => { crane(v, performance.now() / 1000); paint(v); };
  // used by the automated browser tests
  Object.assign(window, { __cl: app, __dev: { menus, screens, MatchScene, wc, store, createMatch, setupBall, autoStep, Rng, BallSim, phases, settings: store.settings, poses: P, teams: TEAMS, scenery, goldenHashes, audio, arena, chase, stages, progress, tour, powers, grounds } });
  // what the playtest runner may ask; development only
  if (import.meta.env.DEV) Object.assign(window, { render_game_to_text: () => { const t = app.top as unknown as { constructor: { name: string }; phase?: string; m?: { innings: { runs: number; balls: number }[] } }; const i = t?.m?.innings.at(-1); return JSON.stringify({ screen: t?.constructor.name.replace(/^_/, '') ?? '', phase: t?.phase ?? '', bowled: (i?.balls ?? 0) > 0, quality: v3.lens.level }); } });
  await new Promise(r => setTimeout(r, 30)); app.set(new menus.TitleScene(), false); app.start(); requestAnimationFrame(() => requestAnimationFrame(() => { load.classList.add('done'); setTimeout(() => load.remove(), 700); }));
}
void boot();
if ('serviceWorker' in navigator && import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === '127.0.0.1') && !import.meta.env.VITE_SINGLE) window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active?.postMessage(performance.getEntriesByType('resource').map(e => e.name).filter(n => n.startsWith(location.origin)))).catch(() => { /* offline play is optional */ }); });
