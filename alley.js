// @ts-check
// Level 2, THE NIGHT ALLEY: a side-view run (pixelcore scene) to the glowing fish vending machine. The map and the
// rules are alley-map.js and side.js; the shared side-view front-end is side-scene.js; this file draws and lights it.
//
// Art: art/alley/*.png — made with fal.ai (nano-banana edit) from a concept drawn after the user's reference (a cat
// before a fish vending machine in a neon alley, art/alley/fal/mood-ref.png); keyed, sized and quantized by
// tools/alley_art.py. Planes: the distant city, the alley's back walls, the play plane, dark weeds in front.
// Light: night. No sun — a faint cool moon; the light is the NEON: every sign's bright px are emissive and each sign
// throws a point light of its colour (a few flicker); the vending machine's aquarium is the brightest thing here.
import { withUrlEnv, mergeEnv, keyLight, bakeScene, layerStack, hexToLinear, OCC_CAST, Z } from './engine/pixelcore.js';
import { ALLEY } from './alley-map.js';
import { VW, VH, loadArt, dim, paint, tileX, flipY, sideScene } from './side-scene.js';

const { W, H, G } = ALLEY;
const ART = await loadArt('alley', ['far', 'mid', 'street', 'stone', 'wall', 'crate', 'crates', 'dumpster', 'ac', 'plant',
  'can', 'bricks', 'boxes', 'sign_fish', 'sign_kanji', 'sign_round', 'tube', 'bulbs', 'vending']);
const FORE = (await loadArt('forest', ['fore'])).fore;
dim(ART.far, 0.6, [0.8, 1, 1.1]);
/** the back walls twice: right behind the street on the play plane (the neon hangs on them), and a darker copy further back */
const MID_FAR = new ImageData(ART.mid.data.slice(), ART.mid.width, ART.mid.height); dim(MID_FAR, 0.4, [0.85, 1, 1.05]); dim(ART.mid, 0.85);
dim(FORE, 0.3, [0.5, 1.1, 1.15]);                                   // the wood's grass strip as dark teal weeds in front
dim(ART.stone, 1.5);                                                 // the fill under the street: a step out of black
const STONE_FLIP = flipY(ART.stone);

/** a px's own glow: bright, saturated colour (neon tubes, bulbs, the aquarium), not the dark frames round it */
const glow = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 150 && mx - mn > 60 ? Math.min(255, mx) : mx > 200 ? 160 : 0; };

// ---------- the layers: sky, the city, the back walls, the play plane, weeds in front
export const ALLEY_STACK = layerStack({ planes: [{ name: 'walls', z: 0.7 }, { name: 'city', z: 0.88 }], near: 1, sky: { parallax: 0.05 },
  haze: { color: 0x10262a, near: [0.01, 0.025, 0.03], to: 0.45 } });
for (const L of ALLEY_STACK.layers) L.finish = false;
const NIGHT = 0x081417;

