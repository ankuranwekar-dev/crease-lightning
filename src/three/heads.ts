import * as T from 'three';
import { Skeleton3 } from './skeleton';
// Big cartoon heads on a true skeleton: head, hair, collar and proportions. Joints and limb lengths never change, so bat, hands and ball still meet.
type P3 = [number, number, number];
export interface Head {
  /** head height in metres, chin height above the ground, centre line */ H: number; z0: number; cy: number;
  /** from chin to crown, in head heights: height, half width, front, back */ rows: number[][]; /** squareness front / back */ nf: number; nb: number;
  nose: { z: number; out: number; w: number; up: number; dn: number }; ear: { z: number; y: number; s: number }; neck: [number, number]; rim: number;
  /** thickness of the body about each bone */ body: Record<string, number>;
  /** depth of the hair */ hairT: number;
}
export const HEAD: Head = { H: 0.47, z0: 1.485, cy: 0.045, nf: 2.3, nb: 2.15, rim: 0.66, hairT: 0.045,
    rows: [[0, 0.05, 0.16, 0.0], [0.03, 0.17, 0.24, -0.06], [0.1, 0.28, 0.3, -0.16], [0.2, 0.36, 0.332, -0.26], [0.32, 0.405, 0.345, -0.34], [0.45, 0.422, 0.35, -0.385], [0.58, 0.42, 0.35, -0.4], [0.7, 0.396, 0.33, -0.385], [0.81, 0.342, 0.285, -0.34], [0.9, 0.256, 0.21, -0.255], [0.967, 0.145, 0.12, -0.15], [1, 0, 0, 0]],
    nose: { z: 0.275, out: 0.016, w: 0.026, up: 0.03, dn: 0.02 }, ear: { z: 0.33, y: -0.03, s: 0.1 }, neck: [0.05, 0.056],
    body: { spine_01: 0.98, spine_02: 0.95, spine_03: 0.93, pelvis: 1.0, upperarm: 1.0, lowerarm: 1.12, thigh: 1.0, calf: 1.1, hand: 1.36, foot: 1.4, neck_01: 1 } };
const cl = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x), ss = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** seeded numbers for the drawing only */
const rnd = (s: number) => () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };

/** a point on the bare head, in head heights: z from the chin, a = angle from straight ahead (+ = towards +x) */
function surf(h: Head, z: number, a: number): P3 {
  const R = h.rows; let i = 0; while (i < R.length - 2 && z > R[i + 1][0]) i++; const p0 = R[Math.max(0, i - 1)], p1 = R[i], p2 = R[i + 1], p3 = R[Math.min(R.length - 1, i + 2)], d = p2[0] - p1[0], t = cl((z - p1[0]) / d), last = i === R.length - 2;
  const f = (k: number) => { if (last) return p1[k] + (p2[k] - p1[k]) * (1 - Math.sqrt(Math.max(0, 1 - t * t))); const m1 = ((p2[k] - p0[k]) / Math.max(1e-4, p2[0] - p0[0])) * d, m2 = ((p3[k] - p1[k]) / Math.max(1e-4, p3[0] - p1[0])) * d, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2; };
  const w = Math.max(0, f(1)), fr = f(2), bk = f(3), c = (fr + bk) / 2, s = Math.sin(a), k = Math.cos(a), n = k > 0 ? h.nf : h.nb, S = Math.sign(s) * Math.abs(s) ** (2 / n), C = Math.sign(k) * Math.abs(k) ** (2 / n);
  const x = w * S; let y = c + (k > 0 ? fr - c : c - bk) * C; if (k > 0) { const N = h.nose, dz = z - N.z; y += N.out * Math.exp(-((x / N.w) ** 2)) * (dz > 0 ? Math.max(0, 1 - dz / N.up) ** 1.3 : Math.exp(-((dz / N.dn) ** 2))); }
  return [x, y, z];
}
const normalAt = (h: Head, z: number, a: number): P3 => { const e = 0.02, p = surf(h, Math.min(0.985, z), a), q = surf(h, Math.min(0.985, z), a + e), r = surf(h, Math.min(0.999, Math.min(0.985, z) + e), a), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return n.map(x => -x / l) as P3; };

