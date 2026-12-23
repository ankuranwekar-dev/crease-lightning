// Everything you hear is synthesized live from note data and noise. No samples.
type Osc = 'square' | 'sawtooth' | 'triangle' | 'sine';
let ac: AudioContext | null = null, master: GainNode, music: GainNode, fx: GainNode, crowdG: GainNode, crowdF: BiquadFilterNode, noise: AudioBuffer, comp: DynamicsCompressorNode;
export const vol = { music: 0.6, fx: 0.9, crowd: 0.7 };
let excite = 0, base = 0, wantCrowd = 0, track: string | null = null, nextT = 0, pos = 0, timer = 0;
export const audioReady = () => !!ac && ac.state === 'running';
/** Must be called from a tap or key press: browsers keep sound locked until then. */
export function unlock() {
  try {
    if (!ac) {
      const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!A) return; ac = new A();
      comp = ac.createDynamicsCompressor(); comp.connect(ac.destination); master = ac.createGain(); master.gain.value = 0.7; master.connect(comp);
      music = ac.createGain(); music.connect(master); fx = ac.createGain(); fx.connect(master);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; d[i] = ((s >>> 8) & 0xffff) / 32768 - 1; }
      // crowd bed: filtered noise with a slow wander, always running, volume follows the match
      const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; crowdF = ac.createBiquadFilter(); crowdF.type = 'bandpass'; crowdF.frequency.value = 520; crowdF.Q.value = 0.45; crowdG = ac.createGain(); crowdG.gain.value = 0; n.connect(crowdF); crowdF.connect(crowdG); crowdG.connect(master); n.start();
      const n2 = ac.createBufferSource(); n2.buffer = noise; n2.loop = true; n2.playbackRate.value = 0.21; const f2 = ac.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 900; f2.Q.value = 1.2; const g2 = ac.createGain(); g2.gain.value = 0.5; n2.connect(f2); f2.connect(g2); g2.connect(crowdG); n2.start();
      setVolumes(); timer = window.setInterval(tick, 60); void timer;
      document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) void ac.suspend(); else void ac.resume(); });
    }
    if (ac.state !== 'running') void ac.resume();
  } catch { /* no audio on this device */ }
}
export function setVolumes() { if (!ac) return; music.gain.value = vol.music * 0.5; fx.gain.value = vol.fx; }
export function setCrowd(on: number, tension = 0) { wantCrowd = on; base = tension; }
export function cheer(a: number) { excite = Math.max(excite, a); }

