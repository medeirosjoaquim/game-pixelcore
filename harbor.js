// @ts-check
// Level 3, THE HARBOUR AT SUNSET: a side-view run (pixelcore scene) along the piers to the red fishing boat. The map
// and the rules are harbor-map.js and side.js; the shared side-view front-end is side-scene.js; this file draws and
// lights it.
//
// Art: art/harbor/*.png — made with fal.ai (nano-banana edit) from a side-view harbour concept (art/harbor/fal/
// concept-b.png); keyed, sized and quantized by tools/harbor_art.py. The piles under the piers are drawn here.
// Planes: the sunset sea and sky, a row of lamp posts / boats / houses, the play plane (the water under it too).
// Light: golden hour — a low warm sun from the sea with a strong rim, the lanterns coming on, sparkles on the water,
// gulls drifting.
import { withUrlEnv, mergeEnv, keyLight, bakeScene, layerStack, makeStyle, hexToLinear, OCC_CAST, Z } from './engine/pixelcore.js';
import { HARBOR } from './harbor-map.js';
import { VW, VH, loadArt, dim, paint, tileX, sideScene } from './side-scene.js';

const { W, H, G, SEA } = HARBOR;
const ART = await loadArt('harbor', ['far', 'mid', 'deck', 'sea', 'quay', 'fishcrate', 'crates', 'barrel', 'rope', 'pot', 'buoy',
  'bollard', 'net', 'shed', 'stall', 'boat']);
dim(ART.mid, 0.8, [1, 0.92, 0.9]);
/** the water near: calmer and a touch bluer than the tile (it fills the bottom of the screen); far: dimmer still */
const SEA_NEAR = new ImageData(ART.sea.data.slice(), ART.sea.width, ART.sea.height); dim(SEA_NEAR, 0.62, [0.95, 0.95, 1.25]);
const SEA_FAR = new ImageData(ART.sea.data.slice(), ART.sea.width, ART.sea.height); dim(SEA_FAR, 0.8, [1, 0.95, 1.05]);

export const HARBOR_STACK = layerStack({ planes: [{ name: 'town', z: 0.74 }, { name: 'sea', z: 0.9 }], near: 0, sky: { parallax: 0.05 },
  haze: { color: 0xf0a27c, near: [0.06, 0.035, 0.03], to: 0.3 } });
for (const L of HARBOR_STACK.layers) L.finish = false;
const SKY = 0xf6a77f;

