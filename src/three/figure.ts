import * as T from 'three';
import type { Kit, Look } from '../core/types';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { FigureData, Pose, Rig, Skeleton3 } from './skeleton';
import { Bits, HEAD, bodyFit, collarBits, hairBits, hatFit, headBits } from './heads';
import { FaceLook, blend, faceSheet, hex } from './faces';
import { weaveMap } from './surfaces';
// The cricketer: clothes and hands from Blender, a drawn big head on top; one mesh and one material per player, dressed by choosing parts and colours.
export const PARTS = ['head', 'eyes', 'arms', 'hands', 'hair', 'hairc', 'shirt', 'trousers', 'shoes', 'cap', 'hat', 'helmet', 'grille', 'pads', 'wkpads', 'gloves', 'wkgloves'] as const;
export type Part = (typeof PARTS)[number];
export type Outfit = 'cap' | 'hat' | 'bare' | 'batter' | 'keeper' | 'closein' | 'keeperhelmet';
const BASE: Part[] = ['arms', 'shirt', 'trousers', 'shoes'];
const OUT: Record<Outfit, Part[]> = { cap: [...BASE, 'hands', 'cap'], hat: [...BASE, 'hands', 'hat'], bare: [...BASE, 'hands'], batter: [...BASE, 'helmet', 'grille', 'pads', 'gloves'], keeper: [...BASE, 'cap', 'wkpads', 'wkgloves'], keeperhelmet: [...BASE, 'helmet', 'grille', 'wkpads', 'wkgloves'], closein: [...BASE, 'hands', 'helmet', 'grille', 'wkpads'] };
export type Lod = 0 | 1 | 2;
interface Piece { nv: number; p: Float32Array; n: Int8Array; uv: Uint16Array; j: Uint8Array; w: Uint8Array; i: ArrayLike<number> }
type Attr = T.BufferAttribute | T.InterleavedBufferAttribute;
const view = (a: Attr) => { const q = a as T.InterleavedBufferAttribute; return q.isInterleavedBufferAttribute ? { a: q.data.array as unknown as ArrayLike<number>, s: q.data.stride, o: q.offset } : { a: a.array as ArrayLike<number>, s: a.itemSize, o: 0 }; };


