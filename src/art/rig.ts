import { Camera } from '../engine/camera';
import { Col, FB, mixHex, Ramp, ramp, rgb } from '../engine/fb';
import type { Look } from '../core/types';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mixV = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** What a pose function describes; everything is in world metres. Knees and elbows are solved from it. */
export interface Spec {
  x: number; y: number; hip: number;      // pelvis
  face: number;                           // heading: 0 faces +y (towards the bowler), + turns towards +x
  lean?: number; side?: number;           // trunk bend forwards / to the character's right, radians
  twist?: number; hipTwist?: number;      // + brings the right shoulder / hip forwards
  fl: V3; fr: V3;                         // ankles
  toeL?: number; toeR?: number;           // foot heading relative to `face`
  hl?: V3; hr?: V3;                       // hands
  look?: V3;                              // what the head faces
  bat?: { top: V3; dir: V3; face: V3 };
  elbow?: V3;                             // pole for both elbows
  ball?: V3;
}
export interface Skin { shirt: number; shirt2: number; trouser: number; trim: number; cap: number; pattern: string; skin: number; hair: number; beard: number; head: Look['head'] | 'none'; build: number; pads: 0 | 1 | 2; gloves: 0 | 1 | 2; coat?: boolean; whites?: boolean }
export const SKINS = [0xf0b890, 0xc88a5c, 0x9a6440, 0x6a4028];
export const HAIR = [0x20180f, 0x4a2c18, 0x8a5a28];

const U: V3 = [0, 0, 1];
export function ik(a: V3, t: V3, l1: number, l2: number, pole: V3): [V3, V3] {
  let d = sub(t, a), L = len(d); const max = (l1 + l2) * 0.999;
  if (L > max) { d = [d[0] * max / L, d[1] * max / L, d[2] * max / L]; L = max; }
  if (L < 0.05) L = 0.05;
  const n = nrm(d), c = Math.min(1, Math.max(-1, (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L)));
  let p = sub(pole, [n[0] * dot(pole, n), n[1] * dot(pole, n), n[2] * dot(pole, n)]); p = len(p) < 1e-3 ? [0, 0, 1] : nrm(p);
  const s = Math.sqrt(1 - c * c);
  return [add(add(a, n, l1 * c), p, l1 * s), add(a, d)];
}

/** Shoulder positions for a described body: pose code needs them to swing an arm on a true circle. */
export function shoulders(s: Spec, h: number, build = 1): { l: V3; r: V3; neck: V3; S: V3 } {
  const F: V3 = [Math.sin(s.face), Math.cos(s.face), 0], R: V3 = [Math.cos(s.face), -Math.sin(s.face), 0], ln = s.lean ?? 0, sd = s.side ?? 0, tw = s.twist ?? 0;
  const S = nrm(add(add([0, 0, Math.cos(ln) * Math.cos(sd)], F, Math.sin(ln)), R, Math.sin(sd))), N = add([s.x, s.y, s.hip], S, 0.3 * h);
  const a = add([R[0] * Math.cos(tw), R[1] * Math.cos(tw), 0], F, Math.sin(tw)), A = nrm(sub(a, [S[0] * dot(a, S), S[1] * dot(a, S), S[2] * dot(a, S)])), w = 0.108 * h * (0.94 + build * 0.06);
  return { r: add(add(N, S, -0.022 * h), A, w), l: add(add(N, S, -0.022 * h), A, -w), neck: N, S };
}
export const ARM = 0.319; // straight arm, fraction of height
const BW = 260, BH = 260;
const col = new Uint32Array(BW * BH), own = new Uint8Array(BW * BH);
let bx0 = 0, by0 = 0, mx0 = 0, mx1 = 0, my0 = 0, my1 = 0;
const LX = -0.48, LY = -0.62, LZ = 0.62;
const q = [0, 0, 0];

interface Part { z: number; draw: () => void }

