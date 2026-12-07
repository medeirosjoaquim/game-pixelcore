// @ts-check
// What every side-view level shares (pixelcore front-end over side.js's rules): loading and painting art into a
// PixelBuf, the cats' frames (their sprite sheets + the climbing frames), the fish, the HUD, the follow camera, the
// ?demo=1 autopilot and drawing the cats. A level (forest.js, alley.js) brings its map, its baked layers, its light
// and anything extra it draws per frame (fireflies, neon flicker …) and calls sideScene().
import { makeStyle, zToByte, OCC_CAST, Z } from './engine/pixelcore.js';
import { ATLAS, CASS_IMG, MING_IMG } from './yard.js';
import { createSideLevel, SIDE } from './side.js';
import { routePilot } from './route-pilot.js';

export const VW = 640, VH = 360;

// ---------- art
/** @param {string} url */
export async function pixels(url) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const c = new OffscreenCanvas(img.width, img.height), g = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d'));
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height);
}
/** load art/<dir>/<name>.png for each name → { name: ImageData } */
export const loadArt = async (dir, names) => Object.fromEntries(await Promise.all(names.map(async (n) => [n, await pixels(`art/${dir}/${n}.png`)])));
/** darken (and tint) an image in place: backgrounds sink into the shade */
export const dim = (im, k, tint = [1, 1, 1]) => { const d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] *= k * tint[0]; d[i + 1] *= k * tint[1]; d[i + 2] *= k * tint[2]; } };
/** @param {ImageData} im */
export const flipY = (im) => { const o = new Uint8ClampedArray(im.data.length), w = im.width * 4; for (let y = 0; y < im.height; y++) o.set(im.data.subarray(y * w, y * w + w), (im.height - 1 - y) * w); return new ImageData(o, im.width, im.height); };

/**
 * Paint an image into a PixelBuf at (dx, dy), clipped to [x0, y0, x1, y1).
 * `emis(r, g, b)` → 0..255: a px's own glow (neon, lit windows); `only(r, g, b, x)` → keep this px.
 * @param {any} pb @param {ImageData} im @param {number} dx @param {number} dy
 * @param {{ z: number, occ?: number, clip?: number[], flip?: boolean, only?: (r: number, g: number, b: number, x: number) => boolean, emis?: (r: number, g: number, b: number) => number }} o
 */