export class Wardrobe {
  skel!: Skeleton3; private bits = new Map<string, Piece>(); private geo = new Map<string, T.BufferGeometry>(); mask!: T.Texture; normal!: T.Texture; readonly weave = weaveMap();
  /** from the glTF file (y up, facing +z) to the game's figure space (z up, facing +y, his left along -x) */
  load(g: GLTF, mask: T.Texture, normal: T.Texture) {
    const X = g.parser.json.extras as FigureData & { lo: number[]; hi: number[] }, sz = X.hi.map((h, i) => h - X.lo[i]); this.skel = new Skeleton3(X); this.mask = mask; this.normal = normal; for (const t of [mask, normal]) { t.colorSpace = T.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; }
    g.scene.traverse(o => { const e = o as T.SkinnedMesh; if (!e.isMesh) return; const G = e.geometry, A = G.attributes, P = view(A.position as Attr), N = view(A.normal as Attr), n = A.position.count, q: Piece = { nv: n, p: new Float32Array(n * 3), n: new Int8Array(n * 4), uv: new Uint16Array(n * 2), j: new Uint8Array(n * 4), w: new Uint8Array(n * 4), i: G.index!.array }, U = view(A.uv as Attr), J = view(A.skinIndex as Attr), W = view(A.skinWeight as Attr);
      for (let k = 0; k < n; k++) { const a = P.o + k * P.s, c = N.o + k * N.s; q.p[k * 3] = -(X.lo[0] + (P.a[a] / 65535) * sz[0]); q.p[k * 3 + 1] = X.lo[2] + (P.a[a + 2] / 65535) * sz[2]; q.p[k * 3 + 2] = X.lo[1] + (P.a[a + 1] / 65535) * sz[1]; q.n[k * 4] = -N.a[c]; q.n[k * 4 + 1] = N.a[c + 2]; q.n[k * 4 + 2] = N.a[c + 1]; for (let d = 0; d < 2; d++) q.uv[k * 2 + d] = U.a[U.o + k * U.s + d]; for (let d = 0; d < 4; d++) { q.j[k * 4 + d] = J.a[J.o + k * J.s + d]; q.w[k * 4 + d] = W.a[W.o + k * W.s + d]; } }
      this.bits.set(o.userData.name ?? o.name, q); });
    return this;
  }
  /** clothes on a cartoon body with a big head. cut: which of five haircuts */
  geometry(o: Outfit, lod: Lod, cut = 0): T.BufferGeometry {
    const key = `${o}${lod}/${cut}`, had = this.geo.get(key); if (had) return had; const h = HEAD, k = this.skel, fit = bodyFit(h, k), under = o === 'bare' ? 0 : o === 'cap' || o === 'keeper' || o === 'hat' ? 1 : 2;
    const list = OUT[o], ms = list.map(n => { const q = this.bit(n, lod)!; return n === 'shirt' ? { ...q, i: this.main(q) } : q; }), own: Bits[] = [headBits(h, k, lod), hairBits(h, k, lod, cut, under), collarBits(h, k, lod)], nv = ms.reduce((a, m) => a + m.nv, 0) + own.reduce((a, b) => a + b.part.length, 0), ni = ms.reduce((a, m) => a + m.i.length, 0) + own.reduce((a, b) => a + b.i.length, 0);
    const g = new T.BufferGeometry(), pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), sj = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), pt = new Uint8Array(nv * 4), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), rest = new Float32Array(nv * 3); let v0 = 0, i0 = 0; const squeeze = o === 'batter' || o === 'keeper' || o === 'closein' || o === 'keeperhelmet';
    ms.forEach((m, mi) => { const name = list[mi], id = PARTS.indexOf(name); pos.set(m.p, v0 * 3); nor.set(m.n, v0 * 4); uv.set(m.uv, v0 * 2); sj.set(m.j, v0 * 4); sw.set(m.w, v0 * 4); if (squeeze && name === 'trousers') this.strap(pos, v0, m.nv); if (name === 'shirt' || name === 'arms') this.shoulder(pos, sj, sw, v0, m.nv); if (name === 'shirt') this.even(m, lod, sj, sw, v0); rest.set(pos.subarray(v0 * 3, (v0 + m.nv) * 3), v0 * 3);
      const hat = name === 'cap' || name === 'hat' || name === 'helmet' || name === 'grille' ? hatFit(h, name === 'grille' ? 'helmet' : name) : null; for (let q = 0; q < m.nv; q++) { pt[(v0 + q) * 4] = id; if (hat) hat(pos, (v0 + q) * 3); else fit(pos, (v0 + q) * 3, sj, sw, (v0 + q) * 4); } for (let q = 0; q < m.i.length; q++) ix[i0 + q] = m.i[q] + v0; v0 += m.nv; i0 += m.i.length; });
    for (const b of own) { const n = b.part.length; pos.set(b.p, v0 * 3); rest.set(b.p, v0 * 3); for (let q = 0; q < n; q++) { for (let d = 0; d < 3; d++) nor[(v0 + q) * 4 + d] = Math.round(b.n[q * 3 + d] * 127); pt[(v0 + q) * 4] = b.part[q]; pt[(v0 + q) * 4 + 1] = b.tag[q]; pt[(v0 + q) * 4 + 2] = b === own[1] && cut >= 2 ? 2 : 1; for (let d = 0; d < 2; d++) { sj[(v0 + q) * 4 + d] = b.b[q * 2 + d]; sw[(v0 + q) * 4 + d] = b.w[q * 2 + d]; } } if (b === own[2]) this.follow(rest, sj, sw, ms.slice(0, list.indexOf('shirt')).reduce((a, m) => a + m.nv, 0), ms[list.indexOf('shirt')].nv, v0, n); for (let q = 0; q < b.i.length; q++) ix[i0 + q] = b.i[q] + v0; v0 += n; i0 += b.i.length; }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aRest', new T.BufferAttribute(rest, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 2, true)); g.setAttribute('skinIndex', new T.BufferAttribute(sj, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4, true)); g.setAttribute('part', new T.BufferAttribute(pt, 4)); g.setIndex(new T.BufferAttribute(ix, 1)); this.geo.set(key, g); return g;
  }
  /** Neighbouring points of the shirt must follow the bones alike, or stripes and lettering tear when an arm moves. Each point takes the average of its neighbours, a few times over. */
  private even(m: Piece, lod: Lod, sj: Uint8Array, sw: Uint8Array, v0: number) {
    const id = new Map<string, number>(), rep: number[] = []; for (let i = 0; i < m.nv; i++) { const k = [0, 1, 2].map(d => Math.round(m.p[i * 3 + d] * 2000)).join(); if (!id.has(k)) id.set(k, i); rep.push(id.get(k)!); } const nb: Set<number>[] = Array.from({ length: m.nv }, () => new Set<number>()); for (let i = 0; i < m.i.length; i += 3) for (let k = 0; k < 3; k++) { const a = rep[m.i[i + k]], b = rep[m.i[i + ((k + 1) % 3)]]; nb[a].add(b); nb[b].add(a); }
    const B = this.skel.n; let w = new Float32Array(m.nv * B); for (let i = 0; i < m.nv; i++) if (rep[i] === i) for (let d = 0; d < 4; d++) w[i * B + sj[(v0 + i) * 4 + d]] += sw[(v0 + i) * 4 + d]; const used = Array.from({ length: B }, (_, b) => b).filter(b => { for (let i = 0; i < m.nv; i++) if (w[i * B + b]) return true; return false; });
    for (let it = 0; it < [9, 6, 3][lod]; it++) { const q = Float32Array.from(w); for (let i = 0; i < m.nv; i++) if (rep[i] === i && nb[i].size) for (const b of used) { let s = 0; for (const j of nb[i]) s += w[j * B + b]; q[i * B + b] = w[i * B + b] * 0.4 + (s / nb[i].size) * 0.6; } w = q; }
    for (let i = 0; i < m.nv; i++) { const r = rep[i] * B, top = used.map(b => [b, w[r + b]]).sort((a, b) => b[1] - a[1]).slice(0, 4), t = top.reduce((a, q) => a + q[1], 0); let left = 255; for (let d = 3; d >= 0; d--) { const x = d ? Math.round((top[d][1] / t) * 255) : left; sj[(v0 + i) * 4 + d] = top[d][0]; sw[(v0 + i) * 4 + d] = x; left -= x; } }
  }
  /** the triangles of the biggest connected piece: the shirt without its collar */
  private main(m: Piece): number[] { const id = new Map<string, number>(), rep: number[] = []; for (let i = 0; i < m.nv; i++) { const k = [0, 1, 2].map(d => Math.round(m.p[i * 3 + d] * 2000)).join(); if (!id.has(k)) id.set(k, i); rep.push(id.get(k)!); } const par = rep.map((_, i) => i), f = (x: number) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }; for (let i = 0; i < m.i.length; i += 3) { const a = f(rep[m.i[i]]); par[f(rep[m.i[i + 1]])] = a; par[f(rep[m.i[i + 2]])] = f(a); } const n = new Map<number, number>(); for (let i = 0; i < m.nv; i++) { const r = f(rep[i]); n.set(r, (n.get(r) ?? 0) + 1); } const top = [...n].sort((a, b) => b[1] - a[1])[0][0], o: number[] = []; for (let i = 0; i < m.i.length; i += 3) if (f(rep[m.i[i]]) === top) o.push(m.i[i], m.i[i + 1], m.i[i + 2]); return o; }
  /** the collar moves with the cloth it is sewn to */
  private follow(p: Float32Array, sj: Uint8Array, sw: Uint8Array, s0: number, sn: number, c0: number, cn: number) { const near: number[] = []; for (let i = s0; i < s0 + sn; i++) if (p[i * 3 + 2] > 1.44) near.push(i); for (let i = c0; i < c0 + cn; i++) { let b = near[0], d0 = 9; for (const q of near) { const d = (p[q * 3] - p[i * 3]) ** 2 + (p[q * 3 + 1] - p[i * 3 + 1]) ** 2 + (p[q * 3 + 2] - p[i * 3 + 2]) ** 2; if (d < d0) { d0 = d; b = q; } } for (let d = 0; d < 4; d++) { sj[i * 4 + d] = sj[b * 4 + d]; sw[i * 4 + d] = sw[b * 4 + d]; } } }
  /** trousers are strapped in under pads */
  private strap(pos: Float32Array, v0: number, n: number) { for (let k = v0; k < v0 + n; k++) { const z = pos[k * 3 + 2]; if (z >= 0.7) continue; const x = -pos[k * 3], y = -pos[k * 3 + 1], t = Math.min(1, Math.max(0, (z - 0.074) / 0.882)), cx = Math.sign(x) * (0.205 - 0.092 * t), cy = -0.016 + 0.024 * t, f = 1 - 0.2 * Math.min(1, (0.7 - z) / 0.08); pos[k * 3] = -(cx + (x - cx) * f); pos[k * 3 + 1] = -(cy + (y - cy) * f); } }
  /** cloth on the neck side of the shoulder joint must not swing up when the arm comes down */
  private shoulder(pos: Float32Array, sj: Uint8Array, sw: Uint8Array, v0: number, n: number) { for (const sd of ['l', 'r'] as const) { const id = this.skel.id, U = id['upperarm_' + sd], C = id['clavicle_' + sd], J = this.skel.rest[U]; for (let k = v0 * 4; k < (v0 + n) * 4; k += 4) for (let a = 0; a < 4; a++) if (sj[k + a] === U && sw[k + a]) { const q = (k / 4) * 3, d = Math.abs(J.x) - Math.abs(pos[q]), lo2 = pos[q + 2] < J.z - 0.07 ? -0.0 : -0.035, f = Math.min(1, Math.max(0, (d - lo2) / 0.075)), mv = Math.round(sw[k + a] * f * f * (3 - 2 * f)); if (!mv) continue; let to = -1, lw = 999, li = 0; for (let b = 0; b < 4; b++) { if (sj[k + b] === C && sw[k + b]) to = b; if (b !== a && sw[k + b] < lw) { lw = sw[k + b]; li = b; } } if (to < 0) { to = li; sj[k + to] = C; } sw[k + a] -= mv; sw[k + to] += mv; } } }
  private bit(n: Part, lod: Lod): Piece | undefined { for (let l = lod; l >= 0; l--) { const q = this.bits.get(`${n}.${l}`); if (q) return q; } return undefined; }
}

