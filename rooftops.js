// @ts-check
// Level 4, THE ROOFTOPS AT NOON: a vertical climb (pixelcore scene) up two apartment buildings to the water tower.
// The map and the rules are rooftops-map.js and side.js (its ladders); the shared side-view front-end is
// side-scene.js; this file draws and lights it.
//
// Art: art/rooftops/*.png — made with fal.ai (nano-banana edit) from a concept of the two buildings (art/rooftops/fal/
// concept-a.png); keyed, sized and quantized by tools/rooftops_art.py. The facades are built from three cuts of one
// building front (its storefront row, one storey tiled up, the band under the roof).
// Planes: the sky with the distant skyline, a band of mid-distance rooftops, the play plane (the facades behind the
// cats, everything you stand on in front of them).
// Light: noon — a high, warm-white sun; soft blue sky light; the fire escapes and ledges throw short shadows down the
// brick. Pigeons strut; a few clouds drift.
import { withUrlEnv, mergeEnv, keyLight, bakeScene, layerStack, makeStyle, OCC_CAST, Z } from './engine/pixelcore.js';
import { ROOFTOPS } from './rooftops-map.js';
import { VW, VH, loadArt, dim, paint, tileX, sideScene } from './side-scene.js';

const { W, H, G } = ROOFTOPS;
const ART = await loadArt('rooftops', ['far', 'mid', 'facade_cap', 'facade_storey', 'facade_shop', 'quoin', 'roof', 'sidewalk',
  'landing', 'ladder', 'plank', 'ledge', 'ac', 'awning', 'chimney', 'line', 'tower', 'stairhut']);
dim(ART.mid, 0.92, [0.92, 0.97, 1.08]);                               // a touch of distance blue

export const ROOFTOPS_STACK = layerStack({ planes: [{ name: 'town', z: 0.74 }, { name: 'city', z: 0.9 }], near: 0, sky: { parallax: 0.04 },
  haze: { color: 0x9fd0ee, near: [0.04, 0.05, 0.06], to: 0.35 } });
for (const L of ROOFTOPS_STACK.layers) L.finish = false;
const SKY = 0x62b9e2;

/** walk lines inside the pictures (rows from their top): what the cats' feet stand on */
const TOP = { landing: 16, plank: 1, awning: 3, ac: 1, ledge: 17, line: 6, roof: 20, deck: 0, tanktop: 0 };

/** tile an image up a column [y0, y1) at x (alternate copies not mirrored: bricks don't mirror up and down) */
const tileY = (pb, im, x, y0, y1, o) => { for (let y = y1 - im.height; y > y0 - im.height; y -= im.height) paint(pb, im, x, y, { ...o, clip: [x, y0, x + im.width, y1] }); };

const STEEL = [0x2c2f36, 0x4a4f5a, 0x6b717d];
/** a scaffold plank's supports: a steel wall bracket under each end (a post down the wall, a strut up to the board, a
 *  bolt plate) — so the plank reads as bolted to the building, like the fire escapes, not floating */
function brackets(pb, s, z) {
  pb.brush({ z, occ: OCC_CAST, emis: 0, nx: 0, ny: 0 });
  const board = ART.plank.height - 2, top = s.y + board - 1;
  for (const bx of [s.x + 14, s.x + s.w - 18]) {
    for (let y = top; y < top + 22; y++) { pb.put(bx, y, STEEL[0]); pb.put(bx + 1, y, STEEL[2]); pb.put(bx + 2, y, STEEL[1]); pb.put(bx + 3, y, STEEL[0]); }   // the post
    const dir = bx < s.x + s.w / 2 ? 1 : -1;                                // the strut leans in, under the board
    for (let t = 0; t < 14; t++) { const x = bx + (dir > 0 ? 4 : -1) + dir * t, y = top + 20 - t; pb.put(x, y, STEEL[1]); pb.put(x, y + 1, STEEL[0]); }
    for (let y = top + 18; y < top + 24; y++) for (let x = bx - 2; x < bx + 6; x++) pb.put(x, y, (x + y) % 5 ? STEEL[1] : STEEL[2]);   // the plate on the wall
  }
}

