import * as T from 'three';
// Faces drawn in 2D: four moods to a sheet (calm, joy, effort, blink). x runs to the viewer's right, z up from the chin, both in head heights.
export interface FaceLook { eye: string; hair: string; skin: string; line: string; brow: number; beard: 0 | 1 | 2; tash: boolean }
type G = CanvasRenderingContext2D; const S = 512, made = new Map<string, T.Texture>();
const css = (h: number) => '#' + h.toString(16).padStart(6, '0'), mix = (a: string, b: string, t: number) => { const n = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map(i => Math.round(n(a, i) * (1 - t) + n(b, i) * t).toString(16).padStart(2, '0')).join(''); };
export const hex = css, blend = mix;
export function faceSheet(L: FaceLook): T.Texture {
  const key = JSON.stringify(L), had = made.get(key); if (had) return had; const c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d')!;
  for (let m = 0; m < 4; m++) { g.save(); g.beginPath(); g.rect((m % 2) * S, (m >> 1) * S, S, S); g.clip(); g.translate((m % 2) * S + S / 2, (m >> 1) * S + S); g.scale(S, -S); g.lineCap = g.lineJoin = 'round'; draw(g, L, m); g.restore(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = 4; if (made.size > 60) { const f = made.keys().next().value!; made.get(f)!.dispose(); made.delete(f); } made.set(key, t); return t;
}
const poly = (g: G, p: number[][], fill: string, close = true) => { g.beginPath(); p.forEach((q, i) => (i ? (q.length === 6 ? g.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]) : q.length === 4 ? g.quadraticCurveTo(q[0], q[1], q[2], q[3]) : g.lineTo(q[0], q[1])) : g.moveTo(q[0], q[1]))); if (close) g.closePath(); g.fillStyle = fill; g.fill(); };
const line = (g: G, p: number[][], w: number, col: string) => { g.beginPath(); p.forEach((q, i) => (i ? (q.length === 6 ? g.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]) : q.length === 4 ? g.quadraticCurveTo(q[0], q[1], q[2], q[3]) : g.lineTo(q[0], q[1])) : g.moveTo(q[0], q[1]))); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
const oval = (g: G, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 7); g.fillStyle = fill; g.fill(); };
const both = (g: G, f: (s: number) => void) => { for (const s of [1, -1]) { g.save(); g.scale(s, 1); f(s); g.restore(); } };
function beard(g: G, L: FaceLook, h: { w: number; jaw: number; mouth: number; chin?: number }) {
  if (L.beard === 2) { poly(g, [[-0.5, 0.40], [-h.w, 0.40], [-h.w * 0.99, h.jaw + 0.10, -h.w * 0.72, h.mouth + 0.055], [-0.09, h.mouth + 0.075, 0, h.mouth + 0.052], [0.09, h.mouth + 0.075, h.w * 0.72, h.mouth + 0.055], [h.w * 0.99, h.jaw + 0.10, h.w, 0.40], [0.5, 0.40], [0.5, 0], [-0.5, 0]], L.hair); }
  else if (L.beard === 1 && !L.tash) oval(g, 0, h.mouth - 0.052, 0.036, 0.024, L.hair); // a tuft under the lip
  if (L.tash && L.beard !== 2) poly(g, [[0, h.mouth + 0.045], [0.05, h.mouth + 0.062, 0.088, h.mouth + 0.012], [0.05, h.mouth + 0.026, 0, h.mouth + 0.020], [-0.05, h.mouth + 0.026, -0.088, h.mouth + 0.012], [-0.05, h.mouth + 0.062, 0, h.mouth + 0.045]], L.hair);
}
function draw(g: G, L: FaceLook, m: number) {
  const ex = 0.188, ez = 0.355, rx = 0.080, ry = 0.112, ink = L.line, joy = m === 1, grit = m === 2, shut = m === 3; beard(g, L, { w: 0.40, jaw: 0.10, mouth: 0.115 });
  both(g, s => {
    oval(g, 0.285, 0.220, 0.050, 0.026, mix(L.skin, '#f0504a', 0.42));
    if (joy || shut) line(g, joy ? [[ex - 0.078, ez - 0.022], [ex - 0.03, ez + 0.094, ex + 0.05, ez + 0.086, ex + 0.084, ez - 0.022]] : [[ex - 0.078, ez + 0.004], [ex, ez - 0.058, ex + 0.080, ez + 0.010]], 0.024, ink);
    else { oval(g, ex, ez, rx + 0.010, ry + 0.012, ink); oval(g, ex, ez - 0.004, rx, ry, '#ffffff'); g.save(); g.beginPath(); g.ellipse(ex, ez - 0.004, rx, ry, 0, 0, 7); g.clip(); const ix = ex - 0.010, q = g.createLinearGradient(0, ez + 0.1, 0, ez - 0.11); q.addColorStop(0, mix(L.eye, '#000000', 0.82)); q.addColorStop(0.5, L.eye); q.addColorStop(1, mix(L.eye, '#ffe9b8', 0.6)); oval(g, ix, ez - 0.004, 0.060, 0.094, q); oval(g, ix, ez + 0.006, 0.030, 0.050, '#0a0606'); g.restore(); oval(g, ex - s * 0.028 - 0.004, ez + 0.046, 0.024, 0.030, '#fff'); oval(g, ex + s * 0.020, ez - 0.052, 0.012, 0.014, '#fff');
      poly(g, [[ex - rx - 0.016, ez + 0.040], [ex - 0.06, ez + ry + 0.036, ex + 0.05, ez + ry + 0.040, ex + rx + 0.034, ez + 0.058], [ex + rx + 0.004, ez + 0.030], [ex + 0.04, ez + ry + 0.004, ex - 0.05, ez + ry + 0.002, ex - rx - 0.016, ez + 0.040]], ink); if (grit) poly(g, [[ex - rx - 0.03, ez + 0.030], [ex + rx + 0.04, ez + 0.092], [ex + rx + 0.04, ez + 0.15], [ex - rx - 0.03, ez + 0.15]], L.skin), line(g, [[ex - rx - 0.012, ez + 0.036], [ex + rx + 0.020, ez + 0.090]], 0.020, ink); }
    const by = 0.520 + (joy ? 0.02 : grit ? -0.03 : 0), th = 0.022 + 0.008 * L.brow; line(g, [[ex - 0.066, by + (grit ? -0.03 : -0.004)], [ex, by + 0.030, ex + 0.072, by + 0.006]], th, L.hair);
  });
  oval(g, 0, 0.232, 0.013, 0.008, mix(L.skin, '#8a2f3c', 0.4));
  if (joy) { poly(g, [[-0.078, 0.176], [0, 0.160, 0.078, 0.176], [0.070, 0.062, 0, 0.058], [-0.070, 0.062, -0.078, 0.176]], '#6a1420'); poly(g, [[-0.050, 0.080], [0, 0.128, 0.050, 0.080], [0, 0.052, -0.050, 0.080]], '#ee6a70'); poly(g, [[-0.070, 0.172], [0, 0.158, 0.070, 0.172], [0.064, 0.150], [0, 0.138, -0.064, 0.150]], '#fff'); }
  else if (grit) { poly(g, [[-0.056, 0.160], [0.056, 0.160], [0.050, 0.108], [-0.050, 0.108]], '#fff'); line(g, [[-0.056, 0.160], [0.056, 0.160], [0.050, 0.108], [-0.050, 0.108], [-0.056, 0.160]], 0.011, ink); line(g, [[-0.05, 0.134], [0.05, 0.134]], 0.006, ink); }
  else line(g, [[-0.042, 0.146], [0, 0.120, 0.046, 0.150]], 0.013, ink);
}
