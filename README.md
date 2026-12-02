[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/x850009833-web/best-racing-game-20261202-2000-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/x850009833-web/best-racing-game-20261202-2000-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Sunset Ridge Grand Prix

A top-down 2D circuit racer that runs entirely offline in desktop Chrome. Three laps of the Sunset Ridge circuit — a long main straight, a fast sweeper, S-curves across the top and a tight hairpin — against three AI rivals (Vex, Juno and Bram), with drift physics, skid marks, a live HUD (lap counter, speed, position, race timer, best lap and minimap) and synthesized WebAudio engine, skid and fanfare sounds. No libraries, no build step, no network requests.

## Run it

Serve the `game/` folder with any static server, then open it in desktop Chrome:

```sh
npx serve game
# or
python3 -m http.server --directory game
```

Drive with WASD / arrow keys, Space for the handbrake, R to restart, P to pause, M to mute. Click START RACE on the title screen, or RACE AGAIN on the results screen.

## Hand-in

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` into `MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` via `vendor/makefun-game.ts`:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```
