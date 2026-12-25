# NOON

**[Play it: noongame.evgenylevin.com](https://noongame.evgenylevin.com/)**

NOON is a free 3D puzzle game inspired by TENET. It runs in your browser with nothing to install and no account. You
have 25 seconds to get a case containing a secret code through twelve rooms before the building blows up. Walk through a
turnstile to live those seconds backwards and hold doors for your earlier self.

![Mission 4, seen inverted: the world is its own negative, and your earlier self is still there](docs/play.jpg)

```
npm install
npm run dev       # play locally
npm run build     # the website, in dist/
npm run build:single   # the whole game as one file: single/index.html
npm test          # proves every mission is solvable and that lazy shortcuts are not
npm run models    # rebuild the models in src/assets in Blender
```

## Controls

| | |
|---|---|
| Move | WASD, arrow keys, or hold the mouse / a finger where you want to go |
| Act (lift, drop) | E or Space |
| Speed up time | hold Shift |
| Undo your last moments | hold Z |
| Look at another moment | drag the strip at the bottom |
| Skip the run to the next room | E, Space or Enter (Shift runs faster) |
| Hint, restart, sound, full screen, missions | H, R, M, F, Esc |

The main menu also has a full screen icon (top right) and Reset progress.

## How it works

- `src/sim.ts` is the whole game with no rendering. Every body, door, case and bridge is a function of the clock
  tick, so the world can be shown in either direction. Some doors stand open for a few seconds before
  anybody has held their plates (`due` in `src/levels.ts`); your last pass has to hold them for all of that time.
- `src/levels.ts` holds the missions as text maps, each with a scripted solution (`src/bot.ts` plays it).
- The rooms form a ring. You run through a corridor from each way out to the next room and arrive in the same direction in
  time as you left. Odd missions take place just before noon and even ones just after it, so the clock reaches 12:00:00 in
  the corridor and the next mission starts on the stroke. Mission 11 spans both sides, and mission 12 is the first room
  again, in the first room's own seconds. `at` and `way` in `src/levels.ts` lay the ring out, `src/ring.ts` turns a `way`
  into tiles and a path, `src/building.ts` builds everything around the current room, with one tower and its sundial for the whole building, and `tests/ring.test.ts` checks that
  nothing overlaps and that directions and the clock carry over.
- Mission 9's belts are a function of the clock like everything else, so they run the other way when you are inverted.
  They are a little slower than a person runs, so running against one holds you in place.
- `src/ruin.ts` decides when and where each piece of wall falls after noon. The big explosion comes at 12:00:15 (`END`)
  in every mission, and missions played after noon last exactly that long. The vertex shader computes each piece's
  flight from the clock alone, so the building puts itself back together when you're inverted. Glass, doors and wall
  stumps that still block your way stay standing.
- `src/world.ts`, `src/view.ts`, `src/materials.ts` draw a tick. Inverted, the world is its own photographic negative.
- `src/gait.ts` is how people move: feet are placed on the ground first and the legs solved to reach them. A pose depends
  only on what a body is doing at one moment of its life, so walking runs backwards without extra work.
- `src/audio.ts` renders each mission's music as one recording the length of the mission, growing until noon, and
  plays it backwards when you are inverted. A calm loop fills the menu and every card.
- `tools/e2e.mjs <outdir>` plays the built game with real key presses; `tools/shots.mjs <outdir>` takes screenshots,
  `tools/walkthrough.mjs <outdir>` pictures every step of every mission.
- `tools/music.mjs` checks in the built game that the music never repeats a moment, and that the menu and the cards are
  never silent.
- `tools/motion.mjs`, `tools/props.mjs`, `tools/figures.mjs` and `tools/film.mjs` make plates of the walks, props, people and
  moments of play in the game's own lighting. Usage is on the first line of each.

The tools play `single/index.html`, so run `npm run build:single` first. They need Google Chrome, and some need ffmpeg.

## Credits

Built with [three.js](https://threejs.org) and [N8AO](https://github.com/N8python/n8ao), set in Saira.

NOON is an independent game. It is not affiliated with or endorsed by the makers of TENET.
