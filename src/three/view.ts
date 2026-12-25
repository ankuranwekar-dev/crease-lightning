import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BallSim } from '../sim/ball';
import { BALL_R, DT, PITCH_LEN } from '../sim/env';
import { Figure, Wardrobe, inkMaterial } from './figure';
import { stageFloor } from './water';
import { Actor, Dress, moment, MomentOpts } from './moment';
import { Rig } from './skeleton';
import { Kit3, kitMaterial, Look3, World3 } from './world';
import { restMatrix, Wicket } from './wicket';
import { Lens } from './lens';
import { Dust } from './dust';
// The camera's view of the match. The simulation stays in charge; this only looks at it.
import type { Shot } from './shot';
export type { Shot };
/** invented sponsors for the shirt fronts */ const BRANDS = ['VOLT', 'ORBITAL', 'HALCYON', 'KESTREL', 'NORTHWIND', 'MARLOW', 'PIP & CO'];
const m4 = new T.Matrix4(), q4 = new T.Quaternion(), v3 = new T.Vector3();

interface Memory { key: string; t: number; start: number; rot: T.Quaternion[]; pel: T.Vector3; off: T.Vector3 }
export class View3 {
  readonly gl: T.WebGLRenderer; readonly scene = new T.Scene(); readonly cam = new T.PerspectiveCamera(11, 16 / 9, 0.3, 3200); world!: World3; readonly ward = new Wardrobe(); readonly kit = new Kit3(); lens!: Lens; readonly dust = new Dust(); /** 0..1: how much the picture may shake */ shake = 0.7; figs: Figure[] = []; private mem: Memory[] = []; ready = false; loading: Promise<void>; progress = 0;
  private bats: T.Mesh[] = []; private ball!: T.Mesh; private ballM!: T.MeshStandardMaterial; private stumps!: T.InstancedMesh; private bails!: T.InstancedMesh; private wk: { key: string; w: Wicket }[] = []; w = 1; h = 1; quality = 1; private spinQ = new T.Quaternion(); private spinT = 0; private trail!: T.Mesh; private hist: number[] = [];
  constructor(readonly canvas: HTMLCanvasElement, base = './3d/') {
    this.gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.BasicShadowMap; this.gl.toneMapping = T.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1; this.lens = new Lens(this.gl); canvas.addEventListener('webglcontextlost', () => this.lens.free()); canvas.addEventListener('webglcontextrestored', () => this.world?.redo());
    this.loading = this.load(base);
  }
  private async load(base: string) {
    const L = new T.TextureLoader(), n = 5, G = new GLTFLoader(); const tick = <X>(p: Promise<X>) => p.then(x => { this.progress += 1 / n; return x; }), bin = (f: string) => tick(fetch(base + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); }).then((q: string) => { const t = atob(q), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return G.parseAsync(a.buffer as ArrayBuffer, ''); })), tx = (f: string) => tick(L.loadAsync(base + f));
    const [fig, wor, mask, nor, crowd] = await Promise.all([bin('figure.json'), bin('world.json'), tx('figure-mask.webp'), tx('figure-normal.webp'), tx('crowd.webp')]); crowd.colorSpace = T.SRGBColorSpace; crowd.anisotropy = 2;
    this.ward.load(fig, mask, nor); this.kit.load(wor); this.world = new World3(this.kit, this.scene, this.gl, crowd); const R = this.world.root, mat = kitMaterial(this.world.U, 0.55);
    for (let i = 0; i < 15; i++) { const f = new Figure(this.ward); f.mesh.visible = false; R.add(f.mesh); this.figs.push(f); this.mem.push({ key: '', t: -99, start: -99, rot: f.rig.rot.map(() => new T.Quaternion()), pel: new T.Vector3(), off: new T.Vector3() }); }
    for (let i = 0; i < 2; i++) { const b = new T.Mesh(this.kit.geo('bat'), mat); b.castShadow = true; b.matrixAutoUpdate = false; b.frustumCulled = false; R.add(b); this.bats.push(b); const e = new T.Mesh(b.geometry, inkMaterial(true)); e.frustumCulled = false; b.add(e); }
    this.ballM = kitMaterial({ ...this.world.U, uSeat: { value: new T.Color(0xffffff) } }, 0.35); this.ballM.customProgramCacheKey = () => 'ball'; { const own = this.ballM.onBeforeCompile; const U = { ...this.world.U, uSeat: { value: new T.Color(0xffffff) } }; this.ballM = kitMaterial(U, 0.32); this.ballM.userData.U = U; void own; } this.ball = new T.Mesh(this.kit.geo('ball'), this.ballM); this.ball.castShadow = true; this.ball.frustumCulled = false; R.add(this.ball);
    this.stumps = new T.InstancedMesh(this.kit.geo('stump'), mat, 6); this.bails = new T.InstancedMesh(this.kit.geo('bail'), mat, 4); for (const s of [this.stumps, this.bails]) { s.castShadow = s.receiveShadow = true; s.frustumCulled = false; R.add(s); }
    { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(24 * 2 * 3), 3)); g.setAttribute('a', new T.Float32BufferAttribute(new Float32Array(24 * 2), 1)); const ix: number[] = []; for (let i = 0; i < 23; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix); this.trail = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { c: { value: new T.Color(1, 1, 1) } }, vertexShader: 'attribute float a; varying float v; void main(){ v = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float v; uniform vec3 c; void main(){ gl_FragColor = vec4(c, v);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.trail.frustumCulled = false; R.add(this.trail); }
    R.add(this.dust.mesh); this.makeMarks(); this.makeProps(); this.ready = true;
  }
  size(w: number, h: number, dpr: number) { this.w = w; this.h = h; this.gl.setPixelRatio(dpr * this.quality); this.gl.setSize(w, h, false); this.cam.aspect = w / h; }
  aim(s: Shot) { const c = this.cam; c.position.set(s.x, s.z, -s.y); c.up.set(0, 1, 0); c.lookAt(s.tx, s.tz, -s.ty); if (s.roll) c.rotateZ(s.roll); let f = s.fov; const need = s.fov * 1.55; const hf = 2 * Math.atan(Math.tan((f * Math.PI) / 360) * c.aspect) * 180 / Math.PI; if (hf < need) f = 2 * Math.atan(Math.tan((need * Math.PI) / 360) / c.aspect) * 180 / Math.PI; c.fov = f; c.near = 0.3; c.updateProjectionMatrix(); if (s.ox && c.aspect > 1.2) { c.projectionMatrix.elements[8] = -s.ox; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); } c.updateMatrixWorld(); // a real lens: long and wide open means a soft background
    const at = Math.hypot(s.x - s.tx, s.y - s.ty, s.z - s.tz), mm = 12 / Math.tan((s.fov * Math.PI) / 360); this.lens.focus.at = at; const gr = Math.hypot(s.x - s.tx, s.y - s.ty); this.world.grass.put(s.tx + (s.x - s.tx) * 0.25, s.ty + (s.y - s.ty) * 0.25, !this.low && this.lens.level > 1 && gr < 15 && s.z < 3.2 ? 5.4 : 0); this.lens.focus.blur = Math.min(0.012, (mm * mm) / ((at < 12 ? 2.6 : 4) * at * 1000) / 24); }
  private lit(s: Shot, k: number) { const L = this.world.lamp; L.intensity = k; L.position.set(s.x + (s.y - s.ty) * 0.25, s.z + 3, -s.y - (s.x - s.tx) * 0.25); L.target.position.set(s.tx, s.tz, -s.ty); L.target.updateMatrixWorld(); }
  /** Smooth the join when a figure changes what it is doing. */
  private join(f: Figure, m: Memory, key: string, t: number) { return (r: Rig) => {
    const k = this.ward.skel, pel = k.id.pelvis; if (key !== m.key) { if (Math.abs(t - m.t) < 0.2 && m.key) { m.start = t; m.off.copy(m.pel).sub(r.pos[pel]); if (m.off.length() > 0.8) { m.start = -99; } else r.prev.forEach((q, i) => q.copy(m.rot[i])); } else m.start = -99; m.key = key; }
    if (t < m.start) m.start = -99; const w = (t - m.start) / 0.2; if (w < 1 && w >= 0) { const s = w * w * (3 - 2 * w); r.pos[pel].addScaledVector(m.off, 1 - s); for (let i = 0; i < r.rot.length; i++) { q4.copy(r.prev[i]).slerp(r.rot[i], s); r.rot[i].copy(q4); } for (let i = 0; i < r.pos.length; i++) { const p = k.d.par[i]; if (p >= 0) r.pos[i].copy(k.rest[i]).sub(k.rest[p]).multiplyScalar(r.s).applyQuaternion(r.rot[p]).add(r.pos[p]); } }
    for (let i = 0; i < r.rot.length; i++) m.rot[i].copy(r.rot[i]); m.pel.copy(r.pos[pel]); m.t = t; void f; }; }
  private hand(f: Figure, s: 'l' | 'r', out: T.Vector3) { const k = this.ward.skel, r = f.rig, i = k.id['hand_' + s], H = k.hand[s]; return out.copy(H.fwd).multiplyScalar(0.095 * r.s).addScaledVector(H.dors, -0.045 * r.s).applyQuaternion(r.rot[i]).add(r.pos[i]); }
  actors(list: Actor[], d: Dress, t: number) {
    const seen = new Set<number>(); let bat = 0; const now = this.world.time, dt = Math.min(0.2, Math.max(0, now - this.moodT)); this.moodT = now; for (const b of this.bats) b.visible = false;
    for (const a of list) {
      const f = this.figs[a.id]; seen.add(a.id); f.mesh.visible = true; const kit = a.side === 'bat' ? d.bat : d.bowl, p = a.p;
      f.dress({ kit, look: p ? p.look : { skin: a.id === 13 ? 1 : 2, hair: 0, beard: a.id === 13 ? 1 : 0, build: 1, head: 'hat', height: 1.78 }, whites: d.whites, outfit: a.outfit, umpire: a.side === 'ump', id: p?.id ?? 'umpire' + a.id, brand: BRANDS[(kit.shirt ^ (kit.shirt >> 9)) % BRANDS.length], name: p && !d.whites ? p.name.split(' ').pop()!.toUpperCase() : undefined, number: p ? 1 + ([...p.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 97, 7) % 98) : 0 });
      const dist = Math.hypot(a.pose.x - this.cam.position.x, a.pose.y + this.cam.position.z, 1 - this.cam.position.y), px = (1.8 * this.gl.domElement.height) / (2 * dist * Math.tan((this.cam.fov * Math.PI) / 360)); f.setLod(px > (this.low ? 520 : 330) ? 0 : px > (this.low ? 230 : 105) ? 1 : 2); f.line(px, this.gl.domElement.width, this.gl.domElement.height); f.show(this.mood(a, t), dt); f.pose(a.pose, this.join(f, this.mem[a.id], a.key, t));
      if (a.pose.bat && bat < 2) { const b = this.bats[bat++]; b.visible = true; this.placeBat(b, a, f); const e = b.children[0] as T.Mesh; (e.material as T.Material).userData.U.uInk.value.copy((f.ink.material as T.Material).userData.U.uInk.value); }
    }
    this.figs.forEach((f, i) => { if (!seen.has(i)) f.mesh.visible = false; });
  }
  private moodT = 0;
  /** a face for the moment: from the pose if it says so, otherwise from what he is doing. Everybody blinks. */
  private mood(a: Actor, t: number): [number, number, number] {
    const k = a.key, f = a.pose.feel ?? (/cheer|^c$|cutc|cute|appeal/.test(k) ? [0.95, 0] : /bowl/.test(k) ? [0, Math.max(0, 1 - Math.abs(t) * 1.6)] : /throw|dive|catch/.test(k) ? [0, 0.8] : [0, 0]), b = (this.world.time * 0.27 + a.id * 0.371) % 1, sh = f[0] > 0.6 ? 0 : Math.max(0, 1 - Math.abs(b - 0.5) / 0.022); return [f[0], f[1], Math.min(1, sh * 1.4)]; }
  private placeBat(b: T.Mesh, a: Actor, f: Figure) { // hung from the hands, so it never floats free of them
    const B = a.pose.bat!, dir = new T.Vector3(...B.dir).normalize(), k = this.ward.skel, r = f.rig, mir = (a.p?.bat ?? 1) === -1; const g = (s: 'l' | 'r') => { const i = k.id['hand_' + s], H = k.hand[s]; return new T.Vector3().copy(H.fwd).multiplyScalar(0.075 * r.s).addScaledVector(H.dors, -0.026 * r.s).applyQuaternion(r.rot[i]).add(r.pos[i]); };
    const both = !!a.pose.hl && !!a.pose.hr && v3.set(...a.pose.hl).distanceTo(new T.Vector3(...a.pose.bat!.top)) < 0.3 && v3.set(...a.pose.hr).distanceTo(new T.Vector3(...a.pose.bat!.top)) < 0.3; let top: T.Vector3; const lead = mir ? 'r' : 'l', low = mir ? 'l' : 'r';
    if (both) { const p0 = g(lead), p1 = g(low); top = p0.clone().addScaledVector(dir, -0.05).add(p1.clone().addScaledVector(dir, -0.17)).multiplyScalar(0.5); } else top = g(v3.set(...(a.pose.hr ?? [9, 9, 9])).distanceTo(new T.Vector3(...B.top)) < 0.3 ? 'r' : 'l').addScaledVector(dir, -0.08);
    const z = dir.clone().negate(), y = new T.Vector3(...B.face); y.addScaledVector(z, -y.dot(z)); if (y.lengthSq() < 1e-4) y.set(1, 0, 0).addScaledVector(z, -z.x); y.normalize(); const x = y.clone().cross(z); b.matrix.makeBasis(x, y, z).setPosition(top); b.matrixWorldNeedsUpdate = true;
  }
  draw(sim: BallSim, d: Dress, o: MomentOpts, look: Look3, shot: Shot) {
    this.stumps.visible = this.bails.visible = true; this.props(false); this.world.set(look); this.aim(shot); this.lit(shot, shot.fov < 20 && Math.hypot(shot.x - shot.tx, shot.y - shot.ty) < 30 ? 0.7 : 0.25); const t = o.t, list = moment(sim, o); this.actors(list, d, t);
    // the ball
    const red = d.whites; (this.ballM.userData.U.uSeat.value as T.Color).setHex(red ? 0x9c1a20 : 0xf4f4f0); this.ballM.emissive.setHex(red ? 0x5a0a0c : 0xffffff); this.ballM.emissiveIntensity = red ? 0.5 : look.night ? 0.55 : 0.3; /* the ball always reads first */ const b = sim.ball, holder = sim.holder >= 0 ? this.figs[sim.holder] : null; let vis = true; const p = this.ball.position;
    if (t < 0) { this.hand(this.figs[1], sim.s.bowler.arm === 1 ? 'r' : 'l', p); const r = sim.path.release, w = Math.max(0, 1 + t / 0.045); p.lerp(v3.set(r.x, r.y, r.z), w * w); }
    else if (holder && sim.fielders[sim.holder].state !== 'cheer') { const c = v3.copy(this.hand(holder, 'l', new T.Vector3())).add(this.hand(holder, 'r', new T.Vector3())).multiplyScalar(0.5); const st = sim.fielders[sim.holder].state; if (st === 'throw' || st === 'run') this.hand(holder, 'r', c); p.copy(c); }
    else if (holder) vis = false; else p.set(b.x, b.y, Math.max(BALL_R, b.z));
    this.ball.visible = vis; const dist = this.cam.position.distanceTo(v3.set(p.x, p.z, -p.y)), minR = ((shot.ball ?? (shot.fov > 18 ? 2.1 : 3.2)) * 2 * dist * Math.tan((this.cam.fov * Math.PI) / 360)) / this.h; this.ball.scale.setScalar(Math.max(BALL_R, minR));
    if (Math.abs(t - this.spinT) > 0.25) this.spinQ.setFromEuler(new T.Euler(0, 0, 0)); const dt = Math.max(0, Math.min(0.05, t - this.spinT)); this.spinT = t; if (t < 0.01) this.spinQ.setFromEuler(new T.Euler(0, Math.PI / 2, 0)); else { const w = v3.set(b.wx ?? 0, b.wy ?? 0, b.wz ?? 0), l = w.length(); if (l > 0.1) this.spinQ.premultiply(q4.setFromAxisAngle(w.divideScalar(l), l * dt)); } this.ball.quaternion.copy(this.spinQ);
    this.wickets(sim, t); this.dust.light.setScalar(look.night ? 0.62 : look.overcast ? 0.75 : 0.95); this.dust.watch(sim, t, look.pitchType, look.pitch.wear); this.tracer(sim, t, vis && t > 0 && !holder, red);
  }
  /** A picture with no ball in play: close-ups, line-ups, menus. */
  cut(list: Actor[], d: Dress, look: Look3, shot: Shot, t: number, wickets = true) {
    this.props(false); this.dust.clear(); this.world.set(look); this.aim(shot); this.lit(shot, look.night ? 0.8 : look.overcast ? 0.7 : 1.15); this.actors(list, d, t); this.ball.visible = this.trail.visible = false; this.marks({}); for (const e of [0, 1]) for (let i = 0; i < 5; i++) { restMatrix(i, m4); m4.premultiply(new T.Matrix4().makeTranslation(0, e ? PITCH_LEN : 0, 0)); if (i < 3) this.stumps.setMatrixAt(e * 3 + i, m4); else this.bails.setMatrixAt(e * 2 + i - 3, m4); } this.stumps.instanceMatrix.needsUpdate = this.bails.instanceMatrix.needsUpdate = true; this.stumps.visible = this.bails.visible = wickets;
  }
  /** a ball in a picture with no simulation behind it */
  showBall(p: [number, number, number], t: number, red: boolean) { (this.ballM.userData.U.uSeat.value as T.Color).setHex(red ? 0x9c1a20 : 0xf4f4f0); this.ball.visible = true; this.ball.position.set(...p); this.ball.scale.setScalar(BALL_R); this.ball.quaternion.setFromEuler(new T.Euler(t * -40, Math.PI / 2, 0)); }
  holdBall(id: number, s: 'l' | 'r') { const q = new T.Vector3(); this.hand(this.figs[id], s, q); this.showBall([q.x, q.y, q.z], 0, false); }
  trophy!: T.Group; coin!: T.Mesh; plinth!: T.Mesh; stage!: T.Group; private props(on: boolean) { this.trophy.visible = this.coin.visible = this.plinth.visible = this.stage.visible = on; }
  private makeProps() { // a cup of our own design: three blades holding a ball
    const gold = new T.MeshStandardMaterial({ color: 0xffc648, metalness: 0.85, roughness: 0.24, envMapIntensity: 1.8, emissive: 0x6a3d00, emissiveIntensity: 0.55 }), wood = new T.MeshStandardMaterial({ color: 0x2a1610, roughness: 0.35 }), G = (this.trophy = new T.Group()), add = (g: T.BufferGeometry, m: T.Material, y = 0) => { const e = new T.Mesh(g, m); e.position.y = y; e.castShadow = true; G.add(e); return e; };
    add(new T.CylinderGeometry(0.115, 0.125, 0.07, 40), wood, 0.035); add(new T.CylinderGeometry(0.085, 0.1, 0.03, 40), gold, 0.085);
    for (let k = 0; k < 3; k++) { const s = new T.Shape(); s.moveTo(-0.028, 0); s.quadraticCurveTo(-0.006, 0.17, -0.036, 0.36); s.quadraticCurveTo(0, 0.4, 0.036, 0.36); s.quadraticCurveTo(0.006, 0.17, 0.028, 0); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 16 }), P = g.attributes.position as T.BufferAttribute; for (let i = 0; i < P.count; i++) { const y = P.getY(i), b = 0.05 + 0.05 * (1 - Math.sin((Math.min(0.38, y) / 0.38) * Math.PI)) * (y > 0.19 ? 0.9 : 0.35); P.setZ(i, P.getZ(i) + b); } g.computeVertexNormals(); g.rotateY((k * Math.PI * 2) / 3); add(g, gold, 0.095); }
    add(new T.SphereGeometry(0.088, 40, 28), gold, 0.47); const seam = new T.TorusGeometry(0.0885, 0.004, 10, 60); seam.rotateX(0.5); add(seam, wood, 0.47); this.world.root.add(G); G.visible = false;
    const cm = new T.CylinderGeometry(0.075, 0.075, 0.009, 48); this.coin = new T.Mesh(cm, gold); this.coin.castShadow = true; this.coin.visible = false; this.world.root.add(this.coin); const pg = new T.CylinderGeometry(0.3, 0.36, 0.86, 48); pg.rotateX(Math.PI / 2); this.plinth = new T.Mesh(pg, new T.MeshStandardMaterial({ color: 0x10182f, roughness: 0.4 })); this.plinth.position.set(0, 10, 0.43); this.plinth.castShadow = this.plinth.receiveShadow = true; this.plinth.visible = false; this.world.root.add(this.plinth); this.stage = stageFloor(); this.stage.position.set(0, 10, 0); this.stage.visible = false; this.world.root.add(this.stage);
  }
  /** Aiming aids painted on the turf. */
  marks(o: { aim?: [number, number]; land?: [number, number]; arrow?: [number, number]; t?: number }) {
    const put = (m: T.Mesh, p?: [number, number], k = 1) => { m.visible = !!p; if (p) { m.position.set(p[0], p[1], 0.012); m.scale.set(k, k * 1.5, 1); } }; const pulse = 1 + 0.08 * Math.sin((o.t ?? 0) * 7); put(this.aimM, o.aim, pulse); put(this.landM, o.land, 0.85 * pulse); this.arrowM.visible = !!o.arrow; if (o.arrow) { this.arrowM.position.set(0, 1.5, 0.014); this.arrowM.rotation.z = Math.atan2(-o.arrow[0], o.arrow[1]); ((this.arrowM.material as T.ShaderMaterial).uniforms.t as T.IUniform).value = o.t ?? 0; } }
  private aimM!: T.Mesh; private landM!: T.Mesh; private arrowM!: T.Mesh;
  private makeMarks() {
    const ring = (hex: number) => { const m = new T.Mesh(new T.PlaneGeometry(0.7, 0.7), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new T.Color(hex) } }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ float r = length(u), w = fwidth(r); float a = smoothstep(.66 - w, .66 + w, r) * (1. - smoothstep(.92 - w, .92 + w, r)); float d = 1. - smoothstep(.16 - w, .16 + w, r); float s = smoothstep(1., .9, r) * .62; gl_FragColor = vec4(mix(vec3(.01), c * 1.15, max(a, d)), max(max(a, d), s));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); m.renderOrder = 2; m.visible = false; this.world.root.add(m); return m; };
    this.aimM = ring(0xffd21e); this.landM = ring(0xf5200c); const g = new T.PlaneGeometry(0.55, 5.2); g.translate(0, 3.6, 0); this.arrowM = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float t; void main(){ float x = abs(u.x * 2. - 1.), k = fract(u.y * 6. + x * .55 - t * 1.6); float a = smoothstep(.12, .2, k) * (1. - smoothstep(.52, .6, k)) * (1. - smoothstep(.86, 1., x)) * smoothstep(0., .1, u.y) * (1. - smoothstep(.8, 1., u.y)); gl_FragColor = vec4(1., .60, .03, a * .9);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.arrowM.renderOrder = 2; this.arrowM.visible = false; this.world.root.add(this.arrowM);
  }
  /** where a world point falls on the canvas, 0..1 */
  project(x: number, y: number, z: number): [number, number] { const p = v3.set(x, z, -y).project(this.cam); return [p.x * 0.5 + 0.5, 0.5 - p.y * 0.5]; }
  /** lighter drawing for slow devices: simpler distant players, one shadow light, smaller shadow map */
  low = false; setDetail(low: boolean, level: 0 | 1 | 2) { this.low = low; this.lens.level = level; this.world?.setDetail(low, level > 1); }
  trauma = 0; private shT = 0;
  private tracer(sim: BallSim, t: number, on: boolean, red: boolean) { // a faint motion streak, one twentieth of a second long
    const H = this.hist, p = this.ball.position; if (!on || (H.length && t < H[H.length - 4])) H.length = 0; if (on) { H.push(t, p.x, p.y, p.z); while (H.length > 4 && (H[0] < t - 0.055 || H.length > 96)) H.splice(0, 4); } const n = H.length / 4; this.trail.visible = n > 1; if (n < 2) return; void sim;
    const P = this.trail.geometry.attributes.position as T.BufferAttribute, A = this.trail.geometry.attributes.a as T.BufferAttribute, R = this.ball.scale.x * 0.8, c = new T.Vector3(this.cam.position.x, -this.cam.position.z, this.cam.position.y), dv = new T.Vector3(H[n * 4 - 3] - H[1], H[n * 4 - 2] - H[2], H[n * 4 - 1] - H[3]), side = dv.cross(c.sub(p)).normalize(); for (let i = 0; i < 24; i++) { const j = Math.min(n - 1, i), k = (j / (n - 1)) ** 1.5, r = R * (0.25 + 0.75 * k); P.setXYZ(i * 2, H[j * 4 + 1] + side.x * r, H[j * 4 + 2] + side.y * r, H[j * 4 + 3] + side.z * r); P.setXYZ(i * 2 + 1, H[j * 4 + 1] - side.x * r, H[j * 4 + 2] - side.y * r, H[j * 4 + 3] - side.z * r); A.setX(i * 2, k * 0.3); A.setX(i * 2 + 1, k * 0.3); } P.needsUpdate = A.needsUpdate = true; ((this.trail.material as T.ShaderMaterial).uniforms.c.value as T.Color).setHex(red ? 0xc04048 : 0xffffff);
  }
  private wickets(sim: BallSim, t: number) {
    for (const e of [0, 1] as const) { const y = e ? PITCH_LEN : 0, dn = sim.stumpsDown[e], since = t - dn * DT, off = new T.Matrix4().makeTranslation(0, y, 0); let W: Wicket | null = null;
      if (dn >= 0 && since >= 0) { const hit = sim.events.find(q => q.type === 'hitstumps' && e === 0), i = Math.min(sim.path.n - 2, dn), key = `${sim.s.seed}/${sim.s.ballNo}/${sim.s.innings}/${e}`; let c = this.wk.find(q => q.key === key); if (!c) { const P = sim.path, bow = !!hit && hit.tag !== 'hit wicket'; c = { key, w: new Wicket(sim.s.seed + sim.s.ballNo * 7 + e, bow ? [P.vx[i], P.vy[i], P.vz[i]] : [0.5, e ? 6 : -6, 0], bow ? hit!.x ?? 0 : 0, bow ? hit!.z ?? 0.5 : 0.6, !bow) }; this.wk.push(c); if (this.wk.length > 6) this.wk.shift(); } W = c.w; }
      for (let i = 0; i < 5; i++) { if (W) W.at(i, since, m4); else restMatrix(i, m4); m4.premultiply(off); if (i < 3) this.stumps.setMatrixAt(e * 3 + i, m4); else this.bails.setMatrixAt(e * 2 + i - 3, m4); } }
    this.stumps.instanceMatrix.needsUpdate = this.bails.instanceMatrix.needsUpdate = true;
  }
  render(dt: number, fx = 0, fy = 8, r = 17) { if (this.trauma > 0) { this.shT += dt * 30; const k = this.trauma * this.trauma * this.shake * 1.4, a = (this.cam.fov / 40) * 0.012 * k; this.cam.rotateX(a * Math.sin(this.shT * 1.7)); this.cam.rotateY(a * Math.sin(this.shT * 2.3)); this.cam.rotateZ(a * 0.8 * Math.sin(this.shT * 1.1)); this.cam.updateMatrixWorld(); this.trauma = Math.max(0, this.trauma - dt * 1.3); } this.world.focus(fx, fy, r); for (const f of this.figs) { const p = f.rig.pos[this.ward.skel.id.pelvis]; f.mesh.castShadow = Math.abs(p.x - fx) < r + 4 && Math.abs(p.y - fy) < r + 4; } // a man outside the shadow picture costs a draw for nothing
    this.world.update(dt, this.cam); this.lens.grade = this.world.grade; this.lens.mist = this.world.mist; this.lens.render(this.scene, this.cam); }
}
// --- the television cameras --------------------------------------------------------------------------------------
export { deliveryShot } from './shot';