export function paint(pb, im, dx, dy, o) {
  const [cx0, cy0, cx1, cy1] = o.clip ?? [0, 0, pb.w, pb.h], d = im.data, w = im.width;
  let lastE = -1;
  pb.brush({ z: o.z, occ: o.occ ?? 0, emis: 0, nx: 0, ny: 0 });
  for (let y = 0; y < im.height; y++) {
    const Y = dy + y; if (Y < cy0 || Y >= cy1) continue;
    for (let x = 0; x < w; x++) {
      const X = dx + x; if (X < cx0 || X >= cx1) continue;
      const sx = o.flip ? w - 1 - x : x, i = (y * w + sx) * 4; if (d[i + 3] < 128) continue;
      if (o.only && !o.only(d[i], d[i + 1], d[i + 2], sx)) continue;
      if (o.emis) { const e = o.emis(d[i], d[i + 1], d[i + 2]) | 0; if (e !== lastE) { pb.brush({ z: o.z, occ: o.occ ?? 0, emis: e, nx: 0, ny: 0 }); lastE = e; } }
      pb.put(X, Y, (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    }
  }
}
/** tile an image across [x0, x1) from y, every other copy mirrored (the joins match); `edge` px trimmed off each side */
export const tileX = (pb, im, x0, x1, y, o, edge = 0) => { const step = im.width - 2 * edge; for (let x = x0 - edge, k = 0; x < x1; x += step, k++) paint(pb, im, x, y, { ...o, flip: k % 2 === 1, clip: [x0, o.clip?.[1] ?? 0, x1, o.clip?.[3] ?? pb.h] }); };

// ---------- the cats' frames as runs of rects: the sheet, plus the climbing frames (art/<cat>-climb.png)
const CLIMB = { cassandra: await pixels('art/cassandra-climb.png'), mingau: await pixels('art/mingau-climb.png') };
const [FW, FH] = ATLAS.frameSize, [PX, PY] = ATLAS.pivot;
function frameRuns(img, col, row) {
  const out = [], d = img.data, iw = img.width;
  const at = (x, y) => { const i = ((row * FH + y) * iw + col * FW + x) * 4; return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; };
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW;) { const c = at(x, y); if (c < 0) { x++; continue; } let n = 1; while (x + n < FW && at(x + n, y) === c) n++; out.push(x, y, n, c); x += n; }
  return Int32Array.from(out);
}
const sheetOf = (img) => {
  const S = {};
  for (const [k, a] of Object.entries(ATLAS.animations)) S[k] = Array.from({ length: a.frames }, (_, f) => frameRuns(img, f, a.row));
  return S;
};
/** art/<cat>-climb.png: square frames (mid, stretch, tuck) at the sheet's pixel scale, paws on a wall at the frame's
 *  right (x size-4), lowest px at y size-3. The frame size is read from the image, never assumed. */
const climbRuns = (im, f, flip) => {
  const out = [], d = im.data, iw = im.width, N = im.height;
  const at = (x, y) => { const sx = flip ? N - 1 - x : x, i = (y * iw + f * N + sx) * 4; return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N;) { const c = at(x, y); if (c < 0) { x++; continue; } let n = 1; while (x + n < N && at(x + n, y) === c) n++; out.push(x, y, n, c); x += n; }
  return Int32Array.from(out);
};
const CLIMB_CYCLE = [0, 1, 0, 2];                                    // mid → stretch → mid → tuck
const withClimb = (S, im) => {
  const n = Math.floor(im.width / im.height);
  S.climb_right = CLIMB_CYCLE.map((f) => climbRuns(im, Math.min(f, n - 1), false));
  S.climb_left = CLIMB_CYCLE.map((f) => climbRuns(im, Math.min(f, n - 1), true));
  S.climbSize = im.height;
  return S;
};
/** art/<cat>-attack.png (tools/attack_art.py): the paw swipe, 2 frames (wind-up, swipe) of AW × AH facing right, hind
 *  feet on row AH-3. Played wind-up → swipe → swipe → wind-up over SIDE.ATTACK_T; ATK_PX: the body's x in the frame */
const ATTACK = { cassandra: await pixels('art/cassandra-attack.png'), mingau: await pixels('art/mingau-attack.png') };
const ATK_PX = 34;
const withAttack = (S, im) => {
  const AW = im.width / 2, AH = im.height;
  const runs = (f, flip) => {
    const out = [], d = im.data;
    const at = (x, y) => { const sx = flip ? AW - 1 - x : x, i = (y * im.width + f * AW + sx) * 4; return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; };
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW;) { const c = at(x, y); if (c < 0) { x++; continue; } let n = 1; while (x + n < AW && at(x + n, y) === c) n++; out.push(x, y, n, c); x += n; }
    return Int32Array.from(out);
  };
  S.attack_right = [0, 1, 1, 0].map((f) => runs(f, false)); S.attack_left = [0, 1, 1, 0].map((f) => runs(f, true));
  S.attackSize = [AW, AH];
  return S;
};
const SHEETS = { cassandra: withAttack(withClimb(sheetOf(CASS_IMG), CLIMB.cassandra), ATTACK.cassandra), mingau: withAttack(withClimb(sheetOf(MING_IMG), CLIMB.mingau), ATTACK.mingau) };
/** the collectible fish (art/fish/fish.png, tools/fish_art.py: drawn by fal after the cats' sheet): its runs at 1:1,
 *  and its size. Drawn centred on (x, y - 9), bobbing. The yard (main.js) draws the same fish. */
export const FISH_SPRITE = await (async () => {
  const im = await pixels('art/fish/fish.png'), out = [], d = im.data;
  const at = (x, y) => { const i = (y * im.width + x) * 4; return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; };
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width;) { const c = at(x, y); if (c < 0) { x++; continue; } let n = 1; while (x + n < im.width && at(x + n, y) === c) n++; out.push(x, y, n, c); x += n; }
  return { runs: Int32Array.from(out), w: im.width, h: im.height };
})();

