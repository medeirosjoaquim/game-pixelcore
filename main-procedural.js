// @ts-check
// "Cassandra & Mingau — uma tarde no quintal": the opening view of the user's three.js game, rebuilt on pixelcore.
// The user's game is the authority for grid, palette, camera and conventions (three-quarter view, the yard's
// furniture, the two cats' colours); what this page adds is form under one key, materials, computed shadow,
// a pond that mirrors what stands behind it, and haze toward the orchard. A still: no motion.
//
//   node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder --scale 2
import plan from './plan.json' with { type: 'json' };
import { createApp, setFrame, withUrlEnv, bakeScene, blockoutScene, buildPalette, registerPalette, rampFrom, litRamp,
  paintSurface, shapeRect, shapePoly, shapeEllipse, shapeBlob, shapeLobes, shapeEdge, shapeFill, shapeFn, shapeOp, shapeInset, shapeProfile,
  formFlat, formPlane, formRound, formRelief, formRidged, formHeight, patternOf, patternSum,
  createQuadruped, bakeReflection, bakeOcclusion, OCC_CAST, Z } from './engine/pixelcore.js';

const [W, H] = plan.size;
setFrame(W, H);
const X = (f) => Math.round(f * W), Y = (f) => Math.round(f * H);
const B = blockoutScene(plan, { view: [W, H] });            // the plan's stack, key, fill, haze, regions, figure boxes
const ENV = withUrlEnv(B.stack.apply({ ...B.env, palette: 'plan', litClamp: 1.0, bloom: { halo: 0 }, lights: { dither: 0.02 },
  sun: { ...B.env.sun, cookie: { kind: 'cloud', contrast: 0.5, scale: 170, coverage: 0.62, softness: 0.5, speed: 0, far: 0, aspect: 1.5 } } }));

// ---------- materials: the user's painted colours, un-baked into albedo (law 3: light is computed, never painted)
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const LIT = ENV.ambient.near.map((f, i) => f + ENV.sun.color[i] * ENV.sun.intensity * 1.1);   // what a lit play-plane px takes
/** their painted colour → the albedo that lands on it under the key (k: 0 keeps it, 1 un-bakes the whole key) */
const A = (hex, k = 1) => {
  const c = [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)];
  return (gam(c[0] / (1 + (LIT[0] - 1) * k)) << 16) | (gam(c[1] / (1 + (LIT[1] - 1) * k)) << 8) | gam(c[2] / (1 + (LIT[2] - 1) * k));
};
/** @type {Record<string, { ramp: number[], body: number }>} */
const M = {};
const mat = (name, anchors, body, steps = 7, k = 1) => (M[name] = { ramp: rampFrom(anchors.map((h) => A(h, k)), steps), body });

