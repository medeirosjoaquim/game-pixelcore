// @ts-check
// "Cassandra & Mingau — uma tarde no quintal", playable, on pixelcore, drawn with the user's OWN art.
//
// The yard (yard.js) is baked once from the user's tile kit. The cats, fish, butterflies, petals and water glints are
// drawn every frame by the renderer's batch straight into the lit G-buffer: each sprite row is a run of rects, at the
// depth of the thing's own foot, so the cats sort behind the trees and the cottage, cast their shadow under the key
// and take the cloud shadow like the yard does.
//
// PHYSICS. A cat is a foot box (18 × 6 px) on the lawn plus a height above it. It accelerates toward the stick and
// slides to a stop (friction), moves ONE PX AT A TIME on each axis against an 8 px collision grid (no tunnelling at
// any speed), slides along walls and is nudged round corners (up to 4 px). Jumps are the user's game's own
// Mario-style arc: an instant impulse, weak gravity while rising with the button held (at most 0.4 s), strong once
// released or falling, a terminal speed, a bonus for jumping on the run, momentum kept in the air. In the air a cat
// clears LOW things (pots, bushes, the stump), never TALL ones (walls, trunks, fence, water); it is set down on the
// nearest free spot if it lands on a low thing.
//
//   ?demo=1   an autopilot plays (the nearest fish, jumping when blocked): for recording and checks
//   node $S/scripts/shot.mjs index.html?demo=1 --out shots/play.png --step 600 --view final,light --scale 2
import {
  createApp, STEP, withUrlEnv, mergeEnv, keyLight, OCC_CAST, makeStyle, zToByte, BASE_ACTIONS, buildPalette, registerPalette,
} from './engine/pixelcore.js';
import PALETTE from './palette.json' with { type: 'json' };
import { createWorld, Sfx, GOAL } from './sim.js';
import { forestScene } from './forest.js';
import { alleyScene } from './alley.js';
import { harborScene } from './harbor.js';
import { rooftopsScene } from './rooftops.js';
import { createMusic } from './music.js';
import { FOREST } from './forest-map.js';
import { ALLEY } from './alley-map.js';
import { HARBOR } from './harbor-map.js';
import { ROOFTOPS } from './rooftops-map.js';
import { GATE, GATES, MAPS, GROUND_ONLY, W, H, VW, VH, BAKED, STACK, standZ, GROUND_Z, blocked, CASS_IMG, MING_IMG, ATLAS, DOOR_X, BLOSSOM, CRESTS, SOLID, GW, CELL, TALL, LOW, PANES, HOUSES, WINDOW_LAMPS, paintSky } from './yard.js';

// ---------- sprites as runs of rects
/** @param {ImageData} img @param {number} sx @param {number} sy @param {number} w @param {number} h */
function runsOf(img, sx, sy, w, h) {
  const out = [], d = img.data, iw = img.width;
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      const i = ((sy + y) * iw + sx + x) * 4;
      if (d[i + 3] < 128) { x++; continue; }
      const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let n = 1;
      while (x + n < w) { const j = i + n * 4; if (d[j + 3] < 128 || ((d[j] << 16) | (d[j + 1] << 8) | d[j + 2]) !== c) break; n++; }
      out.push(x, y, n, c); x += n;
    }
  }
  return Int32Array.from(out);
}
/** ASCII art + palette → runs @param {string[]} rows @param {Record<string, number>} pal */
function runsOfText(rows, pal) {
  const out = [];
  rows.forEach((row, y) => { for (let x = 0; x < row.length;) { const c = pal[row[x]]; if (c === undefined) { x++; continue; } let n = 1; while (row[x + n] === row[x]) n++; out.push(x, y, n, c); x += n; } });
  return Int32Array.from(out);
}
const [FW, FH] = ATLAS.frameSize, [PX, PY] = ATLAS.pivot;
/** @param {ImageData} img */
const sheetOf = (img) => Object.fromEntries(Object.entries(ATLAS.animations).map(([k, a]) =>
  [k, { ...a, frames: Array.from({ length: a.frames }, (_, f) => runsOf(img, f * FW, a.row * FH, FW, FH)) }]));
const SHEETS = { cassandra: sheetOf(CASS_IMG), mingau: sheetOf(MING_IMG) };

