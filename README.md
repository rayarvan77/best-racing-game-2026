# Crimson Circuit

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/rayarvan77/best-racing-game-2026/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/rayarvan77/best-racing-game-2026/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

An entry for the [make.fun](https://make.fun) bounty
**"Make the best racing game"** — a complete, original top-down racing game
that runs in a desktop browser from static files, with no network requests.

## The game

Crimson Circuit is a 4-car race over 3 laps of a hand-designed circuit: a
long start straight, a fast right-hand sweeper, a tight S in the north and a
hairpin down the west side, all of it edged in red-and-white curbs.

- **Race, don't just drive** — you start last on the grid against three
  rivals (Mira, Dario, Suki), each with its own pace and racing line. A
  gentle rubber band keeps the field close for the whole race.
- **Corners reward braking early** — the hairpin and the S-bends punish
  late braking; carry speed through the sweeper and the lap time falls.
- **The grass is not a shortcut** — off the road your pace collapses and
  your lap progress stops counting, so cutting a corner buys nothing.
- **Drift it** — hold Space through a corner and the tail steps out, leaving
  skid marks. Scrape the wall and you spark and slow down.
- **A start that feels like a start** — 3-2-1-GO countdown with beeps, then
  the field launches together.

## How to play

Serve the game locally (no build step, no dependencies):

```sh
node serve.ts
# open http://localhost:8080/
```

Controls: `↑/W` accelerate, `↓/S` brake/reverse, `←/→` or `A/D` steer,
`Space` handbrake drift, `R` back on track, `P` pause, `M` mute. The
on-screen pedals let you play with a mouse too: hold ▲ to drive.

The HUD shows lap (1–3), position (1st–4th), speed in km/h, race time, best
lap and last lap, plus a live minimap of the whole circuit. Cross the line
after lap 3 and the results table shows every driver's total and best lap.

## How it is built

Plain static files under `game/`, no library, no build step, no network
request — every sound is synthesized with WebAudio. The track is a closed
Catmull-Rom spline sampled into a dense centreline; laps, walls and rival
steering are all measured against it.

| File | Job |
| --- | --- |
| `game/src/track.js` | spline circuit, centreline sampling, nearest-point lookup |
| `game/src/physics.js` | car velocity, grip/drift, wall clamp, lap progress |
| `game/src/ai.js` | rival drivers: lookahead steering, corner braking, rubber band |
| `game/src/game.js` | race phases, countdown, lap timing, positions, results |
| `game/src/render.js` | canvas world, curbs, cars, skid marks, minimap, HUD |
| `game/src/input.js` | keyboard + on-screen pedals |
| `game/src/sound.js` | WebAudio engine, scrape, beeps, fanfare |
| `game/src/shots.js` | staged screenshot scenes played through the real game |
| `game/src/main.js` | bootstrap, game loop, play-test hook |
| `main.ts` | hand-in program: copies `game/` + `screenshots/`, writes `dossier.json` |

## Screenshots

Four real renders of the game's own code (see `shots.json` for the scene
each one stages): the full circuit overview, the grid at the countdown, a
mid-corner chase at speed, and the finish results.
