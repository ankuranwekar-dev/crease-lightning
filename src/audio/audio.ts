// The sound desk. Recorded sounds arrive in bundles (public/snd): impacts as plain samples, the rest as MP3.
//   master <- music | crowd | fx (bat, ball, players) | ui | voice.   Speech pushes music and crowd down while it lasts.
type Bus = 'music' | 'crowd' | 'fx' | 'ui' | 'voice';
interface Index { rate: number; pcm: Record<string, [number, number]>; fx: Record<string, [number, number]>; music: Record<string, number[]>; B: Record<string, [number, number, number]>; D: Record<string, [number, number, number]> }
let ac: AudioContext | null = null, comp: DynamicsCompressorNode, idx: Index | null = null, meter: AnalyserNode; const bus = {} as Record<Bus, GainNode>, duckG = {} as Record<'music' | 'crowd', GainNode>;
export const vol = { music: 0.6, fx: 0.9, crowd: 0.7 };
const base = './snd/', packs = new Map<string, Promise<ArrayBuffer>>(), bufs = new Map<string, AudioBuffer>(), pending = new Map<string, Promise<AudioBuffer | null>>();
const pack = (n: string) => { let p = packs.get(n); if (!p) { p = fetch(`${base}${n}.${n === 'pcm' ? 'wav' : 'mp3'}`).then(r => { if (!r.ok) throw new Error(`${n} ${r.status}`); return r.arrayBuffer(); }); p.catch(() => packs.delete(n)); packs.set(n, p); } return p; };
/** Starts the downloads. The game never waits for them: a sound that has not arrived is simply not heard. */
export function preload() { void fetch(base + 'index.json').then(r => r.json()).then((j: Index) => { idx = j; void pack('pcm').then(() => pack('fx')).then(() => pack('music')).then(() => { if (ac) prime(); }).catch(() => { /* silent */ }); }).catch(() => { /* silent */ }); }
export const loadVoices = () => { void pack('vb').then(() => pack('vd')).catch(() => { /* captions still work */ }); };
export const audioReady = () => !!ac && ac.state === 'running';
/** Must be called from a tap or key press: browsers keep sound locked until then. */
export function unlock() {
  try {
    if (!ac) {
      const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!A) return; ac = new A({ latencyHint: 'interactive' });
      comp = ac.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.18; const m = ac.createGain(); m.gain.value = 0.82; m.connect(comp); comp.connect(ac.destination); meter = ac.createAnalyser(); meter.fftSize = 2048; comp.connect(meter);
      for (const b of ['music', 'crowd', 'fx', 'ui', 'voice'] as Bus[]) { const g = (bus[b] = ac.createGain()); if (b === 'music' || b === 'crowd') { const d = (duckG[b] = ac.createGain()); g.connect(d); d.connect(m); } else g.connect(m); }
      setVolumes(); window.setInterval(tick, 80); prime(); document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) void ac.suspend(); else void ac.resume(); });
    }
    if (ac.state !== 'running') void ac.resume();
  } catch { /* no audio on this device */ }
}
const sq = (v: number) => v * v;
export function setVolumes() { if (!ac) return; const t = ac.currentTime, s = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.03); s(bus.music, sq(vol.music) * 2.6); s(bus.crowd, sq(vol.crowd) * 1.7); s(bus.fx, sq(vol.fx) * 1.1); s(bus.ui, sq(vol.fx) * 1.0); s(bus.voice, sq(vol.fx) * 1.35); }
/** current output level, 0..1, for the tests */
export function level() { if (!ac) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length); }

