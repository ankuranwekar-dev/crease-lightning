import * as T from 'three';
// Small tileable surface maps, made by arithmetic at start-up instead of being downloaded.
// Every texel holds: r, g = slope of the surface (a normal map without its z), b = roughness, a = lightness.
type Make = (u: number, v: number) => { h: number; rough: number; light: number };
function tile(n: number, bump: number, f: Make): T.DataTexture {
  const H = new Float32Array(n * n), d = new Uint8Array(n * n * 4), B = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255))); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = f(x / n, y / n), i = y * n + x; H[i] = q.h; d[i * 4 + 2] = B(q.rough); d[i * 4 + 3] = B(q.light); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const at = (a: number, b: number) => H[((y + b + n) % n) * n + ((x + a + n) % n)], gx = (at(-1, 0) - at(1, 0)) * bump, gy = (at(0, -1) - at(0, 1)) * bump, l = Math.hypot(gx, gy, 1), i = (y * n + x) * 4; d[i] = B(gx / l / 2 + 0.5); d[i + 1] = B(gy / l / 2 + 0.5); }
  const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = T.NoColorSpace; t.needsUpdate = true; return t;
}
/** value noise that repeats every p cells, and a sum of octaves of it */
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (u: number, v: number, p: number, s: number) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b), q = (m: number, n: number) => hash((i + m) % p, (j + n) % p, s); return (q(0, 0) * (1 - f) + q(1, 0) * f) * (1 - g) + (q(0, 1) * (1 - f) + q(1, 1) * f) * g; };
const fbm = (u: number, v: number, p: number, s: number, o = 5) => { let a = 0, w = 0.5, t = 0; for (let i = 0; i < o; i++) { a += w * noise(u, v, p << i, s + i); t += w; w *= 0.55; } return a / t; };
/** knitted sports cloth: rows of small V-shaped loops */
export const weaveMap = () => tile(128, 2.2, (u, v) => { const c = 8, x = (u * c) % 1, w = Math.abs(x - 0.5) * 2, y = (v * c * 1 + w * 0.5) % 1, loop = Math.sin(Math.PI * y) ** 0.8 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, w * 1.05 + 0.02))); return { h: loop * 0.9 + 0.1 * noise(u, v, 32, 5), rough: 0.62 - 0.30 * loop, light: 0.32 + 0.36 * loop }; });
/** fired clay, plaster and concrete: grains, dents and a few pits */
export const stoneMap = () => tile(256, 5, (u, v) => { const a = fbm(u, v, 6, 11), b = fbm(u, v, 34, 23, 3), pit = Math.max(0, noise(u, v, 46, 41) - 0.80) * 3.2; return { h: a * 0.55 + b * 0.35 - pit * 0.5, rough: 0.35 + 0.45 * b + 0.3 * pit, light: 0.18 + 0.44 * a + 0.32 * b - 0.35 * pit }; });
/** wind ripples: rounded backs, sharper crests */
export const waveMap = () => tile(256, 7, (u, v) => { const a = 1 - Math.abs(noise(u, v, 9, 61) * 2 - 1), b = 1 - Math.abs(noise(v, u, 17, 71) * 2 - 1), h = a * 0.5 + b * 0.28 + fbm(u, v, 24, 81, 3) * 0.3; return { h, rough: 0.2, light: h }; });
/** the slope of a picture of grass blades: bright blades stand up */
export function slopeOf(c: HTMLCanvasElement, bump = 1.6): T.DataTexture { const n = c.width, p = c.getContext('2d')!.getImageData(0, 0, n, n).data, k = n >> 8 || 1, m = n / k; return tile(m, bump, (u, v) => { let s = 0; const x = Math.round(u * n), y = Math.round((1 - v) * n) % n; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += p[(((y + j) % n) * n + ((x + i) % n)) * 4]; s /= 255 * k * k; return { h: s, rough: 0.9 - 0.5 * s, light: s }; }); }
