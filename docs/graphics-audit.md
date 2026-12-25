# Graphics audit against awesome-gamedev-agent-skills 3.1.0 (2edd54a)

Yes = done and checked in the game. Own way = same result by another method, with the reason. Open = not proven here.

| Guide | Rule | Result |
|---|---|---|
| game-visuals | Emissive lettering, halo and real light are three separate things | Yes. Lamps glow through bloom; four directional lights do the lighting, so the pitch is still lit with bloom off |
| | "Like plastic": vary roughness, environment reflections, light size | Yes. Roughness per material, sweat, beard and lips; sky-based environment map |
| | "Cinematic": motivated light, layered depth, controlled values, focal silhouette | Yes. Long-lens focus, night stands at a third of pitch brightness, vignette |
| | Glints and bursts belong to an event and end | Yes. Dust and grass are tied to simulation events and pooled at 360 |
| | Same route with and without the change, several angles, busy moment | Yes. `tools/stage/gallery.mjs`, fixed seeds |
| threejs-materials-lighting | Standard material, key plus hemisphere, fitted shadow camera, bias | Yes. Shadow camera follows the shot (5 to 34 m half-width) |
| | Colour maps sRGB, data maps linear | Yes |
| | One tone curve; `OutputPass` ends the chain | Yes. ACES, `OutputPass` |
| | `alphaTest` for foliage; no depth write on particles | Yes |
| | Keep one shadow light, fake the rest | Own way. Day: one. Night: four, because real floodlights throw four shadows. Light mode returns to one |
| threejs-scene-setup | `setAnimationLoop`, clamped delta, state apart from meshes | Yes |
| | `Timer` | Own way. The game clock must match input time stamps, so it uses the loop's own time with a 0 to 0.1 s clamp |
| | Pixel ratio starts at 1.25 to 1.5, adaptive resolution, a setting | Yes. 1.5, 2 on HIGH |
| | Lose and restore the graphics device | Yes. The same picture comes back (mean difference under 1 of 255) |
| threejs-gltf-loading | glTF delivery, validated file | Yes. `gltf-transform validate`: 0 errors, 0 warnings |
| | `AnimationMixer` | Not used. Movement is computed from the simulation, because recorded clips could not meet the ball exactly |
| shader-programming | Ordered `smoothstep` edges, normalised vectors, high precision, `mix` before branches | Yes |
| create-game-assets | Brief, manifest, provenance, asset report, native-scale review | Yes. This folder |
| | 3D gates: units, pivots, normals, no broken triangles, levels of detail | Yes. Unit test |
| camera-systems | `1 - exp(-rate * dt)`, update after the target, shake added last, reset on a cut | Yes |
| game-feel | Trauma squared, summed sines, real-time decay, short holds, one owner | Yes. 45 and 90 ms |
| | Shake strength, reduced motion, no fast flashing | Yes. Settings; follows the device's reduced-motion choice |
| performance | Budgets, measure, fix the largest cost, measure again | Yes. Night view 1.42 to 1.04 million triangles, 118 to 102 draws; 0.7 ms of script a frame |
| | Target device, thermal behaviour | Open. No real phone or graphics card here |
| game-ui-ux | Text size, contrast, safe areas, focus on open, thumb reach | Yes. Touch run at 844 x 390 and 390 x 844 |
| web-game-playtest | Real inputs, state and picture agree, no page errors | Yes. `tests/playtest/*.json`, both pass |
| game-loop | Play, change, replay, keep or discard, journal | Yes. Fresh-eyes review was done by the same author, not a second person |

Not relevant: guides for other engines, 2D, WebGPU, multiplayer, stores.
