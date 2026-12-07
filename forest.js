// @ts-check
// Level 1, THE FOREST: a side-view run (pixelcore scene). The map and the rules are forest-map.js and side.js (no
// renderer); this file draws them and lights them.
//
// Art (v2, the moody overgrown wood): art/forest/*.png — made with fal.ai (nano-banana edit) from a concept drawn after
// the user's mood reference (art/forest/fal/mood-ref.png), keyed, sized to the gameplay and quantized by
// tools/forest_art.py. Planes: the far misty wood, a row of slim mossy trunks, the play plane, pale grass in front.
// The cats are their sprite sheets plus climbing frames (art/<cat>-climb.png, fal edits of one climbing pose, snapped
// to the sheet's pixel scale). Every art px is drawn 1:1.
// Light: dusk under a dense canopy — cool teal shade, a warm key falling steeply through gaps (dapple + shafts),
// teal haze deepening with distance, fireflies drifting.
import { withUrlEnv, mergeEnv, keyLight, bakeScene, layerStack, makeStyle, OCC_CAST, Z } from './engine/pixelcore.js';
import { FOREST } from './forest-map.js';
import { VW, VH, loadArt, dim, paint, tileX, flipY, sideScene } from './side-scene.js';

const { W, H, G } = FOREST;

// ---------- the art
const ART_NAMES = ['far', 'mid', 'fore', 'ground', 'soil', 'cliff', 'trunk', 'roots', 'branch', 'log', 'stump', 'stones1', 'stones2', 'fern', 'tuft', 'burrow'];
const ART = await loadArt('forest', ART_NAMES);
/** the backgrounds sink into the shade (the reference's deep wood): the far misty plane well down, the trunk row a bit */
dim(ART.far, 0.5, [0.85, 1, 1.05]); dim(ART.mid, 0.72);

// ---------- the layers: sky, the far wood, the row of trunks, the play plane, the grass in front
export const FOREST_STACK = layerStack({ planes: [{ name: 'trees', z: 0.7 }, { name: 'hills', z: 0.88 }], near: 1, sky: { parallax: 0.05 },
  haze: { color: 0x2f4a44, near: [0.03, 0.05, 0.05], to: 0.45 } });
for (const L of FOREST_STACK.layers) L.finish = false;               // the art's px stay as drawn

/** above the far picture: its own top tone (the canopy's deep teal) */
const SKY_FILL = 0x1f3a36;

/** a slim tree (forest-map.js 'tree' shape at its trunk core x): roots in the grass, the trunk stacked (every other
 *  copy flipped upside down so the joins match) up out of the level, the branch at the fork */
function paintTree(pb, x, z) {
  const T = ART.trunk, R = ART.roots, B = ART.branch, fork = G - 150;
  const rootTop = G + 6 - R.height;
  for (let y = rootTop + 2 - T.height, k = 0; y > -T.height; y -= T.height, k++) {
    const im = k % 2 ? flipY(T) : T;
    paint(pb, im, x - 8, y, { z, occ: OCC_CAST, clip: [0, 0, pb.w, rootTop + 4] });
  }
  paint(pb, R, x - 22, rootTop, { z, occ: OCC_CAST });
  paint(pb, B, x + 30, fork - 6, { z, occ: OCC_CAST });
}

const SOIL_FLIP = flipY(ART.soil);