// the user's game's procedural fish and butterflies (game/src/main.js), same pixels and palette
const FISH_PAL = { o: 0xff9d5c, d: 0xe97b3f, w: 0xffffff, k: 0x2d2a3e, l: 0xffc39b };
const FISH = [
  ['.....ddddd......', '...ddooooodd....', '..doolloooooood.', '.dollwwoooooood.', '.dollwwooooooddd', '.dolloooooooodd.', '..doolloooood...', '...ddoooooood...', '.....ddddd......'],
  ['.....ddddd......', '...ddooooodd....', '..doolloooooood.', '.dollwwoooooood.', '.dollwwoooooodd.', '.dolloooooooddd.', '..doollooooodd..', '...ddoooooood...', '.....ddddd......'],
].map((r) => runsOfText(r, FISH_PAL));
const BFLY_PAL = { y: 0xffd166, o: 0xff9e5e, k: 0x3a2e2e };
const BFLY = [
  ['yy....yy', 'yyy..yyy', 'yyyyyyyy', 'yyokkoyy', '.yokkoy.', '.y.kk.y.', '...kk...'],
  ['........', '...yy...', '..yyyy..', '..okko..', '..okko..', '...kk...', '...kk...'],
].map((r) => runsOfText(r, BFLY_PAL));

// ---------- the game (sim.js), on this yard's collision grid
const WORLD = createWorld({ W, H, VW, VH, CELL, GW, SOLID, TALL, LOW, DOOR_X, BLOSSOM, CRESTS, GATE, GATES, anims: Object.keys(ATLAS.animations) });
/** what lives on between scenes: the cat you play, the yard's game, the fish brought home from the levels */
const PERSIST = { picked: /** @type {string | null} */ (null), sim: /** @type {any} */ (null), forestFish: 0, alleyFish: 0, harborFish: 0, rooftopsFish: 0 };
/** fish in each level (the door labels: best haul / this) */
const LEVEL_FISH = { forest: FOREST.fish.length, alley: ALLEY.fish.length, harbor: HARBOR.fish.length, rooftops: ROOFTOPS.fish.length };
const SFX = new Sfx();
/** the soundtrack: Evergreen, NES arrangement (music/evergreen.mid) on 2A03-style voices, looping; starts on the first gesture */
const MUSIC = createMusic(SFX, 'music/evergreen.mid', { volume: 0.3, voice: 'nes' });
const startAudio = () => { SFX.ensure(); MUSIC.start(); };
const toggleMute = () => {
  SFX.muted = !SFX.muted; MUSIC.setMuted(SFX.muted);
  const el = document.getElementById('mute'); if (el) el.textContent = SFX.muted ? 'som: não (M)' : 'som: sim (M)';
};
const createSim = (seed, name) => WORLD.createSim(seed, name, SFX);
/** the runs of a cat's current frame */
const catFrame = (c) => { const n = c.anim(); return SHEETS[c.name][n].frames[c.frameIndex(ATLAS.animations[n])]; };