// the kit's ramps (scenery/backyard.png, k-means) and the cats' own indexed palettes (sprites/*.png)
mat('lawn', [0x395d46, 0x4e8051, 0x6a9b52, 0x7fa36b, 0x82ad58, 0x93be68, 0xb5d077], 3);
mat('oak', [0x2c4a3a, 0x395d46, 0x4e8051, 0x6a9b52, 0x82ad58, 0x93be68], 3);
mat('blossom', [0x724f61, 0xac7884, 0xd89298, 0xe8b9a2, 0xf5d9cf], 2);
mat('bark', [0x4a3228, 0x644537, 0x785246, 0x966c4f, 0xb18b5c], 2, 6);
mat('path', [0x966c4f, 0xb18b5c, 0xc4976f, 0xd5ad79, 0xedd09c, 0xf5dfb3], 3);
mat('soil', [0x644537, 0x785246, 0x8a5c48, 0x9a5c4a, 0xad7557, 0xc07662], 3);
mat('brick', [0x785246, 0x8a5c48, 0x9a5c4a, 0xad7557, 0xc07662, 0xc88669], 3);
mat('roof', [0x8a4a3c, 0x9a5c4a, 0xad7557, 0xc07662, 0xc88669, 0xde9f75], 3);
mat('stone', [0x6f675c, 0x8a8e74, 0x9d9282, 0xb49c82, 0xc6b19a, 0xd9cdb8], 3);
mat('wall', [0xb49c82, 0xc6b19a, 0xd5ad79, 0xedd09c, 0xf5dfb3, 0xffecc7], 3);
mat('fence', [0xb49c82, 0xc6b19a, 0xd9cdb8, 0xedd09c, 0xf5dfb3, 0xfff6e2], 3);
mat('teal', [0x2f4f48, 0x395d46, 0x4c766b, 0x668a7a, 0x8fb0a0], 2, 6);
mat('glass', [0x2a3f44, 0x39555a, 0x4c766b, 0x668a7a, 0x8fb0a0], 1, 6);
mat('water', [0x3f7f86, 0x4f959a, 0x70aba8, 0x8fc4bc, 0xb2d8c7, 0xd7eddd], 2);
mat('petal', [0xb18b5c, 0xedd09c, 0xf5dfb3, 0xffecc7], 2, 5);
mat('lavender', [0x6a5a80, 0xa080b1, 0xc8b0d8], 1, 5);
mat('fish', [0xc07662, 0xde9f75, 0xedd09c, 0xfff1d8], 1, 5);
mat('fore', [0x1f3a30, 0x2c4a3a, 0x395d46, 0x4e8051], 2, 5);
mat('cassCoat', [0x583936, 0x795143, 0x96705b, 0xb08a72, 0xcba389], 2, 6, 0.85, 0.45);
mat('cassBelly', [0xcba389, 0xe0baa0, 0xe8d2b8, 0xfff1d8], 2, 5, 0.85, 0.45);
mat('mingCoat', [0xaf947c, 0xc7b09b, 0xdfc9aa, 0xeedbbe, 0xf8e9d1, 0xfffdf0], 3, 7, 0.85, 0.45);
mat('mingBelly', [0xeedbbe, 0xf8e9d1, 0xfff6e2, 0xfffdf0], 3, 6, 0.85, 0.45);

// the sky is unlit: its tones are painted as they must appear
const SKY = [0x9fd2d4, 0xb2dcd8, 0xc4e6dc, 0xd5eee2, 0xe4f4e6], CLOUD = 0xf6fbf3, CLOUD_SHADE = 0xd3e9e0;
const sunMax = ENV.sun.color.map((c) => c * ENV.sun.intensity * 1.75);
const lit = (m, fog) => litRamp(m.ramp.slice(Math.max(0, m.body - 3), m.body + 4), sunMax,
  { from: 0, to: 1, steps: 8, litClamp: ENV.litClamp, fill: fog ? ENV.ambient.far : ENV.ambient.near, ...(fog || {}) });
const plane = (n) => B.stack.planes.find((p) => p.name === n);
const FOG_LAYER = { mid: 'bg1', far: 'bg2' };                    // the depth model's fog rows for the two planes behind the play plane
const fogOf = (name) => ({ fog: ENV.fog.layers[FOG_LAYER[name]].color, fogAmount: plane(name).haze });
registerPalette('plan', buildPalette({ colors: [...SKY, CLOUD, CLOUD_SHADE],
  ramps: [...Object.values(M).map((m) => lit(m)), ...['oak', 'blossom', 'bark'].flatMap((n) => ['mid', 'far'].map((p) => lit(M[n], fogOf(p))))] }));