const stages = [
  { name: 'sky', paint(ctx) { const pb = ctx.layers.sky; if (!pb) return; pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, pb.h, SKY); } },
  { name: 'city', paint(ctx) {
    // the far skyline at the foot of the climb, sky above it (its top row carried up)
    const pb = ctx.layers.city; if (!pb) return;
    const y = Math.round(ctx.toLayerY('city', G + 30)) - ART.far.height;
    const d = ART.far.data, top = (d[0] << 16) | (d[1] << 8) | d[2];
    pb.brush({ z: 0.9, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, Math.max(0, y + 2), top);
    tileX(pb, ART.far, 0, pb.w, y, { z: 0.9 });
  } },
  { name: 'town', paint(ctx) {
    // a band of rooftops part way up (seen across the gap and past the buildings' sides), and the same band lower down
    const pb = ctx.layers.town; if (!pb) return;
    for (const wy of [G - 40, G - 900]) tileX(pb, ART.mid, -200, pb.w, Math.round(ctx.toLayerY('town', wy)) - ART.mid.height, { z: 0.74 });
  } },
  { name: 'play', paint(ctx) {
    const pb = ctx.layers.surface;
    const solidZ = Z.SURFACE, propZ = Z.SURFACE + 0.01, back = Z.WALL - 0.01, wall = Z.WALL;
    // the buildings' fronts (behind everything: occ 0, they block no light but take the props' shadows)
    for (const s of ROOFTOPS.shapes.filter((s) => s.kind.startsWith('building'))) {
      const x = s.x, top = s.y, shop = G - ART.facade_shop.height + 4;
      paint(pb, ART.facade_shop, x, shop, { z: wall, clip: [x, top, x + s.w, G] });
      tileY(pb, ART.facade_storey, x, top + ART.facade_cap.height, shop, { z: wall });
      paint(pb, ART.facade_cap, x, top, { z: wall });
    }
    // the street: the sidewalk and the asphalt under it
    tileX(pb, ART.sidewalk, 0, W, G - 3, { z: solidZ, occ: 255 });
    pb.brush({ z: solidZ, occ: 255, emis: 0, nx: 0, ny: 0 });
    for (let y = G - 3 + ART.sidewalk.height; y < H; y++) for (let x = 0; x < W; x++) pb.put(x, y, (x * 13 + y * 7) % 11 ? 0x3b3d44 : 0x45474f);
    for (const s of ROOFTOPS.shapes) {
      const k = s.kind;
      if (k === 'ladder') tileY(pb, ART.ladder, s.x, s.y - 4, s.y + s.h, { z: back, occ: OCC_CAST });   // its rails rise past the top rung
      else if (k === 'quoin') tileY(pb, ART.quoin, s.x, s.y, s.y + s.h, { z: solidZ, occ: 255 });
      else if (k === 'chimney') paint(pb, ART.chimney, s.x + ((s.w - ART.chimney.width) >> 1), s.y + s.h - ART.chimney.height + 4, { z: solidZ, occ: 255 });
      else if (k === 'roof') tileX(pb, ART.roof, s.x, s.x + s.w, s.y - TOP.roof, { z: propZ, occ: OCC_CAST });
      else if (k === 'landing' || k === 'plank') {
        // a plank in front of the stone columns it rests on (behind them, their shadows striped it), behind the cats
        const z = k === 'plank' ? Z.SURFACE - 0.01 : propZ;
        if (k === 'plank') brackets(pb, s, z + 0.002);
        tileX(pb, ART[k], s.x, s.x + s.w, s.y - TOP[k], { z, occ: OCC_CAST });
      }
      else if (k === 'line') paint(pb, ART.line, s.x + ((s.w - ART.line.width) >> 1), s.y - TOP.line, { z: propZ, occ: OCC_CAST });
      else if (ART[k] && TOP[k] !== undefined) paint(pb, ART[k], s.x + ((s.w - ART[k].width) >> 1), s.y - TOP[k], { z: propZ, occ: OCC_CAST });
    }
    // the water tower (its deck and rim are one-way shapes in the map; the picture stands behind the cats)
    const [tx, ty] = ROOFTOPS.tower;
    paint(pb, ART.tower, tx, ty, { z: back, occ: OCC_CAST, emis: (r, g, b) => (b > 200 && g > 190 && r > 150 && r < 230 ? 120 : 0) });   // the fish glint
    // the way home: the stairwell hut, its open door's warm light and the lamp over it glowing
    const [hx, hy] = ROOFTOPS.hut;
    paint(pb, ART.stairhut, hx, hy - ART.stairhut.height + 3, { z: Z.SURFACE + 0.005, occ: OCC_CAST, emis: (r, g, b) => (r > 200 && g > 150 && b < 120 ? 200 : 0) });
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 6);
  } },
];
let BAKED = /** @type {any} */ (null);
const bake = () => (BAKED ??= bakeScene({ layers: ROOFTOPS_STACK.layers, stages, view: [VW, VH], size: [W, H], seed: 11 }));