// ---------- light: the afternoon turns. phase 0 = golden hour (a low warm key raking from the left, violet shade, god
// rays through the orchard haze), 1 = blue dusk (the sun on the horizon, the windows lit, fireflies). Each fish moves it.
const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the whole LightEnv for one phase @param {number} p */
function envAt(p) {
  const sunCol = lerp3([1.0, 0.74, 0.46], [1.0, 0.38, 0.3], p);
  // shadows stay the size of what casts them: a short throw, a tight cap, a short relief shadow (they were 2–3 × the
  // caster's height and smeared across the lawn); the sun still drops and turns warmer through the afternoon
  const KEY = keyLight({ azimuth: 145, elevation: lerp(42, 30, p), color: sunCol, intensity: lerp(1.45, 0.4, p),
    caster: lerp(30, 40, p), throw: lerp(0.55, 0.8, p), actor: lerp(12, 16, p), length: lerp(10, 16, p) });
  const dir = keyLight({ azimuth: 145, elevation: 36 }).sun.dir;      // the shafts' direction: constant, so they are frozen once
  const e = STACK.apply(mergeEnv({
    sky: { top: [0.3, 0.3, 0.5], bottom: [0.9, 0.6, 0.45], gain: lerp(1, 0.9, p) },
    ambient: { near: lerp3([0.15, 0.13, 0.24], [0.045, 0.05, 0.13], p), far: lerp3([0.34, 0.26, 0.34], [0.12, 0.11, 0.24], p) },
    sun: { cast: { floor: lerp(0.42, 0.5, p), spread: 0 }, cookie: { kind: 'cloud', contrast: lerp(0.26, 0.1, p), scale: 320, speed: 7, coverage: 0.5, softness: 0.6 } },
    fog: { near: lerp3([0.3, 0.2, 0.2], [0.08, 0.07, 0.16], p), far: lerp3([0.86, 0.58, 0.42], [0.22, 0.17, 0.33], p), hue: lerp(0.35, 0, p), form: lerp(0.6, 0.3, p) },
    // PERFORMANCE: every shafts field is CONSTANT through the afternoon: the renderer re-freezes the shafts (a march over
    // a grid of cameras, new targets) whenever their signature changes, and a phase step used to do that twice a second
    shafts: { mode: 'parallel', dir, color: [1.0, 0.68, 0.42], intensity: 0.25, levels: 3, streak: { contrast: 0.3 }, sky: 0, glowWeight: 0 },
    rim: { plane: true, width: 2, color: lerp3([1.0, 0.78, 0.5], [0.95, 0.5, 0.4], p), gain: lerp(1.4, 0.7, p) },
    gi: { sky: lerp3([0.1, 0.08, 0.12], [0.04, 0.045, 0.1], p), skyBelow: 0.1, emissiveGain: 2 },
    lights: { dither: 0.02 },
    bloom: { threshold: 0.88, intensity: lerp(1.1, 1.6, p), radius: 12, halo: 0 },
    grade: { dither: 0.045, ditherFar: 0.03, contrast: 1.06, saturation: 1.08 },
    ...(SNAP ? { palette: 'yard' } : {}),
    emissiveGain: lerp(0.05, 0.9, smooth(0.3, 0.85, p)),
    litClamp: 1.05,
  }, KEY));
  // the stack's haze is laid over the env's: set it here, per phase (warm peach at golden hour, violet at dusk)
  e.fog.near = lerp3([0.3, 0.2, 0.2], [0.06, 0.05, 0.13], p);
  e.fog.far = lerp3([0.9, 0.6, 0.44], [0.2, 0.15, 0.3], p);
  e.fog.layers.bg1.color = lerp3([0.78, 0.5, 0.38], [0.13, 0.1, 0.22], p);
  e.fog.layers.bg1.density = lerp(1.0, 1.25, p);
  return withUrlEnv(e);
}
// THE SNAP: 256 colours, k-means (Oklab) over the lit frames of the whole afternoon (palette.json), each a colour the
// frames really hold; the renderer snaps the lit image to them with an ordered dither, as the gallery scenes do
registerPalette('yard', buildPalette({ colors: PALETTE }));
const SNAP = new URLSearchParams(location.search).get('snap') !== '0';
/** ?nolife=1: only the yard and its light (the diorama export) */
const NOLIFE = new URLSearchParams(location.search).get('nolife') === '1';
const WARM_GLASS = 0xffc768;
/** what the light changed this frame (a profiling tag: __px.tag) */
const TAG = /** @type {any} */ (globalThis).__lightTag = { v: '' };
const LAMP_COL = [1.0, 0.62, 0.28];
/** what of the light changes as the phase moves, applied in steps (env every 1/48, sky every 1/8, panes every 1/12) */
/** deep-copy src's values INTO dst (same object graph): the renderer reads the env every frame, so a mutated env is a
 *  smooth change with no re-resolve; arrays are written element by element */
function assignInto(dst, src) {
  for (const k of Object.keys(src)) {
    const v = src[k], d = dst[k];
    if (Array.isArray(v) && Array.isArray(d) && d.length === v.length) for (let i = 0; i < v.length; i++) d[i] = v[i];
    else if (v && typeof v === 'object' && !Array.isArray(v) && d && typeof d === 'object') assignInto(d, v);
    else dst[k] = v;
  }
  return dst;
}
/** the glass as runs of one colour (x, y, w, colour): the batch draws them lit from inside at dusk */
const PANE_RUNS = (() => {
  const px = []; for (let i = 0; i < PANES.length; i += 3) px.push([PANES[i + 1], PANES[i], PANES[i + 2]]);
  px.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [y, x, c] of px) { const r = out[out.length - 1]; if (r && r[1] === y && r[0] + r[2] === x && r[3] === c) r[2]++; else out.push([x, y, 1, c]); }
  return out;
})();
const PANE_ZB = zToByte(standZ(200));                                  // the cottage's and the shed's depth (both stand at y 200)
const mixRGB = (a, b, k) => { const f = (sh) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k); return (f(16) << 16) | (f(8) << 8) | f(0); };