// ---------- helpers
const KEY_DIR = [-0.9, -0.5];                                 // toward the key in the picture (it comes from the upper left)
const GROUND = formPlane({ origin: [W / 2, H], horizon: Y(0.44), pitch: 60 });
const stage = (name, layer, fn) => ({ name, paint: (ctx) => { const pb = ctx.layers[layer]; if (pb) fn(pb, ctx.defs[layer].z, ctx); } });
const put = (pb, z, shape, form, m, o = {}) => { pb.brush({ z, occ: m.occ ?? 0, emis: m.emis ?? 0, nx: 0, ny: 0 }); return paintSurface(pb, shape, form, m, { z, ztest: false, ...o }); };
const flat = (pb, z, s, color) => { pb.brush({ z, occ: 0, emis: 0, nx: 0, ny: 0 }); shapeFill(pb, s, color); };
const box = (x0, y0, x1, y1) => shapeRect(X(x0), Y(y0), X(x1) - X(x0), Y(y1) - Y(y0));
const pts = (a) => shapePoly(a.flatMap(([x, y]) => [X(x), Y(y)]));
const wob = { kind: 'wobble', amp: 2, cell: 9 }, stepEdge = { kind: 'step', amp: 1, cell: 6 };
/** a tree crown: lobed silhouette, round form, leaf clumps */
const crown = (pb, z, cx, cy, rx, ry, m, seed, detail, occ, top = true, tilt = [0.6, -0.3]) => {
  const x = X(cx), y = Y(cy), w = Math.round(rx * W), h = Math.round(ry * H);
  put(pb, z, shapeLobes(x, y, w, h, { n: 7 + (seed % 6), r: [0.3, 0.62], seed, top }),
    formRound({ of: 'sphere', box: [x - w, y - h, w * 2, h * 2], light: KEY_DIR, tilt }),
    { ...M[m], pattern: patternOf('clumps', { cell: detail < 0.5 ? 18 : 13, gap: 0.13, seed }), detail, occ, seed });
};

