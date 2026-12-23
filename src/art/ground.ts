import { Camera } from '../engine/camera';
import { Col, FB, INK, mixHex, rgb } from '../engine/fb';
import { textW, text } from '../engine/font';
import type { Ground, PitchState, PitchType } from '../core/types';
import { CY } from '../sim/field';

const hash = (a: number, b: number) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export interface Look2 { ground: Ground; pitchType: PitchType; pitch: PitchState; night: boolean; overcast: boolean; test: boolean; circle: boolean; time: number; excite: number; day?: number }
const PT: Record<PitchType, [number, number]> = { green: [0xa8b070, 0x8ea45c], flat: [0xd8c48c, 0xc8b278], dusty: [0xd8b078, 0xc49a60], cracked: [0xd0b484, 0xb89a68] };

/** Turf, pitch, creases, circle and rope, by inverse projection of every pixel (a "mode 7" ground). */
export function drawTurf(fb: FB, cam: Camera, L: Look2) {
  const g = L.ground, warm = L.pitchType === 'dusty' ? 0.16 : 0, tone = L.night ? 0.16 : L.overcast ? 0.1 : 0, dk = L.night ? 0x0a2018 : 0x405868;
  const gr = [0x4f9a3e, 0x458c37, 0x5aa648, 0x3e8030].map(c => rgb(mixHex(mixHex(c, 0xb0a050, warm), dk, tone)));
  const w = L.pitch.wear, base = PT[L.pitchType], pc = [mixHex(base[0], 0xc8a068, w * 0.5), mixHex(base[1], 0xa87c4c, w * 0.6)].map(c => rgb(mixHex(c, dk, tone * 0.6))), dirt = rgb(mixHex(0xb08850, dk, tone)), crack = rgb(mixHex(0x7c5c38, dk, tone)), white = rgb(mixHex(0xf8f8f0, dk, tone * 0.5)), rope = rgb(0xf4f4f0), apron = rgb(mixHex(0x3c7c34, dk, tone));
  const o = [0, 0, 0], e = [0, 0, 0];
  for (let y = fb.cy0; y < fb.cy1; y++) {
    if (!cam.ground(fb.cx0 + 0.5, y + 0.5, o) || !cam.ground(fb.cx1 - 0.5, y + 0.5, e)) continue;
    const n = fb.cx1 - fb.cx0 - 1, sx = (e[0] - o[0]) / n, sy = (e[1] - o[1]) / n, mpp = Math.hypot(sx, sy), row = y * fb.w;
    let X = o[0], Y = o[1];
    const cl = Math.max(0.05, mpp * 0.9), nearPitch = Math.min(o[1], e[1]) < 26 && Math.max(o[1], e[1]) > -6;
    for (let i = fb.cx0; i < fb.cx1; i++, X += sx, Y += sy) {
      let c: Col; const ex = X / g.rx, ey = (Y - CY) / g.ry, r2 = ex * ex + ey * ey;
      if (r2 > 1) { const R = Math.sqrt(r2), out = (R - 1) * Math.min(g.rx, g.ry); c = out < Math.max(0.35, mpp * 1.2) ? rope : apron; }
      else {
        const st = (Math.floor((X + 300) / 6.5) + (L.test ? 0 : Math.floor((Y + 300) / 13))) & 1;
        c = gr[st]; const nz = hash(Math.floor(X * 1.7), Math.floor(Y * 1.7)); if (nz > 0.93) c = gr[st ? 3 : 2];
        if (L.circle) { // 30-yard ring: straight sides joining two semicircles
          const dy = Y < 0 ? Y : Y > 20.12 ? Y - 20.12 : 0, d = Math.sqrt(X * X + dy * dy); if (Math.abs(d - 27.43) < Math.max(0.12, mpp * 0.55) && (Math.floor((Math.atan2(dy, X) + 9) * 14) + (dy === 0 ? Math.floor(Y / 2) : 0)) & 1) c = white;
        }
        if (nearPitch && X > -3 && X < 3 && Y > -3.2 && Y < 23.4) {
          const ax = Math.abs(X);
          if (ax < 1.55 && Y > -1.6 && Y < 21.7) {
            const t = hash(Math.floor(X * 9), Math.floor(Y * 3.1)), s2 = Y > 10.06 ? 20.12 - Y : Y; c = pc[t > 0.62 ? 1 : 0];
            if (s2 < 2.4 && ax < 0.75 && hash(Math.floor(X * 6), Math.floor(Y * 5)) < 0.25 + w * 0.6) c = dirt; // worn ends
            if (w > 0.25) { const rx = Y > 10.06 ? -X : X; if (rx < -0.3 && rx > -0.95 && s2 > 1.4 && s2 < 4.8 && hash(Math.floor(X * 11), Math.floor(Y * 4) + 77) < w * 0.75) c = dirt; } // footmarks
            if ((L.pitchType === 'cracked' || w > 0.6) && s2 > 2 && (Math.abs(((X * 1.9 + Math.sin(Y * 2.3) * 0.22 + 9) % 1) - 0.5) < 0.03 + w * 0.04 || Math.abs(((Y * 0.6 + Math.sin(X * 4) * 0.14 + 9) % 1) - 0.5) < 0.02) && hash(Math.floor(X * 3), Math.floor(Y * 2)) < 0.4 + w * 0.4) c = crack;
          }
          for (const end of [0, 1]) { const q = end ? 20.12 - Y : Y; if ((Math.abs(q) < cl && ax < 1.32) || (Math.abs(q - 1.22) < cl && ax < 1.83) || (Math.abs(ax - 1.32) < Math.max(0.03, mpp * 0.5) && q < 1.22 && q > -1.22)) c = white; if (!L.test && Math.abs(ax - 0.89) < Math.max(0.025, mpp * 0.45) && q < 1.2 && q > 0.55) c = white; }
        }
      }
      fb.d[row + i] = c;
    }
  }
}