async function decode(key: string, file: string, at: number, n: number): Promise<AudioBuffer | null> { let p = pending.get(key); if (!p) { p = pack(file).then(b => ac!.decodeAudioData(b.slice(at, at + n))).then(a => { bufs.set(key, a); return a; }).catch(() => null).finally(() => pending.delete(key)); pending.set(key, p); } return p; }
const NOW = ['bed0', 'bed1', 'six0', 'six1', 'wkt0', 'wkt1', 'four0', 'four1', 'ooh0', 'ooh1', 'groan0', 'howzat0', 'howzat1', 'gasp0', 'joy0', 'clap0', 'clap1', 'yes0', 'yes1', 'no0', 'no1', 'two0', 'catch0', 'field0', 'field3'];
let primed = false;
function prime() { // impacts are ready at once; the crowd is decoded a piece at a time
  if (!ac || !idx || primed || !packs.has('pcm')) return; primed = true; const I = idx; void pack('pcm').then(async b => { for (const [k, [at, n]] of Object.entries(I.pcm)) { const q = ac!.createBuffer(1, n, I.rate), d = q.getChannelData(0), s = new Int16Array(b, at, n); for (let i = 0; i < n; i++) d[i] = s[i] / 32768; bufs.set(k, q); } for (const k of NOW) if (I.fx[k]) await decode(k, 'fx', ...I.fx[k]); }).catch(() => { primed = false; });
}
const last: Record<string, number> = {};
/** next variation of a sound, never the same one twice running */
function variant(n: string): string | null { if (!idx) return null; if (idx.fx[n]) return n; const all = Object.keys(idx.pcm[n + '0'] || idx.pcm[n] ? idx.pcm : idx.fx).filter(k => k.replace(/\d+$/, '') === n); if (!all.length) return null; const ready = all.filter(k => bufs.has(k)), c = ready.length > 1 ? ready : all; let i = Math.floor(Math.random() * c.length); if (c.length > 1 && i === last[n]) i = (i + 1) % c.length; last[n] = i; return c[i]; }
interface PlayOpt { gain?: number; rate?: number; pan?: number; at?: number; lp?: number }
function play(n: string, to: Bus, o: PlayOpt = {}): AudioBufferSourceNode | null {
  if (!ac || ac.state !== 'running' || !idx) return null; const k = variant(n); if (!k) return null; const b = bufs.get(k); if (!b) { const e = idx.fx[k]; if (e) void decode(k, 'fx', ...e); return null; }
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + (o.at ?? 0); s.buffer = b; s.playbackRate.value = (o.rate ?? 1) * (0.97 + Math.random() * 0.06); g.gain.value = (o.gain ?? 1) * (0.92 + Math.random() * 0.16); let q: AudioNode = s; if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; q.connect(f); q = f; } if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, o.pan)); q.connect(p); q = p; } q.connect(g); g.connect(bus[to]); s.start(t); log.push(k); if (log.length > 60) log.shift(); return s;
}
/** names of the last sounds played, for the tests */ export const log: string[] = [];

export type Sfx = 'bat' | 'batsoft' | 'edge' | 'toe' | 'miss' | 'bounce' | 'pad' | 'stumps' | 'catch' | 'throw' | 'gloves' | 'step' | 'roar' | 'wicket' | 'groan' | 'ooh' | 'gasp' | 'appeal' | 'joy' | 'clap' | 'ovation' | 'four' | 'six' | 'yes' | 'no' | 'two' | 'mine' | 'chat' | 'over' | 'noball' | 'wide' | 'play' | 'rope' | 'drum' | 'move' | 'ok' | 'back' | 'swish' | 'wipe' | 'tick' | 'bad' | 'coin' | 'gun';
/** a = strength 0..1, pan = -1 left .. 1 right */
export function sfx(k: Sfx, a = 1, pan = 0) {
  switch (k) {
    case 'bat': play('bat', 'fx', { gain: 0.35 + 0.75 * a, pan, rate: 0.95 + 0.07 * a, lp: a > 0.6 ? undefined : 2500 + 5000 * a }); break; case 'batsoft': play('soft', 'fx', { gain: 0.5 + 0.5 * a, pan }); break; case 'toe': play('toe', 'fx', { gain: a, pan }); break; case 'edge': play('edge', 'fx', { gain: 0.9 * a, pan }); break;
    case 'miss': case 'swish': play('swish', 'fx', { gain: a, pan }); break; case 'throw': play('swish', 'fx', { gain: 0.8, rate: 0.8, pan }); break; case 'bounce': play('bounce', 'fx', { gain: 0.9 * a, pan }); break; case 'pad': play('pad', 'fx', { gain: a, pan }); break; case 'stumps': play('stumps', 'fx', { gain: a, pan }); break;
    case 'catch': case 'gloves': play('glove', 'fx', { gain: a, pan }); break; case 'step': play('step', 'fx', { gain: a, pan }); break; case 'rope': play('rope', 'fx', { gain: a, pan }); break;
    case 'appeal': play('howzat', 'fx', { gain: a }); play('gasp', 'crowd', { gain: 0.8, at: 0.12 }); excite = Math.max(excite, 0.6); break; case 'joy': play('joy', 'fx', { gain: a }); break;
    case 'roar': case 'six': play('six', 'crowd', { gain: a }); excite = 1; break; case 'wicket': play('wkt', 'crowd', { gain: a }); excite = 1; break; case 'four': play('four', 'crowd', { gain: a }); excite = Math.max(excite, 0.8); break;
    case 'groan': case 'ooh': case 'gasp': case 'clap': case 'ovation': play(k, 'crowd', { gain: a }); break; case 'drum': play('drum', 'crowd', { gain: a }); break;
    case 'yes': case 'no': case 'two': play(k, 'fx', { gain: a, pan }); break; case 'mine': play('catch', 'fx', { gain: a, pan }); break; case 'chat': play('field', 'fx', { gain: a, pan }); break; case 'over': play('over', 'fx', { gain: a }); break; case 'noball': play('ump0', 'fx', { gain: a }); break; case 'wide': play('ump1', 'fx', { gain: a }); break; case 'play': play('ump2', 'fx', { gain: a }); break;
    default: play(k, 'ui', { gain: a });
  }
}

