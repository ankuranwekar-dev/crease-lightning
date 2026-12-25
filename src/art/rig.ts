// The language poses are written in: points in world metres.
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
  kneeL?: V3; kneeR?: V3;                 // where a knee points, if not over the toes
  elbowL?: V3; elbowR?: V3;               // or one for each: where the elbow points
  ball?: V3;
}
/** Shoulder positions for a described body: pose code needs them to swing an arm on a true circle. */
export function shoulders(s: Spec, h: number, build = 1): { l: V3; r: V3; neck: V3; S: V3 } {
  const F: V3 = [Math.sin(s.face), Math.cos(s.face), 0], R: V3 = [Math.cos(s.face), -Math.sin(s.face), 0], ln = s.lean ?? 0, sd = s.side ?? 0, tw = s.twist ?? 0;
  const S = nrm(add(add([0, 0, Math.cos(ln) * Math.cos(sd)], F, Math.sin(ln)), R, Math.sin(sd))), N = add([s.x, s.y, s.hip], S, 0.3 * h);
  const a = add([R[0] * Math.cos(tw), R[1] * Math.cos(tw), 0], F, Math.sin(tw)), A = nrm(sub(a, [S[0] * dot(a, S), S[1] * dot(a, S), S[2] * dot(a, S)])), w = 0.108 * h * (0.94 + build * 0.06);
  return { r: add(add(N, S, -0.022 * h), A, w), l: add(add(N, S, -0.022 * h), A, -w), neck: N, S };
}
export const ARM = 0.319; // straight arm, fraction of height
/** Mirror a pose left-to-right about the plane x = X: turns right-handers into left-handers. */
export function mirror(s: Spec, X: number): Spec {
  const m = (v: V3 | undefined): V3 | undefined => v && [2 * X - v[0], v[1], v[2]], n = (v: V3): V3 => [-v[0], v[1], v[2]];
  return { ...s, x: 2 * X - s.x, face: -s.face, twist: -(s.twist ?? 0), hipTwist: s.hipTwist === undefined ? undefined : -s.hipTwist, side: -(s.side ?? 0), fl: m(s.fr)!, fr: m(s.fl)!, toeL: -(s.toeR ?? 0.12), toeR: -(s.toeL ?? -0.12), hl: m(s.hr), hr: m(s.hl), look: m(s.look), ball: m(s.ball), elbow: s.elbow && n(s.elbow), kneeL: s.kneeR && n(s.kneeR), kneeR: s.kneeL && n(s.kneeL), elbowL: s.elbowR && n(s.elbowR), elbowR: s.elbowL && n(s.elbowL), bat: s.bat && { top: m(s.bat.top)!, dir: n(s.bat.dir), face: n(s.bat.face) } };
}
