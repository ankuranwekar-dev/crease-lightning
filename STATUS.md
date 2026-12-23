# Status: v1.0

Built: Quick Match, Test Match, World Cup, Nets, attract mode, settings, saves, offline play.

Checked by machine: physics against published measurements, laws, whole matches, every mode in Chromium, touch input at two phone sizes, identical ball simulation in V8, SpiderMonkey and JavaScriptCore.

Not checked yet: play on a real phone, and how the timing feels to a person.

Changed from the plan
- There is no separate statistical simulator. "Play on" and the other World Cup matches run the full physics engine, which is fast enough (about 4 ms a ball).
- Contact is computed from the bat and ball, not from odds of a hit, edge or miss.
- Portrait works like a handheld console in place of a "rotate your phone" screen.
- The lint rule for simulation maths is a unit test. There is no ESLint and no live tuning panel.

Calibration (computer v computer, First-Class)

| | Result | Target |
|---|---|---|
| 50 overs, first innings | 261, spread 53 (60 matches) | about 250, spread 45 |
| 20 overs, first innings | 145, spread 26 (60 matches) | about 155 |
| Test, completed innings | 301 (16 matches) | about 310 |
| Test dismissals | caught 60.5%, bowled 23.0%, lbw 12.9%, run out 2.6%, stumped 0.9% | caught 55-60%, bowled 15-20%, lbw 12-15%, run out 4-6%, stumped 2-3% |
| 50-over dismissals | caught 71.8%, bowled 14.4%, lbw 5.4%, run out 5.7%, stumped 2.5% | same |

Known limits
- In limited-overs cricket, lbw is too rare and caught is too common.
- Twenty-over totals are about 10 runs low.

Next: multiplayer (plan section 9).
