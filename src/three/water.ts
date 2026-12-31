import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { waveMap } from './surfaces';
// Water beside three grounds, and the polished stage for the cup. Both are flat mirrors: the scene is drawn a second time from under the surface.
export interface Shore { /** colour of deep water, of the bed near the wall, how fast the water swallows red, green, blue */ deep: number; bed: number; murk: [number, number, number]; /** wave height */ chop: number; boats: number }
export const SHORES: Record<string, Shore> = {
  tasman: { deep: 0x0d3a4a, bed: 0x8d8a6c, murk: [0.42, 0.16, 0.13], chop: 0.8, boats: 13 },
  coralbay: { deep: 0x0a5a74, bed: 0xe6d6a4, murk: [0.34, 0.075, 0.06], chop: 0.6, boats: 9 },
  kandula: { deep: 0x123c34, bed: 0x86805c, murk: [0.46, 0.20, 0.22], chop: 0.4, boats: 7 },
  gale: { deep: 0x0a2c44, bed: 0x38484a, murk: [0.5, 0.22, 0.18], chop: 1.6, boats: 4 },
  padma: { deep: 0x2a3a24, bed: 0x7a6a48, murk: [0.5, 0.34, 0.42], chop: 0.35, boats: 6 },
};
/** Caustics: moving water bends sunlight into a net of bright lines. The lines lie where two drifting noises are equal, so they join and part as real ones do. */
export const CAUSTIC = `float cv(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float caustic(vec2 p, float t){ vec2 w = vec2(cv(p * .7 + t * .23), cv(p.yx * .7 - t * .19 + 4.)) * 1.3; float a = abs(cv(p + w + vec2(t * .31, t * .17)) - cv(p * 1.07 - w + vec2(-t * .27, t * .22) + 9.)), b = abs(cv(p * 1.9 + w * 1.4 - vec2(t * .33, -t * .2)) - cv(p * 2.03 - w + vec2(t * .21, t * .36) + 3.)); return pow(max(0., 1. - a * 2.6), 5.) * .75 + pow(max(0., 1. - b * 2.8), 6.) * .45; }`;
/** objects the water mirrors */ export const MIRRORED = 2;

