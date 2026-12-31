import * as T from 'three';
// Things the arena game puts in the world that cricket does not: the lit circles of a target job, the supply drone with its
// beam, and the burst when either is hit. They are only drawn; the ball goes through them as through light.
// The group sits in the simulation's own axes (z up).

export interface Mark { x: number; y: number; r: number; lit: boolean }
export interface Drone { x: number; y: number; /** seconds since it arrived */ age: number }

const ringMat = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new T.Color(0xffd21e) }, a: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 u; uniform float t, a; uniform vec3 c; void main(){ float r = length(u); if (r > 1.) discard; float rim = smoothstep(.86, .93, r) * (1. - smoothstep(.97, 1., r)); float wave = smoothstep(.10, 0., abs(r - fract(t * .55) * .9)) * .45; float dot_ = 1. - smoothstep(.10, .16, r); float v = (rim * 1.25 + wave + dot_ * .8 + .16) * a; gl_FragColor = vec4(c * v, v); }' });
const beamMat = (c: number) => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new T.Color(c) }, a: { value: 1 } },
  vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec3 p; uniform float t, a; uniform vec3 c; void main(){ float h = clamp(p.z / 14., 0., 1.); float v = (.30 * (1. - h) + .05 + .14 * smoothstep(.7, 1., fract(p.z * .28 - t * .8)) * (1. - h)) * a; gl_FragColor = vec4(c * v, v); }' });

export class Props {
  readonly root = new T.Group(); private rings: T.Mesh[] = []; private beams: T.Mesh[] = []; private dr = new T.Group(); private rotors: T.Mesh[] = []; private bits: T.Points; private vel = new Float32Array(3 * 90); private burstAt = -9; private t = 0;
  constructor() {
    const disc = new T.PlaneGeometry(2, 2), col = new T.CylinderGeometry(1, 1, 14, 36, 1, true); col.rotateX(Math.PI / 2); col.translate(0, 0, 7);
    for (let i = 0; i < 3; i++) { const m = new T.Mesh(disc, ringMat()); m.visible = false; m.renderOrder = 3; this.rings.push(m); const b = new T.Mesh(col, beamMat(0xffd21e)); b.visible = false; b.renderOrder = 3; this.beams.push(b); this.root.add(m, b); }
    const dark = new T.MeshStandardMaterial({ color: 0x2a2f42, roughness: 0.5, metalness: 0.4 }), glow = new T.MeshBasicMaterial({ color: 0x58f0ff }), crate = new T.MeshStandardMaterial({ color: 0xc98a2e, roughness: 0.7, emissive: 0x5a3400 });
    const body = new T.Mesh(new T.BoxGeometry(1.2, 1.2, 0.42), dark); body.position.z = 0.1; this.dr.add(body);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const arm = new T.Mesh(new T.BoxGeometry(1.3, 0.14, 0.1), dark); arm.position.set(sx * 0.8, sy * 0.8, 0.2); arm.rotation.z = Math.atan2(sy, sx); const rot = new T.Mesh(new T.BoxGeometry(1.15, 0.09, 0.03), dark); rot.position.set(sx * 1.25, sy * 1.25, 0.34); const tip = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), glow); tip.position.set(sx * 1.25, sy * 1.25, 0.22); this.rotors.push(rot); this.dr.add(arm, rot, tip); }
    const box = new T.Mesh(new T.BoxGeometry(0.9, 0.9, 0.8), crate); box.position.z = -1.15; const band = new T.Mesh(new T.BoxGeometry(0.94, 0.2, 0.84), glow); band.position.z = -1.15; const rope = new T.Mesh(new T.BoxGeometry(0.03, 0.03, 0.75), dark); rope.position.z = -0.45; this.dr.add(box, band, rope);
    const beam = new T.Mesh(col, beamMat(0x58f0ff)); beam.scale.set(2.4, 2.4, 1); const ring = new T.Mesh(disc, ringMat()); (ring.material as T.ShaderMaterial).uniforms.c.value.setHex(0x58f0ff); ring.scale.set(2.4, 2.4, 1); this.dr.visible = false; this.root.add(this.dr); this.droneBeam = beam; this.droneRing = ring; beam.visible = ring.visible = false; this.root.add(beam, ring);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(3 * 90), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(3 * 90), 3));
    this.bits = new T.Points(g, new T.PointsMaterial({ size: 0.5, vertexColors: true, transparent: true, depthWrite: false })); this.bits.visible = false; this.bits.frustumCulled = false; this.root.add(this.bits);
  }
  private droneBeam: T.Mesh; private droneRing: T.Mesh; private from = new T.Vector3();
  /** a shower of bits from a point */
  burst(x: number, y: number, z: number, colours: number[]) {
    this.burstAt = this.t; this.from.set(x, y, z); const c = this.bits.geometry.getAttribute('color') as T.BufferAttribute, q = new T.Color(); let s = 31; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) { const a = r() * 6.283, u = 2 + r() * 7; this.vel[i * 3] = Math.cos(a) * u; this.vel[i * 3 + 1] = Math.sin(a) * u; this.vel[i * 3 + 2] = 2 + r() * 8; q.setHex(colours[i % colours.length]); c.setXYZ(i, q.r, q.g, q.b); } c.needsUpdate = true;
  }
  /** what is to be seen this frame. dt = 0 holds everything still */
  set(marks: Mark[], drone: Drone | null, dt: number) {
    this.t += dt; const t = this.t;
    for (let i = 0; i < this.rings.length; i++) { const m = marks[i], ring = this.rings[i], beam = this.beams[i]; ring.visible = beam.visible = !!m; if (!m) continue; ring.position.set(m.x, m.y, 0.05); ring.scale.set(m.r, m.r, 1); beam.position.set(m.x, m.y, 0); beam.scale.set(m.r * 0.4, m.r * 0.4, 1); const c = m.lit ? 0x5affa8 : 0xffd21e; for (const x of [ring, beam]) { const U = (x.material as T.ShaderMaterial).uniforms; U.t.value = t + i * 0.3; U.c.value.setHex(c); } }
    this.dr.visible = this.droneBeam.visible = this.droneRing.visible = !!drone;
    if (drone) { const z = 9 + Math.sin(drone.age * 1.7) * 0.35 + Math.max(0, 1 - drone.age / 0.8) ** 2 * 14; this.dr.position.set(drone.x + Math.sin(drone.age * 0.9) * 0.3, drone.y, z); this.dr.rotation.z = drone.age * 0.35; for (const [i, r] of this.rotors.entries()) r.rotation.z = drone.age * (i % 2 ? 29 : -31); this.droneBeam.position.set(drone.x, drone.y, 0); this.droneRing.position.set(drone.x, drone.y, 0.05); for (const x of [this.droneBeam, this.droneRing]) (x.material as T.ShaderMaterial).uniforms.t.value = t; }
    const age = t - this.burstAt; this.bits.visible = age < 1.3; if (this.bits.visible) { const p = this.bits.geometry.getAttribute('position') as T.BufferAttribute; for (let i = 0; i < 90; i++) p.setXYZ(i, this.from.x + this.vel[i * 3] * age, this.from.y + this.vel[i * 3 + 1] * age, Math.max(0.05, this.from.z + this.vel[i * 3 + 2] * age - 4.9 * age * age)); p.needsUpdate = true; (this.bits.material as T.PointsMaterial).opacity = Math.min(1, (1.3 - age) * 2); }
  }
  clear() { this.set([], null, 0); this.burstAt = -9; this.bits.visible = false; }
}