export interface Bits { p: number[]; n: number[]; b: number[]; w: number[]; tag: number[]; part: number[]; i: number[] }
/** builds little meshes; everything rides on one or two bones */
class Clay {
  readonly o: Bits = { p: [], n: [], b: [], w: [], tag: [], part: [], i: [] };
  constructor(readonly h: Head, readonly bone: number) {}
  v(x: number, y: number, z: number, part: number, tag = 0) { const { H, z0, cy } = this.h, o = this.o; o.p.push(x * H, cy + y * H, z0 + z * H); o.b.push(this.bone, 0); o.w.push(255, 0); o.part.push(part); o.tag.push(tag); return o.part.length - 1; }
  /** a grid of rows × cols, optionally closed round; flip turns it inside out */
  grid(rows: number, cols: number, round: boolean, f: (r: number, c: number) => number, _flip?: boolean) { const i0 = this.o.i.length, v0 = this.o.part.length; const id: number[][] = []; for (let r = 0; r <= rows; r++) { id.push([]); for (let c = 0; c <= cols; c++) id[r].push(round && c === cols ? id[r][0] : f(r / rows, c / cols)); } for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = id[r][c], b = id[r][c + 1], d = id[r + 1][c], e = id[r + 1][c + 1]; this.o.i.push(a, b, d, b, e, d); }
    // which way is out: away from the middle of the piece
    const { p, i } = this.o, n = this.o.part.length - v0, m = [0, 0, 0]; for (let k = v0 * 3; k < p.length; k++) m[k % 3] += p[k] / n; let sum = 0; for (let k = i0; k < i.length; k += 3) { const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3], u = [0, 1, 2].map(q => p[b + q] - p[a + q]), v = [0, 1, 2].map(q => p[c + q] - p[a + q]), w = [0, 1, 2].map(q => p[a + q] - m[q]); sum += (u[1] * v[2] - u[2] * v[1]) * w[0] + (u[2] * v[0] - u[0] * v[2]) * w[1] + (u[0] * v[1] - u[1] * v[0]) * w[2]; } if (sum < 0) for (let k = i0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; } }
  done() { const { p, i } = this.o, n = (this.o.n = new Array(p.length).fill(0)); for (let k = 0; k < i.length; k += 3) { const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } } for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; } return this.o; }
}
const PI = Math.PI, SKULL = 0, HAIR = 4, SHIRT = 6;
/** head, ears and neck; the numbers after SKULL are tags: 0 face, 1 ear, 2 neck */
export function headBits(h: Head, k: Skeleton3, lod: number): Bits {
  const c = new Clay(h, k.id.head), R = [44, 22, 12][lod], C = [64, 32, 16][lod];
  c.grid(R, C, true, (r, q) => { const z = 0.5 * r ** 1.3 + 0.5 * (1 - (1 - r) ** 1.6), a = q * 2 * PI, A = a - 0.35 * Math.sin(a); return c.v(...surf(h, cl(z), A), SKULL, 0); });
  if (lod < 2) for (const s of [-1, 1]) { const E = h.ear, w = surf(h, E.z, (s * PI) / 2)[0], n = lod ? 8 : 14; c.grid(lod ? 4 : 7, n, true, (r, q) => { const a = q * 2 * PI, b = r * PI, d = Math.sin(b), rim = 1 - 0.55 * Math.exp(-(((d - 0.25) / 0.3) ** 2)) * (r < 0.5 ? 1 : 0); return c.v(w + s * E.s * (0.10 + 0.30 * Math.cos(b) * rim - 0.18 * d * Math.cos(a) * 1), E.y + E.s * (0.52 * d * Math.cos(a) - 0.25), E.z + E.s * (1.0 * d * Math.sin(a) * (1 + 0.18 * Math.sin(a))), SKULL, 1); }, s > 0); }
  const o = c.done(), H = h.H, kn = k.id.neck_01, sp = k.id.spine_03, base = o.part.length, N = [18, 12, 7][lod], zs: [number, number, number, number][] = [[1.43, 0.060, 0.030, 0], [1.475, 0.066, 0.022, 0.35], [1.51, h.neck[1], 0.018, 0.9], [1.56, h.neck[0], 0.028, 1], [h.z0 + H * 0.24, h.neck[0] * 1.02, 0.036, 1.6]];
  zs.forEach(([z, r, y, w], q) => { for (let j = 0; j < N; j++) { const a = (j / N) * 2 * PI, X = Math.sin(a), Y = Math.cos(a); o.p.push(X * r * (q === 0 ? 1.35 : 1), y + Y * r, z); o.n.push(X, Y, q < 2 ? 0.5 : -0.1); if (w <= 1) { o.b.push(sp, kn); o.w.push(Math.round((1 - w) * 255), Math.round(w * 255)); } else { o.b.push(kn, k.id.head); o.w.push(102, 153); } o.part.push(SKULL); o.tag.push(2); if (q) { const e = (j + 1) % N, A = base + (q - 1) * N; o.i.push(A + j, A + j + N, A + e, A + e, A + j + N, A + e + N); } } });
  return o;
}
/** a clean two-leaf collar in place of the sewn one */
export function collarBits(h: Head, k: Skeleton3, lod: number): Bits {
  const c = new Clay({ ...h, H: 1, z0: 0, cy: 0 }, k.id.spine_03), n = [44, 26, 16][lod], open = 0.13, m = 5;
  c.grid(m, n, false, (r, q) => { const a = open + q * (2 * PI - 2 * open), s = Math.sin(a), C = Math.cos(a), fr = Math.max(0, C), bk = Math.max(0, -C), A = Math.abs(a > PI ? a - 2 * PI : a), base = 1.474 + 0.068 * ss(0.8, 1.6, A) - 0.027 * ss(1.9, 3, A), leaf = Math.max(0, 1 - Math.abs(A - open) / 0.62), sq = (Math.abs(s) ** 3 + Math.abs(C) ** 3) ** (-1 / 3);
    const S = [[0.92, -0.016], [0.80, 0.012 + 0.014 * bk], [0.83, 0.021 + 0.015 * bk], [0.98, 0.017 + 0.008 * bk], [1.10, 0.009], [1.20 + 0.06 * fr, 0.001 - 0.026 * fr - 0.050 * leaf]][Math.round(r * m)], x = 0.106 * s * sq * S[0], y = 0.024 + (C > 0 ? 0.086 : 0.084) * C * sq * S[0] + (r > 0.9 ? 0.014 * leaf : 0); return c.v(x, y, base + S[1], SHIRT, 0); });
  return c.done();
}
interface Lock { a: number; z: number; len: number; w: number; th?: number; /** direction: sideways round the head, up the head, outwards */ d: P3; /** added at the tip, in head axes */ bend?: P3; sink?: number }
/** hair: a shell that ends in a clean hairline, then big drawn locks. cut 0..4; under: only what shows below a cap or helmet */
export function hairBits(h: Head, k: Skeleton3, lod: number, cut: number, under: 0 | 1 | 2): Bits {
  const c = new Clay(h, k.id.head), t = h.hairT * (cut === 4 ? 0.42 : cut === 3 ? 0.62 : 1), g = rnd(cut * 977 + 13), J = (x: number) => (g() - 0.5) * 2 * x, front = cut === 4 ? 0.79 : cut === 3 ? 0.80 : 0.77, top = under ? h.rim + 0.05 : 1;
  const line = (a: number) => { const q = Math.abs(((a + PI) % (2 * PI)) - PI); return q < 0.95 ? front - 0.05 * ss(0.45, 0.95, q) : q < 1.45 ? front - 0.05 - (front - 0.05 - (h.ear.z + 0.02)) * ss(0.95, 1.22, q) : q < 1.9 ? h.ear.z + 0.02 + 0.09 * Math.sin(((q - 1.45) / 0.45) * PI) - 0.0 : h.ear.z + 0.02 - (h.ear.z - 0.13) * ss(1.9, 2.4, q); };
  const R = [12, 7, 4][lod], C = [56, 28, 14][lod];
  c.grid(R, C, true, (r, q) => { const a = q * 2 * PI, z0 = line(a), z1 = Math.max(z0 + 0.01, top), z = z0 + (z1 - z0) * (r < 0.14 ? r * 0.35 : 0.049 + ((r - 0.14) / 0.86) * 0.951), n = normalAt(h, z, a), p = surf(h, z, a), T1 = t * ss(-0.02, 0.12, r) * (under && r > 0.6 ? 0.35 : 1) - 0.004; return c.v(p[0] + n[0] * T1, p[1] + n[1] * T1, p[2] + n[2] * T1, HAIR, Math.round(60 + 120 * z)); });
  const lock = (L: Lock) => { const n = normalAt(h, L.z, L.a), P = surf(h, L.z, L.a), e = 0.03, Q = surf(h, L.z, L.a + e), U0 = surf(h, Math.min(0.99, L.z + e), L.a), nm = (v: P3): P3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, S = nm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]), U = nm([U0[0] - P[0], U0[1] - P[1], U0[2] - P[2]]), sink = L.sink ?? 0.0, O: P3 = [P[0] + n[0] * (t * 0.55 - sink), P[1] + n[1] * (t * 0.55 - sink), P[2] + n[2] * (t * 0.55 - sink)], D = nm([S[0] * L.d[0] + U[0] * L.d[1] + n[0] * L.d[2], S[1] * L.d[0] + U[1] * L.d[1] + n[1] * L.d[2], S[2] * L.d[0] + U[2] * L.d[1] + n[2] * L.d[2]]), B = L.bend ?? [0, 0, 0], at = (s: number): P3 => [0, 1, 2].map(i => O[i] + D[i] * L.len * s + B[i] * L.len * s * s) as P3;
    let W = nm([D[1] * n[2] - D[2] * n[1], D[2] * n[0] - D[0] * n[2], D[0] * n[1] - D[1] * n[0]]); if (!Number.isFinite(W[0]) || Math.hypot(...W) < 0.5) W = S; const M = [7, 4, 3][lod], K = lod ? 4 : 6, th = L.th ?? L.w * 0.5;
    c.grid(M, K, true, (r, q) => { const p = at(r), p2 = at(Math.min(1, r + 0.05)), p1 = at(Math.max(0, r - 0.05)), T0 = nm([p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]]), V = nm([W[1] * T0[2] - W[2] * T0[1], W[2] * T0[0] - W[0] * T0[2], W[0] * T0[1] - W[1] * T0[0]]), sz = r >= 0.999 ? 0.002 : (0.72 + 0.6 * r) * (1 - r ** 2.1) + 0.0, a = q * 2 * PI, x = Math.cos(a) * L.w * 0.5 * sz, y = Math.sin(a) * th * 0.5 * sz; return c.v(p[0] + W[0] * x + V[0] * y, p[1] + W[1] * x + V[1] * y, p[2] + W[2] * x + V[2] * y, HAIR, Math.round(cl(150 - 110 * r + 40 * p[2] * 0, 1, 255))); }, false); };
  const f = 0.8;
  if (under) { if (cut === 4) return c.done(); for (const s of [-1, 1]) { lock({ a: s * 1.12, z: h.rim, len: 0.24 * f, w: 0.12, d: [s * 0.0, -1, 0.12], bend: [s * 0.05, 0.12, 0], sink: 0.01 }); lock({ a: s * 1.72, z: h.rim - 0.02, len: 0.2 * f, w: 0.13, d: [s * 0.45, -1, 0.22], bend: [s * 0.08, -0.1, 0.1] }); } for (let i = 0; i < 6; i++) { const a = PI + (i - 2.5) * 0.36; lock({ a, z: 0.36 + J(0.03), len: (0.24 + J(0.05)) * f, w: 0.16, d: [J(0.3), -1, 0.34], bend: [0, -0.2, 0.16] }); }
    if (under === 1) for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.27 + J(0.05); lock({ a, z: h.rim + 0.02, len: (0.17 + J(0.045)) * f, w: 0.12, d: [0.35 + J(0.3), -1, 0.05], bend: [0.05, 0.02, 0], sink: 0.02 }); } return c.done(); }
  if (cut === 0) { // swept-up spikes
    // chunky, uneven, all swept back and to one side
    for (let r = 0; r < 4; r++) { const n = [7, 7, 5, 3][r], z = [0.66, 0.80, 0.91, 0.975][r]; for (let i = 0; i < n; i++) { const a = ((i + (r % 2) * 0.5) / n) * 2 * PI + J(0.14), fr = Math.cos(a), sx = Math.sin(a); if (r === 0 && fr > 0.3) continue; const len = ([0.30, 0.33, 0.33, 0.30][r] * (0.86 + 0.34 * g())) * f; lock({ a, z, len, w: 0.30, th: 0.17, d: [J(0.25), r === 0 ? -0.95 : fr > 0 ? 0.9 : 0.1, r === 0 ? 0.34 : 0.62], bend: r === 0 ? [0.12 * sx, -0.16, 0.08] : [0.16 + 0.16 * sx, -0.34, 0.22] }); } }
    for (let i = 0; i < 5; i++) { const u = (i - 2) / 2; lock({ a: u * 0.72 + J(0.04), z: 0.86, len: ([0.30, 0.37, 0.33, 0.30, 0.27][i]) * f, w: 0.20, th: 0.09, d: [0.25 + u * 0.25, -0.55, 0.62], bend: [0.10, 0.02, -0.42] }); }
    for (const s of [-1, 1]) lock({ a: s * 1.36, z: 0.60, len: 0.25 * f, w: 0.12, th: 0.05, d: [0, -1, 0.05], bend: [0, 0.10, 0] });
  } else if (cut === 1) { // a side parting with a heavy sweep
    for (let i = 0; i < 7; i++) { const u = i / 6; lock({ a: -0.70 + u * 1.55, z: 0.88 - 0.03 * u, len: (0.34 + 0.07 * Math.sin(u * PI) + J(0.03)) * f, w: 0.20, th: 0.09, d: [0.85, -0.55, 0.42], bend: [0.10, -0.10, -0.26] }); } for (let i = 0; i < 4; i++) lock({ a: -0.55 + i * 0.35, z: 0.97, len: 0.34 * f, w: 0.2, th: 0.09, d: [0.9, 0.2, 0.42], bend: [0.1, 0, -0.34] });
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) { const a0 = r === 2 ? 1.6 : 1.2, a = a0 + (i / 8) * (2 * PI - 2 * a0) + J(0.05); const sd = Math.abs(Math.sin(a)); lock({ a, z: [0.95, 0.80, 0.60][r] + J(0.02), len: ([0.34, 0.32, 0.26][r] + J(0.04)) * f, w: 0.22, th: 0.08, d: [J(0.2), -1, r === 2 ? 0.10 : 0.20], bend: [-0.14 * Math.sin(a) * (r === 2 ? 1 : 0.4) * sd, 0, -0.06] }); }
    for (const s of [-1, 1]) lock({ a: s * 1.36, z: 0.60, len: 0.23 * f, w: 0.12, th: 0.05, d: [0, -1, 0.05], bend: [0, 0.1, 0] });
  } else if (cut === 2) { // tight curls: a cloud of balls
    const n = lod === 2 ? 26 : 62; for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * 1.12, a = i * 2.39996 + J(0.1), z = cl(0.50 + 0.49 * Math.sin((y * PI) / 2)), q = Math.abs(((a + PI * 40) % (2 * PI)) - PI), fa = PI - q; if (z < line(a) + 0.05) continue; void fa; const N = normalAt(h, z, a), p = surf(h, z, a), r = 0.086 + J(0.016), m = lod ? 4 : 6; c.grid(m, m + 2, true, (u, w) => { const b = u * PI, e = w * 2 * PI; return c.v(p[0] + N[0] * 0.055 + r * Math.sin(b) * Math.cos(e), p[1] + N[1] * 0.055 + r * Math.sin(b) * Math.sin(e), p[2] + N[2] * 0.055 + r * Math.cos(b), HAIR, Math.round(110 + 60 * Math.cos(b))); }, true); }
  } else if (cut === 3) { // short sides, long top tied back
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { const u = (i - 2.5) / 2.5; lock({ a: u * (0.85 - r * 0.1), z: 0.82 + r * 0.05, len: (0.44 + J(0.03)) * f, w: 0.20, th: 0.09, d: [-u * 0.2, 1, 0.34], bend: [0.05, -0.62, -0.20] }); }
    for (let i = 0; i < 7; i++) { const a = PI + (i - 3) * 0.2; lock({ a, z: 0.86, len: (0.32 + J(0.05)) * f, w: 0.15, th: 0.1, d: [J(0.6), 0.15, 0.9], bend: [0, -0.15, -0.32] }); }
  }
  return c.done();
}
/** fits real-size headgear to a drawn head */
export function hatFit(h: Head, kind: 'cap' | 'hat' | 'helmet') {
  const { H, z0, cy } = h, mx = Math.max(...h.rows.map(r => r[1])), fr = Math.max(...h.rows.slice(5).map(r => r[2])), bk = Math.min(...h.rows.map(r => r[3])), pad = 1 + h.hairT * 0.9, sx = (mx * H * pad) / 0.079, sy = ((fr - bk) * H * pad) / (0.137 + 0.057), y1 = cy + ((fr + bk) / 2) * H, helm = kind === 'helmet', zr = helm ? 1.585 : 1.709, zt = z0 + H * (1 + h.hairT * 0.7), zb = z0 + H * (helm ? 0.0 : h.rim), sz = (zt - zb) / (1.803 - zr), brim = Math.min(1, 1.25 / sy);
  return (p: Float32Array, i: number) => { const x = p[i], y = p[i + 1] - 0.04, z = p[i + 2]; p[i] = x * sx; let Y = y * sy; const lim = 0.105 * sy; if (Y > lim) Y = lim + (Y - lim) * brim; p[i + 1] = y1 + Y; p[i + 2] = zb + (z - zr) * sz; };
}
/** make the body thicker or thinner about its bones; hands about the grip, feet about the sole */
export function bodyFit(h: Head, k: Skeleton3) {
  const names = k.d.bones, F = names.map(n => { const b = n.replace(/_(l|r)$/, ''); return /^(thumb|index|middle|ring|pinky)/.test(n) ? h.body.hand : h.body[b] ?? (b === 'ball' ? h.body.foot : 1); });
  const O = names.map((n, i) => { const s = /_l$/.test(n) ? 'l' : 'r'; if (/^(thumb|index|middle|ring|pinky|hand)/.test(n)) { const a = k.rest[k.id['hand_' + s]], b = k.rest[k.id['middle_01_' + s]]; return { o: a.clone().lerp(b, 0.92).addScaledVector(k.hand[s].dors, -0.035), d: null }; } if (/^(foot|ball)/.test(n)) { const a = k.rest[k.id['foot_' + s]]; return { o: new T.Vector3(a.x, a.y + 0.02, 0), d: null }; } const o = k.rest[i], d = k.tail[i].clone().sub(o).normalize(); if (/^(spine|pelvis|neck|clav)/.test(n)) return { o: new T.Vector3(0, 0.02, 0), d: new T.Vector3(0, 0, 1) }; return { o, d }; }), v = new T.Vector3(), a = new T.Vector3();
  return (p: Float32Array, i: number, b: Uint8Array, w: Uint8Array, j: number) => { a.set(0, 0, 0); for (let q = 0; q < 4; q++) { const W = w[j + q]; if (!W) continue; const f = F[b[j + q]] - 1; if (!f) continue; const { o, d } = O[b[j + q]]; v.set(p[i], p[i + 1], p[i + 2]).sub(o); if (d) v.addScaledVector(d, -v.dot(d)); a.addScaledVector(v, (f * W) / 255); } p[i] += a.x; p[i + 1] += a.y; p[i + 2] += a.z; };
}