const AD = ['ZINGO COLA', 'PRISM SPORT', 'BRANNIGAN TYRES', 'WOMBAT PAINTS', 'SUNDOWN AIR', 'NEBULON HI-FI', 'PENNYWISE', 'FIZZLE!'];
const ADC = [0xd02838, 0x2048b0, 0xf0c020, 0x208858, 0xe87020, 0x702890, 0x1890b0, 0xe03080];
/** Boards, crowd and stands around the rope. Drawn as vertical strips column by column. */
export function drawStands(fb: FB, cam: Camera, L: Look2) {
  const g = L.ground, N = 72, a = [0, 0, 0], b = [0, 0, 0], a1 = [0, 0, 0], b1 = [0, 0, 0], tone = L.night ? 0.3 : L.overcast ? 0.14 : 0;
  const segs: { i: number; d: number }[] = [];
  const at = (k: number, off: number): [number, number] => { const t = (k / N) * Math.PI * 2; return [Math.cos(t) * (g.rx + off), CY + Math.sin(t) * (g.ry + off)]; };
  for (let i = 0; i < N; i++) { const [mx, my] = at(i + 0.5, 4), nx = -mx / g.rx, ny = -(my - CY) / g.ry; if ((cam.x - mx) * nx + (cam.y - my) * ny <= 0) continue; const d = cam.depth(mx, my, 0); if (d > 3) segs.push({ i, d }); }
  segs.sort((p, q) => q.d - p.d);
  const crowd = [...g.crowd, 0xd8b090, 0x8c5c3c, 0x503828, 0xf0e8d8, 0xc84040, 0x3050a0].map(c => rgb(mixHex(c, 0x101830, tone))), seat = rgb(mixHex(0x384058, 0x101830, tone)), conc = rgb(mixHex(0x8c8c94, 0x101830, tone)), roof = rgb(mixHex(0xc0c4cc, 0x101830, tone)), dark = rgb(0x181c2c);
  const F = Math.floor(L.time * 6), ads: [string, number, number, Col][] = [];
  for (const { i } of segs) {
    const [x0, y0] = at(i, 4), [x1, y1] = at(i + 1, 4), bank = i % 9 === 4 || g.landmark === 'hilltrees' && i % 3 === 0;
    if (!cam.p(x0, y0, 0, a) || !cam.p(x1, y1, 0, b)) continue;
    const H1 = 1.05, H2 = bank ? 5 : 11, H3 = bank ? 5 : 13.5; cam.p(x0, y0, H3, a1); cam.p(x1, y1, H3, b1);
    let l = a, r = b, l1 = a1, r1 = b1, fl = false; if (a[0] > b[0]) { l = b; r = a; l1 = b1; r1 = a1; fl = true; }
    const w = r[0] - l[0]; if (w < 0.5 || r[0] < fb.cx0 || l[0] >= fb.cx1) continue;
    const ad = ADC[Math.floor(i / 3) % ADC.length], adc = rgb(mixHex(ad, 0x101830, tone * 0.6)), sc = Math.abs(l[1] - l1[1]) / H3;
    for (let x = Math.max(fb.cx0, Math.floor(l[0])); x < Math.min(fb.cx1, Math.ceil(r[0])); x++) {
      const t = Math.min(1, Math.max(0, (x + 0.5 - l[0]) / w)), yb = l[1] + (r[1] - l[1]) * t, yt = l1[1] + (r1[1] - l1[1]) * t, px = (yb - yt) / H3, uu = i * 5.4 + (fl ? 1 - t : t) * 5.4;
      const Y0 = Math.max(fb.cy0, Math.ceil(yt)), Y1 = Math.min(fb.cy1 - 1, Math.floor(yb));
      for (let y = Y0; y <= Y1; y++) {
        const z = (yb - y) / px; let c: Col;
        if (z < H1) c = z > H1 - 1 / px ? conc : adc;
        else if (bank) { const q = hash(Math.floor(uu * 1.6), Math.floor(z * 1.5)); c = q > 0.55 ? crowd[Math.floor(q * 97) % crowd.length] : rgb(mixHex(0x5c9c48, 0x101830, tone)); }
        else if (z < H2) { // people
          const rowz = Math.floor((z - H1) / 0.8), cu = Math.floor(uu * 2 + (rowz & 1) * 0.5), q = hash(cu, rowz * 7 + i * 0), jump = L.excite > 0 && hash(cu, rowz + F) < L.excite * 0.6 ? 0.35 : 0, fz = ((z - H1) / 0.8) % 1 - jump;
          c = q > 0.88 ? seat : fz < 0.55 ? crowd[Math.floor(q * 911) % (crowd.length - 3 > 0 ? crowd.length : 1)] : fz < 0.88 ? crowd[g.crowd.length + (Math.floor(q * 57) % 3)] : seat;
          if (Math.floor(uu / 5.4 * 2) !== Math.floor((uu - 0.18) / 5.4 * 2)) c = conc;
        } else c = z < H2 + 0.6 ? dark : roof;
        fb.d[y * fb.w + x] = c;
      }
    }
if (i % 3 === 1 && sc > 7.5 && Math.abs(l[1] - r[1]) < w * 0.1) { const q = AD[Math.floor(i / 3) % AD.length]; if (textW(q) < w * 2.9) ads.push([q, (l[0] + r[0]) / 2, (l[1] + r[1]) / 2 - sc * 0.5 - 3, rgb(mixHex(ad, 0xffffff, 0.86))]); }
  }
  for (const [q, x, y, c] of ads) text(fb, q, x, y, c, { align: 1, shadow: null });
  // sightscreens
  for (const end of [-1, 1]) {
    const y = CY + end * (g.ry + 3.6); if (cam.depth(0, y, 0) < 4 || (end === 1 && cam.y < y) === false && end === 1) continue;
    const p: number[] = []; let ok = true; for (const [x, z] of [[-4.6, 0.1], [4.6, 0.1], [4.6, 6.2], [-4.6, 6.2]]) { if (!cam.p(x, y, z, a)) ok = false; p.push(a[0], a[1]); }
    if (ok) { fb.poly(p, L.test ? rgb(mixHex(0xf4f4ec, 0x101830, tone * 0.6)) : rgb(0x141418)); fb.line(p[0], p[1], p[2], p[3], INK); fb.line(p[4], p[5], p[6], p[7], INK); }
  }
}

