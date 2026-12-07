// @ts-check
// The yard: the user's own tile kit (art/backyard.png + art/backyard.json) laid out with the same rules as
// game/src/backyard.js, baked once into pixelcore layers, plus the COLLISION GRID built from the same placements
// (what looks solid is solid).
//
// DELIBERATE DEPARTURE from the skill's law 2 ("no sprite sheets, no pre-drawn bitmaps"): the brief wins. Every art px
// is drawn 1:1, unrecoloured. pixelcore adds per-px depth (from where each thing stands), a caster flag on what
// stands up, contact shade, glossy water, and the light (main.js).
import { bakeScene, layerStack, OCC_CAST, bakeOcclusion, skyGradient } from './engine/pixelcore.js';

export const W = 960, H = 540;                                     // the yard (world px)
const FULL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('full') === '1';
/** the view: 640 × 360 shown at ×3 on a 1080p screen, the camera follows. ?full=1: the whole yard in one view
 *  (the diorama export reads the lit yard from it: diorama/README.md) */
export const VW = FULL ? W : 640, VH = FULL ? H : 360;

// ---------- what the splat diorama needs per px of a layer: the object it belongs to, where its foot is, its kind
export const KIND = { GROUND: 0, FLAT: 1, CROWN: 2, ROOF: 3, BUSH: 4 };
/** @type {WeakMap<any, { foot: Uint16Array, kind: Uint8Array, obj: Uint16Array }>} */
export const MAPS = new WeakMap();
let OBJ_N = 0;
const mapsOf = (pb) => { let m = MAPS.get(pb); if (!m) MAPS.set(pb, (m = { foot: new Uint16Array(pb.w * pb.h), kind: new Uint8Array(pb.w * pb.h), obj: new Uint16Array(pb.w * pb.h) })); return m; };
const kindOfTile = (name) => /^(oak|blossom)_/.test(name) ? KIND.CROWN : /^(roof|ridge|chimney)/.test(name) ? KIND.ROOF
  : /(berry_bush|lavender|sunflowers|herb_pot)/.test(name) ? KIND.BUSH : KIND.FLAT;

// ---------- the user's art, as pixels
/** @param {string} url */
async function pixels(url) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const c = new OffscreenCanvas(img.width, img.height), g = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d'));
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height);
}
const [KIT_IMG, CASS_IMG, MING_IMG, ARCH_IMG, DOOR2_IMG, DOOR3_IMG, DOOR4_IMG, KIT, ATLAS] = await Promise.all([
  pixels('art/backyard.png'), pixels('art/cassandra.png'), pixels('art/mingau.png'), pixels('art/arch.png'), pixels('art/arch_alley.png'), pixels('art/arch_harbor.png'), pixels('art/arch_rooftops.png'),
  fetch('art/backyard.json').then((r) => r.json()), fetch('art/atlas.json').then((r) => r.json()),
]);
export { CASS_IMG, MING_IMG, ATLAS, KIT, KIT_IMG };
const T = KIT.tileSize;                                                     // 32

// ---------- depth: where a thing stands on the lawn decides how near it is (lower on screen = nearer)
export const GROUND_Z = 0.56;
/** z of something standing with its feet at screen y */
export const standZ = (footY) => 0.52 - 0.14 * Math.max(0, Math.min(1, footY / H));

/**
 * Copy a rect of a source image into a PixelBuf at (dx, dy), pixel for pixel (alpha < 128 skipped).
 * @param {any} pb @param {ImageData} img @param {number} sx @param {number} sy @param {number} sw @param {number} sh
 * @param {number} dx @param {number} dy @param {{ z: number, occ?: number, ztest?: boolean }} o
 */