function tone(f: number, t: number, d: number, type: Osc, g: number, out: GainNode = fx, slide = 0, att = 0.004) {
  if (!ac) return; const o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + d);
  v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + att); v.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(v); v.connect(out); o.start(t); o.stop(t + d + 0.03);
}
function burst(t: number, d: number, g: number, f: number, q = 1, type: BiquadFilterType = 'bandpass', out: GainNode = fx, att = 0.002) {
  if (!ac) return; const n = ac.createBufferSource(), v = ac.createGain(), b = ac.createBiquadFilter(); n.buffer = noise; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + att); v.gain.exponentialRampToValueAtTime(0.0001, t + d); n.connect(b); b.connect(v); v.connect(out); n.start(t, (t * 7.3) % 1.7); n.stop(t + d + 0.03);
}
export type Sfx = 'bat' | 'batsoft' | 'edge' | 'miss' | 'bounce' | 'pad' | 'stumps' | 'catch' | 'throw' | 'gloves' | 'step' | 'roar' | 'groan' | 'appeal' | 'clap' | 'four' | 'six' | 'move' | 'ok' | 'back' | 'swish' | 'wipe' | 'tick' | 'bad' | 'coin' | 'siren' | 'gun';
export function sfx(k: Sfx, a = 1) {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime + 0.001;
  switch (k) {
    case 'bat': burst(t, 0.05, 1.0 * a, 1900, 1.2); tone(410, t, 0.07, 'triangle', 0.9 * a, fx, 0.55); tone(1180, t, 0.03, 'square', 0.25 * a); break; // willow: a short crack with body
    case 'batsoft': burst(t, 0.035, 0.45 * a, 900, 1); tone(260, t, 0.06, 'triangle', 0.5 * a, fx, 0.6); break;
    case 'edge': burst(t, 0.025, 0.6 * a, 3200, 2.5); tone(900, t, 0.025, 'triangle', 0.35 * a); break;
    case 'miss': case 'swish': burst(t, 0.16, 0.22 * a, 1500, 0.9, 'bandpass', fx, 0.06); break;
    case 'bounce': burst(t, 0.05, 0.4 * a, 320, 0.8, 'lowpass'); tone(130, t, 0.07, 'sine', 0.5 * a, fx, 0.5); break;
    case 'pad': burst(t, 0.07, 0.7 * a, 420, 0.8, 'lowpass'); tone(110, t, 0.09, 'sine', 0.6 * a, fx, 0.6); break;
    case 'stumps': [0, 0.03, 0.075, 0.13].forEach((d, i) => { tone(1250 - i * 170, t + d, 0.07, 'triangle', 0.5); burst(t + d, 0.03, 0.55, 2400, 3); }); tone(190, t, 0.12, 'triangle', 0.7, fx, 0.5); break;
    case 'catch': case 'gloves': burst(t, 0.045, 0.6 * a, 700, 0.8, 'lowpass'); tone(170, t, 0.06, 'sine', 0.6 * a, fx, 0.6); break;
    case 'throw': burst(t, 0.12, 0.2, 1100, 0.8, 'bandpass', fx, 0.04); break;
    case 'step': burst(t, 0.035, 0.1 * a, 240, 0.7, 'lowpass'); break;
    case 'roar': cheer(1.0 * a); [0, 0.05, 0.12].forEach(d => burst(t + d, 1.7, 0.3 * a, 700 + d * 3000, 0.5, 'bandpass', fx, 0.25)); break;
    case 'groan': [0, 0.06].forEach(d => { burst(t + d, 0.9, 0.22 * a, 380, 0.9, 'bandpass', fx, 0.18); }); tone(170, t, 0.8, 'sawtooth', 0.02, fx, 0.7, 0.2); break;
    case 'appeal': [0, 0.03, 0.05, 0.09].forEach((d, i) => { tone(220 + i * 47, t + d, 0.75, 'sawtooth', 0.09, fx, 1.45, 0.08); }); burst(t, 0.8, 0.28, 950, 1.1, 'bandpass', fx, 0.12); cheer(0.7); break;
    case 'clap': for (let i = 0; i < 26; i++) burst(t + i * 0.045 + ((i * 37) % 11) * 0.003, 0.03, 0.09 * a, 1500 + ((i * 53) % 9) * 130, 1.6); break;
    case 'four': [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.07, 0.16, 'square', 0.13)); break;
    case 'six': [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { tone(f, t + i * 0.065, 0.2, 'square', 0.14); tone(f / 2, t + i * 0.065, 0.2, 'sawtooth', 0.07); }); break;
    case 'move': tone(620, t, 0.04, 'square', 0.1); break; case 'ok': tone(660, t, 0.05, 'square', 0.12); tone(990, t + 0.05, 0.09, 'square', 0.12); break; case 'back': tone(520, t, 0.05, 'square', 0.1); tone(350, t + 0.05, 0.08, 'square', 0.1); break;
    case 'wipe': burst(t, 0.32, 0.25, 1800, 0.7, 'bandpass', fx, 0.14); tone(280, t, 0.3, 'sawtooth', 0.05, fx, 3); break;
    case 'tick': tone(1400, t, 0.03, 'square', 0.16); break; case 'bad': tone(170, t, 0.18, 'square', 0.12, fx, 0.7); break; case 'coin': tone(2100, t, 0.5, 'sine', 0.2); tone(3170, t, 0.35, 'sine', 0.12); break;
    case 'siren': tone(740, t, 0.35, 'square', 0.12); tone(560, t + 0.35, 0.4, 'square', 0.12); break; case 'gun': tone(1760, t, 0.05, 'square', 0.07); tone(2350, t + 0.05, 0.06, 'square', 0.07); break;
  }
}

