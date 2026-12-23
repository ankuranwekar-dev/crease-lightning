# Working on Crease Lightning

- `npm run check` (types + tests) must pass before every commit. `npm run build && npm run e2e` before a release.
- **Simulation code (`src/sim`, `src/core`) may not call `Math.sin/cos/atan2/exp/log/pow/random/hypot` or read a clock.** Use `core/dmath` and `core/rng`. A test enforces this. Browser engines disagree in the last digits, which breaks replays and future multiplayer.
- If a change to the simulation is intended, regenerate `tests/golden.json` (see `tools/golden.ts`) and rerun `npm run physics` and `npm run calibrate od50 40 5`.
- Match state changes only through `sim/rules.ts`. The renderer only reads the simulation.
- World axes: origin at the striker's middle stump, +y to the bowler's stumps (20.12 m), +z up, +x to the bowler's left. Multiply x by the batter's hand to get off (+) and leg (-).
- Never name the games that inspired this one, and never use a real player's name. No image or audio files, and no runtime dependencies.
