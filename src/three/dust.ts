import * as T from 'three';
import type { BallSim } from '../sim/ball';
import { phases } from '../sim/bowling';
import { DT, PITCH_LEN } from '../sim/env';
import type { PitchType } from '../core/types';
// Dust, grass and turf thrown up by things that really happened in the simulation. It runs on the ball's own clock, so a slow-motion replay
// shows slow-motion dust. One pool, one draw call, and nothing ever outlives its fade.
const MAX = 360; const DRY: Record<PitchType, number> = { green: 0.25, flat: 0.6, dusty: 1.5, cracked: 1.25 };
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; grow: number; life: number; age: number; a: number; c: T.Color; chip: number; rot: number; spin: number; floor: number }
const EARTH = new T.Color(0xe6d2ad), GRASS = new T.Color(0x4f8a30), SOIL = new T.Color(0x6a4f32);
export class Dust {
  readonly mesh: T.Mesh; private bits: Bit[] = []; private sim: BallSim | null = null; private t = 0; private ev = 0; private landed = false; private seed = 7; readonly light = new T.Color(1, 1, 1); private at: T.InstancedBufferAttribute; private look: T.InstancedBufferAttribute; private tint: T.InstancedBufferAttribute; private g: T.InstancedBufferGeometry; strength = 1;
  constructor() {
    const g = (this.g = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = (n: number) => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(T.DynamicDrawUsage); return a; }; this.at = A(4); this.look = A(4); this.tint = A(3); g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.setAttribute('tint', this.tint); g.instanceCount = 0;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 at, look; attribute vec3 tint; varying vec2 u; varying vec4 vC; varying float vK; void main(){ u = position.xy; vC = vec4(tint, look.x); vK = look.y; float c = cos(look.z), s = sin(look.z), flip = mix(1., .25 + .75 * abs(cos(look.z * 1.7)), look.y); vec4 p = modelViewMatrix * vec4(at.xyz, 1.); p.xy += mat2(c, s, -s, c) * vec2(position.x, position.y * flip) * at.w; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 u; varying vec4 vC; varying float vK; void main(){ float r = length(u), soft = pow(max(0., 1. - r), 1.6) * (.75 + .25 * sin(u.x * 5. + vC.a * 20.) * sin(u.y * 6.)), chip = 1. - smoothstep(.8, 1., max(abs(u.x) * 2.2, abs(u.y))); float a = mix(soft, chip, vK) * vC.a; if (a < .004) discard; gl_FragColor = vec4(vC.rgb, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
  }
  private r() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private add(o: Partial<Bit> & { x: number; y: number; z: number; c: T.Color }) { if (this.bits.length >= MAX) this.bits.shift(); this.bits.push({ vx: 0, vy: 0, vz: 0, s: 0.05, grow: 0.3, life: 0.6, age: 0, a: 0.4, chip: 0, rot: this.r() * 6.28, spin: 0, floor: 0.01, ...o }); }
  /** a soft puff and a few hard bits. v = how the thing was moving, k = how much of it */
  burst(x: number, y: number, z: number, vx: number, vy: number, k: number, soft: T.Color, hard: T.Color, chips: number) {
    const n = Math.round(4 + 6 * k); for (let i = 0; i < n; i++) { const a = this.r() * 6.28, d = this.r() * 0.05; this.add({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, z: z + 0.02, vx: vx * (0.03 + this.r() * 0.05) + Math.cos(a) * 0.35, vy: vy * (0.03 + this.r() * 0.05) + Math.sin(a) * 0.35, vz: 0.25 + this.r() * 0.75 * Math.min(1.2, k), s: 0.03 + this.r() * 0.05, grow: 0.22 + this.r() * 0.3 * k, life: 0.45 + this.r() * 0.6, a: Math.min(0.6, 0.24 + 0.26 * k), c: soft, spin: this.r() - 0.5 }); }
    for (let i = 0; i < chips; i++) { const a = this.r() * 6.28, v = 0.4 + this.r() * 1.3; this.add({ x, y, z: z + 0.01, vx: vx * 0.06 * this.r() + Math.cos(a) * v, vy: vy * 0.06 * this.r() + Math.sin(a) * v, vz: 0.8 + this.r() * 1.9, s: 0.006 + this.r() * 0.008, grow: 0, life: 0.6 + this.r() * 0.5, a: 0.95, c: this.r() < 0.6 ? hard : soft, chip: 1, spin: (this.r() - 0.5) * 24 }); }
  }
  /** look at what the simulation reports up to time t */
  watch(sim: BallSim, t: number, pitch: PitchType, wear: number) {
    if (sim !== this.sim || t < this.t - 0.02) { this.sim = sim; this.bits.length = 0; this.ev = 0; this.landed = t > 0; while (this.ev < sim.events.length && sim.events[this.ev].t < t - 0.02) this.ev++; this.t = t; } const dt = Math.min(0.06, Math.max(0, t - this.t)), dry = DRY[pitch] * (0.8 + 0.6 * wear) * this.strength; this.t = t;
    if (dt > 0) {
      if (!this.landed && t < 0 && t >= phases(sim.s.bowler).ffc) { this.landed = true; const x = sim.path.release.x * 0.8; this.burst(x, PITCH_LEN - 1.35, 0, 0, -7, 0.75 * dry, EARTH, SOIL, 5); }
      for (; this.ev < sim.events.length && sim.events[this.ev].t <= t; this.ev++) { const e = sim.events[this.ev], b = sim.ball, x = e.x ?? b.x, y = e.y ?? b.y;
        if (e.type === 'bounce') { const on = Math.abs(x) < 1.52 && y > -1.4 && y < 21.5, v = Math.hypot(b.vx, b.vy), k = Math.min(1.4, 0.25 + Math.abs(b.vz) / 7); if (on) this.burst(x, y, 0, b.vx, b.vy, k * dry, EARTH, SOIL, Math.round(2 + 5 * k * dry)); else if (v > 4) this.burst(x, y, 0, b.vx, b.vy, 0.22 * this.strength, GRASS, GRASS, Math.round(3 + 4 * k)); }
        else if (e.type === 'hitstumps') this.burst(0, 0.05, 0.02, 0, -6, 0.7 * dry, EARTH, SOIL, 9); }
      for (const f of sim.fielders) if (f.state === 'dive' && t - f.since < 0.42 && t - f.since > 0.12) for (let i = 0; i < 2; i++) this.burst(f.x + (this.r() - 0.5) * 0.6, f.y + (this.r() - 0.5) * 0.6, 0, f.vx, f.vy, 0.12, GRASS, GRASS, 3);
    }
    void DT; this.move(dt);
  }
  private move(dt: number) { const B = this.bits; for (let i = B.length - 1; i >= 0; i--) { const b = B[i]; b.age += dt; if (b.age >= b.life) { B.splice(i, 1); continue; } if (b.chip) b.vz -= 9.81 * dt; else { const k = Math.exp(-dt * 4.2); b.vx *= k; b.vy *= k; b.vz *= Math.exp(-dt * 3); } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.s += b.grow * dt; b.rot += b.spin * dt; if (b.z < b.floor) { b.z = b.floor; b.vx *= 0.3; b.vy *= 0.3; b.vz = 0; b.spin = 0; } }
    const n = B.length; this.mesh.visible = n > 0; this.g.instanceCount = n; B.forEach((b, i) => { const u = b.age / b.life; this.at.setXYZW(i, b.x, b.y, b.z, b.s); this.look.setXYZW(i, b.a * (b.chip ? Math.min(1, (1 - u) * 4) : (1 - u) * (1 - u) * Math.min(1, u * 14)), b.chip, b.rot, 0); this.tint.setXYZ(i, b.c.r * this.light.r, b.c.g * this.light.g, b.c.b * this.light.b); }); if (n) this.at.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true; }
  clear() { this.bits.length = 0; this.sim = null; this.mesh.visible = false; this.g.instanceCount = 0; }
  /** paper falling through the lights, for the cup. t = seconds since it was let go; every piece is a pure function of time */
  confetti(t: number, cx: number, cy: number, cols: number[]) { const n = MAX, c = new T.Color(); this.sim = null; this.bits.length = 0; this.mesh.visible = true; this.g.instanceCount = n; for (let i = 0; i < n; i++) { const h = (k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); }, sp = 0.75 + h(1) * 0.6, z = 6.4 - ((t * sp + h(2) * 6.4) % 6.4), sw = t * (1.2 + h(3)) + h(4) * 6.28; this.at.setXYZW(i, cx + (h(5) - 0.5) * 11 + Math.sin(sw) * 0.35, cy + (h(6) - 0.4) * 9 + Math.cos(sw * 0.8) * 0.25, z, 0.026 + h(7) * 0.014); this.look.setXYZW(i, Math.min(1, z * 6) * Math.min(1, t * 1.5), 1, sw * 2.4 + h(8) * 6, 0); c.setHex(cols[i % cols.length]); const g = 0.55 + 0.75 * Math.abs(Math.sin(sw * 2.1)); this.tint.setXYZ(i, c.r * g, c.g * g, c.b * g); } this.at.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true; }
}
