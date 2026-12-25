// A bench for looking at figures: window.show({...}) draws one still.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Figure, Outfit, Wardrobe } from '../../src/three/figure';
import * as P from '../../src/art/poses';
import { TEAMS } from '../../src/data/teams';
import { Rng } from '../../src/core/rng';
void Rng;
const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); document.body.appendChild(r.domElement); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
const sc = new T.Scene(), world = new T.Group(); world.rotation.x = -Math.PI / 2; sc.add(world); sc.background = new T.Color(0x9fc4e8); sc.add(new T.HemisphereLight(0xcfe4ff, 0x5a6a3a, 1.6)); const sun = new T.DirectionalLight(0xfff2dc, 3.4); sun.position.set(-4, 7, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01; sc.add(sun, sun.target);
const g = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ color: 0x5c8a3a, roughness: 1 })); g.receiveShadow = true; world.add(g);
const w = new Wardrobe(), L = new T.TextureLoader(), figs: Figure[] = [];
const ready = Promise.all([new GLTFLoader().loadAsync('/art/figure.glb'), L.loadAsync('/3d/figure-mask.webp'), L.loadAsync('/3d/figure-normal.webp')]).then(([a, b, c]) => { w.load(a, b, c); });
interface Item { team?: number; player?: number; outfit: Outfit; pose: [keyof typeof P, unknown[]]; whites?: boolean; umpire?: boolean; lod?: 0 | 1 | 2; dx?: number; extra?: object }
Object.assign(window, { P, TEAMS, T, sun, figs, show: async (o: { items: Item[]; cam: number[]; at: number[]; fov?: number; w?: number; h?: number }) => {
  await ready; const W = o.w ?? 900, H = o.h ?? 700; r.setSize(W, H); const cam = new T.PerspectiveCamera(o.fov ?? 25, W / H, 0.1, 500); cam.position.set(o.cam[0], o.cam[2], -o.cam[1]); cam.lookAt(o.at[0], o.at[2], -o.at[1]); sun.target.position.set(o.at[0], 0, -o.at[1]); sun.position.set(o.at[0] - 4, 7, -o.at[1] + 5);
  figs.forEach(f => (f.mesh.visible = false)); o.items.forEach((it, i) => { const f = (figs[i] ??= (() => { const q = new Figure(w); world.add(q.mesh); return q; })()); f.mesh.visible = true; const t = TEAMS[it.team ?? 4], p = t.players[it.player ?? 0]; f.dress({ kit: t.kit, look: p.look, whites: !!it.whites, outfit: it.outfit, umpire: it.umpire, id: p.id, name: p.name.split(' ').pop()!.toUpperCase(), number: 7 + (it.player ?? 0) }); f.setLod(it.lod ?? 0); const s = (P[it.pose[0]] as (...a: unknown[]) => P0)(...it.pose[1]); f.pose({ ...s, ...it.extra }); f.mesh.position.set(it.dx ?? 0, 0, 0); }); r.render(sc, cam); return r.info.render.triangles; } });
type P0 = ReturnType<typeof P.standPose>;
import { fanPose, seatedPose } from '../../src/three/poses';
Object.assign(window, { crowd: async () => { // 16 people, seated (bottom row) and up cheering (top row), shirts in magenta so the game can recolour them
  await ready; const CW = 96, CH = 192; r.setPixelRatio(1); r.setSize(CW * 16, CH * 2); r.toneMapping = T.NoToneMapping; r.setClearColor(0, 0); sc.background = null; g.visible = false; r.autoClear = false; r.setScissorTest(true); sun.intensity = 1.5; const cam = new T.OrthographicCamera(-0.6, 0.6, 1.93, -0.47, 0.1, 50), f = figs[0] ?? new Figure(w); world.add(f.mesh); sun.castShadow = true;
  for (let row = 0; row < 2; row++) for (let i = 0; i < 16; i++) { const p = TEAMS[(i * 5) % 12].players[i % 11]; f.dress({ kit: { ...TEAMS[0].kit, shirt: 0xff00ff, shirt2: 0xff00ff, trim: 0xff00ff, trouser: [0x26304a, 0x8a8070, 0x3a3a40, 0x5a6a88][i % 4], cap: [0xe8e8e8, 0x223050, 0x802828][i % 3], pattern: 'band' }, look: { ...p.look, height: 1.7 + (i % 5) * 0.03 }, id: p.id, whites: false, outfit: i % 3 === 0 ? 'cap' : i % 7 === 0 ? 'hat' : 'bare' }); f.pose(row ? fanPose(0, 0, Math.PI, 1.72, i) : seatedPose(0, 0, Math.PI, i)); cam.position.set(0, 0, 8); cam.lookAt(0, 0, 0); f.mesh.position.set(0, 0, 0); r.setViewport(i * CW, row * CH, CW, CH); r.setScissor(i * CW, row * CH, CW, CH); if (row) f.mesh.position.z = -0.47 + 0.0; r.clear(); f.mesh.updateMatrixWorld(); r.render(sc, cam); }
  return 1; } });
