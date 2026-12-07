# Cassandra & Mingau — uma tarde no quintal

A small pixel-art platformer built with the [pixelcore](https://github.com/medeirosjoaquim) engine: pick Cassandra or Mingau and collect 10 fish around the yard, alley, forest and harbor.

**Play:** https://medeirosjoaquim.github.io/game-pixelcore/

## Controls

| Key | Action |
|---|---|
| `1` / `2` | choose cat |
| `WASD` / arrows | walk |
| `space` (hold) | jump higher |
| `M` | mute |
| `R` | restart |

## Running locally

Pure static site, no build step — serve the folder:

```sh
npx serve .
# or
python3 -m http.server
```

## Structure

- `index.html`, `main.js` — entry point; scene modules: `yard.js`, `alley.js`, `forest.js`, `harbor.js`, `side.js`, `sim.js`
- `engine/` — the pixelcore WebGL2 engine (procedural art, lighting, physics)
- `art/` — baked scene atlases and sprites