/** what of the light changes as the phase moves.
 *  PERFORMANCE: ONE env object, set once and blended in place as the phase moves (no new env, no re-resolve); the
 *  window glass is drawn by the batch (no layer edit, no upload); only the sky layer is repainted, in 8 steps. */
function createSky(app) {
  const st = { env: /** @type {any} */ (null), envP: -1, sky: 0, p: 0 };
  const skyBuf = BAKED.buffers.sky;
  return {
    get phase() { return st.p; },
    apply(p, r) {
      st.p = p;
      if (!st.env) { st.env = envAt(p); st.envP = p; app.renderer.setEnvironment(st.env); }
      else if (Math.abs(p - st.envP) > 0.02) { assignInto(st.env, envAt(p)); st.envP = p; TAG.v = 'env'; }
      const qs = Math.round(p * 8);
      if (skyBuf && qs !== st.sky) { st.sky = qs; paintSky(skyBuf, qs / 8); r && r.updateLayerRect('sky', 0, 0, skyBuf.w, skyBuf.h); TAG.v = 'sky'; }
    },
    /** the lit glass, every frame @param {any} b the batch */
    panes(b, p) {
      const k = smooth(0.3, 0.85, p);
      if (k < 0.02) return;
      b.styleZ({ occ: 0, emis: Math.round(150 * k) }, PANE_ZB);
      for (const [x, y, w, c] of PANE_RUNS) b.rect(x, y, w, 1, mixRGB(c, WARM_GLASS, k));
    },
  };
}

// ---------- drawing
const S_SOLID = makeStyle({ z: 0.5, occ: OCC_CAST, emis: 0 });
const S_FLAT = makeStyle({ z: 0.5, occ: 0, emis: 0 });
const S_GLOW = makeStyle({ z: 0.5, occ: 0, emis: 120 });
const S_FLY = makeStyle({ z: 0.33, occ: 0, emis: 230 });
/** @param {any} b @param {Int32Array} runs @param {number} x @param {number} y */
const drawRuns = (b, runs, x, y) => { for (let i = 0; i < runs.length; i += 4) b.rect(x + runs[i], y + runs[i + 1], runs[i + 2], 1, runs[i + 3]); };

/** the same at 2 × 2 px per art px (the game's fish read at this size) */
const drawRuns2 = (b, runs, x, y) => { for (let i = 0; i < runs.length; i += 4) b.rect(x + runs[i] * 2, y + runs[i + 1] * 2, runs[i + 2] * 2, 2, runs[i + 3]); };

// ---------- HUD (HTML over the canvas: index.html)
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const hud = { score: $('score'), title: $('title'), win: $('win'), mute: $('mute'), prompt: $('prompt') };

const INPUT = {
  actions: [...BASE_ACTIONS, 'jump', 'run', 'mute', 'pick1', 'pick2', 'again', 'interact'],
  keys: {
    ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right'], ArrowUp: ['up'], KeyW: ['up'], ArrowDown: ['down'], KeyS: ['down'],
    Space: ['jump', 'confirm'], KeyZ: ['jump'], KeyM: ['mute'], Digit1: ['pick1'], Digit2: ['pick2'], Numpad1: ['pick1'], Numpad2: ['pick2'],
    KeyR: ['again'], Enter: ['confirm'], KeyE: ['interact'], ShiftLeft: ['run'], ShiftRight: ['run'], KeyX: ['run'],
  },
  padButtons: { 12: ['up'], 13: ['down'], 14: ['left'], 15: ['right'], 0: ['jump', 'confirm'], 2: ['run'], 9: ['again'] },
};

