import { App } from './engine/app';
import * as menus from './game/menus';
import * as screens from './game/match-screens';
import { MatchScene } from './game/match-scene';
import * as wc from './game/wc';
import * as store from './engine/store';
import { createMatch, setupBall } from './sim/match';
import { BallSim } from './sim/ball';
import { goldenHashes } from '../tools/golden';
import './style.css';

const root = document.getElementById('game')!;
const app = new App(root);
// used by the automated browser tests
Object.assign(window, { __cl: app, __dev: { menus, screens, MatchScene, wc, store, createMatch, setupBall, BallSim, settings: store.settings, goldenHashes } });
app.set(new menus.TitleScene(), false);
app.start();
if ('serviceWorker' in navigator && import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === '127.0.0.1') && !import.meta.env.VITE_SINGLE) navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active?.postMessage(performance.getEntriesByType('resource').map(e => e.name).filter(n => n.startsWith(location.origin)))).catch(() => { /* offline play is optional */ });