function cap(ax: number, ay: number, ar: number, bx: number, by: number, br: number, R: Ramp, paint?: (t: number, u: number, tone: number) => Col | 0, id = 1) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, L = Math.sqrt(L2) || 1e-3, nx = -dy / L, ny = dx / L;
  const m = Math.max(ar, br) + 1;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - m)), x1 = Math.min(BW - 1, Math.ceil(Math.max(ax, bx) + m)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - m)), y1 = Math.min(BH - 1, Math.ceil(Math.max(ay, by) + m));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay; let t = L2 > 1e-6 ? (px * dx + py * dy) / L2 : 0; const tt = t; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ey = py - dy * t, r = ar + (br - ar) * t, d2 = ex * ex + ey * ey;
    if (d2 > r * r) continue;
    const ux = ex / r, uy = ey / r, uz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
    const lum = ux * LX + uy * LY + uz * LZ, tone = lum < 0.02 ? 0 : lum < 0.46 ? 1 : lum < 0.9 ? 2 : 3;
    let c = R[tone];
    if (paint) { const u = ux * nx + uy * ny, p = paint(tt, u, tone); if (p) c = p; }
    const i = y * BW + x; col[i] = c; own[i] = id;
    if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
  }
}

/** Draw one figure. Returns the screen box it covered. */
export function drawFigure(fb: FB, cam: Camera, s: Spec, h: number, k: Skin, o: { outline?: boolean; dim?: number; shadow?: boolean } = {}): [number, number, number, number] | null {
  const F: V3 = [Math.sin(s.face), Math.cos(s.face), 0], R: V3 = [Math.cos(s.face), -Math.sin(s.face), 0];
  const P: V3 = [s.x, s.y, s.hip];
  if (!cam.p(P[0], P[1], P[2], q)) return null;
  const sc = cam.scale(q[2]); if (sc * h > 235 || sc * h < 2) return null;
  bx0 = Math.round(q[0]) - BW / 2; by0 = Math.round(q[1]) - BH / 2;
  if (bx0 > fb.w || bx0 + BW < 0 || by0 > fb.h || by0 + BH < 0) return null;
  const bld = 0.94 + k.build * 0.06, ln = s.lean ?? 0, sd = s.side ?? 0;
  const S = nrm(add(add([0, 0, Math.cos(ln) * Math.cos(sd)], F, Math.sin(ln)), R, Math.sin(sd)));
  const N = add(P, S, 0.3 * h);
  const ax = (tw: number): V3 => { const a = add([R[0] * Math.cos(tw), R[1] * Math.cos(tw), 0], F, Math.sin(tw)); return nrm(sub(a, [S[0] * dot(a, S), S[1] * dot(a, S), S[2] * dot(a, S)])); };
  const A = ax(s.twist ?? 0), B = ax(s.hipTwist ?? (s.twist ?? 0) * 0.35);
  const shR = add(add(N, S, -0.022 * h), A, 0.108 * h * bld), shL = add(add(N, S, -0.022 * h), A, -0.108 * h * bld);
  const hiR = add(P, B, 0.052 * h), hiL = add(P, B, -0.052 * h);
  const legs = 0.247 * h, shin = 0.245 * h;
  const ankR: V3 = [s.fr[0], s.fr[1], s.fr[2] + 0.045 * h], ankL: V3 = [s.fl[0], s.fl[1], s.fl[2] + 0.045 * h];
  const hd = (a: number): V3 => [Math.sin(s.face + a), Math.cos(s.face + a), 0];
  const tR = hd(s.toeR ?? 0.12), tL = hd(s.toeL ?? -0.12);
  const [knR, aR] = ik(hiR, ankR, legs, shin, add(tR, F, 0.7)), [knL, aL] = ik(hiL, ankL, legs, shin, add(tL, F, 0.7));
  const ua = 0.162 * h, fa = 0.158 * h, pole = s.elbow ?? add([0, 0, -0.9], F, -0.55);
  const dR = s.hr ?? add(add(shR, F, 0.06 * h), U, -0.3 * h), dL = s.hl ?? add(add(shL, F, 0.06 * h), U, -0.3 * h);
  const [elR, haR] = ik(shR, dR, ua, fa, add(pole, A, 0.45)), [elL, haL] = ik(shL, dL, ua, fa, add(pole, A, -0.45));
  const HC = add(add(N, S, 0.052 * h), [F[0], F[1], 0.35], 0.022 * h);
  const HF = s.look ? nrm(sub(s.look, HC)) : nrm(add(F, [0, 0, -0.05]));

  mx0 = BW; mx1 = 0; my0 = BH; my1 = 0; own.fill(0);
  const pj = (v: V3): [number, number, number] => { cam.p(v[0], v[1], v[2], q); return [q[0] - bx0, q[1] - by0, q[2]]; };
  const parts: Part[] = [];
  const limb = (a: V3, b: V3, ra: number, rb: number, Rm: Ramp, bias = 0, paint?: (t: number, u: number, tone: number) => Col | 0) => { const p = pj(a), r = pj(b); parts.push({ z: (p[2] + r[2]) / 2 + bias, draw: () => cap(p[0], p[1], Math.max(0.55, ra * sc), r[0], r[1], Math.max(0.5, rb * sc), Rm, paint) }); };
  const skin = ramp(SKINS[k.skin]), sh = ramp(k.shirt), sh2 = ramp(k.shirt2), tr = ramp(k.trouser), trim = ramp(k.trim), shoe = ramp(k.coat ? 0x202028 : 0xf0f0ec), padC = ramp(0xf4f2e8), wood = ramp(0xe8c078), grip = ramp(k.trim === 0x1a1a1a ? 0x303038 : k.trim);
  const pant = k.coat ? ramp(0x24242c) : tr;

  // legs
  for (const [hi, kn, an, toe] of [[hiR, knR, aR, tR], [hiL, knL, aL, tL]] as [V3, V3, V3, V3][]) {
    limb(hi, kn, 0.05 * h * bld, 0.036 * h, pant);
    limb(kn, an, 0.034 * h, 0.024 * h, pant);
    limb(add(an, U, -0.018 * h), add(add(an, toe, 0.095 * h), U, -0.024 * h), 0.025 * h, 0.021 * h, shoe, -0.01);
    if (k.pads) { // pads sit on the front of the shin and over the knee
      const fw = 0.026 * h, w = k.pads === 1 ? 0.05 : 0.043;
      limb(add(add(kn, toe, fw), U, 0.055 * h), add(add(an, toe, fw), U, 0.0), w * h, 0.04 * h, padC, -0.03, (t, u) => (sc > 14 && Math.abs(u) < 0.95 && (Math.abs(t - 0.24) < 0.045 || (t > 0.3 && (Math.abs(u - 0.33) < 0.1 || Math.abs(u + 0.33) < 0.1))) ? padC[1] : 0));
    }
  }
  // torso: tapered body with the kit pattern painted on it
  {
    const p = pj(add(P, S, -0.015 * h)), n = pj(add(N, S, -0.03 * h)), a = pj(add(P, B, 1)), c = pj(add(N, A, 1)), p0 = pj(P), n0 = pj(N);
    const hw = Math.hypot(a[0] - p0[0], a[1] - p0[1]) / sc, sw = Math.hypot(c[0] - n0[0], c[1] - n0[1]) / sc;
    const rh = (0.045 * hw + 0.055) * h * bld * sc, rs = (0.062 * sw + 0.052) * h * bld * sc;
    const front = dot(F, [cam.x - s.x, cam.y - s.y, 0]) > 0, plain = k.whites || k.coat;
    const paint = (t: number, u: number, tone: number): Col | 0 => {
      if (t < -0.02) return k.coat ? 0 : pant[tone];
      if (k.coat) return front && Math.abs(u) < 0.14 ? (t > 0.55 ? ramp(0xf0f0f0)[tone] : ramp(0xb8b8b0)[1]) : 0;
      if (plain) return front && sc > 13 && t > 0.8 && Math.abs(u) < 0.22 - (1 - t) * 0.5 ? trim[tone] : 0;
      switch (k.pattern) {
        case 'band': return t > 0.5 && t < 0.74 ? sh2[tone] : t > 0.76 && t < 0.8 ? trim[tone] : 0;
        case 'chevron': { const v = t + Math.abs(u) * 0.28; return v > 0.72 && v < 0.94 ? sh2[tone] : v >= 0.98 && v < 1.03 ? trim[tone] : 0; }
        case 'halves': return t < 0.42 ? sh2[tone] : t < 0.48 ? trim[tone] : 0;
        case 'sash': { const v = t - u * 0.4; return v > 0.36 && v < 0.62 ? sh2[tone] : 0; }
        case 'hoops': return (t > 0.3 && t < 0.42) || (t > 0.56 && t < 0.68) || (t > 0.82 && t < 0.92) ? sh2[tone] : 0;
        default: return t > 0.76 ? sh2[tone] : t > 0.71 ? trim[tone] : 0;
      }
    };
    parts.push({ z: (p[2] + n[2]) / 2, draw: () => cap(p[0], p[1], rh, n[0], n[1], rs, k.coat ? ramp(0xf0ece0) : sh, paint) });
    if (k.coat) { const lo = pj(add(P, U, -0.14 * h)); parts.push({ z: (p[2] + n[2]) / 2 + 0.02, draw: () => cap(p[0], p[1], rh * 1.02, lo[0], lo[1], rh * 1.12, ramp(0xf0ece0)) }); }
  }
  // arms
  const slv = k.coat ? ramp(0xf0ece0) : k.pattern === 'shoulder' && !k.whites ? sh2 : sh, long = k.whites || k.coat;
  for (const [a, e, w] of [[shR, elR, haR], [shL, elL, haL]] as [V3, V3, V3][]) {
    const bias = dot(sub(a, P), nrm([cam.x - s.x, cam.y - s.y, 0])) > 0 ? -0.05 : 0.02;
    limb(a, e, 0.034 * h * bld, 0.026 * h, slv, bias, long ? undefined : (t, _u, tone) => (t > 0.72 ? skin[tone] : 0));
    limb(e, w, 0.024 * h, 0.018 * h, long ? slv : skin, bias - 0.02);
    const g = k.gloves; limb(w, add(w, nrm(sub(w, e)), 0.028 * h), (g === 2 ? 0.038 : g ? 0.032 : 0.021) * h, (g === 2 ? 0.044 : g ? 0.032 : 0.019) * h, g === 2 ? ramp(0xe8d8a0) : g ? padC : skin, bias - 0.05);
  }
  // head
  {
    const c = pj(HC), r = Math.max(1.3, 0.0605 * h * sc), nk = pj(add(N, S, -0.01 * h));
    parts.push({ z: (c[2] + nk[2]) / 2 + 0.03, draw: () => cap(nk[0], nk[1], 0.03 * h * sc, c[0], c[1], 0.03 * h * sc, skin) });
    const view = nrm([cam.x - HC[0], cam.y - HC[1], cam.z - HC[2]]), rt = nrm(cross(U, view)), up = cross(view, rt); // rt = screen right
    const hair = ramp(HAIR[k.hair]), hat = ramp(k.head === 'hat' ? 0xf4f0e0 : k.cap), hel = k.head === 'helmet', grille = ramp(0x9098a0);
    const peak = add(HC, HF, 0.062 * h), pk = pj(add(peak, U, 0.026 * h));
    parts.push({
      z: c[2] - 0.06, draw: () => {
        const R0 = k.head === 'none' ? hair : hat, rr = r * (hel ? 1.12 : 1.02);
        const x0 = Math.floor(c[0] - rr - 1), x1 = Math.ceil(c[0] + rr + 1), y0 = Math.floor(c[1] - rr - 1), y1 = Math.ceil(c[1] + rr + 1);
        for (let y = Math.max(0, y0); y <= Math.min(BH - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(BW - 1, x1); x++) {
          const u = (x + 0.5 - c[0]) / rr, v = (y + 0.5 - c[1]) / (rr * 1.08), d = u * u + v * v; if (d > 1) continue;
          const w = Math.sqrt(1 - d), n: V3 = [rt[0] * u - up[0] * v + view[0] * w, rt[1] * u - up[1] * v + view[1] * w, rt[2] * u - up[2] * v + view[2] * w];
          const lum = u * LX + v * LY + w * LZ, tone = lum < 0.02 ? 0 : lum < 0.46 ? 1 : lum < 0.92 ? 2 : 3, fr = dot(n, HF), hi = n[2];
          let C: Ramp = R0, cc: Col | 0 = 0;
          if (hi > (hel ? 0.12 : 0.22)) C = R0; // cap, hat or helmet shell
          else if (fr > 0.12) { C = skin; if (k.beard === 2 && hi < -0.38) C = hair; else if (k.beard === 1 && hi < -0.3 && hi > -0.52 && fr > 0.75) C = hair; if (hel && r > 2.6 && hi < 0.0 && ((y - y0) & 1) === 0 && fr > 0.35) cc = grille[tone]; if (r > 3.4 && hi > -0.08 && hi < 0.12 && fr > 0.55 && fr < 0.93 && !cc) cc = rgb(0x181420); }
          else C = hel ? R0 : hair;
          const i = y * BW + x; col[i] = cc || C[tone]; own[i] = 1; if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
        }
        if (k.head !== 'none') { const t = pj(add(HC, U, 0.022 * h)); if (k.head === 'hat') { const a = pj(add(add(HC, rt, 0.1 * h), U, 0.02 * h)), b = pj(add(add(HC, rt, -0.1 * h), U, 0.02 * h)); cap(a[0], a[1], 0.014 * h * sc, b[0], b[1], 0.014 * h * sc, hat); } else if (dot(HF, view) > -0.35) cap(t[0], t[1], 0.02 * h * sc, pk[0], pk[1], Math.max(0.6, 0.016 * h * sc), hat); }
      },
    });
  }
  // bat
  if (s.bat) {
    const { top, dir, face } = s.bat, L = nrm(cross(dir, face)), g1 = add(top, dir, 0.27), toe = add(top, dir, 0.845);
    const a = pj(top), b = pj(g1), t = pj(toe), l = pj(add(g1, L, 1)), hw = Math.max(Math.hypot(l[0] - b[0], l[1] - b[1]) * 0.054, 0.024 * sc, 0.7);
    const facing = dot(face, [cam.x - top[0], cam.y - top[1], cam.z - top[2]]) > 0;
    parts.push({ z: (a[2] + b[2]) / 2 - 0.02, draw: () => cap(a[0], a[1], Math.max(0.5, 0.019 * sc), b[0], b[1], Math.max(0.5, 0.019 * sc), grip) });
    parts.push({
      z: (b[2] + t[2]) / 2 - 0.02, draw: () => {
        const dx = t[0] - b[0], dy = t[1] - b[1], D = Math.hypot(dx, dy) || 1, nx = -dy / D, ny = dx / D;
        const x0 = Math.floor(Math.min(b[0], t[0]) - hw - 1), x1 = Math.ceil(Math.max(b[0], t[0]) + hw + 1), y0 = Math.floor(Math.min(b[1], t[1]) - hw - 1), y1 = Math.ceil(Math.max(b[1], t[1]) + hw + 1);
        for (let y = Math.max(0, y0); y <= Math.min(BH - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(BW - 1, x1); x++) {
          const px = x + 0.5 - b[0], py = y + 0.5 - b[1], tt = (px * dx + py * dy) / (D * D), u = (px * nx + py * ny) / hw;
          if (tt < -0.02 || tt > 1.01 || Math.abs(u) > 1) continue; if (tt < 0.08 && Math.abs(u) > 0.35 + tt * 8) continue;
          let c = Math.abs(u) > 0.72 ? wood[1] : wood[2]; if (!facing && Math.abs(u) < 0.25) c = wood[3]; if (facing && tt > 0.12 && tt < 0.34 && Math.abs(u) < 0.6 && sc > 12) c = grip[2];
          const i = y * BW + x; col[i] = c; own[i] = 1; if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
        }
      },
    });
  }
  if (s.ball) { const b = pj(s.ball); parts.push({ z: b[2] - 0.05, draw: () => cap(b[0], b[1], Math.max(0.8, 0.04 * sc), b[0], b[1], Math.max(0.8, 0.04 * sc), ramp(k.whites ? 0xb01c20 : 0xf8f8f0)) }); }

  parts.sort((a, b) => b.z - a.z);
  for (const p of parts) p.draw();
  if (mx1 < mx0) return null;
  // composite with a dark silhouette outline
  const ol = rgb(mixHex(0x0c0814, 0x203010, 0.12)), dim = o.dim ?? 0;
  for (let y = Math.max(1, my0 - 1); y <= Math.min(BH - 2, my1 + 1); y++) {
    const fy = y + by0; if (fy < fb.cy0 || fy >= fb.cy1) continue;
    for (let x = Math.max(1, mx0 - 1); x <= Math.min(BW - 2, mx1 + 1); x++) {
      const i = y * BW + x, fx = x + bx0; if (fx < fb.cx0 || fx >= fb.cx1) continue;
      if (own[i]) fb.d[fy * fb.w + fx] = col[i];
      else if (o.outline !== false && (own[i - 1] || own[i + 1] || own[i - BW] || own[i + BW])) fb.d[fy * fb.w + fx] = ol;
    }
  }
  if (dim) fb.shade(mx0 + bx0, my0 + by0, mx1 - mx0 + 1, my1 - my0 + 1, ol, dim);
  return [mx0 + bx0, my0 + by0, mx1 + bx0, my1 + by0];
}
/** Soft elliptical ground shadow, offset away from the sun. */
export function drawShadow(fb: FB, cam: Camera, x: number, y: number, r: number, a = 0.35, lx = 0.25) {
  if (!cam.p(x - lx, y - 0.1, 0, q)) return; const s = cam.scale(q[2]), sq = Math.max(0.22, Math.sin(cam.pitch) || cam.z / Math.hypot(cam.z, q[2]));
  fb.disc(q[0], q[1], r * s, Math.max(0.6, r * s * sq), rgb(0x08140c), a);
}