const SKIN = [0xe9a67c, 0xcf8f60, 0x9c5f3a, 0x653a24], HAIR = [0x1d1a22, 0x4a2a1a, 0xa8713a], EYES = [0x7a4a20, 0x5a2e16, 0x8a5a1c, 0x2f7a5a, 0x2c6fb0], PAT: Record<string, number> = { none: 0, band: 1, chevron: 2, halves: 3, sash: 4, hoops: 5, shoulder: 6 };
/** id picks the face, hair and beard that stay with a man for his whole career; worn = 0..1, how long he has been out there */
export interface Dressing { kit: Kit; look: Look; whites: boolean; outfit: Outfit; name?: string; number?: number; umpire?: boolean; id?: string; brand?: string; worn?: number }
const VS = `attribute vec4 part; attribute vec3 aRest; varying float vPart; varying vec3 vRest; varying vec2 vTag;`;
// what every part is made of: colour, roughness, metal, how much light it lets through (skin), how thin it is, how strong its cloth weave is
const FS = `varying float vPart; varying vec3 vRest; varying vec2 vTag; uniform sampler2D uMask, uName, uDraw, uWeave; uniform vec3 cSkin, cHair, cShirt, cShirt2, cTrim, cTrouser, cStripe, cCap, cCap2, cPad, cPad2, cGlove, cGlove2; uniform vec4 uHead; uniform float uPat, uHasName, uWorn, uSoil, uMood; float figRough, figMetal, figSkin, figThin, figWeave, figFuzz;
float fband(float a, float b, float x){ float w = fwidth(x) + 1e-5; return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
float fstep(float a, float x){ float w = fwidth(x) + 1e-5; return smoothstep(a - w, a + w, x); }
float fh(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float fn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
/** a shadow only half reaches a face, so that the eyes always read; light gets through an ear */
float softShade(float s){ return floor(vPart + .5) < .5 && vTag.y > .5 ? mix(1., s, .55) : s; }
/** head, hair and collar */
vec3 drawn(float id, vec3 p){ vec3 h = vec3(-p.x, p.y - uHead.z, p.z - uHead.y) / uHead.x; float tag = floor(vTag.x + .5);
  if (id == 6.) { figRough = .85; figFuzz = .6; return gl_FrontFacing ? cTrim : cTrim * .55; }
  if (id == 4.) { float st = fn(vec3(atan(h.x, h.y + .04) * 46., h.z * 5., length(h.xy) * 9.)), s2 = fn(vec3(atan(h.x, h.y + .04) * 130., h.z * 9., 3.)); figRough = .40 + .22 * st; figFuzz = .8; return cHair * (.62 + .55 * st + .35 * s2) * (.62 + .5 * vTag.x / 255.); }
  vec3 c = cSkin * (.95 + .10 * fn(p * 21.)); figSkin = 1.; float wet = uWorn * smoothstep(.40, .70, fn(p * vec3(34., 34., 20.))) * smoothstep(.5, .85, h.z); figRough = .50 - .20 * wet;
  if (tag == 1.) { figThin = .9; return c * vec3(1.04, .80, .76); } if (tag == 2.) return c;
  c *= mix(vec3(1.), vec3(1.05, .84, .80), exp(-dot(vec2(h.x, h.z - .245) / vec2(.06, .045), vec2(h.x, h.z - .245) / vec2(.06, .045))) * step(0., h.y)); figThin = .25 * smoothstep(.30, .42, abs(h.x));
  if (h.y > -.02) { vec2 u = vec2(h.x + .5, h.z); if (u.x > .004 && u.x < .996 && u.y < .996) { vec4 F = texture2D(uDraw, (u + vec2(mod(uMood, 2.), 1. - floor(uMood * .5))) * .5, -1.1); c = c * (1. - F.a) + F.rgb; vec2 e = vec2(abs(h.x) - .188, h.z - .351) / vec2(.080, .112); float eye = 1. - smoothstep(.80, .95, length(e)); if (uMood > .5 && uMood < 1.5 || uMood > 2.5) eye = 0.; figRough = mix(figRough, .06, eye * F.a); figSkin *= 1. - F.a * .8; } } return c; }
vec3 figure(vec2 uvv){ vec3 m = texture2D(uMask, uvv).rgb; float id = floor(vPart + .5); vec3 p = vRest; vec3 c; figRough = .78; figMetal = 0.; figSkin = 0.; figThin = 0.; figWeave = 0.; figFuzz = 0.;
  if (vTag.y > .5) return drawn(id, p);
  if (id == 2. || id == 3.) { c = cSkin * (.94 + .12 * fn(p * 26.)); figRough = .52; figSkin = 1.; figThin = id == 3. ? .3 : 0.; return c * m.r; }
  if (id == 6.) { c = cShirt; float s = 0.; float ax = abs(p.x); figRough = .84; figWeave = 1.; figFuzz = 1.; float arm = smoothstep(.215, .235, ax), wet = uWorn * smoothstep(.38, .62, fn(p * vec3(9., 9., 6.)) * .6 + fn(p * 23.) * .4) * (exp(-pow((p.z - 1.36) / .10, 2.)) * (1. - arm) + smoothstep(.10, .17, ax) * smoothstep(1.24, 1.33, p.z) * smoothstep(1.42, 1.36, p.z));
    if (uPat == 1.) s = fband(1.255, 1.335, p.z) * (1. - arm); else if (uPat == 2.) { float y = p.z + ax * .55; s = fband(1.33, 1.385, y) + fband(1.41, 1.43, y); s *= 1. - arm; } else if (uPat == 3.) s = fstep(0., p.x); else if (uPat == 4.) s = fband(-.055, .055, (p.x * sign(p.y)) * .8 + (p.z - 1.25) * .62) * (1. - arm); else if (uPat == 5.) { float q = abs(fract(p.z * 9.) - .5), w = fwidth(p.z) * 9. + 1e-4; s = smoothstep(.25 - w, .25 + w, q); } else if (uPat == 6.) s = fstep(1.405 - .0, p.z + ax * .36 - .02);
    c = mix(c, cShirt2, clamp(s, 0., 1.)); c = mix(c, cTrim, m.g); c = mix(c, c * .55, m.b * step(0., p.y));
    if (uHasName > .5 && abs(p.y + .012) > .012 && ax < .16) { bool back = p.y < 0.; vec2 q = vec2(back ? (p.x + .16) / .32 : (.16 - p.x) / .32, (p.z - 1.10) / .32); if (q.y > 0. && q.y < 1.) { float a = texture2D(uName, vec2((q.x + (back ? 0. : 1.)) * .5, q.y)).r; float l = dot(uPat == 5. || uPat == 3. ? (cShirt + cShirt2) * .5 : mix(cShirt, cShirt2, clamp(s, 0., 1.)), vec3(.3, .6, .1)); c = mix(c, l > .27 ? vec3(.02, .025, .05) : vec3(.92), a); } }
    c *= 1. - .30 * wet; figRough = mix(figRough, .52, wet); return c * m.r; }
  if (id == 7.) { c = mix(cTrouser, cStripe, m.g); c = mix(c, cTrouser * .86, m.b); figRough = .86; figWeave = 1.; figFuzz = 1.; float so = uSoil * smoothstep(.42, .66, fn(p * 13.) * .65 + fn(p * 41.) * .35) * exp(-pow((p.z - .50) / .11, 2.)) * smoothstep(-.03, .05, p.y); c = mix(c, vec3(.17, .16, .055), so * .8); return c * m.r; }
  if (id == 8.) { figRough = .42; c = mix(vec3(.86), vec3(.42, .43, .45), m.g); c = mix(c, cStripe * .8, m.b); c *= 1. - uSoil * .5 * smoothstep(.45, .75, fn(p * 40.)) * smoothstep(.07, .0, p.z); return c * m.r; }
  if (id == 9.) { c = mix(cCap, cCap2, max(m.g, m.b)); figWeave = .8; figFuzz = .8; return c * m.r; }
  if (id == 10.) { c = mix(vec3(.84, .82, .74), cCap, m.g); figWeave = 1.; figFuzz = .8; return c * m.r; }
  if (id == 11.) { figRough = .20 + .10 * fn(p * 30.); c = mix(cCap, cCap * .8, m.g); c = mix(c, cCap2, m.b); return c * m.r; }
  if (id == 12.) { figRough = .30; figMetal = .55; return vec3(.72, .74, .78) * m.r; }
  if (id == 13. || id == 14.) { figRough = .50 + .16 * fn(p * 60.); figWeave = .25; c = mix(cPad, cPad2, m.g); return c * m.r; }
  figRough = .62; figWeave = .35; c = mix(cGlove, cGlove2, m.g); return c * m.r; }`;