// ---------- light: noon
const KEY = keyLight({ azimuth: 35, elevation: 62, color: [1.0, 0.95, 0.86], intensity: 1.15, caster: 26, throw: 0.7, actor: 12, length: 10 });
const ENV = withUrlEnv(ROOFTOPS_STACK.apply(mergeEnv({
  sky: { top: [0.25, 0.5, 0.8], bottom: [0.6, 0.78, 0.9] },
  ambient: { near: [0.36, 0.38, 0.42], far: [0.5, 0.58, 0.66] },
  rim: { plane: true, width: 1, color: [1.0, 0.95, 0.85], gain: 0.6 },
  gi: { sky: [0.12, 0.16, 0.22], skyBelow: 0.12, emissiveGain: 1.0 },
  bloom: { threshold: 0.9, intensity: 0.5, radius: 10, halo: 0 },
  grade: { dither: 0.03, ditherFar: 0.02, contrast: 1.04, saturation: 1.06 },
  litClamp: 1.15,
}, KEY)));

const S_BIRD = makeStyle({ z: 0.6, occ: 0, emis: 0 }), S_MARK = makeStyle({ z: 0.3, occ: 0, emis: 160 });
const ARROW = ['.#####.', '.#####.', '#######', '.#####.', '..###..', '...#...'];
/** per frame: a few far birds wheeling over the gap */
function noonLife(b, level, cam, r) {
  const t = level.t;
  // the way home: a glowing arrow bobbing over the stairwell's open door (as over the yard's doors)
  const [bx, by] = ROOFTOPS.door, bob = Math.round(Math.sin(t * 3) * 3), ay = by - 142 + bob;
  b.style(S_MARK);
  ARROW.forEach((row, y) => [...row].forEach((c, x) => c === '#' && b.rect(bx - 7 + x * 2, ay + y * 2, 2, 2, y > 3 ? 0xffb84d : 0xffd27a)));
  r?.addLight?.({ x: bx, y: by - 30, color: [1, 0.82, 0.5], intensity: 0.6 + 0.15 * Math.sin(t * 2), radius: 70, kind: 'point', soft: true, gi: 0.3, name: 'door' });
  b.style(S_BIRD);
  for (let i = 0; i < 4; i++) {
    const x = Math.round(((i * 211 + t * (18 + i * 4)) % (VW + 80)) - 40), y = Math.round(cam.y + 30 + i * 30 + 5 * Math.sin(t * 0.9 + i));
    const up = Math.sin(t * 7 + i * 2) > 0;
    b.rect(x - 3, y + (up ? -1 : 0), 3, 1, 0x40506a); b.rect(x, y, 1, 1, 0x40506a); b.rect(x + 1, y + (up ? -1 : 0), 3, 1, 0x40506a);
  }
}

/**
 * The rooftops scene. data: { hero: 'cassandra' | 'mingau', sfx, onExit(got) }.
 * @param {any} app @param {any} data
 */
export const rooftopsScene = (app, data) => sideScene(app, data, { id: 'rooftops', map: ROOFTOPS, bake, env: ENV, exitText: '↑ / E  peixes no topo da cidade! voltar para casa', extra: noonLife });