/** which frames a cat shows for a side.js pose */
function framesOf(sheet, a, moving) {
  const sd = a.side < 0 ? 'left' : 'right';
  switch (a.state) {
    case 'run': return [sheet[`walk_${sd}`], 14 * Math.max(0.6, Math.abs(a.vx ?? 150) / 150)];   // the stride quickens with the speed
    case 'jump': case 'fall': { const f = sheet[`jump_${sd}`]; return [a.state === 'jump' ? f.slice(1, 4) : f.slice(4, 7), 10]; }
    case 'climb': { const fr = sheet[a.climb < 0 ? 'climb_left' : 'climb_right']; return moving ? [fr, 8] : [fr.slice(0, 1), 1]; }
    case 'ladder': { const fr = sheet[a.side < 0 ? 'climb_left' : 'climb_right']; return moving ? [fr, 9] : [fr.slice(0, 1), 1]; }   // paws on the rungs
    case 'attack': return [sheet[`attack_${sd}`], 4 / SIDE.ATTACK_T];             // one pass per swipe
    case 'sit': return [sheet.sit, 4];
    case 'sleep': return [sheet.sleep, 3];
    default: return [sheet[`idle_${sd}`], 4];
  }
}
const S_CAT = makeStyle({ z: Z.HERO, occ: OCC_CAST, emis: 0 }), S_FISH = makeStyle({ z: Z.HERO + 0.02, occ: OCC_CAST, emis: 45 });   // a faint glow: they read in the dark wood and alley
/** THE WAY HOME, the same in every level (and over the yard's doors): a glowing arrow bobbing over the goal, a warm light */
const S_MARK = makeStyle({ z: 0.3, occ: 0, emis: 160 });
const ARROW = ['.#####.', '.#####.', '#######', '.#####.', '..###..', '...#...'];
const S_SPARK = makeStyle({ z: 0.32, occ: 0, emis: 120 }), S_DUST = makeStyle({ z: Z.HERO + 0.03, occ: 0, emis: 0 });
/** the enemies' walk cycles (art/enemies/<kind>.png: 4 frames side by side, facing right, feet on the bottom row) */
const ENEMY_ART = {};
const enemyFrames = async (kind) => {
  if (ENEMY_ART[kind]) return ENEMY_ART[kind];
  const im = await pixels(`art/enemies/${kind}.png`), n = 4, fw = Math.floor(im.width / n), fh = im.height;
  const runs = (f, flip) => {
    const out = [], d = im.data;
    const at = (x, y) => { const sx = flip ? fw - 1 - x : x, i = (y * im.width + f * fw + sx) * 4; return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; };
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw;) { const c = at(x, y); if (c < 0) { x++; continue; } let k = 1; while (x + k < fw && at(x + k, y) === c) k++; out.push(x, y, k, c); x += k; }
    return Int32Array.from(out);
  };
  return (ENEMY_ART[kind] = { fw, fh, right: [0, 1, 2, 3].map((f) => runs(f, false)), left: [0, 1, 2, 3].map((f) => runs(f, true)) });
};
for (const k of ['hedgehog', 'rat', 'crab', 'pigeon']) await enemyFrames(k).catch(() => null);
export const drawRuns = (b, runs, x, y, k = 1) => { for (let i = 0; i < runs.length; i += 4) b.rect(x + runs[i] * k, y + runs[i + 1] * k, runs[i + 2] * k, k, runs[i + 3]); };

/**
 * A side-view level scene.
 * @param {any} app
 * @param {any} data   { hero: 'cassandra' | 'mingau', sfx, onExit(got) } from the yard
 * @param {{ id: string, map: any, bake: () => any, env: any, exitText: string, goal: number[], extra?: (b: any, level: any, cam: any, r: any) => void }} L
 *   goal: [x, y] — the top middle of the way home's picture (the burrow door, the vending machine, …): the arrow's place
 */