const part = (s: string, a: string | RegExp, b: string) => { const r = s.replace(a, b); if (r === s) throw new Error('three.js changed: ' + String(a).slice(0, 50)); return r; };
// Light in skin: it travels a few millimetres, red the farthest, so the edge of a shadow is soft and red (wrap), and an ear or a fingertip glows with the light behind it (through).
// Rim light: at a grazing angle cloth fuzz, hair and skin catch the light that stands behind a man. The Fresnel term says how much.
const LIGHT = part(part(T.ShaderChunk.lights_physical_pars_fragment, 'vec3 irradiance = dotNL * directLight.color;', `vec3 irradiance = dotNL * directLight.color; float rawNL = dot(geometryNormal, directLight.direction); vec3 skinWrap = vec3(.34, .13, .08) * figSkin; vec3 softIrr = clamp((rawNL + skinWrap) / ((1. + skinWrap) * (1. + skinWrap)), 0., 1.) * directLight.color;
  float through = pow(saturate(dot(geometryViewDir, -normalize(directLight.direction + geometryNormal * .35))), 2.5) * .9 + .25 * saturate(-rawNL); softIrr += directLight.color * through * figThin * vec3(1., .30, .16);
  float graze = pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.5), behind = smoothstep(-.35, .75, dot(-geometryViewDir, directLight.direction)); softIrr += directLight.color * graze * behind * saturate(rawNL + .45) * (.35 + .75 * figFuzz);`), 'reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += softIrr * diffuseBRDF');
