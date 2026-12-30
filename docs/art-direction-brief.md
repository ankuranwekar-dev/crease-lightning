# Art direction brief

Template: `create-game-assets` in [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills).

## Game frame

- Player fantasy: you are in the middle of a televised cricket match.
- Core verbs: read the ball, choose a stroke, run, bowl, throw.
- Engine and renderer: three.js 0.188, WebGL 2. Target platforms: desktop and phone browsers.
- Camera: a long lens behind the bowler (11° field of view, 40 m away); a high field camera; close cut-aways and replays. Film cameras (v2.4) move with weight, ease in and out, and hold the ball or a face at all times; at most three cuts for one ball.
- Native viewport: 1280 × 720 to 1920 × 1080, and phones from 844 × 390. A batter is 140 px tall at 720p in play and fills the picture in a cut-away.

## Visual system

- Shape language: real human proportions, loose 1990s playing kit, plain modern stands. No exaggeration.
- Silhouette priorities: 1 the ball, 2 the batter and bat, 3 the bowler's arm, 4 fielders. The background never uses pure white at ball height.
- Value structure: bright middle, darker rim. At night the pitch is brightest and the stands fall to about a third of it.
- Palette roles: grass #35742c / #5a9f45; pitch #c9b283; gold #ffd21e = selected or good; red #e04028 = out or danger; green #3fcf74 = safe; navy #0b1230 = panels.
- Materials: skin 0.40–0.56 rough with red light bleeding at shadow edges; cloth 0.86, sweat 0.52; helmet 0.28; ball 0.32; grass 0.95.
- Lighting: day, one warm sun over the bowler's shoulder and blue sky fill. Night, four towers that each throw a shadow. Overcast, soft and slightly cold.
- Lens: background falls out of focus in close shots, lights glow, corners darken by 20–34 %.
- Detail: faces, hands and the pitch first. Stands and trees must read at 100 m and are never sharp in a close-up.
- Motion: weight and follow-through from the simulation. The picture holds for 45 ms on a big hit and 90 ms on a broken wicket.
- Exclusions: real players, brands, flags or grounds; faceted low-poly shapes; pure black; flashing.

## Technical contract

- Units are metres. Models are glTF 2.0 (`art/*.glb`), y up, facing +z; the origin is between the feet, and at the top of the handle for the bat.
- Three levels of detail per player (about 29 000, 14 000 and 6 000 triangles for a batter). Textures: 2048² figure atlas, 2048 × 1024 face, 1536 × 384 crowd.
- Only colour textures are tagged sRGB. Normal and mask maps are data.
- Budgets: 150 draw calls; 1.2 million triangles at night including four shadow passes; 6 MB for models and textures before compression.

## Visual target

- `node tools/stage/play.mjs tools/stage/gallery.mjs out` takes the same pictures from the same seeds. Compare them side by side before keeping a change.
- Do: long shadows, soft crowd, worn pitch. Do not: grey-green haze over play, glow on the ball, anything brighter than the ball near it.

## The players (v2.3)

- Big cartoon heads (0.47 m) on a true skeleton. Joints and limb lengths never change, so every pose, grip and contact holds (`src/three/heads.ts`).
- Faces are drawn in 2D, four moods to a sheet (`src/three/faces.ts`). Everything else is lit as a real material.
- One thin ink line round each figure. Its width follows the size on the screen.
- A shadow reaches a face at half strength, so that the eyes always read.
- Neighbouring points of the shirt share their bone weights, so that stripes and lettering do not tear.
- All characters are our own designs. None may resemble a known character.

## The arena (v3.0)

- Dusk, not black night: a blue sky, a low amber glow, dark blue buildings with warm windows. The grass and the shirts are the brightest colours.
- The world carries the score: drones write the runs needed, the LED ribbon repeats it, and the tower shows the player's progress. The interface stays small.
- One yellow for everything the player should look at or press. Ice blue is the batter's own colour until he unlocks another.
- A sharp, steady picture comes first: no moving grain, no flashing lights, no change of resolution during a ball.
- The ball never leaves the picture, and after a hit the man who goes for it is in it too. A hit ball has a tail in the colour of the bat.
- All scenery is made in code (`src/three/city.ts`) and invented. No building may resemble a real one.