export function blit(pb, img, sx, sy, sw, sh, dx, dy, o) {
  pb.brush({ z: o.z, occ: o.occ ?? 0, emis: 0, nx: 0, ny: 0, ztest: o.ztest ?? true });
  const d = img.data, iw = img.width, M = o.foot !== undefined ? mapsOf(pb) : null;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = ((sy + y) * iw + sx + x) * 4;
    if (d[i + 3] < 128) continue;
    const X = Math.round(dx + x), Y = Math.round(dy + y), before = pb.rejected;
    pb.put(X, Y, (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (M && pb.rejected === before && X >= 0 && Y >= 0 && X < pb.w && Y < pb.h) { const k = Y * pb.w + X; M.foot[k] = Math.max(0, Math.round(o.foot)); M.kind[k] = o.kind ?? KIND.FLAT; M.obj[k] = o.obj ?? 0; }
  }
}
export const tile = (pb, name, x, y, o) => {
  if (KIT.tiles[name] == null) throw new Error(`no tile ${name}`);
  const [c, r] = KIT.tiles[name];
  blit(pb, KIT_IMG, c * T, r * T, T, T, x, y, o.foot !== undefined ? { kind: kindOfTile(name), ...o } : o);
};
/** a kit prefab with its top-left at (x, y): parts in list order, the whole thing at the depth of its foot */
export const prefab = (pb, name, x, y, o = {}) => {
  const p = KIT.prefabs[name], foot = y + p.size[1] * T, z = o.z ?? standZ(foot), obj = ++OBJ_N;
  // one depth for the whole prefab: later parts still win (equal depth: the last paint wins), and a cat in front of
  // the prefab's foot is never behind any of its parts
  p.parts.forEach(([n, cx, cy]) => tile(pb, n, x + cx * T, y + cy * T, { z, occ: o.occ ?? OCC_CAST, foot, obj }));
};

// ---------- layout (screen px of the 960 × 540 frame)
const HORIZON = 150, FENCE_Y = 150;
const COTTAGE = { x: 368, y: 40 }, SHED = { x: 704, y: 72 };
export const DOOR_X = COTTAGE.x + 3 * T;
/** the garden gate in the fence: the way out to the levels (the forest first) */
export const GATE = { x: 624, y: 150, w: 32, level: 'forest' };     // in the fence between the cottage and the shed
const ARCH_X = 600;                                                 // the archway (art/arch.png, 80 px wide) over it
/** the second door: a little brick gate with a neon fish sign (art/arch_alley.png, 60 px wide), to the night alley */
export const GATE2 = { x: 86, y: 150, w: 32, level: 'alley' };      // in the fence on the left, beside the blossom tree
const DOOR2_X = 72;
/** the third door: a blue seaside gate with a lifebuoy (art/arch_harbor.png), to the harbour at sunset */
export const GATE3 = { x: 874, y: 150, w: 32, level: 'harbor' };    // in the fence on the right, past the shed
const DOOR3_X = 860;
/** the fourth door: a brick arch with an iron gate (art/arch_rooftops.png), to the rooftops at noon */
export const GATE4 = { x: 288, y: 150, w: 32, level: 'rooftops' }; // in the fence between the blossom tree and the cottage
const DOOR4_X = 272;
/** every way out of the yard, left to right along the back fence, each at the end of its own path (sim.js:
 *  sim.atGate is the level id of the one the hero stands in). n: the number on its marker; img: its door art */
const DOOR_FOOT = FENCE_Y + 32 + 2;                                // the doors stand on the fence line (T = 32)
export const GATES = [
  { ...GATE2, n: 2, name: 'beco', top: DOOR_FOOT - DOOR2_IMG.height },
  { ...GATE, n: 1, name: 'floresta', top: DOOR_FOOT - ARCH_IMG.height },
  { ...GATE4, n: 4, name: 'telhados', top: DOOR_FOOT - DOOR4_IMG.height },
  { ...GATE3, n: 3, name: 'porto', top: DOOR_FOOT - DOOR3_IMG.height },
];
/** the blossom tree's crown (petals fall from it) */
export const BLOSSOM = { x: 188, y: 92, w: 96, h: 96 };

const PATH = new Set();
const pathLine = (pts) => {
  let [x, y] = pts[0]; PATH.add(`${x},${y}`);
  for (const [ex, ey] of pts.slice(1)) while (x !== ex || y !== ey) { x += Math.sign(ex - x); y += Math.sign(ey - y); PATH.add(`${x},${y}`); }
};
const PATH_OX = DOOR_X - 7 * 64, PATH_OY = 200;
pathLine([[7, 0], [7, 1], [6, 1], [6, 3], [5, 3], [5, 5]]);
pathLine([[7, 1], [11, 1], [11, 0]]);
pathLine([[9, 1], [9, 0]]);                                         // up to the archway gate (the forest)
pathLine([[6, 1], [1, 1], [1, 0]]);                                 // left along the fence to the alley door
pathLine([[11, 1], [13, 1], [13, 0]]);                              // right, past the shed, to the harbour gate
pathLine([[4, 1], [4, 0]]);                                         // up to the rooftops door, beside the blossom tree

const POND = ['..####..', '.######.', '########', '########', '.#######', '...####.'];
const POND_X = 640, POND_Y = 312;

// ---------- collision: an 8 px grid. TALL blocks a cat in the air too; LOW is hopped over by a jump.
export const CELL = 8, GW = W / CELL, GH = Math.ceil(H / CELL);
export const TALL = 1, LOW = 2;
export const SOLID = new Uint8Array(GW * GH);
/** mark the cells under a px rect @param {number} x @param {number} y @param {number} w @param {number} h @param {number} kind */
const block = (x, y, w, h, kind) => {
  for (let cy = Math.max(0, Math.floor(y / CELL)); cy <= Math.min(GH - 1, Math.floor((y + h - 1) / CELL)); cy++)
    for (let cx = Math.max(0, Math.floor(x / CELL)); cx <= Math.min(GW - 1, Math.floor((x + w - 1) / CELL)); cx++) SOLID[cy * GW + cx] |= kind;
};
block(0, 0, W, 184, TALL);                                                  // the fence line and everything behind it
block(COTTAGE.x, 0, 7 * T, 204, TALL); block(SHED.x, 0, 4 * T, 204, TALL);  // the two buildings' fronts
block(0, H - 4, W, 8, TALL);                                                // the frame's bottom edge
/** where low things stand (filled while the standing stage paints): [x, y, w, h, kind] */
const COLLIDERS = [
  [168, 212, 96, 14, LOW], [168, 240, 96, 18, LOW],                          // trellis border and its pots
  [226, 236, 20, 14, TALL],                                                  // the blossom tree's trunk
  [404, 208, 24, 12, LOW], [474, 206, 20, 12, LOW], [532, 208, 24, 12, LOW], // porch planters
  [688, 212, 24, 12, LOW], [830, 214, 20, 12, LOW],                          // watering can, shed pot
  [316, 344, 12, 10, TALL], [922, 440, 12, 10, TALL],                        // birdhouse posts
  [884, 454, 26, 16, LOW],                                                   // the stump
  [906, 344, 50, 14, LOW], [562, 286, 28, 14, LOW],                          // berry bushes
];
for (const [x, y, w, h, k] of COLLIDERS) block(x, y, w, h, k);
/** window and door glass: x, y, its painted colour (the panes that light up at dusk) */
export const PANES = [];
const GLASS = new Set([0x6f9fa0, 0xd7eddd, 0xbce1d7, 0xb5dad0]);
/** the rects a pane change re-uploads, and the windows' lamps (in front of each, on the porch) */
export const HOUSES = [[COTTAGE.x, COTTAGE.y, 7 * T, 5 * T], [SHED.x, SHED.y, 4 * T, 4 * T]];
export const WINDOW_LAMPS = [[COTTAGE.x + T + 16, 214], [DOOR_X + 16, 214], [COTTAGE.x + 5 * T + 16, 214], [SHED.x + 2 * T + 16, 214], [SHED.x + T + 16, 214]];

// ---------- the sky: banded, dithered seams, a glow where the sun goes down; repainted as the afternoon turns
const SKY_GOLD = [0x4f6aa6, 0x7f80b6, 0xb48fb0, 0xe0a194, 0xf3bd88, 0xfad7a0, 0xfde7bd];
const SKY_DUSK = [0x141a3d, 0x232859, 0x3c3570, 0x63457f, 0x9a5880, 0xd2777a, 0xeea078];
const mixC = (a, b, k) => { const f = (sh) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k); return (f(16) << 16) | (f(8) << 8) | f(0); };
/** paint the sky layer for an afternoon phase 0 (golden hour) … 1 (blue dusk) @param {any} pb @param {number} phase */
/** where the horizon and the setting sun fall in the sky layer's own px (set by the bake: ctx.toLayer) */
const SKY_AT = { top: 0, horizon: 0, sunX: 0 };
export function paintSky(pb, phase) {
  const tones = SKY_GOLD.map((c, i) => mixC(c, SKY_DUSK[i], phase));
  pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0, ztest: false });
  skyGradient(pb, 0, SKY_AT.top, pb.w, SKY_AT.horizon + 10 - SKY_AT.top, tones, { seam: 6, warp: 5, curve: 1.3, seed: 3,
    glow: { x: SKY_AT.sunX, y: SKY_AT.horizon, r: 220, ry: 100, steps: 2 } });
}