const DECK_TOP = 2, CAP = 9;                                         // walk lines: the deck's top plank; the quay's plank edge
const PILE = [0x5a3420, 0x74462a, 0x8a5634, 0x4a2a1a];
/** the piles under a pier: posts every 44 px down into the water with a diagonal brace between each pair */
function piles(pb, x0, x1, z) {
  pb.brush({ z, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (let x = x0 + 8; x < x1 - 6; x += 44) {
    for (let y = G + 14; y < H; y++) { pb.put(x, y, PILE[3]); for (let k = 1; k < 7; k++) pb.put(x + k, y, PILE[k < 2 ? 2 : k < 5 ? 1 : 0]); pb.put(x + 7, y, PILE[3]); }
    if (x + 44 < x1 - 6) for (let t = 0; t < 40; t++) { const yy = G + 18 + Math.round(t * 0.9); for (let k = 0; k < 3; k++) pb.put(x + 7 + t, yy + k, k === 0 ? PILE[1] : PILE[0]); }
  }
}
const stages = [
  { name: 'sky', paint(ctx) { const pb = ctx.layers.sky; if (!pb) return; pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, pb.h, SKY); } },
  { name: 'sea', paint(ctx) {
    const pb = ctx.layers.sea; if (!pb) return;
    // the sunset: its horizon near the middle of the view, the sea below it all the way down
    const y = Math.round(ctx.toLayerY('sea', G + 120)) - ART.far.height;
    pb.brush({ z: 0.9, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, Math.max(0, y + 2), SKY);
    tileX(pb, ART.far, 0, pb.w, y, { z: 0.9, emis: (r, g, b) => (r > 245 && g > 215 ? 255 : r > 240 && g > 180 && b > 120 ? 140 : 0) });   // the sun and its path glow
    for (let yy = y + ART.far.height - 4; yy < pb.h; yy += SEA_FAR.height) tileX(pb, SEA_FAR, 0, pb.w, yy, { z: 0.9 });   // the sea carries on under it
  } },
  { name: 'town', paint(ctx) {
    const pb = ctx.layers.town; if (!pb) return;
    const foot = Math.round(ctx.toLayerY('town', G + 30));
    tileX(pb, ART.mid, -40, pb.w, foot - ART.mid.height, { z: 0.74, emis: (r, g, b) => (r > 230 && g > 170 ? 200 : 0) });   // its lanterns
  } },
  { name: 'play', paint(ctx) {
    const pb = ctx.layers.surface;
    const solidZ = Z.SURFACE, propZ = Z.SURFACE + 0.01, back = Z.WALL - 0.01;
    // the water under everything on the play plane: the sea tile, darkening with depth
    for (let y = SEA; y < H; y += SEA_NEAR.height) tileX(pb, SEA_NEAR, 0, W, y, { z: Z.WALL + 0.01, occ: 0 });
    for (const s of HARBOR.shapes) {
      if (s.kind === 'pier') {
        piles(pb, s.x, s.x + s.w, Z.WALL);
        tileX(pb, ART.deck, s.x, s.x + s.w, s.y - DECK_TOP, { z: solidZ, occ: 255, clip: [s.x, s.y - DECK_TOP, s.x + s.w, s.y - DECK_TOP + 20] });
      } else if (s.kind === 'quay') {
        const body = new ImageData(ART.quay.data.slice(ART.quay.width * 4 * CAP, ART.quay.width * 4 * (ART.quay.height - 5)), ART.quay.width, ART.quay.height - CAP - 5);   // its bottom edge left off: no line where the stones repeat
        for (let y = s.y + CAP; y < H; y += body.height) tileX(pb, body, s.x, s.x + s.w, y, { z: solidZ, occ: 255, clip: [s.x, s.y, s.x + s.w, H] });
        tileX(pb, ART.quay, s.x, s.x + s.w, s.y, { z: solidZ, occ: 255, clip: [s.x, s.y, s.x + s.w, s.y + CAP] });
      } else if (s.kind === 'boat') {
        const B = ART.boat;                                          // its deck (row ~74 of the picture) at the solid's top
        paint(pb, B, s.x - 14, s.y - 74, { z: back, occ: 0, emis: (r, g, b) => (r > 240 && g > 190 ? 220 : 0) });
      } else if (s.kind === 'awning') {
        // a market stall, its striped awning the one-way platform (the stall under it sinks a little into the deck)
        paint(pb, ART.stall, s.x - 6, s.y - 2, { z: back, occ: 0, emis: (r, g, b) => (r > 240 && g > 200 && b < 170 ? 200 : 0) });
      } else {
        const im = ART[s.kind]; paint(pb, im, s.x + ((s.w - im.width) >> 1), s.y + s.h - im.height + 2, { z: propZ, occ: OCC_CAST });
      }
    }
    for (const [n, x] of HARBOR.scenery) {
      const im = ART[n]; paint(pb, im, x, G - im.height + 3, { z: back, occ: 0, emis: (r, g, b) => (r > 240 && g > 200 && b < 170 ? 200 : 0) });   // lanterns glow
    }
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 6);
  } },
];
let BAKED = /** @type {any} */ (null);
const bake = () => (BAKED ??= bakeScene({ layers: HARBOR_STACK.layers, stages, view: [VW, VH], size: [W, H], seed: 7 }));

// ---------- light: golden hour
const KEY = keyLight({ azimuth: 20, elevation: 16, color: [1.0, 0.72, 0.45], intensity: 1.2, caster: 30, throw: 0.8, actor: 14, length: 16 });
const ENV = withUrlEnv(HARBOR_STACK.apply(mergeEnv({
  sky: { top: [0.35, 0.2, 0.3], bottom: [0.95, 0.55, 0.35] },
  ambient: { near: [0.2, 0.15, 0.17], far: [0.38, 0.27, 0.27] },
  rim: { plane: true, width: 2, color: [1.0, 0.75, 0.45], gain: 1.4 },
  gi: { sky: [0.1, 0.06, 0.06], skyBelow: 0.1, emissiveGain: 1.6 },
  bloom: { threshold: 0.8, intensity: 1.0, radius: 12, halo: 0 },
  grade: { dither: 0.04, ditherFar: 0.03, contrast: 1.05, saturation: 1.1 },
  litClamp: 1.1,
}, KEY)));

/** where the lanterns hang (the stalls', the shed's, the boat's): their lights */
const LANTERNS = [];
for (const [n, x] of HARBOR.scenery) if (n === 'shed') LANTERNS.push([x + 18, G - ART.shed.height + 56]);   // its lantern (the shed is 140 wide)
for (const s of HARBOR.shapes) if (s.kind === 'awning') LANTERNS.push([s.x, s.y + 26]);
const boat = HARBOR.shapes.find((s) => s.kind === 'boat');
if (boat) LANTERNS.push([boat.x - 14 + 104, boat.y - 74 + 40]);
const LANTERN = hexToLinear(0xffb35c);
const S_SEA = makeStyle({ z: Z.WALL, occ: 0, emis: 140 }), S_GULL = makeStyle({ z: 0.6, occ: 0, emis: 0 });

/** per frame: sparkles on the water, gulls gliding, the lanterns' light */
function harborLife(b, level, cam, r) {
  const t = level.t;
  b.style(S_SEA);
  for (let i = 0; i < 70; i++) {
    const x = cam.x + ((i * 97 + Math.floor(t * 0.8 + i * 0.37) * 53) % (VW + 20)) - 10, y = SEA + 4 + ((i * 37) % (H - SEA - 8));
    if (Math.sin(t * 3 + i * 1.7) > 0.55) b.rect(Math.round(x), y, 3, 1, i % 3 ? 0xffd9a0 : 0xfff2d0);
  }
  b.style(S_GULL);
  for (let i = 0; i < 5; i++) {
    const x = Math.round(cam.x + ((i * 173 + t * (14 + i * 3)) % (VW + 60)) - 30), y = Math.round(cam.y + 40 + i * 22 + 6 * Math.sin(t * 0.8 + i));
    const up = Math.sin(t * 6 + i * 2) > 0;
    b.rect(x - 4, y + (up ? -1 : 1), 3, 1, 0x3a2a30); b.rect(x - 1, y, 3, 1, 0x3a2a30); b.rect(x + 2, y + (up ? -1 : 1), 3, 1, 0x3a2a30);
  }
  if (!r?.addLight) return;
  for (const [x, y] of LANTERNS) if (x > cam.x - 120 && x < cam.x + VW + 120)
    r.addLight({ x, y, color: LANTERN, intensity: 0.9 + 0.08 * Math.sin(t * 4 + x), radius: 80, kind: 'point', soft: true, gi: 0.4 });
}

/**
 * The harbour scene. data: { hero: 'cassandra' | 'mingau', sfx, onExit(got) }.
 * @param {any} app @param {any} data
 */
export const harborScene = (app, data) => sideScene(app, data, { id: 'harbor', map: HARBOR, bake, env: ENV, exitText: '↑ / E  barco cheio de peixe! voltar para casa',
  goal: [boat.x - 14 + (ART.boat.width >> 1), boat.y - 74], extra: harborLife });