/** @param {any} app */
const scene = (app, data) => {
  const demo = !!app.param('demo', false), fixedPhase = app.param('phase', null);
  const LIGHT = createSky(app);
  let picked = PERSIST.picked ?? (demo ? 'mingau' : /** @type {string | null} */ (null));
  let sim = PERSIST.sim ?? createSim(app.seed, /** @type {any} */ (picked ?? 'mingau'));
  PERSIST.sim = sim;
  const back = GATES.find((g) => g.level === data?.from);
  if (back) {                                                        // home through its gate: stand just inside it
    sim.hero.x = sim.buddy.x = back.x + back.w / 2; sim.hero.y = 204; sim.buddy.y = 222; sim.buddy.x -= 20;
    sim.hero.vx = sim.hero.vy = 0; sim.hero.dir = 'front';
    sim.cam.fx = sim.cam.x = Math.max(0, Math.min(W - VW, sim.hero.x - VW / 2)); sim.cam.fy = sim.cam.y = 0;
  }
  const NONE = { x: 0, y: 0, jumpPressed: false, jumpHeld: false };
  const showHud = () => {
    hud.title.hidden = !!picked; hud.score.hidden = !picked;
    hud.score.textContent = `${sim.score} / ${GOAL}`; hud.win.hidden = !sim.won;
    hud.mute.textContent = SFX.muted ? 'som: não (M)' : 'som: sim (M)';
  };
  const begin = (name) => { picked = PERSIST.picked = name; sim = PERSIST.sim = createSim(app.seed, name); startAudio(); showHud(); };
  /** through a gate: to its level (and back to that gate after it) */
  const toLevel = (id) => {
    hud.prompt.hidden = true; hideDoorTags();
    app.switchTo(id, { hero: picked, sfx: SFX, onExit: (got) => { PERSIST[`${id}Fish`] = Math.max(PERSIST[`${id}Fish`] ?? 0, got); app.switchTo('main', { from: id }); } });
  };
  const GATE_TEXT = { forest: '↑ / E  1 · floresta', alley: '↑ / E  2 · beco (noite)', harbor: '↑ / E  3 · porto (pôr do sol)', rooftops: '↑ / E  4 · telhados (meio-dia)' };
  return {
    camera: { get x() { return sim.cam.x; }, get y() { return sim.cam.y; } },   // the sim's follow camera (sim is rebuilt on reset)
    enter() {
      YARD.on = true;
      app.setLayers(BAKED);
      LIGHT.apply(fixedPhase !== null ? +fixedPhase : sim.phase, app.renderer);
      showHud();
    },
    update(/** @type {number} */ dt) {
      const I = app.input;
      if (!picked) {
        if (I.pressed('pick1')) begin('cassandra'); else if (I.pressed('pick2') || I.pressed('confirm')) begin('mingau');
        sim.step(dt, NONE);                                          // the yard lives behind the title
        return;
      }
            hud.prompt.hidden = !sim.atGate; if (sim.atGate) hud.prompt.textContent = GATE_TEXT[sim.atGate] ?? '↑ / E';
      if (sim.atGate && (I.pressed('up') || I.pressed('interact'))) { toLevel(sim.atGate); return; }
      if ((I.pressed('again') || (demo && sim.wonT > 5)) && sim.won) begin(/** @type {string} */ (picked));
      let inp;
      if (demo) { const p = sim.pilot(); inp = { x: p.x, y: p.y, jumpPressed: p.jump, jumpHeld: p.jump }; }
      else inp = { x: I.axisX(), y: I.axisY(), jumpPressed: I.pressed('jump'), jumpHeld: I.down('jump') };
      const before = sim.score;
      sim.step(dt, inp);
      if (sim.score !== before || sim.won !== !hud.win.hidden) showHud();
    },
    /** a still or a clip: the state at scene time t, replayed (the autopilot plays) */
    time(/** @type {number} */ t) {
      sim = createSim(app.seed, /** @type {any} */ (picked ?? 'mingau'));
      for (let i = 0, n = Math.round(t / STEP); i < n; i++) { const p = sim.pilot(); sim.step(STEP, { x: p.x, y: p.y, jumpPressed: p.jump, jumpHeld: p.jump }); }
    },
    render(/** @type {any} */ r) {
      const b = r.batch, p = fixedPhase !== null ? +fixedPhase : sim.phase;
      LIGHT.apply(p, r);
      LIGHT.panes(b, p);
      if (NOLIFE) { const lamp = smooth(0.3, 0.85, p); if (lamp > 0.02) WINDOW_LAMPS.forEach(([x, y], i) => r.addLight({ x, y, color: LAMP_COL, intensity: lamp * (i === 1 ? 0.9 : 1.3), radius: 70, kind: 'point', soft: true, aspect: 0.55, gi: 0.4, name: `window${i}` })); return; }
      // the windows' light lands on the porch as they come on
      const lamp = smooth(0.3, 0.85, p);
      if (lamp > 0.02) WINDOW_LAMPS.forEach(([x, y], i) => r.addLight({ x, y, color: LAMP_COL, intensity: lamp * (i === 1 ? 0.9 : 1.3), radius: 70, kind: 'point', soft: true, aspect: 0.55, gi: 0.4, name: `window${i}` }));
      // fireflies at dusk
      const ff = smooth(0.55, 0.95, p);
      if (ff > 0) { b.style(S_FLY); const n = Math.round(sim.fireflies.length * ff); for (let i = 0; i < n; i++) { const f = sim.fireflies[i]; if (f.on) b.rect(Math.round(f.x), Math.round(f.y), 2, 2, 0xe4f59a); } }
      // water glints (on the pond, glowing a little)
      b.styleZ(S_GLOW, zToByte(GROUND_Z - 0.012));
      for (const g of sim.glints) if (g.t > 0 && g.t < 0.3 && CRESTS.length) b.rect(CRESTS[g.i], CRESTS[g.i + 1], 2, 1, 0xf2fbf4);
      // fish, bobbing on the lawn
      for (const f of sim.fish) {
        b.styleZ(S_SOLID, zToByte(standZ(f.y)));
        drawRuns2(b, FISH[Math.floor(f.t * 3) % 2], f.x - 16, f.y - 18 - 2 * (Math.floor(f.t * 2.5) % 2));
      }
      // the cats: the user's frames at their foot's depth, lifted by their jump
      for (const c of sim.cats) {
        b.styleZ(S_SOLID, zToByte(standZ(c.y)));
        drawRuns(b, catFrame(c), Math.round(c.x - PX), Math.round(c.y - PY - c.h));
      }
      // petals and butterflies cast nothing
      for (const p of sim.petals) if (p.t >= 0 && p.ground) { b.styleZ(S_FLAT, zToByte(standZ(Math.min(p.y + 30, p.ground)))); b.rect(Math.round(p.x), Math.round(p.y), 2, 2, p.c); }
      for (const bf of sim.butterflies) { b.styleZ(S_FLAT, zToByte(standZ(bf.y) - 0.005)); drawRuns2(b, BFLY[Math.floor(sim.t * 9) % 2], Math.round(bf.x - 8), Math.round(bf.y - bf.alt)); }
      b.styleZ(S_GLOW, zToByte(0.32));
      for (const s of sim.sparks) b.rect(Math.round(s.x), Math.round(s.y), 2, 2, s.t < 0.3 ? 0xfff3b0 : 0xffc96b);
      doorMarkers(b, r, sim, picked);
    },
    inspect: () => ({ score: sim.score, won: sim.won, hero: { x: sim.hero.x, y: sim.hero.y, h: Math.round(sim.hero.h), state: sim.hero.state }, buddy: { x: sim.buddy.x, y: sim.buddy.y, state: sim.buddy.state }, fish: sim.fish.length }),
    boxes: () => sim.cats.map((c) => ({ name: c.name, x: c.x - 26, y: c.y - 50 - c.h, w: 52, h: 50 })),
  };
};