const STREET_TOP = 4, CAP = 12;                                      // walk lines: the pavement's top row; the wall's cap
const stages = [
  { name: 'sky', paint(ctx) { const pb = ctx.layers.sky; if (!pb) return; pb.brush({ z: 1, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, pb.h, NIGHT); } },
  { name: 'city', paint(ctx) {
    const pb = ctx.layers.city; if (!pb) return;
    const y = Math.round(ctx.toLayerY('city', G + 70)) - ART.far.height;
    pb.brush({ z: 0.88, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, 0, pb.w, Math.max(0, y + 2), NIGHT);
    tileX(pb, ART.far, 0, pb.w, y, { z: 0.88, emis: (r, g, b) => (r + g + b > 330 ? 200 : 0) });   // its lit windows glow
    pb.brush({ z: 0.88, occ: 0, emis: 0, nx: 0, ny: 0 }); pb.rect(0, y + ART.far.height, pb.w, pb.h, 0x07120f);
  } },
  { name: 'walls', paint(ctx) {
    const pb = ctx.layers.walls; if (!pb) return;
    const foot = Math.round(ctx.toLayerY('walls', G + 50));
    tileX(pb, MID_FAR, -300, pb.w, foot - MID_FAR.height + 40, { z: 0.7 });
    pb.brush({ z: 0.7, occ: 0, emis: 0, nx: 0, ny: 0 });                // the gutter under them: a drain looks into the dark
    for (let y = foot - 4; y < pb.h; y++) for (let x = 0; x < pb.w; x++) if (!pb.has(x, y)) pb.put(x, y, (x * 7 + y * 3) % 9 ? 0x081110 : 0x0c1917);
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 1);
  } },
  { name: 'play', paint(ctx) {
    const pb = ctx.layers.surface;
    const solidZ = Z.SURFACE, propZ = Z.SURFACE + 0.01, back = Z.WALL - 0.01;
    const slab = { z: solidZ, occ: 255 };
    // the alley's back walls right behind the street (occ 0: lit by the neon, blocking nothing; their own AC units and
    // pipes are in the picture), the neon hung on them
    tileX(pb, ART.mid, 0, W, G - 300, { z: Z.WALL, occ: 0 });             // its own strip of street (rows 300+) sinks behind ours
    for (const [n, x, y] of ALLEY.neon) paint(pb, ART[n], x, y, { z: back, occ: 0, emis: glow });
    for (const s of ALLEY.shapes) {
      if (s.kind === 'street') {
        for (let y = s.y - STREET_TOP + ART.street.height - 6, k = 0; y < H; y += ART.stone.height, k++) tileX(pb, k % 2 ? STONE_FLIP : ART.stone, s.x, s.x + s.w, y, { ...slab, clip: [s.x, s.y, s.x + s.w, H] });
        tileX(pb, ART.street, s.x, s.x + s.w, s.y - STREET_TOP, { ...slab, clip: [s.x, s.y - STREET_TOP, s.x + s.w, H] });
      } else if (s.kind === 'building') {
        // brick all the way down (rows of the picture under its cap, alternate rows flipped), the concrete cap on top
        const body = new ImageData(ART.wall.data.slice(ART.wall.width * 4 * CAP), ART.wall.width, ART.wall.height - CAP);
        const bodyF = flipY(body);
        for (let y = s.y + CAP, k = 0; y < H; y += body.height, k++) tileX(pb, k % 2 ? bodyF : body, s.x, s.x + s.w, y, { ...slab, clip: [s.x, s.y, s.x + s.w, H] });
        tileX(pb, ART.wall, s.x, s.x + s.w, s.y, { ...slab, clip: [s.x, s.y, s.x + s.w, s.y + CAP] });
      } else if (s.kind === 'ac') {
        paint(pb, ART.ac, s.x, s.y - 2, { z: propZ, occ: OCC_CAST });     // a one-way ledge: the unit's top is the platform
      } else {
        const im = ART[s.kind]; paint(pb, im, s.x + ((s.w - im.width) >> 1), s.y + s.h - im.height + (s.kind === 'dumpster' ? 6 : 2), { z: propZ, occ: OCC_CAST });
      }
    }
    // the clutter along the street (behind the cats): plants, cans, a heap of bricks
    for (const [n, x] of [['plant', 60], ['can', 200], ['bricks', 520], ['plant', 760], ['can', 1150], ['plant', 1700], ['bricks', 1940], ['plant', 2200], ['can', 2420], ['plant', 2830], ['bricks', 2990], ['can', 3570], ['plant', 3740], ['bricks', 3880], ['can', 4100]]) {
      const im = ART[n]; paint(pb, im, x, G - im.height + 3, { z: back, occ: 0 });
    }
    // the goal: the vending machine, its aquarium and sign glowing
    const [vx, vy] = ALLEY.vending;
    paint(pb, ART.vending, vx, vy - ART.vending.height + 2, { z: back, occ: 0, emis: (r, g, b) => (g > 150 && b > 120 ? 220 : r > 200 && g > 120 ? 200 : 0) });
    pb.computeNormals(0, 0, pb.w, pb.h, 2, 6);
  } },
  { name: 'fore', paint(ctx) {
    const pb = ctx.layers.fore; if (!pb) return;
    const y = Math.round(ctx.toLayerY('fore', H + 10)) - FORE.height;
    tileX(pb, FORE, 0, pb.w, y, { z: 0.14 });
  } },
];
let BAKED = /** @type {any} */ (null);
const bake = () => (BAKED ??= bakeScene({ layers: ALLEY_STACK.layers, stages, view: [VW, VH], size: [W, H], seed: 5 }));

// ---------- light: night, the neon doing the lighting
const ENV = withUrlEnv(ALLEY_STACK.apply(mergeEnv({
  sky: { top: [0.004, 0.01, 0.014], bottom: [0.02, 0.045, 0.05] },
  ambient: { near: [0.075, 0.11, 0.12], far: [0.06, 0.1, 0.11] },
  gi: { sky: [0.005, 0.012, 0.014], emissiveGain: 2.2 },
  lights: { wobble: 0.2, soak: 40, shadow: 2 },
  bloom: { threshold: 0.55, intensity: 1.5, radius: 12, glow: { gain: 1.8, radius: 8, window: 10 } },
  grade: { dither: 0.04, ditherFar: 0.03, contrast: 1.1, saturation: 1.12 },
  emissiveGain: 0.9, litClamp: 1.0,
}, keyLight({ azimuth: 60, elevation: 70, color: [0.55, 0.75, 0.95], intensity: 0.18, caster: 30, throw: 0.5, actor: 12, length: 10 }))));

/** each sign's light: the mean colour of its glowing px */
const signColor = (im) => { let r = 0, g = 0, b = 0, n = 0; const d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && glow(d[i], d[i + 1], d[i + 2]) > 150) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return n ? [r / n / 255, g / n / 255, b / n / 255] : [0.4, 0.9, 0.9]; };
const LIGHTS = ALLEY.neon.map(([n, x, y], i) => ({ x: x + ART[n].width / 2, y: y + ART[n].height / 2, color: signColor(ART[n]).map((c) => c * c), flicker: i % 4 === 1 }));
const [VX, VY] = ALLEY.vending, VEND_COL = hexToLinear(0x5ff5d0);