// --- music ------------------------------------------------------------------------------------------
// Patterns: note names with lengths in 16ths, '-' = rest. All written for this game.
interface Track { bpm: number; loop: boolean; lead: string; bass: string; pad: string; drums: string; arp?: string; type?: Osc }
const N: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const TR: Record<string, Track> = {
  title: { bpm: 132, loop: true, type: 'square', lead: 'E5.3 E5.1 G5.2 B5.4 A5.2 G5.2 F#5.2 | D5.3 D5.1 F#5.2 A5.4 G5.2 F#5.2 E5.2 | C5.3 E5.1 G5.2 C6.4 B5.2 A5.2 G5.2 | F#5.4 D5.2 F#5.2 B5.6 -.2 | E5.2 G5.2 B5.2 E6.4 D6.2 B5.2 G5.2 | A5.3 B5.1 A5.2 F#5.4 D5.2 F#5.2 A5.2 | G5.4 E5.2 G5.2 C6.4 B5.2 A5.2 | B5.6 A5.2 B5.4 -.4',
    bass: 'E2.2 E2.2 E3.2 E2.2 E2.2 E2.2 D3.2 E3.2 | D2.2 D2.2 D3.2 D2.2 D2.2 D2.2 C3.2 D3.2 | C2.2 C2.2 C3.2 C2.2 C2.2 C2.2 B2.2 C3.2 | B1.2 B1.2 B2.2 B1.2 B1.2 B2.2 F#2.2 B2.2 | E2.2 E2.2 E3.2 E2.2 E2.2 E2.2 D3.2 E3.2 | D2.2 D2.2 D3.2 D2.2 D2.2 D2.2 C3.2 D3.2 | C2.2 C2.2 C3.2 C2.2 A1.2 A1.2 A2.2 A1.2 | B1.2 B1.2 B2.2 B1.2 B1.2 D#2.2 F#2.2 B2.2',
    pad: 'E3+G3+B3.16 | D3+F#3+A3.16 | C3+E3+G3.16 | B2+D#3+F#3.16 | E3+G3+B3.16 | D3+F#3+A3.16 | C3+E3+G3.8 A2+C3+E3.8 | B2+D#3+F#3.16', drums: 'k.h.s.hkk.h.s.hh' },
  menu: { bpm: 104, loop: true, type: 'triangle', lead: 'G4.2 B4.2 D5.4 -.2 C5.2 B4.4 | A4.2 C5.2 E5.4 -.2 D5.2 C5.4 | B4.2 D5.2 G5.4 F#5.2 E5.2 D5.4 | C5.4 A4.4 D5.6 -.2', bass: 'G2.3 G2.1 D3.4 G2.3 B2.1 D3.4 | A2.3 A2.1 E3.4 A2.3 C3.1 E3.4 | E2.3 E2.1 B2.4 E2.3 G2.1 B2.4 | C2.4 E2.4 D2.4 F#2.4', pad: 'G3+B3+D4.16 | A3+C4+E4.16 | E3+G3+B3.16 | C3+E3+G3.8 D3+F#3+A3.8', drums: 'k..hs..hk.khs..h' },
  prematch: { bpm: 126, loop: false, type: 'sawtooth', lead: 'D5.2 D5.1 D5.1 A5.4 G5.2 F5.2 E5.4 | F5.2 F5.1 F5.1 C6.4 A#5.2 A5.2 G5.4 | A5.12 -.4', bass: 'D2.2 D2.2 D2.2 D2.2 C2.2 C2.2 C2.2 C2.2 | A#1.2 A#1.2 A#1.2 A#1.2 C2.2 C2.2 C2.2 C2.2 | D2.12 -.4', pad: 'D3+F3+A3.8 C3+E3+G3.8 | A#2+D3+F3.8 C3+E3+G3.8 | D3+F#3+A3.16', drums: 'k.k.s.k.k.k.s.ss' },
  innings: { bpm: 96, loop: true, type: 'triangle', lead: 'E5.6 D5.2 C5.4 A4.4 | D5.6 C5.2 B4.4 G4.4 | C5.4 D5.4 E5.4 G5.4 | F5.6 E5.2 D5.8', bass: 'A2.4 E2.4 A2.4 E2.4 | G2.4 D2.4 G2.4 D2.4 | C2.4 G2.4 C3.4 G2.4 | D2.4 A2.4 G2.4 G2.4', pad: 'A3+C4+E4.16 | G3+B3+D4.16 | C3+E3+G3.16 | D3+F3+A3.8 G3+B3+D4.8', drums: 'k...s...k.k.s...' },
  worldcup: { bpm: 118, loop: true, type: 'sawtooth', lead: 'C5.4 G5.6 F5.2 E5.2 D5.2 | E5.4 C5.4 G4.8 | A4.4 E5.6 D5.2 C5.2 B4.2 | D5.8 G5.8 | C5.4 G5.6 A5.2 G5.2 F5.2 | E5.4 G5.4 C6.8 | A5.4 F5.4 D5.4 B4.4 | C5.12 -.4', bass: 'C2.4 C2.2 C2.2 G2.4 E2.4 | C2.4 C2.2 C2.2 G2.4 G2.4 | A1.4 A1.2 A1.2 E2.4 C2.4 | G1.4 G1.2 G1.2 D2.4 B1.4 | C2.4 C2.2 C2.2 G2.4 E2.4 | A1.4 A1.2 A1.2 E2.4 E2.4 | F1.4 F1.4 G1.4 G1.4 | C2.8 G1.4 C2.4', pad: 'C3+E3+G3.16 | C3+E3+G3.16 | A2+C3+E3.16 | G2+B2+D3.16 | C3+E3+G3.16 | A2+C3+E3.16 | F2+A2+C3.8 G2+B2+D3.8 | C3+E3+G3.16', drums: 'k.h.s.h.k.k.s.hs' },
  win: { bpm: 140, loop: false, type: 'square', lead: 'G4.2 C5.2 E5.2 G5.6 E5.2 G5.2 | A5.4 F5.2 A5.2 C6.8 | B5.4 G5.4 C6.8', bass: 'C2.4 C2.4 G2.4 G2.4 | F2.4 F2.4 A2.4 F2.4 | G2.8 C2.8', pad: 'C3+E3+G3.16 | F3+A3+C4.16 | G3+B3+D4.8 C3+E3+G3.8', drums: 'k.s.k.s.k.s.kkss' },
  loss: { bpm: 84, loop: false, type: 'triangle', lead: 'E5.4 D5.4 C5.4 B4.4 | A4.6 G4.2 A4.8', bass: 'A2.8 E2.8 | F2.8 A1.8', pad: 'A3+C4+E4.16 | F3+A3+C4.8 A2+C3+E3.8', drums: 'k.......s.......' },
  trophy: { bpm: 112, loop: true, type: 'sawtooth', lead: 'C5.2 C5.1 C5.1 C5.2 E5.2 G5.6 E5.2 | F5.2 F5.1 F5.1 F5.2 A5.2 C6.8 | B5.4 A5.2 G5.2 E5.4 G5.4 | A5.4 B5.4 C6.8', bass: 'C2.4 G2.4 C2.4 G2.4 | F2.4 C3.4 F2.4 C3.4 | G2.4 D2.4 C2.4 E2.4 | F2.4 G2.4 C2.8', pad: 'C4+E4+G4.16 | F3+A3+C4.16 | G3+B3+D4.8 C3+E3+G3.8 | F3+A3+C4.4 G3+B3+D4.4 C4+E4+G4.8', drums: 'k.kks.k.k.kks.ss' },
};
export const TRACKS = Object.keys(TR);
interface Ev { s: number; l: number; f: number[] }
const freq = (n: string) => { const m = /^([A-G]#?)(\d)$/.exec(n)!; return 440 * 2 ** ((N[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };
const parse = (p: string): { ev: Ev[]; len: number } => { let s = 0; const ev: Ev[] = []; for (const q of p.replace(/\|/g, ' ').trim().split(/\s+/)) { const [a, b] = q.split('.'), l = +b; if (a !== '-') ev.push({ s, l, f: a.split('+').map(freq) }); s += l; } return { ev, len: s }; };
const parsed = new Map<string, { lead: Ev[]; bass: Ev[]; pad: Ev[]; len: number }>();
export function trackInfo(k: string) { let p = parsed.get(k); if (!p) { const t = TR[k], a = parse(t.lead), b = parse(t.bass), c = parse(t.pad); if (a.len !== b.len || b.len !== c.len) throw new Error(`track ${k}: ${a.len}/${b.len}/${c.len}`); p = { lead: a.ev, bass: b.ev, pad: c.ev, len: a.len }; parsed.set(k, p); } return p; }
export function playMusic(k: string | null) { if (track === k) return; track = k; pos = 0; nextT = 0; }
export const nowPlaying = () => track;
function tick() {
  if (!ac || ac.state !== 'running') return; const now = ac.currentTime;
  excite *= 0.965; const g = wantCrowd * vol.crowd * (0.05 + 0.06 * base + 0.42 * excite) * (1 + 0.12 * Math.sin(now * 0.7) + 0.08 * Math.sin(now * 1.9)); crowdG.gain.setTargetAtTime(g, now, 0.12); crowdF.frequency.setTargetAtTime(480 + 520 * excite + 90 * Math.sin(now * 0.4), now, 0.2);
  if (!track) return; const T = TR[track], P = trackInfo(track), st = 60 / T.bpm / 4; if (nextT < now) nextT = now + 0.05;
  while (nextT < now + 0.25) {
    if (pos >= P.len) { if (!T.loop) { track = null; return; } pos = 0; }
    const t = nextT, s = pos;
    for (const e of P.lead) if (e.s === s) for (const f of e.f) { tone(f, t, e.l * st * 0.92, T.type ?? 'square', 0.085, music, 0, 0.008); tone(f * 1.004, t + 0.012, e.l * st * 0.85, 'square', 0.035, music); tone(f, t + st * 3, e.l * st * 0.6, 'triangle', 0.025, music); }
    for (const e of P.bass) if (e.s === s) for (const f of e.f) { tone(f, t, e.l * st * 0.9, 'sawtooth', 0.12, music); tone(f, t, e.l * st * 0.9, 'triangle', 0.17, music); }
    for (const e of P.pad) if (e.s === s) for (const f of e.f) tone(f, t, e.l * st, 'triangle', 0.045, music, 0, 0.06);
    const d = T.drums[s % T.drums.length]; if (d === 'k') { tone(150, t, 0.13, 'sine', 0.5, music, 0.3); } else if (d === 's') { burst(t, 0.12, 0.25, 1800, 0.6, 'highpass', music); tone(190, t, 0.07, 'triangle', 0.18, music, 0.6); } else if (d === 'h') burst(t, 0.03, 0.1, 7000, 0.8, 'highpass', music);
    pos++; nextT += st;
  }
}
/** Optional: the browser's own voice reads the captions. */
export function speak(s: string, who: 'B' | 'D') { try { if (!('speechSynthesis' in window)) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(s.toLowerCase()); u.rate = who === 'D' ? 1.2 : 0.95; u.pitch = who === 'D' ? 1.25 : 0.75; u.volume = vol.fx; speechSynthesis.speak(u); } catch { /* unsupported */ } }