const SHADE = part(part(T.ShaderChunk.lights_fragment_begin, /\? getShadow\(/g, '? softShade( getShadow('), /( vDirectionalShadowCoord\[ i \] \)| vSpotLightCoord\[ i \] \)) : 1\.0/g, '$1 ) : 1.0');
/** the ink round a figure: the same mesh, a little fatter, seen from inside */
const INK = 0.8;
export function inkMaterial(solid = false): T.MeshBasicMaterial { const U = { uInk: { value: new T.Vector3(0.004, 1, 1) } }, m = new T.MeshBasicMaterial({ color: 0x140d12, side: T.BackSide }); m.userData.U = U;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); if (solid) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uInk;').replace('#include <project_vertex>', '#include <project_vertex>\nvec2 inkD = (projectionMatrix * modelViewMatrix * vec4(normal, 0.)).xy; float inkL = length(inkD); if (inkL > 1e-5) gl_Position.xy += inkD / inkL * uInk.x * vec2(uInk.y, 1.) * gl_Position.w; gl_Position.z += .00002 * gl_Position.w;'); return; } s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uInk; attribute vec4 part;').replace('#include <project_vertex>', '#include <project_vertex>\nvec3 inkN = (viewMatrix * modelMatrix * boneTextureNormal).xyz; vec2 inkD = (projectionMatrix * vec4(inkN, 0.)).xy; float inkL = length(inkD); if (inkL > 1e-5) gl_Position.xy += inkD / inkL * uInk.x * vec2(uInk.y, 1.) * gl_Position.w * ((part.x > .5 && part.x < 1.5) || (part.x > 11.5 && part.x < 12.5) ? 0. : 1.); { vec4 q = projectionMatrix * vec4(mvPosition.xyz - vec3(0., 0., part.x < .5 ? .022 : part.x > 5.5 && part.x < 7.5 ? .014 : .004), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nmat4 inkM = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW; vec4 boneTextureNormal = vec4(mat3(bindMatrixInverse) * mat3(inkM) * mat3(bindMatrix) * normal, 0.);'); };
  m.customProgramCacheKey = () => (solid ? 'inksolid' : 'ink'); return m; }