/** the play layer's albedo after the ground stage, before the standing one (diorama/tools/export.mjs) */
export const GROUND_ONLY = { albedo: /** @type {Uint8Array | null} */ (null) };

/** water px that carry a painted wave crest: the glints pick from them */
export const CRESTS = [];

// ---------- the stages
export const STACK = layerStack({ planes: [{ name: 'orchard', z: 0.68 }], near: 0, sky: { parallax: 0.5 },
  haze: { color: 0xc0e2d9, near: [0.2, 0.25, 0.24], to: 0.32 } });
for (const L of STACK.layers) L.finish = false;                     // no join / despeckle: the user's px stay as drawn

const stages = [
  { name: 'sky', paint(ctx) {
    const pb0 = (pb) => { pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, pb.h, SKY_DUSK[6]); };   // below the horizon: hidden by the lawn
    if (!ctx.layers.sky) return;
    SKY_AT.top = Math.max(0, Math.floor(ctx.toLayerY('sky', 0))); SKY_AT.horizon = Math.round(ctx.toLayerY('sky', HORIZON)); SKY_AT.sunX = ctx.toLayerX('sky', 40);
    pb0(ctx.layers.sky);
    paintSky(ctx.layers.sky, 0);
  } },
  {
    name: 'orchard', paint(ctx) {
      const pb = ctx.layers.orchard; if (!pb) return;
      // placed through the layer's own px (rigid parallax): world x, y → layer px; the art itself stays 1:1
      const at = (x, y) => [Math.round(ctx.toLayerX('orchard', x)), Math.round(ctx.toLayerY('orchard', y))];
      const back = [['oak_tree', -170], ['oak_tree', -40], ['wide_oak', 40], ['blossom_tree', 190], ['oak_tree', 270], ['wide_oak', 360],
        ['oak_tree', 520], ['blossom_tree', 600], ['wide_oak', 690], ['oak_tree', 840], ['wide_oak', 900]];
      const front = [['wide_oak', -70], ['oak_tree', 110], ['blossom_tree', 300], ['oak_tree', 460], ['wide_oak', 560],
        ['oak_tree', 760], ['blossom_tree', 830], ['oak_tree', 950]];
      for (const [n, x] of back) prefab(pb, n, ...at(x, HORIZON - 194), { z: 0.69, occ: 0 });
      for (const [n, x] of front) prefab(pb, n, ...at(x, HORIZON - 158), { z: 0.68, occ: 0 });
      pb.computeNormals(0, 0, pb.w, pb.h, 2, 1);
    },
  },
  {
    name: 'ground', paint(ctx) {
      const pb = ctx.layers.surface;
      for (let ty = Math.floor(HORIZON / T); ty * T < H; ty++) for (let tx = 0; tx * T < W; tx++) {
        const seed = (tx * 37 + ty * 17 + tx * ty * 11) % 29;
        tile(pb, seed < 3 ? 'clover' : seed === 4 ? 'meadow' : 'lawn', tx * T, ty * T + (HORIZON % T), { z: GROUND_Z, occ: 0 });
      }
      const on = { z: GROUND_Z - 0.004, occ: 0, ztest: false };
      for (let x = COTTAGE.x; x < COTTAGE.x + 7 * T; x += T) tile(pb, 'brick_paving', x, 200, on);
      for (let x = SHED.x - T; x < SHED.x + 5 * T; x += T) tile(pb, 'flagstone', x, 200, on);
      for (const key of PATH) {
        const [i, j] = key.split(',').map(Number);
        const mask = [[0, -1], [1, 0], [0, 1], [-1, 0]].reduce((b, [dx, dy], k) => (PATH.has(`${i + dx},${j + dy}`) ? b | (1 << k) : b), 0);
        const [c, r] = KIT.tiles['path_' + mask.toString(16).padStart(2, '0')];
        pb.brush({ z: GROUND_Z - 0.006, occ: 0, emis: 0, nx: 0, ny: 0, ztest: false });
        const d = KIT_IMG.data, iw = KIT_IMG.width, X0 = PATH_OX + i * 64, Y0 = PATH_OY + j * 64;
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
          const s = ((r * T + (y >> 1)) * iw + c * T + (x >> 1)) * 4;
          if (d[s + 3] >= 128) pb.put(X0 + x, Y0 + y, (d[s] << 16) | (d[s + 1] << 8) | d[s + 2]);
        }
      }
      const bed = (x0, y0, w, h) => {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const row = j === 0 ? 'north' : j === h - 1 ? 'south' : 'middle', side = i === 0 ? 'west' : i === w - 1 ? 'east' : 'center';
          tile(pb, `bed_${row}_${side}`, x0 + i * T, y0 + j * T, { ...on, z: GROUND_Z - 0.008 });
        }
      };
      bed(64, 336, 6, 3);
      // (the small bed by the shed is gone: the path to the harbour gate runs there)
      const water = (x, y) => POND[y]?.[x] === '#';
      for (let y = 0; y < POND.length; y++) for (let x = 0; x < POND[y].length; x++) {
        if (!water(x, y)) continue;
        const row = !water(x, y - 1) ? 'north' : !water(x, y + 1) ? 'south' : 'middle';
        const side = !water(x - 1, y) ? 'west' : !water(x + 1, y) ? 'east' : 'center';
        let name = `pond_${row}_${side}`;
        if (row === 'middle' && side === 'center') {
          if (!water(x - 1, y - 1)) name = 'pond_inner_nw'; else if (!water(x + 1, y - 1)) name = 'pond_inner_ne';
          else if (!water(x - 1, y + 1)) name = 'pond_inner_sw'; else if (!water(x + 1, y + 1)) name = 'pond_inner_se';
        }
        tile(pb, name, POND_X + x * T, POND_Y + y * T, { ...on, z: GROUND_Z - 0.008 });
      }
      for (const [x, y] of [[560, 392], [592, 432], [608, 472], [576, 504]]) tile(pb, 'stepping_stones', x, y, { ...on, z: GROUND_Z - 0.009 });
      // water answers light as water (deeper, the painted crests glint), and a cell that is mostly water is TALL:
      // cats do not swim
      pb.needMat();
      const wet = new Uint16Array(GW * GH);
      for (let y = POND_Y; y < POND_Y + POND.length * T; y++) for (let x = POND_X; x < POND_X + 8 * T; x++) {
        if (!pb.has(x, y)) continue;
        const c = pb.colorAt(x, y), r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        if (!(b > r + 25 && g > r + 25)) continue;
        const crest = r + g + b > 560;
        pb.setMat(x, y, { receive: 0.75, gloss: crest ? 0.9 : 0.25 });
        if (crest) { pb.setNormal(x, y, 0.55, 0.45); CRESTS.push(x, y); } else pb.setNormal(x, y, 0.08, 0.06);
        wet[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]++;
      }
      for (let i = 0; i < wet.length; i++) if (wet[i] > 40) SOLID[i] |= TALL;
    },
  },
  {
    name: 'standing', paint(ctx) {
      const pb = ctx.layers.surface;
      GROUND_ONLY.albedo = pb.albedo.slice();                         // the lawn before anything stands on it (the diorama's ground)
      const stand = (name, x, footY, o = {}) => tile(pb, name, x, footY - T, { z: standZ(footY), occ: OCC_CAST, foot: footY, obj: ++OBJ_N, ...o });
      for (let x = -8, i = 0; x < W; x += T, i++) {
        if (x + T > ARCH_X && x < ARCH_X + 64) continue;                 // the archway stands here
        if (x + T > DOOR2_X + 4 && x < DOOR2_X + 52) continue;           // and the alley door
        if (x + T > DOOR3_X + 4 && x < DOOR3_X + 52) continue;           // and the harbour gate
        if (x + T > DOOR4_X + 4 && x < DOOR4_X + 52) continue;           // and the rooftops door
        const n = i % 4 === 0 ? 'fence_post' : 'picket';
        stand(n, x, FENCE_Y + T, { z: standZ(FENCE_Y + T) + 0.01 });
      }
      // the archway gate to the forest: its foot on the fence line, a little nearer than the pickets
      blit(pb, ARCH_IMG, 0, 0, ARCH_IMG.width, ARCH_IMG.height, ARCH_X, FENCE_Y + T + 2 - ARCH_IMG.height, { z: standZ(FENCE_Y + T + 2), occ: OCC_CAST, foot: FENCE_Y + T + 2, obj: 999, kind: KIND.FLAT });
      blit(pb, DOOR2_IMG, 0, 0, DOOR2_IMG.width, DOOR2_IMG.height, DOOR2_X, FENCE_Y + T + 2 - DOOR2_IMG.height, { z: standZ(FENCE_Y + T + 2), occ: OCC_CAST, foot: FENCE_Y + T + 2, obj: 998, kind: KIND.FLAT });
      blit(pb, DOOR3_IMG, 0, 0, DOOR3_IMG.width, DOOR3_IMG.height, DOOR3_X, FENCE_Y + T + 2 - DOOR3_IMG.height, { z: standZ(FENCE_Y + T + 2), occ: OCC_CAST, foot: FENCE_Y + T + 2, obj: 997, kind: KIND.FLAT });
      blit(pb, DOOR4_IMG, 0, 0, DOOR4_IMG.width, DOOR4_IMG.height, DOOR4_X, FENCE_Y + T + 2 - DOOR4_IMG.height, { z: standZ(FENCE_Y + T + 2), occ: OCC_CAST, foot: FENCE_Y + T + 2, obj: 996, kind: KIND.FLAT });
      prefab(pb, 'cottage', COTTAGE.x, COTTAGE.y);
      prefab(pb, 'potting_shed', SHED.x, SHED.y);
      stand('flower_box', COTTAGE.x + T, 222); stand('herb_pot', COTTAGE.x + 2 * T + 6, 220); stand('flower_box', COTTAGE.x + 5 * T, 222);
      stand('cat_bowl', DOOR_X + 2, 228, { occ: 0 });
      stand('watering_can', SHED.x - 20, 226); stand('trellis', SHED.x + 4 * T - 8, 204); stand('herb_pot', SHED.x + 4 * T - 4, 228);
      prefab(pb, 'herb_border', 168, 196);
      prefab(pb, 'blossom_tree', BLOSSOM.x, BLOSSOM.y);
      stand('birdhouse', 306, 354);
      // the bed (64…256 × 336…432): two staggered rows planted inside the soil, no pots in it
      const BED_ROWS = [[372, [66, 96, 126, 156, 186, 216]], [410, [81, 111, 141, 171, 201]]];
      BED_ROWS.forEach(([y, xs], r) => xs.forEach((x, i) => stand((i + r) % 2 ? 'lavender' : 'sunflowers', x, y)));
      for (const [n, x, y] of [
        ['berry_bush', 906, 358], ['berry_bush', 934, 354], ['lavender', 930, 300], ['sunflowers', 950, 296],
        ['lavender', 40, 452], ['sunflowers', 60, 456], ['lavender', 300, 480], ['sunflowers', 320, 484], ['lavender', 610, 360],
        ['sunflowers', 420, 520], ['lavender', 440, 516], ['berry_bush', 560, 300], ['sunflowers', 150, 520]]) stand(n, x, y);
      stand('stump', 880, 470); stand('birdhouse', 912, 450);
      bakeOcclusion(pb, { zMin: 1, zMax: 254 });
      // edges turn toward the light: every standing thing gets a rounded rim where it meets what is behind it
      pb.computeNormals(3, 3, W - 6, H - 6, 2, 6);
      // the glass of the cottage's and the shed's windows and doors: lit from inside at dusk (main.js)
      for (const [x0, y0, w, h] of [[COTTAGE.x, COTTAGE.y, 7 * T, 5 * T], [SHED.x, SHED.y, 4 * T, 4 * T]]) {
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
          const c = pb.colorAt(x, y);
          if (GLASS.has(c) && pb.has(x, y)) PANES.push(x, y, c);
        }
      }
    },
  },
];

/** the baked layers: made once, uploaded on enter */
export const BAKED = bakeScene({ layers: STACK.layers, stages, view: [VW, VH], size: [W, H], seed: 1 });

/** is the cat's foot box at (x, y, w, h) blocked? `air`: only TALL things count */
export function blocked(x, y, w, h, air = false) {
  const mask = air ? TALL : TALL | LOW;
  if (x < 0 || x + w > W || y < 0 || y + h > H) return true;
  for (let cy = Math.floor(y / CELL); cy <= Math.floor((y + h - 1) / CELL); cy++)
    for (let cx = Math.floor(x / CELL); cx <= Math.floor((x + w - 1) / CELL); cx++) if (SOLID[cy * GW + cx] & mask) return true;
  return false;
}
