# Rendering methods: what is used, where, and what it costs

Checked for v2.3. "Full" is the high level, "phone" is what touch screens start with, "low" is the lowest setting. No method touches the simulation.

| Method | Where | File | Levels |
|---|---|---|---|
| Procedural noise | turf, pitch, clouds, skin, hair, wood grain, rain stains, drifting mist | `world.ts`, `figure.ts`, `surfaces.ts` | all |
| Normal mapping | folds and stitching (baked), knitted cloth, grass blades, pitch clay, water ripples | `figure.ts`, `surfaces.ts` | cloth: all; ground: phone and full |
| Roughness map | every material has its own gloss: helmet, eyes, sweat, leather, willow, steel, glass, worn pitch, evening dew | `figure.ts`, `world.ts` | all; ground maps: phone and full |
| Ambient occlusion | baked into kit and stands; screen-space contact shade | `lens.ts` | baked: all; screen: full |
| Soft directional shadows | blocker search, then a blur as wide as the lamp makes it; four towers at night | `shadows.ts` | full; others use a plain soft edge |
| Subsurface scattering | red wrap light on skin; ears and fingers let light through | `figure.ts` | all |
| Planar reflection | sea, lake and river at four grounds; polished stage for the cup | `water.ts` | all, smaller mirror on low |
| Water caustics | sea bed, quay wall, yacht hulls | `water.ts`, `world.ts` | all |
| Fresnel rim light | cloth fuzz, hair and skin against the light; water and stage reflection | `figure.ts`, `water.ts` | all |
| Volumetric fog | 14-step march: ground mist, sun haze, floodlight beams | `lens.ts` | full |
| Emissive bloom | floodlights, boards, stage ring, sun glints | `lens.ts` | phone and full |
| ACES filmic tone mapping | last step of the picture | `view.ts`, `lens.ts` | all |

Limits
- Subsurface scattering is an approximation in the light equation, not a simulation of light inside skin.
- Caustics are drawn from noise. They are not traced from the waves.
- The mist does not take shadows from players.
- Dew is only a shine. It does not change the ball.
- Thin shapes can give colours below zero at their edges. They are clamped in the material, and every filter also rejects bad values (`SAFE` in `lens.ts`).