// ---------- the doors to the levels: a numbered plate and a bobbing arrow over each (glowing, so they read at dusk
// too), a warm light at its foot, and a label on the page with its name and the best haul brought home from it
const DIGITS = { 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'], 3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'] };
const ARROW = ['.#####.', '.#####.', '#######', '.#####.', '..###..', '...#...'];
const S_MARK = makeStyle({ z: 0.3, occ: 0, emis: 150 });
const DOOR_TAGS = GATES.map(() => {
  const el = document.createElement('div'); el.className = 'hud door-tag'; el.hidden = true;
  // styled here (not only in index.html), so a cached page can't show them unstyled
  Object.assign(el.style, { fontSize: '13px', transform: 'translate(-50%, -100%)', whiteSpace: 'nowrap', background: 'rgba(40, 24, 14, 0.62)', padding: '2px 7px', borderRadius: '5px', pointerEvents: 'none' });
  document.body.appendChild(el); return el;
});
/** the door labels belong to the yard: shown only while it is the scene being played */
const YARD = { on: false };
const hideDoorTags = () => { YARD.on = false; DOOR_TAGS.forEach((el) => (el.hidden = true)); };
function doorMarkers(b, r, sim, picked) {
  const t = sim.t, view = /** @type {HTMLCanvasElement} */ (document.getElementById('view')).getBoundingClientRect(), k = view.width / VW;
  GATES.forEach((g, i) => {
    const cx = g.x + g.w / 2, bob = Math.round(Math.sin(t * 3 + g.n) * 2), y0 = g.top - 30 + bob;
    b.style(S_MARK);
    b.rect(cx - 8, y0 - 1, 17, 15, 0x3b2616); b.rect(cx - 7, y0, 15, 13, 0x6b4426);          // the plate
    DIGITS[g.n].forEach((row, y) => [...row].forEach((c, x) => c === '#' && b.rect(cx - 3 + x * 2, y0 + 2 + y * 2, 2, 2, 0xffe6a8)));
    ARROW.forEach((row, y) => [...row].forEach((c, x) => c === '#' && b.rect(cx - 7 + x * 2, y0 + 17 + y * 2, 2, 2, y > 3 ? 0xffb84d : 0xffd27a)));
    r.addLight({ x: cx, y: g.top + 70, color: [1, 0.82, 0.5], intensity: 0.45 + 0.15 * Math.sin(t * 2 + g.n), radius: 56, kind: 'point', soft: true, aspect: 0.5, gi: 0.3, name: `door${g.n}` });
    const el = DOOR_TAGS[i], best = PERSIST[`${g.level}Fish`] ?? 0;
    el.hidden = !picked || !YARD.on;
    if (!el.hidden) {
      // over its door — or, when the door is out of view, held at the edge of the view with an arrow toward it, so
      // every way out of the yard can be seen from wherever the cat is
      const sx = view.left + (cx - sim.cam.x) * k, sy = view.top + (y0 - 4 - sim.cam.y) * k;
      const inView = sx > view.left + 40 && sx < view.right - 40 && sy > view.top + 52;
      // out of view: along the top edge at the door's place in the whole yard (left / middle / right: never stacked)
      const x = inView ? sx : view.left + 90 + (cx / W) * (view.width - 180), y = inView ? sy : view.top + 52;
      const off = !inView;
      const arrow = !off ? '' : sx < view.left + 40 ? '↖ ' : sx > view.right - 40 ? '↗ ' : '↑ ';
      el.textContent = `${arrow}${g.n} · ${g.name}  🐟 ${best}/${LEVEL_FISH[g.level]}`;
      el.classList.toggle('off', off);
      el.style.left = `${x}px`; el.style.top = `${y}px`;
    }
  });
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({ canvas, width: VW, height: VH, seed: 1, rendererOptions: { depth: STACK.depth, quality: 'med' }, scenes: { main: scene, forest: (app, data) => forestScene(app, data), alley: (app, data) => alleyScene(app, data), harbor: (app, data) => harborScene(app, data), rooftops: (app, data) => rooftopsScene(app, data) },
  // ?level=forest | alley | harbor | rooftops: straight into it
  initial: ['forest', 'alley', 'harbor', 'rooftops'].includes(new URLSearchParams(location.search).get('level') ?? '') ? /** @type {string} */ (new URLSearchParams(location.search).get('level')) : 'main', input: INPUT });
const px = /** @type {any} */ (globalThis).__px;
if (px) px.lights = () => [];
// PERFORMANCE: GI on 2 px cells ('med': ≈ ¼ of the GI cost, the same picture; rendererOptions above). The AUTO
// governor read normal frames as slow and parked it at 'low' here, so it is not on by default: ?q=auto | low | high
// the diorama exporter reads the baked layers and their per-px maps (object, foot, kind)
/** @type {any} */ (globalThis).__yard = { BAKED, MAPS, GROUND_ONLY };
/** @type {any} */ (globalThis).__game = PERSIST;            // debug: the state kept between scenes
/** @type {any} */ (globalThis).__music = MUSIC;            // debug: the soundtrack player
app.start();
canvas.focus();
addEventListener('pointerdown', startAudio);
addEventListener('keydown', (e) => { startAudio(); if (e.code === 'KeyM' && !e.repeat) toggleMute(); });   // M: sound + music, in every scene