// ---------- the stages: back → front, each plane in its own layer
const stages = [
  stage('sky', 'sky', (pb, z) => {
    for (let i = 0; i < SKY.length; i++) {
      const base = Math.round(H * i * 0.085);
      pb.brush({ z, occ: 0, emis: 0, nx: 0, ny: 0 });
      for (let x = 0; x < W; x++) {
        const y = i === 0 ? 0 : base + Math.round((Math.sin(x / 61 + i * 1.9) * 4 + Math.sin(x / 23 + i * 0.7) * 2) / 2) * 2;
        pb.rect(x, y, 1, H - y, SKY[i]);
      }
    }
    for (const [cx, cy, rx, ry, seed] of [[0.20, 0.075, 46, 12, 3], [0.47, 0.05, 62, 13, 5], [0.72, 0.085, 40, 10, 8], [0.94, 0.055, 36, 9, 11]]) {
      flat(pb, z, shapeLobes(X(cx), Y(cy) + 2, rx, ry, { n: 7, r: [0.4, 0.7], seed, top: true }), CLOUD_SHADE);
      flat(pb, z, shapeLobes(X(cx), Y(cy), rx, ry, { n: 7, r: [0.4, 0.7], seed, top: true }), CLOUD);
    }
  }),
  stage('far', 'far', (pb, z) => {
    const d = plane('far').detail;
    for (const [cx, cy, rx, ry, m, seed] of [
      [0.02, 0.154, 0.055, 0.125, 'oak', 11], [0.13, 0.129, 0.115, 0.085, 'oak', 12], [0.245, 0.154, 0.060, 0.105, 'blossom', 13],
      [0.355, 0.114, 0.100, 0.130, 'oak', 14], [0.47, 0.149, 0.075, 0.100, 'oak', 15], [0.585, 0.129, 0.120, 0.090, 'oak', 16],
      [0.70, 0.159, 0.055, 0.100, 'blossom', 17], [0.81, 0.114, 0.095, 0.130, 'oak', 18], [0.92, 0.144, 0.070, 0.110, 'oak', 19],
    ]) crown(pb, z, cx, cy, rx, ry, m, seed, d, 0, seed % 2 === 1, [0.9, -0.7]);
  }),
  stage('mid', 'mid', (pb, z) => {
    const d = plane('mid').detail;
    for (const tx of [0.045, 0.17, 0.305, 0.445, 0.605, 0.74, 0.875]) {             // trunks, down behind the fence
      const x = X(tx), y0 = Y(0.24), h = Y(0.45) - y0;
      put(pb, z, shapeRect(x - 5, y0, 10, h), formRound({ of: 'cylinder', box: [x - 5, y0, 10, h], light: KEY_DIR }), { ...M.bark, detail: d, occ: 0 });
    }
    for (const [cx, cy, rx, ry, m, seed] of [
      [0.03, 0.250, 0.065, 0.100, 'oak', 21], [0.155, 0.210, 0.115, 0.135, 'oak', 22], [0.28, 0.255, 0.060, 0.100, 'blossom', 23],
      [0.42, 0.230, 0.080, 0.110, 'oak', 24], [0.555, 0.255, 0.065, 0.105, 'oak', 25], [0.685, 0.205, 0.120, 0.140, 'oak', 26],
      [0.815, 0.250, 0.065, 0.100, 'blossom', 27], [0.94, 0.235, 0.075, 0.105, 'oak', 28],
    ]) crown(pb, z, cx, cy, rx, ry, m, seed, d, 0, true, [0.9, -0.7]);
  }),
  stage('play', 'surface', (pb, z, ctx) => {
    const G = Z.WALL;                                          // the ground lies behind everything that stands on it
    // --- the lawn, running back to the fence
    put(pb, G, shapeRect(0, Y(0.44), W, H - Y(0.44)), GROUND,
      { ...M.lawn, vary: 0.35, pattern: patternSum(patternOf('clumps', { cell: [36, 28], gap: 0.3, seed: 3 }), patternOf('clumps', { cell: [110, 84], gap: 0.3, seed: 8 })), occ: 0 });
    // --- paths: one union, so the wobble only breaks the outer edge
    const path = shapeOp(shapeOp(shapeOp(box(0.405, 0.51, 0.45, 0.61), box(0.45, 0.575, 0.75, 0.607), 'or'), box(0.715, 0.48, 0.745, 0.607), 'or'),
      pts([[0.405, 0.607], [0.45, 0.607], [0.445, 0.76], [0.36, 1.0], [0.20, 1.0], [0.34, 0.74]]), 'or');
    put(pb, G - 0.004, shapeEdge(path, wob), GROUND, { ...M.path, pattern: patternOf('grain', { seed: 5 }), wear: 0.08, occ: 0 });
    // --- the cottage porch (brick) and the shed's gravel pad
    put(pb, G - 0.005, shapeEdge(box(0.25, 0.465, 0.59, 0.512), stepEdge), GROUND, { ...M.brick, body: 4, pattern: patternOf('courses', { cell: [13, 6], seed: 6 }), occ: 0 });
    put(pb, G - 0.005, shapeEdge(box(0.72, 0.45, 0.89, 0.482), stepEdge), GROUND, { ...M.stone, body: 4, pattern: patternOf('grain', { small: true, seed: 7 }), occ: 0 });
    // --- the flower bed
    const bed = shapeEdge(box(0.04, 0.68, 0.30, 0.80), { kind: 'wobble', amp: 3, cell: 11 });
    put(pb, G - 0.005, bed, GROUND, { ...M.soil, pattern: patternOf('cells', { cell: [12, 8], cracks: 0.3, seed: 8 }), occ: 0 });
    // --- the pond: a bank, then water that mirrors and takes less of the key
    const pond = shapeEdge(pts([[0.66, 0.67], [0.80, 0.65], [0.93, 0.68], [0.96, 0.76], [0.90, 0.86], [0.74, 0.88], [0.64, 0.82], [0.62, 0.74]]), { kind: 'wobble', amp: 2, cell: 10 });
    put(pb, G - 0.006, shapeInset(pond, -2), GROUND, { ...M.soil, body: 1, occ: 0 });
    put(pb, G - 0.008, pond, formHeight(GROUND, { height: (u, v) => Math.sin(v * 0.55 + Math.sin(u * 0.17) * 1.6) * 0.85, gain: 2.4 }), { ...M.water, pattern: patternOf('streaks', { along: 'u', cell: [26, 3], amount: 0.25, seed: 9 }),
      light: { reflect: 0.7, receive: 0.45, gloss: 0.6 }, occ: 0 });
    for (const [cx, cy, rx, ry, seed, amp, lobes] of [[0.685, 0.726, 10, 4, 31, 0.1, 3], [0.737, 0.762, 16, 6, 32, 0.2, 5], [0.80, 0.798, 12, 4.5, 33, 0.14, 4], [0.865, 0.828, 18, 6.5, 34, 0.22, 6]]) {
      put(pb, G - 0.012, shapeBlob(X(cx), Y(cy), rx, ry, { amp, lobes, seed, flat: 0.35 }),
        formRound({ of: 'dome', box: [X(cx) - rx, Y(cy) - ry, rx * 2, ry * 2], light: KEY_DIR }), { ...M.stone, occ: OCC_CAST, seed });
    }
    for (const [cx, cy, rx, seed] of [[0.71, 0.70, 6, 41], [0.78, 0.695, 7, 42], [0.905, 0.725, 6, 43], [0.845, 0.70, 5, 44]]) {   // lily pads
      put(pb, G - 0.010, shapeEllipse(X(cx), Y(cy), rx, Math.round(rx * 0.5)), formRound({ of: 'dome', box: [X(cx) - rx, Y(cy) - Math.round(rx * 0.5), rx * 2, rx], light: KEY_DIR }), { ...M.oak, body: 2, occ: 0, seed });
    }

    // --- the picket fence along the back
    const fy0 = Y(0.375), fy1 = Y(0.45);
    put(pb, 0.517, shapeRect(0, fy0 + 7, W, 3), formFlat(), { ...M.fence, body: 2, occ: OCC_CAST });
    put(pb, 0.517, shapeRect(0, fy1 - 9, W, 3), formFlat(), { ...M.fence, body: 2, occ: OCC_CAST });
    const pickets = shapeFn(0, fy0, W, fy1 - fy0, (x, y) => {
      const i = x >> 3, m = x - i * 8, w = (i * 13) % 7 === 0 ? 6 : 5;
      if (m >= w || (i * 31) % 17 === 0) return 0;                    // a few are missing
      return y >= 1 + Math.abs(m - 2.5) * 1.2 + ((i * 7) % 5) * 0.6 ? 1 : 0;
    });
    put(pb, 0.515, pickets, formFlat(), { ...M.fence, occ: OCC_CAST });

    // --- the potting shed
    const sz = 0.525;
    put(pb, sz, box(0.74, 0.33, 0.87, 0.45), formRidged(formFlat({ origin: [X(0.74), Y(0.33)] }), { along: 'v', period: 7, profile: 'step' }),
      { ...M.wall, body: 2, pattern: patternOf('boards', { along: 'v', cell: 7 }), occ: OCC_CAST });
    for (const [a, yaw] of [[[[0.725, 0.335], [0.75, 0.255], [0.805, 0.255], [0.805, 0.335]], 25], [[[0.805, 0.335], [0.805, 0.255], [0.86, 0.255], [0.885, 0.335]], -25]]) {
      put(pb, sz - 0.004, pts(a), formPlane({ origin: [X(0.805), Y(0.255)], pitch: 48, yaw }),
        { ...M.roof, body: 1, pattern: patternOf('courses', { cell: [11, 6], jitter: 0.25, seed: 12 }), occ: OCC_CAST });
    }
    put(pb, sz - 0.002, box(0.762, 0.362, 0.798, 0.45), formFlat(), { ...M.teal, pattern: patternOf('boards', { along: 'v', cell: 5 }), occ: 0 });
    put(pb, sz - 0.002, box(0.822, 0.365, 0.852, 0.405), formFlat(), { ...M.glass, light: { gloss: 0.7, receive: 0.5 }, occ: 0 });

    // --- the cottage: chimney, clapboard wall on a stone base, a tiled roof that overhangs it
    const cz = 0.52;
    put(pb, cz + 0.004, box(0.50, 0.15, 0.535, 0.235), formFlat(), { ...M.brick, pattern: patternOf('courses', { cell: [8, 4], seed: 13 }), occ: OCC_CAST });
    put(pb, cz, box(0.27, 0.31, 0.57, 0.465), formRidged(formFlat({ origin: [X(0.27), Y(0.31)] }), { along: 'u', period: 7, profile: 'round' }),
      { ...M.wall, occ: OCC_CAST });
    const base = box(0.27, 0.43, 0.57, 0.465);
    put(pb, cz - 0.002, base, formRelief({ shape: base }), { ...M.stone, pattern: patternOf('courses', { cell: [12, 6], jitter: 0.35, seed: 14 }), occ: OCC_CAST });
    for (const [a, yaw] of [[[[0.25, 0.315], [0.30, 0.19], [0.42, 0.19], [0.42, 0.315]], 25], [[[0.42, 0.315], [0.42, 0.19], [0.54, 0.19], [0.59, 0.315]], -25]]) {
      put(pb, cz - 0.008, pts(a), formRidged(formPlane({ origin: [X(0.42), Y(0.19)], pitch: 48, yaw }), { along: 'u', period: 6, profile: 'step' }),
        { ...M.roof, pattern: patternOf('courses', { cell: [11, 6], jitter: 0.25, seed: 15 }), occ: OCC_CAST });
    }
    put(pb, cz - 0.002, box(0.40, 0.36, 0.45, 0.465), formFlat(), { ...M.teal, body: 0, occ: 0 });                      // door frame, panel, knob
    put(pb, cz - 0.003, box(0.405, 0.365, 0.445, 0.465), formFlat(), { ...M.teal, pattern: patternOf('boards', { along: 'v', cell: 5 }), occ: 0 });
    flat(pb, cz - 0.004, shapeRect(X(0.438), Y(0.418), 2, 2), M.petal.ramp[4]);
    for (const x0 of [0.305, 0.485]) {                                                                                    // windows with a flower box
      put(pb, cz - 0.002, box(x0 - 0.006, 0.343, x0 + 0.056, 0.407), formFlat(), { ...M.fence, body: 4, occ: 0 });
      put(pb, cz - 0.003, box(x0, 0.35, x0 + 0.05, 0.40), formFlat(), { ...M.glass, light: { gloss: 0.7, receive: 0.5 }, occ: 0 });
      flat(pb, cz - 0.004, shapeRect(X(x0 + 0.025), Y(0.35), 1, Y(0.40) - Y(0.35)), M.fence.ramp[5]);
      flat(pb, cz - 0.004, shapeRect(X(x0), Y(0.375), X(x0 + 0.05) - X(x0), 1), M.fence.ramp[5]);
      put(pb, cz - 0.004, box(x0 - 0.004, 0.405, x0 + 0.054, 0.422), formFlat(), { ...M.bark, occ: 0 });
      for (const [fx, c] of [[0.004, M.blossom.ramp[3]], [0.02, M.petal.ramp[3]], [0.036, M.blossom.ramp[2]]]) flat(pb, cz - 0.005, shapeRect(X(x0 + fx), Y(0.398), 3, 3), c);
    }

    // --- the two big trees in the yard
    const trunk = (cx, yTop, yBase, wTop, wBase, tz) => {
      const x = X(cx), y0 = Y(yTop), h = Y(yBase) - y0;
      put(pb, tz, shapeProfile(x, y0, h, (t) => wTop + (wBase - wTop) * t * t + (t > 0.86 ? (t - 0.86) * 34 : 0)),
        formRound({ of: 'cylinder', box: [x - wBase, y0, wBase * 2, h], light: KEY_DIR }),
        { ...M.bark, wear: 0.15, occ: OCC_CAST });
    };
    trunk(0.14, 0.31, 0.465, 5, 9, 0.515);
    crown(pb, 0.508, 0.14, 0.22, 0.082, 0.105, 'blossom', 51, 1, OCC_CAST, false);
    trunk(0.975, 0.27, 0.465, 6, 11, 0.514);
    crown(pb, 0.506, 1.01, 0.19, 0.08, 0.12, 'oak', 52, 1, OCC_CAST, false);

    // --- small things on the lawn
    put(pb, 0.49, box(0.321, 0.58, 0.329, 0.645), formFlat(), { ...M.bark, occ: OCC_CAST });                             // birdhouse on a post
    put(pb, 0.488, box(0.30, 0.535, 0.35, 0.585), formFlat(), { ...M.wall, body: 1, pattern: patternOf('boards', { along: 'u', cell: 5 }), occ: OCC_CAST });
    put(pb, 0.486, pts([[0.292, 0.54], [0.325, 0.512], [0.358, 0.54]]), formPlane({ origin: [X(0.325), Y(0.512)], pitch: 40 }), { ...M.roof, body: 1, occ: OCC_CAST });
    flat(pb, 0.485, shapeRect(X(0.321), Y(0.553), 4, 4), M.bark.ramp[0]);
    const stump = pts([[0.905, 0.815], [0.96, 0.815], [0.953, 0.747], [0.912, 0.747]]);
    put(pb, 0.47, stump, formRound({ of: 'cylinder', box: [X(0.905), Y(0.747), X(0.96) - X(0.905), Y(0.815) - Y(0.747)], light: KEY_DIR }),
      { ...M.bark, wear: 0.15, occ: OCC_CAST });
    put(pb, 0.468, shapeEllipse(X(0.9325), Y(0.748), 13, 4), formFlat(), { ...M.wall, body: 4, occ: 0 });
    for (const [x, y, h, r, seed] of [[0.105, 0.655, 22, 5, 61], [0.175, 0.64, 30, 7, 62], [0.245, 0.665, 17, 4.5, 63]]) {       // sunflowers
      flat(pb, 0.47, shapeRect(X(x) - 1, Y(y) + 4, 2, h), M.oak.ramp[3]);
      put(pb, 0.468, shapeBlob(X(x), Y(y), r, r, { amp: 0.16, lobes: 7, seed }), formRound({ of: 'sphere', box: [X(x) - r, Y(y) - r, r * 2, r * 2], light: KEY_DIR }),
        { ...M.petal, body: 3, occ: OCC_CAST, seed });
      flat(pb, 0.466, shapeRect(X(x) - 2, Y(y) - 2, 4, 4), M.soil.ramp[1]);
    }
    for (const [x, y, w, h] of [[0.06, 0.70, 2, 7], [0.088, 0.722, 3, 4], [0.275, 0.715, 2, 5]]) flat(pb, 0.468, shapeRect(X(x), Y(y), w, h), M.lavender.ramp[4]);   // lavender
    for (const [x, y] of [[0.60, 0.55], [0.80, 0.57], [0.17, 0.88]]) {                                                   // fish
      put(pb, 0.47, shapeEllipse(X(x), Y(y), 7, 4), formRound({ of: 'dome', box: [X(x) - 7, Y(y) - 4, 14, 8], light: KEY_DIR }),
        { ...M.fish, body: 2, light: { gloss: 0.5 }, occ: OCC_CAST });
      flat(pb, 0.469, shapePoly([X(x) + 6, Y(y), X(x) + 11, Y(y) - 4, X(x) + 11, Y(y) + 4]), M.fish.ramp[1]);
      flat(pb, 0.468, shapeRect(X(x) - 4, Y(y) - 1, 1, 1), M.glass.ramp[0]);
    }

    // --- the pond mirrors what stands behind it (sky, orchard, the yard), then everything that touches gets its contact shade
    const top = Y(0.652);
    // what the water shows: the orchard rows (their crowns reach the source rows only at a stretch of 2.6) and, at the
    // near edge, the sky that stands above them; each mixed toward the water's own colour so it reads as a reflection
    const mix = (a, b, k) => { const f = (sh) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k); return (f(16) << 16) | (f(8) << 8) | f(0); };
    for (const [l, from, to] of [['surface', 180, 400], ['mid', 0, 95], ['far', 0, 400], ['sky', 0, 45]]) {
      bakeReflection(pb, ctx.layers[l], { axis: 'y', line: top, x: X(0.60), y: top, w: X(0.38), h: Y(0.25), stretch: 2.6, onMat: true, gap: 0.2, jitter: 1, row: 3,
        strength: 1, seed: 5, tone: (c, under) => mix(c, under, 0.4),
        keep: (x, y) => { const row = top - 1 - Math.floor((y - top) * 2.6); return row >= from && row < to; } });
    }
    bakeOcclusion(pb, { zMin: 1, zMax: 254 });
  }),
  stage('fore', 'fore', (pb) => {
    const F = { ...M.fore, pattern: patternOf('clumps', { cell: 11, gap: 0.08 }), occ: 0 };
    for (const [cx, cy, rx, ry, seed] of [[0.06, 0.895, 0.135, 0.105, 41], [0.24, 0.95, 0.095, 0.075, 42], [0.0, 0.79, 0.06, 0.075, 43],
      [0.94, 0.885, 0.135, 0.11, 44], [0.76, 0.95, 0.095, 0.075, 45], [1.0, 0.78, 0.06, 0.075, 46]]) {
      const x = X(cx), y = Y(cy), w = Math.round(rx * W), h = Math.round(ry * H);
      put(pb, 0.24, shapeLobes(x, y, w, h, { n: 9, r: [0.35, 0.6], seed }),
        formRound({ of: 'sphere', box: [x - w, y - h, w * 2, h * 2], light: KEY_DIR, tilt: [0.6, -0.3] }), { ...F, seed });
    }
  }),
];

