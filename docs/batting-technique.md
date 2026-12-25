# How the batter moves

The picture only shows what the simulation decided. The simulation gives the stroke, where the bat meets the ball, when, and how fast the bat moves. `src/art/batting.ts` works out a body that does exactly that.

## Order of movement

| Time before contact | What moves |
|---|---|
| ball leaves the hand | bat goes back towards second slip, front shoulder turns in |
| 0.38 s | he has read the length: front foot starts forward for a full ball, back foot goes back for a short one |
| 0.30 s (computer), 0.12 s (you, when you press) | he commits to the stroke |
| 0.15 to 0.29 s, longer for slower strokes | downswing starts. Hips open first, shoulders stay closed a little longer |
| 0.07 s | front foot is down |
| 0 | the middle of the bat meets the ball, still gaining speed |
| 0.1 s after | eyes still on the contact point, arms run out along the line of the stroke |
| 0.22 to 0.30 s after | bat finishes over the front shoulder, back heel up |

## By joint

- **Feet and knees.** Drives: stride of about 0.9 m, front knee bent 22 to 85 degrees, back heel up. Cut: back and across, back foot parallel to the crease. Pull: front foot opens towards mid-wicket. Sweeps: back knee on the ground.
- **Hips and shoulders.** They turn separately. In drives, lofted hits, pulls and flicks the hips lead by at least 18 degrees early in the downswing.
- **Elbows.** Each has its own direction. Front elbow high in drives and defence; arms long in the cut and pull; back elbow close to the body in straight-bat strokes.
- **Wrists.** The face starts open, squares up at contact and then rolls over for flicks, pulls and glances. The angle of the face at contact is the one that sends a 28 m/s ball in the direction of the stroke.
- **Head.** Over the front foot in drives. The eyes stay on the ball until it is hit.

## Sources

- Front-foot stride starts 0.383 s and ends 0.070 s before impact against a bowler; peak speed of the end of the bat 20.4 m/s in drives: Peploe, King and Harland (2014), "The effects of different delivery methods on the movement kinematics of elite cricket batsmen in repeated front foot drives", Procedia Engineering 72.
- Separation of hips and shoulders at the start of the downswing, front elbow extension and wrist uncocking explain most of the difference in bat speed: Peploe, McErlain-Naylor, Harland and King (2019), Human Movement Science 63.

The joint angles are set by eye and by coaching practice inside limits the tests check. The papers above do not publish a full table of angles for each stroke.

## Limits

- You press 0.12 s before contact, so your batter's last step is quicker than a real one. He starts the step early from the length of the ball to make up for it.
- Coming down the pitch takes a real batter about half a second. The computer's batters get that time. Yours has to do it in one quick lunge.