export function figureMaterial(w: Wardrobe): T.MeshStandardMaterial {
  const col = () => ({ value: new T.Color() }), U = { uMask: { value: w.mask }, uWeave: { value: w.weave }, uWorn: { value: 0 }, uSoil: { value: 0 }, uName: { value: null as T.Texture | null }, uDraw: { value: null as T.Texture | null }, uHead: { value: new T.Vector4(HEAD.H, HEAD.z0, HEAD.cy, 0) }, uMood: { value: 0 }, uPat: { value: 0 }, uHasName: { value: 0 }, cSkin: col(), cHair: col(), cShirt: col(), cShirt2: col(), cTrim: col(), cTrouser: col(), cStripe: col(), cCap: col(), cCap2: col(), cPad: col(), cPad2: col(), cGlove: col(), cGlove2: col() };
  const m = new T.MeshStandardMaterial({ normalMap: w.normal, normalScale: new T.Vector2(0.85, 0.85), side: T.DoubleSide }); m.shadowSide = T.FrontSide; m.userData.U = U;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part.x; vRest = aRest; vTag = part.yz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FS).replace('#include <lights_physical_pars_fragment>', LIGHT).replace('#include <lights_fragment_begin>', SHADE).replace('#include <map_fragment>', 'diffuseColor.rgb = figure(vNormalMapUv);').replace('#include <roughnessmap_fragment>', 'vec4 weave = texture2D(uWeave, vNormalMapUv * 70.); float roughnessFactor = clamp(figRough + (weave.b - .5) * .30 * figWeave, .04, 1.); diffuseColor.rgb *= 1. + (weave.a - .5) * .34 * figWeave;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = figMetal;')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.; mapN.xy = mapN.xy * normalScale + (weave.xy * 2. - 1.) * .55 * figWeave; normal = normalize(tbn * mapN);'); };
  m.customProgramCacheKey = () => 'figure'; return m;
}
const nameTex = new Map<string, T.Texture>();
/** name and number for the back (left half), maker's badge, sponsor and small number for the front (right half) */
function print(name: string, num: number, brand: string, whites: boolean) {
  const k = [name, num, brand, whites].join(), had = nameTex.get(k); if (had) return had; const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!, F = (px: number, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`, fit = (s: string, max: number, px: number, x: number, y: number) => { do { g.font = F(px); px -= 2; } while (g.measureText(s).width > max && px > 14); g.fillText(s, x, y); };
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#fff'; g.textAlign = 'center'; if (name) { fit(name, 232, 40, 128, 52); g.font = F(170); g.fillText(String(num), 128, 212); }
  g.beginPath(); g.moveTo(256 + 178, 14); g.lineTo(256 + 164, 34); g.lineTo(256 + 174, 34); g.lineTo(256 + 168, 52); g.lineTo(256 + 188, 28); g.lineTo(256 + 177, 28); g.lineTo(256 + 185, 14); g.closePath(); g.fill(); if (!whites && name) { g.font = F(34); g.fillText(String(num), 256 + 74, 46); } if (brand) fit(brand, whites ? 120 : 184, whites ? 26 : 46, 256 + 128, whites ? 84 : 112);
  const t = new T.CanvasTexture(c); t.anisotropy = 4; if (nameTex.size > 80) { const f = nameTex.keys().next().value!; nameTex.get(f)!.dispose(); nameTex.delete(f); } nameTex.set(k, t); return t;
}
const hash = (s: string) => [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);


export class Figure {
  readonly rig: Rig; readonly mesh: T.SkinnedMesh; readonly mat: T.MeshStandardMaterial; private skel: T.Skeleton; private key = ''; private lod: Lod = 1; private cut = 0; readonly feel = new T.Vector3(); readonly ink: T.SkinnedMesh; outfit: Outfit = 'cap'; height = 1.8;
  constructor(readonly w: Wardrobe) {
    this.rig = new Rig(w.skel); this.mat = figureMaterial(w); const n = w.skel.n, bones = Array.from({ length: n }, () => new T.Bone()); this.skel = new T.Skeleton(bones, bones.map(() => new T.Matrix4())); this.skel.computeBoneTexture(); this.skel.update = () => { /* written by pose() */ };
    const g = w.geometry('cap', 1); this.mesh = new T.SkinnedMesh(g, this.mat); this.ink = new T.SkinnedMesh(g, inkMaterial()); for (const m of [this.mesh, this.ink]) { m.bindMode = T.DetachedBindMode; m.skeleton = this.skel; m.bindMatrix.identity(); m.bindMatrixInverse.identity(); m.frustumCulled = false; } this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.add(this.ink);
  }
  dress(d: Dressing) {
    const key = JSON.stringify(d); if (key === this.key) return; this.key = key; const U = this.mat.userData.U, k = d.kit, W = 0xf2efe4, set = (n: string, h: number) => U[n].value.setHex(h), h = hash(d.id ?? 'umpire'), L = d.look; this.outfit = d.outfit; this.height = L.height; this.cut = L.skin === 3 ? [2, 4, 3][(h >>> 5) % 3] : L.skin === 2 ? [0, 1, 2, 4][(h >>> 5) % 4] : [0, 1, 3, 0, 1][(h >>> 5) % 5]; this.mesh.geometry = this.ink.geometry = this.w.geometry(d.outfit, this.lod, this.cut);
    const skin = SKIN[L.skin] ?? SKIN[1], hair = HAIR[Math.min(L.hair, [2, 1, 0, 0][L.skin] ?? 1)], eye = EYES[(h >>> 12) % (L.skin === 0 ? 5 : 3)], face: FaceLook = { eye: hex(eye), hair: hex(hair), skin: hex(skin), line: blend('#1c0f12', hex(hair), 0.12), brow: (h >>> 16) % 3, beard: L.beard as 0 | 1 | 2, tash: L.beard === 1 && (h >>> 9) % 4 === 3 };
    set('cSkin', skin); set('cHair', hair); U.uDraw.value = faceSheet(face); U.uWorn.value = d.worn ?? 0.35; U.uSoil.value = d.umpire ? 0 : ((h >>> 15) % 3) * 0.32 * (d.whites ? 1 : 0.6);
    const lum = (h: number) => 0.3 * ((h >> 16) & 255) + 0.59 * ((h >> 8) & 255) + 0.11 * (h & 255), trim = k.shirt2 === 0xffffff ? k.shirt : k.shirt2;
    if (d.umpire) { set('cShirt', 0xf4f1ea); set('cShirt2', 0xf4f1ea); set('cTrim', 0xe6e2d8); set('cTrouser', 0x1c1e26); set('cStripe', 0x1c1e26); U.uPat.value = 0; }
    else if (d.whites) { set('cShirt', W); set('cShirt2', W); set('cTrim', trim); set('cTrouser', W); set('cStripe', W); U.uPat.value = 0; }
    else { set('cShirt', k.shirt); set('cShirt2', k.shirt2); set('cTrim', k.trim); set('cTrouser', k.trouser); set('cStripe', k.shirt2 === k.trouser ? k.trim : k.shirt2); U.uPat.value = PAT[k.pattern] ?? 0; }
    set('cCap', d.umpire ? 0xf0ecde : k.cap); set('cCap2', k.cap === trim ? k.trim : trim); const colourPads = !d.whites && lum(k.shirt) < 200; set('cPad', colourPads ? k.shirt : 0xf0eee6); set('cPad2', d.whites ? 0xd8d4c6 : 0x20242c); set('cGlove', d.outfit.startsWith('keeper') ? trim : colourPads ? k.shirt : 0xf0eee6); set('cGlove2', d.outfit.startsWith('keeper') ? 0x5a2c1c : 0xd9cdb4);
    U.uHasName.value = d.umpire ? 0 : 1; if (!d.umpire) U.uName.value = print(d.name ?? '', d.number ?? 1, d.brand ?? '', d.whites);
  }
  /** the ink keeps pace with the size on the screen: px is his height in pixels */
  line(px: number, w: number, hgt: number) { const t = Math.min(2.2, Math.max(0.5, px * 0.0042)) * INK; (this.ink.material as T.Material).userData.U.uInk.value.set((2 * t) / hgt, hgt / w, 0); }
  setLod(l: Lod) { if (l === this.lod) return; this.lod = l; this.mesh.geometry = this.ink.geometry = this.w.geometry(this.outfit, l, this.cut); }
  /** move the face a little way towards an expression */
  show(to: [number, number, number], dt: number) { const f = this.feel, k = 1 - Math.exp(-dt * 11); f.x += (to[0] - f.x) * k; f.y += (to[1] - f.y) * k; f.z = to[2]; this.mat.userData.U.uMood.value = f.z > 0.5 ? 3 : f.x > 0.35 ? 1 : f.y > 0.4 ? 2 : 0; }
  pose(p: Pose, blend?: (r: Rig) => void) { this.rig.solve(p, this.height); blend?.(this.rig); this.rig.write(this.skel.boneMatrices as Float32Array); this.skel.boneTexture!.needsUpdate = true; }
}