// --- the crowd's murmur: two beds, crossed over by how tense it is ----------------------------------------------
let excite = 0, tense = 0, wantCrowd = 0; const beds: { s: AudioBufferSourceNode; g: GainNode }[] = [];
export function setCrowd(on: number, tension = 0) { wantCrowd = on; tense = tension; }
export function cheer(a: number) { excite = Math.max(excite, a); }
function loop(b: AudioBuffer, from: number, to: number, out: AudioNode) { const s = ac!.createBufferSource(), g = ac!.createGain(); s.buffer = b; s.loop = true; s.loopStart = from; s.loopEnd = to; g.gain.value = 0; s.connect(g); g.connect(out); s.start(0, from); return { s, g }; }
// --- music ------------------------------------------------------------------------------------------------------------
let track: string | null = null, cur: { s: AudioBufferSourceNode; g: GainNode; k: string } | null = null;
export const TRACKS = ['title', 'menu', 'prematch', 'innings', 'worldcup', 'win', 'loss', 'trophy'];
export function playMusic(k: string | null) { if (track === k) return; track = k; }
export const nowPlaying = () => track;
function tick() {
  if (!ac || !idx || ac.state !== 'running') return; const now = ac.currentTime; if (!primed) prime(); excite *= 0.955;
  if (beds.length < 2 && bufs.has('bed0') && bufs.has('bed1')) for (const k of ['bed0', 'bed1']) { const b = bufs.get(k)!; beds.push(loop(b, 0.25, b.duration - 0.3 > 1 ? Math.round((k === 'bed0' ? 22 : 16) * 1e4) / 1e4 + 0.25 : b.duration, bus.crowd)); }
  if (beds.length === 2) { const x = Math.min(1, tense * 0.6 + excite * 0.9), sw = 1 + 0.1 * Math.sin(now * 0.31) + 0.07 * Math.sin(now * 0.83 + 2); beds[0].g.gain.setTargetAtTime(wantCrowd * (1 - x * 0.6) * 0.85 * sw, now, 0.35); beds[1].g.gain.setTargetAtTime(wantCrowd * x * 0.95 * sw, now, excite > 0.5 ? 0.15 : 0.6); }
  if ((cur?.k ?? null) !== track) { if (cur) { const c = cur; c.g.gain.setTargetAtTime(0, now, 0.12); setTimeout(() => { try { c.s.stop(); c.s.disconnect(); } catch { /* finished */ } }, 700); cur = null; } if (track) { const k = track, m = idx.music[k], b = bufs.get('m:' + k); if (b) { const [, , a, z] = m; let o: { s: AudioBufferSourceNode; g: GainNode }; if (z) o = loop(b, a, z, bus.music); else { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.connect(g); g.connect(bus.music); s.start(); s.onended = () => { if (cur?.s === s) { cur = null; track = null; } }; o = { s, g }; } o.g.gain.cancelScheduledValues(now); o.g.gain.setValueAtTime(1, now); cur = { ...o, k }; } else if (m && packs.has('music')) void decode('m:' + k, 'music', m[0], m[1]).then(() => { for (const q of [...bufs.keys()]) if (q.startsWith('m:') && q !== 'm:' + track && q !== 'm:menu') bufs.delete(q); }); } }
}
// --- commentary ---------------------------------------------------------------------------------------------------------
const fnv = (s: string) => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); };
export const hasClip = (v: 'B' | 'D', s: string) => !idx || !!idx[v][fnv(s)];
let talk = 0, said: AudioBufferSourceNode[] = [];
export const hush = () => { talk++; for (const s of said) try { s.stop(); } catch { /* finished */ } said = []; unduck(); };
function unduck() { if (!ac || !duckG.music) return; for (const g of Object.values(duckG)) g.gain.setTargetAtTime(1, ac.currentTime, 0.4); }
/** Says a line made of recorded pieces. Returns how long it will take, or 0 when it cannot be spoken. */
export function speak(v: 'B' | 'D', clips: string[]): number {
  if (!ac || ac.state !== 'running' || !idx || !packs.has('vb')) return 0; const I = idx, f = v === 'B' ? 'vb' : 'vd', e = clips.map(c => I[v][fnv(c)]); if (e.some(x => !x)) return 0; hush(); const id = talk, a = ac;
  void Promise.all(e.map(x => pack(f).then(b => a.decodeAudioData(b.slice(x[0], x[0] + x[1]))))).then(B => { if (id !== talk) return; let t = a.currentTime + 0.04; for (const g of [duckG.music, duckG.crowd]) g.gain.setTargetAtTime(g === duckG.crowd ? 0.5 : 0.35, t, 0.07); B.forEach((b, i) => { const s = a.createBufferSource(); s.buffer = b; s.connect(bus.voice); s.start(t); t += b.duration + (i < B.length - 1 ? 0.03 : 0); said.push(s); if (i === B.length - 1) s.onended = () => { if (id === talk) unduck(); }; }); log.push('say:' + v + ':' + clips.join('|')); if (log.length > 60) log.shift(); }).catch(() => { /* the caption is there */ });
  return e.reduce((s, x) => s + x[2], 0) + 0.1;
}
