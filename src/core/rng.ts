import { TAU, dcos, dlog } from './dmath';

/** Small, fast, seedable generator (sfc32). The same seed gives the same stream on every engine. */
export class Rng {
  private a: number; private b: number; private c: number; private d: number;
  constructor(seed: number, ...salt: number[]) {
    let h = (seed ^ 0x9e3779b9) >>> 0;
    const mix = (v: number) => {
      h = Math.imul(h ^ (v >>> 0), 0x85ebca6b) >>> 0; h = (h ^ (h >>> 13)) >>> 0;
      h = Math.imul(h, 0xc2b2ae35) >>> 0; h = (h ^ (h >>> 16)) >>> 0; return h;
    };
    for (const s of salt) mix(s + 0x1000193);
    this.a = mix(1); this.b = mix(2); this.c = mix(3); this.d = mix(4) | 1;
    for (let i = 0; i < 12; i++) this.next();
  }
  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  range(lo: number, hi: number) { return lo + (hi - lo) * this.next(); }
  int(lo: number, hi: number) { return lo + Math.floor(this.next() * (hi - lo + 1)); }
  chance(p: number) { return this.next() < p; }
  gauss(mean = 0, sd = 1) {
    const u = 1 - this.next(), v = this.next();
    return mean + sd * Math.sqrt(-2 * dlog(u)) * dcos(TAU * v);
  }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  weighted(w: readonly number[]): number {
    let s = 0; for (const x of w) s += x;
    let r = this.next() * s;
    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; }
    return w.length - 1;
  }
  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
