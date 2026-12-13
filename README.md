# best-maze-game-20261212-1200

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/zhenggangnan33-lang/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/zhenggangnan33-lang/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Emberfall** — carry the last lantern down eight dark depths and light the Heart Ember. A complete, original maze game that plays offline in a desktop browser from static files: procedural mazes under fog of war, a minimap that fills in as you explore, fireflies drifting toward the Ember Gate, golden keys in dead ends that open ember-gate shortcuts, oil flasks, snuffers that gulp your lantern oil, and every run timed and counted (time, moves, embers, keys, oil) with a par-and-stars rating per depth.

- **Walk** with WASD / arrow keys, or click explored stone and the bearer pathfinds there.
- **Explore** — your lantern reveals the maze; the explored map fills in as you go.
- **Keys & gates** — ember gates block the short way; a key detour changes your route.
- **Mind the oil** — the lantern burns down as you walk, so a wrong turn is never free.
- Eight depths, each larger, darker and thirstier, with procedural WebAudio sound (M to mute).

## Run it

```sh
cd game && python3 -m http.server 8000
# then open http://127.0.0.1:8000/index.html in desktop Chrome
```

Hand-in program (writes `dossier.json` beside `game/` and `screenshots/`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/emberfall-out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=8cyy1d9s&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