/** Three stumps and two bails; `broken` = seconds since the wicket was hit, or -1. */
export function drawStumps(fb: FB, cam: Camera, y: number, broken: number, seed: number, od: boolean) {
  const p = [0, 0, 0], q = [0, 0, 0]; if (!cam.p(0, y, 0, p)) return; const s = cam.scale(p[2]), w = Math.max(1, Math.round(s * 0.04)), wood = [rgb(0xf4d890), rgb(0xc89850), rgb(0x7c5828)];
  if (od) wood[0] = rgb(0xffe8a8);
  for (let k = -1; k <= 1; k++) {
    let tx = 0, ty = 0; if (broken >= 0) { const h = hash(seed, k + 5), f = Math.min(1, broken * 5); tx = (h - 0.5) * 0.5 * f; ty = -Math.sign(10 - y) * (0.1 + 0.45 * hash(seed + 3, k + 9)) * f; if (h < 0.35) continue; }
    cam.p(k * 0.1, y, 0, p); cam.p(k * 0.1 + tx, y + ty, 0.711 - Math.hypot(tx, ty) * 0.4, q);
    for (let i = 0; i < w; i++) fb.line(p[0] - w / 2 + i + 0.5, p[1], q[0] - w / 2 + i + 0.5, q[1], i === 0 ? wood[0] : i === w - 1 && w > 1 ? wood[2] : wood[1]);
    if (w > 1) { fb.line(p[0] + w / 2 + 0.5, p[1], q[0] + w / 2 + 0.5, q[1], INK); fb.line(p[0] - w / 2 - 0.5, p[1], q[0] - w / 2 - 0.5, q[1], INK); }
  }
  for (const k of [-0.5, 0.5]) {
    if (broken < 0) { cam.p(k * 0.1 - 0.055, y, 0.725, p); cam.p(k * 0.1 + 0.055, y, 0.725, q); fb.line(p[0], p[1], q[0], q[1], wood[0]); }
    else if (broken < 1.4) { const t = broken, vx = (hash(seed, k * 10 + 60) - 0.5) * 3, vy = -Math.sign(10 - y) * (1.5 + 3 * hash(seed, k * 10 + 80)), vz = 2.5 + hash(seed, k * 9 + 7) * 2, z = Math.max(0.02, 0.73 + vz * t - 4.9 * t * t); cam.p(k * 0.1 + vx * t, y + vy * t, z, p); fb.rect(p[0] - 1, p[1], Math.max(2, s * 0.1), 1, wood[0]); }
  }
}
export function drawBall(fb: FB, cam: Camera, x: number, y: number, z: number, red: boolean, min = 1.25) {
  const p = [0, 0, 0], q = [0, 0, 0]; if (!cam.p(x, y, 0.01, p) || !cam.p(x, y, z, q)) return;
  const s = cam.scale(q[2]), r = Math.max(min, s * 0.052), sq = Math.max(0.35, Math.sin(cam.pitch)); fb.disc(p[0], p[1], r * 1.05, Math.max(0.55, r * sq), rgb(0x08140c), 0.5);
  const c = red ? [0x6c0c14, 0xc02028, 0xf07860] : [0x9898a0, 0xf8f8f0, 0xffffff];
  fb.disc(q[0], q[1], r + 0.8, r + 0.8, INK); fb.disc(q[0], q[1], r, r, rgb(c[1])); if (r > 1.6) { fb.disc(q[0] + r * 0.2, q[1] + r * 0.45, r * 0.6, r * 0.4, rgb(c[0])); fb.disc(q[0], q[1] - r * 0.1, r * 0.75, r * 0.7, rgb(c[1])); fb.px(q[0] - r * 0.35, q[1] - r * 0.4, rgb(c[2])); }
}