export function sideScene(app, data, L) {
  const M = L.map, { W, H } = M;
  const heroName = data?.hero ?? 'mingau', buddyName = heroName === 'cassandra' ? 'mingau' : 'cassandra';
  const level = createSideLevel(M, data?.sfx ?? {});
  const cam = { x: 0, y: H - VH, fx: 0, fy: H - VH };
  const demo = !!app.param('demo', false);
  const route = M.route ? routePilot(level, M.route) : null;          // a scripted way through (the vertical level)
  const hud = { score: document.getElementById('score'), prompt: document.getElementById('prompt') };
  for (const id of ['title', 'win']) { const el = document.getElementById(id); if (el) el.hidden = true; }   // the yard's cards
  document.querySelectorAll('.door-tag').forEach((el) => (/** @type {HTMLElement} */ (el).hidden = true));   // and its door labels
  let leaving = false;
  const showHud = () => {
    if (hud.score) { hud.score.hidden = false; hud.score.textContent = `${level.got} / ${level.fish.length}`; }
    if (hud.prompt) { hud.prompt.hidden = !level.atExit; hud.prompt.textContent = L.exitText; }
  };
  /** the autopilot (?demo=1), as a player would: run right, jump pits and low steps, climb what is too tall to jump */
  const GW = W / M.CELL;
  const solidAt = (x, y) => x < 0 || x >= W || (y >= 0 && y < H && M.solid[Math.floor(y / M.CELL) * GW + Math.floor(x / M.CELL)] === 1);
  const pilot = () => {
    const h = level.hero, inp = { x: 1, up: false, down: false, jumpPressed: false, jumpHeld: true };
    if (h.x > M.exit[0] + 20 && h.y <= M.exit[1] + M.exit[3]) inp.x = 0;   // at the way home: stop
    if (h.climb) { inp.up = true; return inp; }
    const wall = solidAt(h.x + 14, h.y - 4) || solidAt(h.x + 14, h.y - 20);
    let wallH = 0; while (wallH < 200 && solidAt(h.x + 14, h.y - 1 - wallH)) wallH++;
    // a PIT: no ground at all below the next step (a drop to ground further down is walked off, not jumped)
    const ground = (x, y) => y >= 0 && y < H && x >= 0 && x < W && M.solid[Math.floor(y / M.CELL) * GW + Math.floor(x / M.CELL)] > 0;
    let pit = h.grounded; for (let d = 2; pit && d < 220; d += 4) if (ground(h.x + 26, h.y + d)) pit = false;
    const foe = level.enemies.some((e) => e.alive && e.x - h.x > 46 && e.x - h.x < 60 && Math.abs(e.y - h.y) < 12);   // stomp it
    if (level.enemies.some((e) => e.alive && e.x - h.x > 10 && e.x - h.x <= 46 && Math.abs(e.y - h.y) < 12)) inp.attackPressed = true;   // or swat it
    if (h.grounded && wall && wallH >= SIDE.MIN_CLIMB_HEIGHT) inp.up = true;
    else if (h.grounded && (pit || foe || wall)) inp.jumpPressed = true;
    return inp;
  };
  return {
    camera: cam,
    enter() { app.setLayers(L.bake()); app.renderer.setEnvironment(L.env); showHud(); },
    update(/** @type {number} */ dt) {
      const I = app.input;
      const inp = demo ? (route ? route() : pilot()) : { x: I.axisX(), up: I.down('up'), down: I.down('down'), jumpPressed: I.pressed('jump'), jumpHeld: I.down('jump'), run: I.down('run'), attackPressed: I.pressed('attack') };
      const got = level.got, at = level.atExit;
      level.step(dt, inp);
      if (level.got !== got || level.atExit !== at) showHud();
      // home: through the yard's onExit, or (started in the level, ?level=<id>) straight to the yard all the same
      if (level.atExit && !leaving && (demo || I.pressed('up') || I.pressed('interact'))) { leaving = true; (data?.onExit ?? (() => app.switchTo('main', { from: L.id })))(level.got); }
      // the camera: ahead of the cat the way it runs, eased, whole px, inside the level
      const h = level.hero, k = 1 - Math.exp(-dt * 5);
      cam.fx += (h.x + h.side * 60 - VW / 2 - cam.fx) * k;
      // up and down: a little more room above a cat climbing up (a ladder, a wall), where it is going
      const lookUp = (h.ladder || h.climb) && h.vy < 0 ? 50 : 0;
      cam.fy += (h.y - 40 - lookUp - VH / 2 - cam.fy) * (1 - Math.exp(-dt * 3));
      cam.fx = Math.max(0, Math.min(W - VW, cam.fx)); cam.fy = Math.max(0, Math.min(H - VH, cam.fy));
      cam.x = Math.round(cam.fx); cam.y = Math.round(cam.fy);
      if (level.shake > 0.5) { cam.x += Math.round((Math.random() - 0.5) * level.shake); cam.y += Math.round((Math.random() - 0.5) * level.shake); }
    },
    render(/** @type {any} */ r) {
      const b = r.batch;
      for (const f of level.fish) if (!f.got) { b.styleZ(S_FISH, zToByte(Z.HERO + 0.02)); drawRuns(b, FISH_SPRITE.runs, f.x - (FISH_SPRITE.w >> 1), f.y - 9 - (FISH_SPRITE.h >> 1) - 2 * (Math.floor(f.t * 2.5) % 2)); }
      for (const [name, a] of [[buddyName, level.buddy], [heroName, level.hero]]) {
        const moving = a.vy !== undefined ? Math.abs(a.vy) >= 1 : a.y !== a.lastY; a.lastY = a.y;   // (the buddy has no vy)
        const [frames, fps] = framesOf(SHEETS[name], a, moving);
        const f = frames[Math.floor(a.poseT * fps) % frames.length];
        b.styleZ(S_CAT, zToByte(a === level.hero ? Z.HERO : Z.HERO + 0.01));
        // climbing: the frame's paws (x N-4, mirrored 3) touch the wall at the body's side; its lowest px 2 below the feet
        const N = SHEETS[name].climbSize;
        // on a ladder: the same frames, paws on the rungs a little past the ladder's middle (the ladder is drawn behind)
        const wallX = a.state === 'climb' ? 10 : 6, side = a.state === 'climb' ? a.climb : a.side, hang = a.state === 'climb' || a.state === 'ladder';
        const [AW, AH] = SHEETS[name].attackSize, atk = a.state === 'attack';
        const ox = hang ? (side > 0 ? wallX - (N - 4) : -wallX - 3) : atk ? (a.side > 0 ? -ATK_PX : -(AW - 1 - ATK_PX)) : -PX;
        const oy = hang ? -(N - 3) + 2 : atk ? -(AH - 3) + 1 : -PY;
        if (a === level.hero && level.hero.hurtT > 0 && Math.floor(level.hero.hurtT * 12) % 2) continue;   // blinking: safe for a moment
        drawRuns(b, f, Math.round(a.x + ox), Math.round(a.y + oy));
      }
      // the enemies: walking (4 frames), or squashed flat for a moment after a stomp
      for (const e of level.enemies) {
        const A = ENEMY_ART[e.kind]; if (!A) continue;
        if (!e.alive && e.deadT > (e.fly ? 1.2 : 0.6)) continue;
        b.styleZ(S_CAT, zToByte(Z.HERO + 0.015));
        const fr = (e.dir < 0 ? A.left : A.right)[e.alive ? Math.floor(e.t * 8) % 4 : 0], x0 = Math.round(e.x - A.fw / 2), y0 = Math.round(e.y - A.fh + 1);
        if (e.alive) drawRuns(b, fr, x0, y0);
        else if (e.fly) { for (let i = 0; i < fr.length; i += 4) b.rect(x0 + fr[i], y0 + A.fh - 1 - fr[i + 1], fr[i + 2], 1, fr[i + 3]); }   // swatted: tumbling away, upside down
        else for (let i = 0; i < fr.length; i += 4) if (fr[i + 1] % 3 === 0) b.rect(x0 + fr[i], y0 + A.fh - Math.ceil((A.fh - fr[i + 1]) / 3), fr[i + 2], 1, fr[i + 3]);   // a third as tall
      }
      // dust from feet: take-offs, landings, wall kicks
      b.style(S_DUST);
      for (const d of level.dust) b.rect(Math.round(d.x), Math.round(d.y), d.t < d.life * 0.5 ? 2 : 1, d.t < d.life * 0.5 ? 2 : 1, d.t < d.life * 0.4 ? 0xe8dcc4 : 0xb8ab94);
      // the way home: the arrow over the goal
      const [gx, gy] = L.goal, ay = gy - 22 + Math.round(Math.sin(level.t * 3) * 3);
      b.style(S_MARK);
      ARROW.forEach((row, y) => [...row].forEach((c, x) => c === '#' && b.rect(gx - 7 + x * 2, ay + y * 2, 2, 2, y > 3 ? 0xffb84d : 0xffd27a)));
      if (gx > cam.x - 100 && gx < cam.x + VW + 100) r?.addLight?.({ x: gx, y: gy + 10, color: [1, 0.82, 0.5], intensity: 0.6 + 0.15 * Math.sin(level.t * 2), radius: 70, kind: 'point', soft: true, gi: 0.3, name: 'goal' });
      L.extra?.(b, level, cam, r);
      b.style(S_SPARK);
      for (const s of level.sparks) b.rect(Math.round(s.x), Math.round(s.y), 2, 2, s.t < 0.3 ? 0xfff3b0 : 0xffc96b);
    },
    inspect: () => ({ level: L.id, got: level.got, hero: { x: level.hero.x, y: level.hero.y, state: level.hero.state, climb: level.hero.climb }, atExit: !!level.atExit, falls: level.falls }),
    boxes: () => [{ name: heroName, role: 'hero', x: level.hero.x - 26, y: level.hero.y - 50, w: 52, h: 50 }],
    level,
  };
}
