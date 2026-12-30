# Working on Crease Lightning

- `npm run check` (types + tests) must pass before every commit. `npm run build && npm run e2e` before a release.
- **Simulation code (`src/sim`, `src/core`) may not call `Math.sin/cos/atan2/exp/log/pow/random/hypot` or read a clock.** Use `core/dmath` and `core/rng`. A test enforces this. Browser engines disagree in the last digits, which breaks replays and future multiplayer.
- If a change to the simulation is intended, regenerate `tests/golden.json` (see `tools/golden.ts`) and rerun `npm run physics` and `npm run calibrate od50 40 5`.
- Match state changes only through `sim/rules.ts`. The renderer only reads the simulation.
- World axes: origin at the striker's middle stump, +y to the bowler's stumps (20.12 m), +z up, +x to the bowler's left. Multiply x by the batter's hand to get off (+) and leg (-).
- Never name the games that inspired this one, and never use a real player's name. Record anything made by others in `THIRD_PARTY.md`; three.js is the only runtime dependency.
- Poses are plain data in world metres (`src/art/poses.ts`), solved onto the skeleton in `src/three/skeleton.ts`. 3D objects live in a group turned so that simulation axes hold.
- A new commentary line needs a recording: run `tools/audio/list.ts`, `speak.py`, then `pack.py`. A test fails if a line has no clip.
- To look at the game without a screen: `node tools/stage/play.mjs steps.mjs outdir`.
- The direction pad points at the picture as the player sees it, in every playing view: facing a right-hander, down is straight, down-left is cover, right is leg. Do not turn it round to the batter's own directions.
- Batting technique is in `src/art/batting.ts`: read `docs/batting-technique.md` before changing it. The middle of the bat must meet the ball at contact, at the speed the simulation used (`tests/batting.test.ts`).
- Cameras are in `src/game/film.ts`. A camera reads the simulation, holds the ball in the picture and steps over people; `tests/film.test.ts` checks this. When the player must judge a run, the high field camera stays on.
- The arena is in `src/play`. The rings show one moment, `tPlay - 0.12 s`: every flicked stroke must be judged against that moment (`tests/arena.test.ts`). After a change to stages or batting help run `npx tsx tools/chase.ts` and keep the order beginner, regular, sharp. The daily chase must be the same for everyone on a date: never use `Math.random` in `stages.ts`.
- The arena camera (`src/play/cam.ts`) never turns the field round after a hit and shows the ball with the man who goes for it. The picture must not change its resolution during a ball, and nothing may flash or crawl. After a change to match balance run `npx tsx tools/chase.ts match 40`.
- Buttons made of page elements use `press()` in `src/play/dom.ts`: the page cancels touches, so a plain click handler does not answer to a finger.
- Graphics follow `docs/art-direction-brief.md`. Take the picture set before and after a change: `node tools/stage/play.mjs tools/stage/gallery.mjs outdir`.
- Models: Blender scripts write `.build3d/*.bin`; `tools/blender/web.py` turns them into `art/*.glb` and `public/3d/*.json`. Add new assets to `docs/asset-manifest.json`.
