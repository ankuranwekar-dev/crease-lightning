// Versioned local storage. Every access is guarded: some browsers and embedded views refuse it.
const V = 1, P = 'crease-lightning/';
const mem = new Map<string, string>();
export function save(key: string, v: unknown) { const s = JSON.stringify({ v: V, d: v }); mem.set(key, s); try { localStorage.setItem(P + key, s); } catch { /* keep the in-memory copy */ } }
export function load<T>(key: string): T | null {
  let s: string | null = null; try { s = localStorage.getItem(P + key); } catch { /* fall through */ } s ??= mem.get(key) ?? null; if (!s) return null;
  try { const o = JSON.parse(s); return o && o.v === V ? (o.d as T) : null; } catch { return null; }
}
export function drop(key: string) { mem.delete(key); try { localStorage.removeItem(P + key); } catch { /* ignore */ } }
export interface Settings { speed: number; difficulty: 0 | 1 | 2; autoRun: boolean; music: number; sfx: number; crowd: number; buzz: boolean; quality: 0 | 1 | 2; voice: boolean; captions: boolean; shake: number; still: boolean; /** film cameras: cuts, moves and several angles */ film: boolean; /** the view for playing a ball */ view: 0 | 1 | 2 | 3; lag: number; /** how far this device had to step down to stay smooth: 0 = not at all */ rung: number; overs: number; seen: boolean; keys: Record<string, string> }
export const settings: Settings = { speed: 0, difficulty: 0, autoRun: false, music: 5, sfx: 8, crowd: 7, buzz: true, quality: 1, voice: true, captions: true, shake: 7, still: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, film: true, view: 0, lag: 0, rung: 0, overs: 10, seen: false, keys: {}, ...(load<Partial<Settings>>('settings') ?? {}) };
export const saveSettings = () => save('settings', settings);
/** Delivery speed as a fraction of real time. 0 in settings = the difficulty's default. */
export const gameSpeed = (d: number) => (settings.speed ? settings.speed / 100 : [0.6, 0.7, 0.8][d]);
