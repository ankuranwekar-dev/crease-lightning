# Status: v3.2.0

- **World Tour** (`src/play/tour.ts`): ten stadiums, thirty jobs, stars, six powers (`powers.ts`), supply drones, twelve trophies, a fly-over before each job. Every job is winnable by the automatic player (`npx tsx tools/tour.ts`); the hardest are the last three.
- **New grounds:** Purani Gali, Snowline Bowl, Salt Flats and Gale Point. Gale Point has a wind that the simulation uses (zero on every other ground, so old replay fingerprints are unchanged).
- **Home:** no bottom bar. The default view is front on and the camera button is larger.
- **Movement:** fielders' run, walk, wait, stand, cheer and appeal are animated in Blender (`public/3d/motion.json`). Batting, bowling and catching stay in code so that bat and hand meet the ball.
- **Not checked yet:** a real phone in a hand.

## v3.1.0

Version 3.1 answers the first play-test of the arena.

- **Picture:** the phone now draws at up to 2.4 times the page size (it was 1.4, and it kept changing during a ball). Edges are smoothed twice. The lawn is painted once and then read as a picture, so it no longer sparkles. Moving film grain and flashing lights are gone. The ball and the players are drawn between simulation steps (`src/game/smooth.ts`).
- **Camera after a hit:** it never turns the field round, it holds the ball and the man who goes for it in one picture, and nobody appears or vanishes in plain sight (`src/play/cam.ts`).
- **Fielding (simulation):** a man who lets the ball slip gets up and fetches it. Before, he was ruled out and a man far away ran over. A ball that stops in the field is always picked up. One of the 60 reference balls changed (`tests/golden.json`).
- **Views:** behind the bat, off stump, leg stump, front on; two for bowling.
- **Match:** bat and bowl, 2, 4, 6 or 10 overs, three levels. `npx tsx tools/chase.ts match 40` plays them. In two overs a regular thumb (40 ms spread) wins about 100%, 75% and 40%.
- **Not checked yet:** a real phone in a hand.

## v3.0.0

Version 3.0 adds the arena (`src/play`, `src/three/city.ts`). It is the new home screen. The full matches are behind the Matches button.

- **Play:** a full-screen view from behind the bat, one-finger flicks, timing rings, moving across the crease, a radar, a camera that flies after the ball.
- **Reasons to return:** a daily chase with a streak, fifty tower floors, Sudden Death, stars, volts, eight bats, a result to share.
- **Picture:** a roofed night ground in an invented city, LED ribbon, phone torches, search beams, drones that write the runs needed, fireworks, and lightning on a six.
- **Simulation:** new optional inputs only (aim, power, crease shift, timing help, sight of the line, runs needed off the last ball). Without them every replay fingerprint is the same as in 2.5.
- **Balance:** `tools/chase.ts`. A regular thumb (40 ms spread) wins about 98% of the first floors and about 55% of the top floor.
- **Not checked yet:** a real phone in a hand.

Version 2.5.1: the direction pad points at the picture in every view. Facing a right-hander, down-left is cover and right is leg.

Version 2.5 rebuilds how the batter moves (`src/art/batting.ts`, `docs/batting-technique.md`). All 34 strokes have their own footwork, hips, shoulders, elbows, wrists and follow-through. `tests/batting.test.ts` checks them. The simulation is unchanged.

Version 2.4 adds film cameras (`src/game/film.ts`): four playing views, nine cameras that follow the ball, replays of two or three angles, three angles for every close-up, and a way in for the first ball of an over. When you bowl, the picture holds still for the whole run-up. `tests/film.test.ts` plays 520 balls on 13 grounds and checks that the ball stays in the picture, no camera enters a man, and the result of each ball is the same with and without the cameras. The simulation is unchanged.

Version 2.3 makes big-headed players the only look and lights them with real materials. New: contact-hardening shadows, floodlight mist, water with reflections and caustics at four grounds, a polished stage for the cup. `docs/graphics-methods.md` lists the twelve methods and what each costs. The simulation is unchanged.

Version 2.1 is a graphics release. The simulation is unchanged: every replay fingerprint is the same as in 2.0. New: camera focus, glow and grading; four floodlight shadows; three haircuts, beards, expressions and blinking; shirt sponsors, sweat and grass stains; real leaves and grass blades; dust; dressed grass banks; screen-shake and reduced-motion settings; glTF models. `docs/graphics-audit.md` lists each rule followed.

Version 2 replaces the pixel-art picture and synthesized sound with 3D models, recorded-style sound and spoken commentary. The game rules, modes and saves are those of v1.

Built: Quick Match, Test Match, World Cup, Nets, attract mode, settings, saves, offline play.

Checked by machine: physics against published measurements, laws, whole matches, every pose in play (feet on the turf, hands on the bat, ball leaving the bowler's hand), every commentary line for every player, every mode in Chromium, touch input at two phone sizes.

Not checked yet: play on a real phone, how the timing feels to a person, how the sound is judged by ear.

Calibration (computer v computer, First-Class)

| | Result | Target |
|---|---|---|
| 50 overs, first innings | 274, spread 65 (40 matches) | about 265 |
| 20 overs, first innings | 153, spread 32 (60 matches) | about 155 |
| Test, completed innings | 310 (8 matches) | about 310 |
| Test dismissals | caught 61%, bowled 18%, lbw 18%, run out 1%, stumped 1% | caught 55-60%, bowled 15-20%, lbw 12-15%, run out 4-6%, stumped 2-3% |
| 50-over dismissals | caught 66%, bowled 14%, lbw 10%, run out 7%, stumped 3% | caught 60-65%, bowled 15-20%, lbw 10-13%, run out 6-9%, stumped 2-3% |

Changed in v2
- The batter's front leg goes to where he first judged the ball, not where his hands end up. Late movement now traps more batters lbw.
- Every bowler has the odd ball that gets away, so wides happen at a real rate.
- Clean lofted hits leave the bat at about 108 to 112 km/h.
- At release the bowler's hand is within about 15 cm of the point where the ball starts its flight (it was 40 cm).

Known limits
- Spinners bowl about 47% of limited-overs overs, which is more than in real cricket.
- Run-outs are rare in Tests.
- A night match draws about 1,040,000 triangles a frame, a third of them for shadows. "Picture quality: automatic" lowers the detail on a slow device.

Next: multiplayer.