/** per frame: the neon lights (a few flicker like failing tubes) and the machine's glow */
function neonLights(b, level, cam, r) {
  if (!r?.addLight) return;
  const t = level.t;
  for (const L of LIGHTS) {
    if (L.x < cam.x - 160 || L.x > cam.x + VW + 160) continue;
    const f = L.flicker ? (Math.sin(t * 23 + L.x) > 0.93 || Math.sin(t * 3.1 + L.y) > 0.97 ? 0.15 : 1) : 1;
    r.addLight({ x: L.x, y: L.y, color: L.color, intensity: 1.1 * f, radius: 110, kind: 'point', soft: true, gi: 0.5 });
  }
  if (VX > cam.x - 200 && VX < cam.x + VW + 200) {
    r.addLight({ x: VX + 37, y: VY - 100, color: VEND_COL, intensity: 1.8 + 0.1 * Math.sin(t * 2), radius: 170, kind: 'point', soft: true, gi: 0.6, important: true, name: 'vending' });
    r.addLight({ x: VX + 37, y: VY - 6, color: VEND_COL, intensity: 0.8, radius: 120, kind: 'point', soft: true, aspect: 0.4, gi: 0.3 });
  }
}

/**
 * The alley scene. data: { hero: 'cassandra' | 'mingau', sfx, onExit(got) }.
 * @param {any} app @param {any} data
 */
export const alleyScene = (app, data) => sideScene(app, data, { id: 'alley', map: ALLEY, bake, env: ENV, exitText: '↑ / E  peixe! voltar para casa',
  goal: [VX + (ART.vending.width >> 1), VY - ART.vending.height + 2], extra: neonLights });