const stages = [
  { name: 'sky', paint(ctx) {
    const pb = ctx.layers.sky; if (!pb) return;
    pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, pb.h, SKY_FILL);
  } },
  { name: 'hills', paint(ctx) {
    const pb = ctx.layers.hills; if (!pb) return;
    // the far misty wood, its foot just under the ground line seen from this plane, the canopy tone above it
    const y = Math.round(ctx.toLayerY('hills', G + 90)) - ART.far.height;
    pb.brush({ z: 0.88, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, Math.max(0, y + 2), SKY_FILL);
    tileX(pb, ART.far, 0, pb.w, y, { z: 0.88 });
    pb.brush({ z: 0.88, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, y + ART.far.height, pb.w, pb.h, 0x132a2b);   // under it: its own deepest tone, never the sky
  } },
  { name: 'trees', paint(ctx) {
    const pb = ctx.layers.trees; if (!pb) return;
    const foot = Math.round(ctx.toLayerY('trees', G + 60));
    tileX(pb, ART.mid, -80, pb.w, foot - ART.mid.height, { z: 0.7 });   // its bushes sink behind the ground
    // under the trunks, the dark floor of the wood: a pit looks down into it, never into the sky
    pb.brush({ z: 0.7, occ: 0, emis: 0, nx: 0, ny: 0 });
    const floor = [0x1d2f2a, 0x172622, 0x111d1a, 0x0c1513];
    for (let y = foot - 4; y < pb.h; y++) for (let x = 0; x < pb.w; x++) {
      if (pb.has(x, y)) continue;
      const k = Math.min(3, Math.max(0, Math.floor((y - foot + 4 + ((x * 7 + y * 3) % 5)) / 12)));
      pb.put(x, y, floor[k]);
    }
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 1);
  } },
  { name: 'terrain', paint(ctx) {
    const pb = ctx.layers.surface;
    const solidZ = Z.SURFACE, propZ = Z.SURFACE + 0.01, back = Z.WALL - 0.01;
    const slab = { z: solidZ, occ: 255 }, GRASS = 14;                 // the walk line sits 14 px into the moss strip
    // the trees first, behind everything else on the play plane
    for (const s of FOREST.shapes) if (s.kind === 'tree') paintTree(pb, s.x, back);
    for (const s of FOREST.shapes) {
      const clip = [s.x, s.y - GRASS - 30, s.x + s.w, H];
      if (s.kind === 'ground' || s.kind === 'cliff') {
        // dark earth all the way down, the moss strip along the top, and on a cliff its ivy face on the side you climb
        for (let y = s.y - GRASS + 34, k = 0; y < H; y += ART.soil.height, k++) tileX(pb, k % 2 ? SOIL_FLIP : ART.soil, s.x, s.x + s.w, y, { ...slab, clip: [s.x, s.y, s.x + s.w, H] });   // rows alternate upside down: no seam
        tileX(pb, ART.ground, s.x, s.x + s.w, s.y - GRASS, { ...slab, clip: [clip[0], clip[1], clip[2], s.y - GRASS + 40] });   // its moss and top earth; the soil carries on under it (no edge line)
        if (s.kind === 'cliff') for (let y = s.y - GRASS; y < H; y += ART.cliff.height - 20) paint(pb, ART.cliff, s.x, y, { z: solidZ - 0.002, occ: 255, clip: [s.x, y === s.y - GRASS ? s.y - GRASS - 30 : s.y + 10, s.x + ART.cliff.width, H] });
      } else if (s.kind === 'log') {
        paint(pb, ART.log, s.x, s.y - 18, { z: propZ, occ: OCC_CAST });
      } else if (s.kind === 'stump' || s.kind.startsWith('stones')) {
        const im = ART[s.kind]; paint(pb, im, s.x + ((s.w - im.width) >> 1), s.y + s.h - im.height + 3, { z: propZ, occ: OCC_CAST });
      }
    }
    // ferns and pale grass tufts along the ground (behind the cats), the burrow door home on the last cliff
    for (let x = 40, i = 0; x < W - 60; x += 46 + ((x * 13) % 70), i++) {
      const s = FOREST.shapes.find((q) => (q.kind === 'ground' || q.kind === 'cliff') && x > q.x + 6 && x < q.x + q.w - 46);
      if (!s) continue;
      const im = i % 3 === 1 ? ART.fern : ART.tuft;
      paint(pb, im, x, s.y - im.height + 8, { z: back, occ: 0 });
    }
    const [bx, by] = FOREST.burrow;
    paint(pb, ART.burrow, bx, by - ART.burrow.height + 6, { z: back, occ: 0 });
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 6);
  } },
  { name: 'fore', paint(ctx) {
    const pb = ctx.layers.fore; if (!pb) return;
    // pale grass and ferns right in front of the camera along the bottom, over the earth (not over the cats' feet)
    const y = Math.round(ctx.toLayerY('fore', H + 8)) - ART.fore.height;
    tileX(pb, ART.fore, 0, pb.w, y, { z: 0.14 });
  } },
];
let BAKED = /** @type {any} */ (null);
const bake = () => (BAKED ??= bakeScene({ layers: FOREST_STACK.layers, stages, view: [VW, VH], size: [W, H], seed: 3 }));

// ---------- light: dusk under the canopy
const KEY = keyLight({ azimuth: 110, elevation: 66, color: [1.0, 0.82, 0.55], intensity: 0.95, caster: 30, throw: 0.55, actor: 12, length: 12 });
const ENV = withUrlEnv(FOREST_STACK.apply(mergeEnv({
  sky: { top: [0.03, 0.08, 0.08], bottom: [0.12, 0.2, 0.17] },
  ambient: { near: [0.09, 0.12, 0.115], far: [0.14, 0.2, 0.19] },
  sun: { cast: { floor: 0.35, spread: 0 }, cookie: { kind: 'dapple', contrast: 0.7, scale: 110, speed: 3 } },
  shafts: { mode: 'parallel', dir: keyLight({ azimuth: 110, elevation: 66 }).sun.dir, color: [1.0, 0.84, 0.52], intensity: 0.05, levels: 3, streak: { contrast: 0.7 }, sky: 0, glowWeight: 0 },
  rim: { plane: true, width: 2, color: [1.0, 0.86, 0.6], gain: 1.0 },
  gi: { sky: [0.04, 0.07, 0.06], skyBelow: 0.08 },
  bloom: { threshold: 0.8, intensity: 0.8, radius: 10, halo: 0 },
  grade: { dither: 0.04, ditherFar: 0.03, contrast: 1.08, saturation: 1.05 },
  litClamp: 1.1,
}, KEY)));

const S_FLY = makeStyle({ z: 0.3, occ: 0, emis: 200 });
/** fireflies: soft green-gold motes drifting and blinking across the view */
function fireflies(b, level, cam) {
  b.style(S_FLY);
  const t = level.t, x0 = cam.x - 40;
  for (let i = 0; i < 46; i++) {
    const hx = ((i * 2654435761) >>> 0) % 4096, hy = ((i * 40503 + 17) >>> 0) % 300;
    const x = Math.round(x0 + ((hx + t * (6 + (i % 5) * 2) + 30 * Math.sin(t * 0.7 + i)) % (VW + 80)));
    const y = Math.round(150 + hy + 18 * Math.sin(t * (0.5 + (i % 3) * 0.2) + i * 1.7));
    const on = Math.sin(t * (1.3 + (i % 4) * 0.4) + i * 2.1);
    if (on > -0.2) b.rect(x, y, on > 0.6 ? 2 : 1, on > 0.6 ? 2 : 1, on > 0.6 ? 0xe9ff9a : 0xa8d86a);
  }
}

/**
 * The forest scene. data: { hero: 'cassandra' | 'mingau', sfx, onExit(got) }.
 * @param {any} app @param {any} data
 */
export const forestScene = (app, data) => sideScene(app, data, { id: 'forest', map: FOREST, bake, env: ENV, exitText: '↑ / E  voltar para casa',
  goal: [FOREST.burrow[0] + (ART.burrow.width >> 1), FOREST.burrow[1] - ART.burrow.height + 6], extra: fireflies });
