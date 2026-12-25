# Crease Lightning

A 3D cricket game for the browser with real ball physics, inspired by 90s console cricket. It works on a phone and on a laptop, and offline after the first visit.

**Modes:** Quick Match (5, 10, 20 or 50 overs), Test Match (full or compact), World Cup (12 teams), Nets.

## Controls

| Action | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Aim the shot or the pitch marker | D-pad | Arrows or WASD | D-pad or stick |
| Ground shot, bowl, OK | A | Z or Enter | A |
| Lofted shot, delivery type, back | B | X | B |
| Defend, over or round the wicket | C | C | X |
| Run, change field | RUN | Space | Y or RB |
| Send back | BACK | V | LB |
| Pause | II | Esc or P | Start |
| Replay | pause menu | R | Back |
| Change the camera | pause menu | Q | Press the left stick |

You can change the keys in Settings.

## The cameras

- **Playing a ball:** four views. Broadcast, Close, High and Batter's Eye (from behind the batter; looking up the pitch).
- **After the shot:** the director cuts between nine cameras: low behind the ball, on a rail beside it, a drone, the rope, up with a six, looking back at a six, into the crowd, behind a man under a high catch, and the high field camera. When you must judge a run or a throw, the high camera stays on.
- **Replays:** two or three angles, cut together, with slow motion that eases in and out. Wickets, sixes, dropped catches and some fours.
- **Big moments:** three angles each for the umpire, the walk out and back, celebrations and the raised bat. The ground is seen from the air at the start of an innings.

Settings has FILM CAMERAS and CAMERA MOVEMENT to turn the moves off. The cameras only read the simulation.

## Aiming a shot

The pad points at the picture: press where you want the ball to go. You face the batter, so for a right-hander:

| Press | Ball goes to |
|---|---|
| Down | straight, back past the bowler |
| Down-left | cover |
| Left | point |
| Up-left | third man |
| Up | fine, behind the batter |
| Up-right | fine leg |
| Right | square leg |
| Down-right | mid-wicket |

For a left-hander, left and right change places. In Batter's Eye you look up the pitch from behind him, so up is straight and right is the off side for a right-hander. A yellow arrow on the pitch shows the aim.

## The physics

Each ball is simulated 240 times a second, from the bowler's hand to the fielder's throw.

- **Air:** drag, spin lift and seam-driven swing. Swing depends on pace, ball age, humidity and altitude. An old ball can reverse.
- **Pitch:** a spinning rigid ball bounces with friction. Four pitch types wear during the match.
- **Bat:** a 108 mm wide bat with a sweet spot, two edges and a face angle set by your timing.
- **Batter:** he judges the line from what he can see before his reaction time runs out. This is why a good length is a good length.
- **Field:** fielders accelerate, turn, dive and throw at human speeds. A run-out depends on where the runner is when the bails come off.

Run `npm run physics` to print the engine's numbers beside published measurements. Run `npm run calibrate od50 40 5` to play 40 matches and print the statistics.

## Development

```
npm install
npm run dev        # play locally
npm run check      # types and unit tests
npm run build
npm run e2e        # browser tests (needs Playwright and its browsers)
```

TypeScript and three.js. The picture and the sound only read the simulation; they never change it.

| Folder | Holds |
|---|---|
| `src/sim`, `src/core` | the simulation: flight, bounce, bat, fielders, laws |
| `src/three` | the 3D picture: skeleton, clothes, ground, crowd, cameras |
| `src/game`, `src/engine` | screens, scoreboard, input |
| `src/audio` | the sound desk and the commentary |
| `public/3d`, `public/snd` | models and sound, built by the scripts below |
| `tools/blender` | `cloth.py`, `parts.py`, `bake.py` (players and kit), `world.py` (stands, stumps, bat), then `web.py`; the two `.webp` files go to `public/3d` |
| `tools/audio` | `list.ts`, `speak.py`, `shout.py`, `mix.py`, `music.py`, `pack.py`, in that order |

All players, grounds, brands and broadcasters are invented. See `THIRD_PARTY.md` for the material that others made.
