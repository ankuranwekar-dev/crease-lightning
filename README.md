# Crease Lightning

A browser cricket game with real ball physics, inspired by 90s console cricket. It works on a phone and on a laptop, and offline after the first visit.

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

You can change the keys in Settings.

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

TypeScript and Canvas 2D, with no runtime dependencies. Code draws all the art and plays all the sound, so there are no image or audio assets in the game. All players, grounds and broadcasters are invented.