// ---------- the cats: figure-kit quadrupeds in the user's colours (their sprite sheets are the reference, not the texture)
const cat = (coat, belly, outline, L, name) => createQuadruped({ L, coat: M[coat].ramp, belly: M[belly].ramp, outline, legs: 0.26, girth: 0.7,
  headSize: 0.31, neck: 0.02, snout: 0.25, ears: 'up', earLen: 1.0, tailLen: 0.55, tailW: 0.11, z: Z.HERO, name, shadow: 'full' });
const CASS = cat('cassCoat', 'cassBelly', 0x302529, 40, 'cassandra');
const MING = cat('mingCoat', 'mingBelly', 0x32282b, 38, 'mingau');

/** @param {any} app */
const scene = (app) => ({
  camera: { x: B.first[0], y: B.first[1] },
  enter() {
    const baked = bakeScene({ layers: B.stack.layers, stages, view: [W, H], size: B.size, seed: B.seed });
    app.renderer.setEnvironment(ENV);
    app.renderer.preloadPalette('plan');
    app.setLayers(baked);
  },
  /** @param {any} r */
  render(r) {
    CASS.pose.mode = 'sit'; CASS.pose.yaw = Math.PI / 2; CASS.pose.tail = 0.35; CASS.pose.head = 0.15;
    CASS.build(); CASS.draw(r, X(0.39), Y(0.835));
    MING.pose.mode = 'stand'; MING.pose.turn = -1; MING.pose.yaw = Math.PI / 4; MING.pose.tail = 0.5; MING.pose.head = 0.1;
    MING.build(); MING.draw(r, X(0.635), Y(0.855));
  },
  inspect: () => ({ warnings: B.warnings, lamps: 0, motion: 0, regions: B.regions.length }),
  boxes: () => B.figures.map((f) => ({ name: f.id, x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] })),
});

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H,
  seed: B.seed, rendererOptions: { depth: B.stack.depth }, scenes: { main: scene }, initial: 'main' });
const px = /** @type {any} */ (globalThis).__px;
if (px) px.lights = () => [];
app.start();
