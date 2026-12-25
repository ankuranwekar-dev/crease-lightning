import * as T from 'three';
// Soft directional shadows that behave like real ones: sharp where a foot meets the ground, softer the farther the shadow falls.
// The lamp has a size. First look round the point for what stands in the light and how high it is; then blur by lamp size x height.
// shadow.radius carries "blur per unit of depth", in shadow-picture units (see softness()).
const SOFT = `float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 c = shadowCoord.xyz / shadowCoord.w, dx = dFdx(c), dy = dFdy(c); if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  float det = dx.x * dy.y - dx.y * dy.x; vec2 slope = abs(det) < 1e-12 ? vec2(0.) : vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det; slope = clamp(slope, vec2(-.5), vec2(.5)); // the surface itself is tilted: allow for it, or it shades itself
  vec2 px = 1. / shadowMapSize; float z = c.z + shadowBias, an = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, reach = shadowRadius * .028 + px.x * 2., sum = 0., n = 0.;
  for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + .5) / 6.), t = an + float(i) * 2.39996; vec2 o = vec2(cos(t), sin(t)) * r * reach; float d = textureLod(shadowMap, c.xy + o, 0.).r; if (d < z + min(0., dot(o, slope)) - .00012) { sum += d; n += 1.; } }
  if (n < .5) return 1.;
  float w = clamp((z - sum / n) * shadowRadius, px.x * 1.1, reach), s = 0.;
  for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + .5) / 12.), t = an + float(i) * 2.39996; vec2 o = vec2(cos(t), sin(t)) * r * w; s += step(z + min(0., dot(o, slope)), textureLod(shadowMap, c.xy + o, 0.).r); }
  return mix(1., s / 12., shadowIntensity); }`;
{ const k = T.ShaderChunk.shadowmap_pars_fragment, i = k.lastIndexOf('float getShadow( sampler2D shadowMap'), j = i + k.slice(i).search(/#endif\s*#if NUM_SUN_LIGHT/); if (i < 0 || j < i) throw new Error('three.js changed: shadows'); T.ShaderChunk.shadowmap_pars_fragment = k.slice(0, i) + SOFT + '\n\n\t' + k.slice(j); }
/** how fast a shadow of this light softens. size = width of the lamp as an angle; r = half-width of the shadow picture and depth its range, in metres */
export const softness = (size: number, r: number, depth: number) => (depth * size * 0.5) / (2 * r);