export class Sea {
  readonly mesh: Reflector; private m: T.ShaderMaterial; /** y of the wall */ edge = -70;
  constructor(U: { uTime: T.IUniform; uEye: T.IUniform; uSun: T.IUniform; uStone: T.IUniform }) {
    this.mesh = new Reflector(new T.PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 576, clipBias: 0.0005, multisample: 0, shader: { name: 'sea', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; vP = vec3(vP.x, -vP.z, vP.y); vR = textureMatrix * vec4(position, 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec4 vR; varying vec3 vP; uniform sampler2D tDiffuse, uWave, uStone; uniform vec3 uEye, uSun, uDeep, uBed, uMurk, uSunCol, uSkyCol, uFogCol; uniform vec2 uFog; uniform float uTime, uEdge, uChop; ${CAUSTIC}
        void main(){ vec3 E = uEye - vP; float dist = length(E); vec3 V = E / dist; float t = uTime, near = exp(-dist / 90.); vec2 p = vP.xy;
          vec2 n = (texture2D(uWave, p * .021 + t * vec2(.006, .004)).rg + texture2D(uWave, p.yx * .057 - t * vec2(.011, .007)).gr - 1.) * .30 + (texture2D(uWave, p * .19 + t * vec2(.031, -.022)).rg - .5) * .34 + (texture2D(uWave, p * .61 - t * vec2(.05, .043)).rg - .5) * .26 * near; n *= uChop; vec3 N = normalize(vec3(n, 1.));
          float F = .02 + .98 * pow(1. - clamp(dot(N, V), 0., 1.), 5.); F = mix(F, min(F, .72), .8); // rough water never becomes a perfect mirror
          vec2 uv = vR.xy / vR.w + vec2(n.x * .035, n.y * .11 + abs(n.x) * .03) * (.35 + .65 * near); vec3 sky = texture2D(tDiffuse, uv).rgb * .6 + texture2D(tDiffuse, uv + vec2(0., .012)).rgb * .4;
          float d = .35 + 5.5 * smoothstep(1., 46., uEdge - p.y); vec2 b = p - V.xy / max(V.z, .22) * d * .72 + n * d * .8; vec4 st = texture2D(uStone, b * .16); vec3 bed = uBed * (.55 + .75 * st.a); float c = caustic(b * .85, t * 1.25); bed *= uSkyCol * .8 + uSunCol * (.30 + 2.1 * c * exp(-d * .28));
          vec3 thru = exp(-uMurk * d * (1. + 1. / max(V.z, .25))); vec3 water = mix(uDeep * (uSkyCol * .9 + uSunCol * .25), bed, thru);
          vec3 H = normalize(V + uSun); float g = pow(max(dot(N, H), 0.), 420.) * 26.; vec3 col = mix(water, sky, F) + uSunCol * g * F * 3.;
          float edge = uEdge - p.y, foam = smoothstep(.62, .80, cv(p * 2.1 + vec2(t * .4, sin(t * .7) * .6)) + .35 * exp(-edge * 1.6)) * exp(-edge * .9); col = mix(col, uSkyCol * .9 + uSunCol * .35, clamp(foam, 0., 1.) * .75);
          col = mix(col, uFogCol, smoothstep(uFog.x, uFog.y, dist)); gl_FragColor = vec4(col, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` } });
    this.m = this.mesh.material as T.ShaderMaterial; Object.assign(this.m.uniforms, { uTime: U.uTime, uEye: U.uEye, uSun: U.uSun, uStone: U.uStone, uWave: { value: waveMap() }, uDeep: { value: new T.Color() }, uBed: { value: new T.Color() }, uMurk: { value: new T.Vector3() }, uSunCol: { value: new T.Color() }, uSkyCol: { value: new T.Color() }, uFogCol: { value: new T.Color() }, uFog: { value: new T.Vector2(200, 900) }, uEdge: { value: -70 }, uChop: { value: 1 } });
    this.mesh.position.set(0, 0, -1.35); this.mesh.frustumCulled = true; this.mesh.visible = false;
  }
  /** the sea begins at y = edge and runs to the horizon */
  set(s: Shore | undefined, edge: number, sun: T.Color, sky: T.Color, fog: T.Fog) {
    this.mesh.visible = !!s; if (!s) return; this.edge = edge; const g = this.mesh.geometry; g.dispose(); const n = new T.PlaneGeometry(1900, 900); n.translate(0, edge - 450, 0); this.mesh.geometry = n; const u = this.m.uniforms; (u.uDeep.value as T.Color).setHex(s.deep); (u.uBed.value as T.Color).setHex(s.bed); (u.uMurk.value as T.Vector3).set(...s.murk); u.uEdge.value = edge; u.uChop.value = s.chop; (u.uSunCol.value as T.Color).copy(sun); (u.uSkyCol.value as T.Color).copy(sky); (u.uFogCol.value as T.Color).copy(fog.color); (u.uFog.value as T.Vector2).set(fog.near * 1.6, fog.far);
  }
  /** the mirror shows only what stands round the water, so that the second picture stays cheap */
  watch(cam: T.Camera, low: boolean) { this.mesh.getReflectionCamera(cam).layers.set(MIRRORED); const [w, h] = low ? [384, 216] : [1024, 576], t = this.mesh.getRenderTarget(); if (t.width !== w) t.setSize(w, h); }
}
/** A dark polished floor with a strip of light round it: it mirrors the winners, the cup and the floodlights. */
export function stageFloor(): T.Group {
  const G = new T.Group(), R = 5.4, floor = new Reflector(new T.CircleGeometry(R, 72), { textureWidth: 1024, textureHeight: 576, clipBias: 0.001, multisample: 0, shader: { name: 'stage', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vP, vE; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.); vE = cameraPosition - w.xyz; vR = textureMatrix * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec4 vR; varying vec3 vP, vE; uniform sampler2D tDiffuse; void main(){ vec3 V = normalize(vE); float F = .05 + .95 * pow(1. - clamp(V.y, 0., 1.), 5.); vec2 uv = vR.xy / vR.w; vec3 r = vec3(0.); for (int i = 0; i < 11; i++) { float a = float(i) * 2.4; r += min(texture2D(tDiffuse, uv + vec2(cos(a), sin(a) * 1.8) * sqrt(float(i) / 11.) * .005).rgb, vec3(4.)); } r /= 11.;
      float seam = 1. - smoothstep(.004, .010, abs(fract(vP.x / 1.35 + .5) - .5) * 1.35) ; vec3 c = vec3(.010, .016, .040) * (1. - .6 * seam) + r * clamp(F * 1.5 + .10, 0., .85) * (1. - .7 * seam); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` } });
  floor.position.z = 0.014; G.add(floor); const ring = (r0: number, r1: number, c: T.Color, z: number) => { const m = new T.Mesh(new T.RingGeometry(r0, r1, 96), new T.MeshBasicMaterial({ color: c })); m.position.z = z; G.add(m); }; ring(R, R + 0.09, new T.Color(5.5, 3.6, 0.9), 0.02); ring(R + 0.09, R + 0.5, new T.Color(0.012, 0.018, 0.04), 0.016); return G;
}
