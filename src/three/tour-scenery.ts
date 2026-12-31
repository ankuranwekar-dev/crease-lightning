import * as T from 'three';
import type { Ground } from '../core/types';
import { CY } from '../sim/field';
// What stands round the World Tour grounds. All of it is made here from simple solids and painted canvases, so it costs no
// downloads: old-city houses, snow peaks and prayer flags, desert mesas and tents, a lighthouse with windsocks.
// Axes are the simulation's: z up. Only drawing: the ball never touches any of it (it stops at the boundary).

export interface Scenery { group: T.Group; /** people who stand on it: x, y, z, a random number */ seats: number[]; /** their shirts: r, g, b, shade */ tint: number[]; tick: (t: number) => void; dispose: () => void }
export const SCENERY = new Set(['gully', 'peaks', 'dunes', 'lighthouse']);

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

/** a house front: windows with shutters, a door, a shop blind, stains of many monsoons. White where the wall is, so that each house can be its own colour */
function facade(floors: number, night: boolean): T.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64 * floors; const g = c.getContext('2d')!, r = seeded(floors * 977 + 5);
  g.fillStyle = '#f2ede4'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(90,70,50,${r() * 0.07})`; g.fillRect(r() * 128, r() * c.height, 2 + r() * 14, 2 + r() * 8); }
  for (let f = 0; f < floors; f++) {
    const y = c.height - 64 * (f + 1); g.fillStyle = 'rgba(70,45,30,.35)'; g.fillRect(0, y + 60, 128, 4);
    if (!f) { g.fillStyle = '#3a2a22'; g.fillRect(14, y + 18, 30, 42); g.fillStyle = '#1d1a20'; g.fillRect(62, y + 22, 54, 38); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f4f0e8' : ['#d8452c', '#1f8f8a', '#e0a020'][Math.floor(r() * 3)]; g.fillRect(58 + i * 10.5, y + 12, 10.5, 11); } continue; }
    for (let k = 0; k < 3; k++) { const x = 13 + k * 39, lit = night && r() < 0.55; g.fillStyle = '#5a463a'; g.fillRect(x - 3, y + 13, 30, 38); g.fillStyle = lit ? '#ffd58a' : '#2a3448'; g.fillRect(x, y + 16, 24, 32); g.fillStyle = ['#2f7f6f', '#3a62a8', '#a8552f', '#6a8a3a'][Math.floor(r() * 4)]; if (r() < 0.8) g.fillRect(x - 8, y + 15, 8, 34); if (r() < 0.8) g.fillRect(x + 24, y + 15, 8, 34); g.fillStyle = 'rgba(40,30,25,.8)'; g.fillRect(x + 11, y + 16, 2, 32); g.fillRect(x - 6, y + 49, 36, 3); }
    if (f === 1 && r() < 0.9) { g.fillStyle = '#4a3a30'; g.fillRect(4, y + 48, 120, 3); for (let x = 6; x < 124; x += 9) g.fillRect(x, y + 48, 2, 13); }
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function scenery(g: Ground, night: boolean): Scenery {
  const group = new T.Group(), seats: number[] = [], tint: number[] = [], ticks: ((t: number) => void)[] = [], junk: { dispose(): void }[] = [], r = seeded([...g.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646);
  const keep = <X extends { dispose(): void }>(x: X) => (junk.push(x), x);
  const lam = (o: T.MeshLambertMaterialParameters = {}) => keep(new T.MeshLambertMaterial(o));
  /** many of one thing, each with its own place, size and colour */
  const many = (geo: T.BufferGeometry, mat: T.Material, list: { p: T.Vector3; s: T.Vector3; a?: number; q?: T.Quaternion; c?: number }[]) => {
    const m = new T.InstancedMesh(keep(geo), mat, list.length), M = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(), z = v(0, 0, 1);
    list.forEach((o, i) => { M.compose(o.p, o.q ?? q.setFromAxisAngle(z, o.a ?? 0), o.s); m.setMatrixAt(i, M); if (o.c !== undefined) m.setColorAt(i, c.setHex(o.c)); }); m.frustumCulled = false; group.add(m); junk.push(m); return m;
  };
  const ring = (t: number, out: number) => v(Math.sin(t) * (g.rx + out), CY + Math.cos(t) * (g.ry + out), 0);
  const inward = (p: T.Vector3) => Math.atan2(CY - p.y, -p.x) + Math.PI / 2; // so that a thing's -y side looks at the middle
  const person = (x: number, y: number, z: number) => { seats.push(x, y, z, r()); const c = new T.Color(r() < 0.5 ? g.crowd[Math.floor(r() * 3)] : [0xf2f2ee, 0x2a3040, 0xb84038, 0x3c6ab0, 0xd8a840, 0x4c8a58][Math.floor(r() * 6)]); tint.push(c.r, c.g, c.b, 1); };
  const box = () => { const b = new T.BoxGeometry(1, 1, 1); b.translate(0, 0, 0.5); return b; };

  if (g.landmark === 'gully') {
    const walls = [0xf2b65a, 0xe88a72, 0x7fc4c0, 0x9ab4e8, 0xf6e2b0, 0xd9a0c8, 0xb8d48a, 0xf49a5a], front: Record<number, { p: T.Vector3; s: T.Vector3; a: number; c: number }[]> = { 2: [], 3: [], 4: [] }, roofs: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [], tanks: { p: T.Vector3; s: T.Vector3; c: number }[] = [], cloth: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [];
    for (const [out, extra] of [[11, 0], [22, 1]] as const) {
      let t = out * 0.01; while (t < 2 * Math.PI) {
        const w = 6.5 + r() * 4, per = Math.hypot(Math.cos(t) * (g.rx + out), Math.sin(t) * (g.ry + out)), floors = 2 + Math.floor(r() * 2) + extra, h = floors * 3.1, mid = t + w / 2 / per, p = ring(mid, out + 3), a = inward(p), c = walls[Math.floor(r() * walls.length)];
        front[floors].push({ p, s: v(w * 0.985, 6, h), a, c }); roofs.push({ p: v(p.x, p.y, h), s: v(w * 1.02, 6.3, 0.35), a, c: 0x8a6a58 });
        const side = v(Math.cos(a), Math.sin(a), 0), back = v(-Math.sin(a), Math.cos(a), 0);
        if (r() < 0.5) { const q = p.clone().addScaledVector(side, (r() - 0.5) * (w - 2.4)).addScaledVector(back, 0.6); tanks.push({ p: v(q.x, q.y, h + 0.3), s: v(1, 1, 1), c: r() < 0.6 ? 0x2a2a30 : 0x3a6ac0 }); }
        if (!extra) { const k = Math.floor(r() * 4); for (let i = 0; i < k; i++) { const q = p.clone().addScaledVector(side, (r() - 0.5) * (w - 1.2)).addScaledVector(back, -2.6); person(q.x, q.y, h + 0.35); }
          if (r() < 0.45) { const z = 3.4 + 3.1 * Math.floor(r() * (floors - 1)); for (let i = 0; i < 5; i++) { const q = p.clone().addScaledVector(side, (i - 2) * 1.05).addScaledVector(back, -3.6); cloth.push({ p: v(q.x, q.y, z - 0.1 - r() * 0.15), s: v(0.75, 0.04, 0.7 + r() * 0.45), a, c: walls[Math.floor(r() * walls.length)] }); } }
          // people on the step, level with the boundary
          if (r() < 0.55) for (let i = 0; i < 3; i++) { const q = p.clone().addScaledVector(side, (i - 1) * 1.1 + r() * 0.4).addScaledVector(back, -4.2); person(q.x, q.y, 0.1); } }
        t += (w + 0.15) / per;
      }
    }
    for (const f of [2, 3, 4]) { if (!front[f].length) continue; const tex = keep(facade(f, night)), side = lam({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: night ? 0.16 : 0.04 }), top = lam({ color: 0xb59a86 });
      // a box whose side faces carry the painted front, standing upright on z
      const geo = box(), uv = geo.getAttribute('uv') as T.BufferAttribute, pos = geo.getAttribute('position') as T.BufferAttribute, nor = geo.getAttribute('normal') as T.BufferAttribute;
      for (let i = 0; i < uv.count; i++) if (Math.abs(nor.getZ(i)) < 0.5) uv.setXY(i, (Math.abs(nor.getY(i)) > 0.5 ? pos.getX(i) * -Math.sign(nor.getY(i)) : pos.getY(i)) + 0.5, pos.getZ(i));
      const mats = [side, side, side, side, top, top]; const m = new T.InstancedMesh(keep(geo), mats, front[f].length), M = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(); front[f].forEach((o, i) => { M.compose(o.p, q.setFromAxisAngle(v(0, 0, 1), o.a), o.s); m.setMatrixAt(i, M); m.setColorAt(i, c.setHex(o.c)); }); m.frustumCulled = false; group.add(m); junk.push(m);
    }
    many(box(), lam(), roofs); many(box(), lam(), cloth);
    const tank = new T.CylinderGeometry(0.75, 0.75, 1.3, 12); tank.rotateX(Math.PI / 2); tank.translate(0, 0, 0.65); many(tank, lam(), tanks);
    // kites
    const kite = new T.PlaneGeometry(1.5, 1.5); kite.rotateZ(Math.PI / 4); kite.rotateX(Math.PI / 2);
    for (let i = 0; i < 9; i++) { const t = r() * 6.283, base = ring(t, 16 + r() * 30); base.z = 19 + r() * 17; const m = new T.Mesh(keep(kite.clone()), keep(new T.MeshBasicMaterial({ color: walls[(i * 3) % walls.length], side: T.DoubleSide }))), ph = r() * 9; group.add(m); ticks.push(s => { m.position.set(base.x + Math.sin(s * 0.5 + ph) * 2.6, base.y + Math.cos(s * 0.37 + ph) * 1.8, base.z + Math.sin(s * 0.9 + ph) * 1.1); m.rotation.y = Math.sin(s * 1.7 + ph) * 0.25; m.rotation.z = inward(m.position); }); }
    kite.dispose();
  }

  if (g.landmark === 'peaks') {
    // mountains: two rings of jagged cones, snow from half way up
    const peak = (seed: number) => { const q = seeded(seed), geo = new T.ConeGeometry(1, 1, 11, 7); geo.rotateX(Math.PI / 2); geo.translate(0, 0, 0.5); const p = geo.getAttribute('position') as T.BufferAttribute, col = new Float32Array(p.count * 3), c = new T.Color(), bump = new Map<string, number>();
      for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; let b = bump.get(k); if (b === undefined) { b = p.getZ(i) > 0.98 || p.getZ(i) < 0.02 ? 1 : 0.72 + q() * 0.56; bump.set(k, b); } p.setXY(i, p.getX(i) * b, p.getY(i) * b); c.setHex(p.getZ(i) + (b - 1) * 0.35 > 0.46 ? 0xf4f7ff : p.getZ(i) > 0.2 ? 0x6a7490 : 0x4a5266); col.set([c.r, c.g, c.b], i * 3); }
      geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo; };
    const mat = lam({ vertexColors: true, flatShading: true, emissive: night ? 0x101a38 : 0x000000, fog: false });
    for (let k = 0; k < 3; k++) { const L: { p: T.Vector3; s: T.Vector3; a: number }[] = []; for (let i = 0; i < 11; i++) { const t = ((i + k / 3 + r() * 0.5) / 11) * 6.283, d = 330 + r() * 240, w = 90 + r() * 90; L.push({ p: v(Math.sin(t) * d, Math.cos(t) * d, -4), s: v(w, w, 60 + r() * 120 + (d - 330) * 0.2), a: r() * 6 }); } many(peak(11 + k), mat, L); }
    // prayer flags strung on poles just outside the rope
    const poles: { p: T.Vector3; s: T.Vector3 }[] = [], flags: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [], N = 26, C = [0x2a6ae0, 0xf2f4f8, 0xd8323c, 0x2ea860, 0xf6c42a];
    for (let i = 0; i < N; i++) { const a = ring((i / N) * 6.283, 7.5), b = ring(((i + 1) / N) * 6.283, 7.5); poles.push({ p: a, s: v(0.14, 0.14, 4.4) }); const d = b.clone().sub(a), len = d.length(), ang = Math.atan2(d.y, d.x), n = Math.floor(len / 0.75); for (let j = 0; j < n; j++) { const u = (j + 0.5) / n; flags.push({ p: v(a.x + d.x * u, a.y + d.y * u, 4.0 - Math.sin(u * Math.PI) * 0.9), s: v(0.5, 0.03, 0.42), a: ang, c: C[j % 5] }); } }
    many(box(), lam({ color: 0x6a5040 }), poles); many(box(), lam({ emissive: 0x222222 }), flags);
    // drifts of snow behind the stands
    const drift = new T.SphereGeometry(1, 10, 6, 0, 6.283, 0, Math.PI / 2); drift.rotateX(Math.PI / 2); const D: { p: T.Vector3; s: T.Vector3; a: number }[] = []; for (let i = 0; i < 70; i++) { const t = r() * 6.283; D.push({ p: ring(t, 30 + r() * 110), s: v(4 + r() * 12, 3 + r() * 8, 0.8 + r() * 2.6), a: r() * 6 }); } many(drift, lam({ color: 0xeef3ff }), D);
  }

  if (g.landmark === 'dunes') {
    const mesa = new T.CylinderGeometry(0.72, 1, 1, 9); mesa.rotateX(Math.PI / 2); mesa.translate(0, 0, 0.5); const M: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [];
    for (let i = 0; i < 24; i++) { const t = ((i + r() * 0.6) / 24) * 6.283, d = 290 + r() * 260, w = 22 + r() * 46; M.push({ p: v(Math.sin(t) * d, Math.cos(t) * d, -2), s: v(w, w * (0.6 + r() * 0.6), 16 + r() * 52), a: r() * 6, c: [0xa85a3a, 0xc0704a, 0x8c4634][i % 3] }); } many(mesa, lam({ flatShading: true }), M);
    const dune = new T.SphereGeometry(1, 14, 7, 0, 6.283, 0, Math.PI / 2); dune.rotateX(Math.PI / 2); const D: { p: T.Vector3; s: T.Vector3; a: number }[] = []; for (let i = 0; i < 46; i++) { const t = r() * 6.283; D.push({ p: ring(t, 55 + r() * 130), s: v(16 + r() * 30, 7 + r() * 14, 2 + r() * 6), a: r() * 6 }); } many(dune, lam({ color: 0xd8a868 }), D);
    // tents with pennants, and people under them
    const tent = new T.ConeGeometry(1, 1, 6); tent.rotateX(Math.PI / 2); tent.translate(0, 0, 0.5); const Tn: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [], poles: { p: T.Vector3; s: T.Vector3 }[] = [], pen: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = [];
    for (let i = 0; i < 16; i++) { const t = ((i + 0.3 + r() * 0.3) / 16) * 6.283, p = ring(t, 22 + r() * 9), h = 3.6 + r() * 1.6, c = [0xf3e6c8, 0x8c2f39, 0xf2a13c][i % 3]; Tn.push({ p: v(p.x, p.y, 2), s: v(4.2, 4.2, h), a: r() * 6, c }); for (const k of [-1, 1]) poles.push({ p: v(p.x + Math.cos(inward(p)) * k * 2.6, p.y + Math.sin(inward(p)) * k * 2.6, 0), s: v(0.18, 0.18, 2.2) }); poles.push({ p: v(p.x, p.y, 2 + h), s: v(0.1, 0.1, 1.6) }); pen.push({ p: v(p.x + 0.6, p.y, 2.9 + h), s: v(1.2, 0.03, 0.55), a: 0.5, c: g.crowd[i % 3] }); for (let j = 0; j < 4; j++) person(p.x + (r() - 0.5) * 4, p.y + (r() - 0.5) * 4, 0.1); }
    many(tent, lam({ flatShading: true }), Tn); many(box(), lam({ color: 0x6a5040 }), poles); many(box(), lam(), pen);
  }

  if (g.landmark === 'lighthouse') {
    const at = ring(-0.62, 34), white = lam({ color: 0xf2f0ea }), red = lam({ color: 0xc8382e }), dark = lam({ color: 0x1a2230 });
    const tube = (r0: number, r1: number, h: number, z: number, m: T.Material) => { const geo = keep(new T.CylinderGeometry(r1, r0, h, 18)); geo.rotateX(Math.PI / 2); const q = new T.Mesh(geo, m); q.position.set(at.x, at.y, z + h / 2); group.add(q); return q; };
    tube(7, 5.6, 2.4, 0, dark); for (let i = 0; i < 6; i++) tube(4.6 - i * 0.36, 4.24 - i * 0.36, 4, 2.4 + i * 4, i % 2 ? red : white); tube(3.4, 3.4, 0.5, 26.4, dark); tube(1.7, 1.7, 2.6, 26.9, keep(new T.MeshBasicMaterial({ color: 0xffe9a0 }))); tube(2.3, 0.1, 2.2, 29.5, red);
    const beam = keep(new T.ConeGeometry(5, 90, 20, 1, true)); beam.translate(0, -45, 0); beam.rotateZ(Math.PI / 2); // the point at the lamp, opening along +x
    const bm = keep(new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying float x; void main(){ x = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float x; void main(){ float a = pow(clamp(1. - x / 90., 0., 1.), 1.6) * .22; gl_FragColor = vec4(vec3(1., .93, .7) * a, a); }' }));
    const lamp = new T.Group(); lamp.position.set(at.x, at.y, 28.2); const b1 = new T.Mesh(beam, bm), b2 = new T.Mesh(beam, bm); b2.rotation.z = Math.PI; lamp.add(b1, b2); group.add(lamp); ticks.push(s => { lamp.rotation.z = s * 0.7; });
    // windsocks: they stream the way the wind blows
    const w = g.wind ?? [0, 0], to = Math.atan2(w[1], w[0]), seg = new T.CylinderGeometry(0.3, 0.42, 0.9, 10, 1, true); seg.rotateZ(-Math.PI / 2); seg.translate(0.45, 0, 0);
    for (const t of [0.55, 2.55, -2.55, -0.95]) { const p = ring(t, 4.5), pole = new T.Mesh(keep(box()), dark); pole.position.copy(p); pole.scale.set(0.16, 0.16, 5); group.add(pole);
      let parent: T.Object3D = group, first: T.Object3D | null = null; const parts: T.Object3D[] = [];
      for (let i = 0; i < 4; i++) { const m = new T.Mesh(keep(seg.clone()), keep(new T.MeshLambertMaterial({ color: i % 2 ? 0xf2f0ea : 0xf2701c, side: T.DoubleSide, emissive: 0x331400 }))); m.scale.set(1, 1 - i * 0.14, 1 - i * 0.14); if (first) m.position.set(0.88, 0, 0); else { m.position.set(p.x, p.y, 4.8); first = m; } parent.add(m); parent = m; parts.push(m); m.scale.set(1, i ? 0.86 : 1, i ? 0.86 : 1); }
      ticks.push(s => { parts.forEach((m, i) => { m.rotation.set(0, 0.08 + Math.sin(s * 6 - i * 1.3 + t) * 0.09, i ? Math.sin(s * 4.3 - i * 1.7 + t) * 0.12 : to + Math.sin(s * 1.3 + t) * 0.06); }); }); }
    seg.dispose();
    // rocks along the headland
    const rock = new T.DodecahedronGeometry(1, 0), K: { p: T.Vector3; s: T.Vector3; a: number; c: number }[] = []; for (let i = 0; i < 90; i++) { const t = r() * 6.283, p = ring(t, 17 + r() * 60); if (p.y < CY - g.ry - 12) continue; K.push({ p: v(p.x, p.y, 0), s: v(1 + r() * 3.4, 1 + r() * 3, 0.6 + r() * 2), a: r() * 6, c: [0x5a6268, 0x6a7074, 0x464e56][i % 3] }); } many(rock, lam({ flatShading: true }), K);
  }

  return { group, seats, tint, tick: t => { for (const f of ticks) f(t); }, dispose: () => { group.clear(); for (const j of junk) j.dispose(); } };
}
