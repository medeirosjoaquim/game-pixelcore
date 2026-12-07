// @ts-check
// The game itself, with no renderer: the cats' physics and collision, the buddy's path-finding, the fish, the win,
// and the afternoon's phase. Both front-ends run it on the same collision grid:
//   game-pixelcore/main.js   the pixel game (pixelcore: lit, palette-snapped)
//   diorama/main.js          the same game in the Gaussian-splat diorama (three.js + Spark)
// No DOM and no engine imports (Sfx touches WebAudio only when it is asked to play).
//
//   const world = createWorld(G);   // G: the yard's collision grid and layout (yard.js, or diorama/data/world.json)
//   const sim = world.createSim(seed, 'mingau', new Sfx());
//   sim.step(1 / 60, { x, y, jumpPressed, jumpHeld });   // then draw sim.cats, sim.fish, … any way you like

// ---------- a tiny seeded rng (Math.random is never used: same seed, same afternoon)
const mulberry = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- sound: the user's game's little synth
export class Sfx {
  constructor() { /** @type {AudioContext | null} */ this.ctx = null; this.muted = false; }
  ensure() { try { if (!this.ctx) this.ctx = new AudioContext(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch { /* no audio */ } }
  note(f0, f1, dur, type = 'square', vol = 0.08, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = /** @type {OscillatorType} */ (type); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  jump() { this.note(300, 620, 0.14, 'square', 0.05); }
  land() { this.note(220, 140, 0.08, 'triangle', 0.05); }
  swipe() { this.note(1300, 420, 0.07, 'sawtooth', 0.025); this.note(700, 260, 0.06, 'triangle', 0.04, 0.02); }   // a paw swish
  collect() { this.note(740, 740, 0.07, 'sine', 0.09); this.note(1108, 1108, 0.1, 'sine', 0.09, 0.07); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.note(f, f, 0.16, 'square', 0.07, i * 0.12)); }
}

// ---------- tuning (px and seconds; the user's game's numbers × 50 px per world unit)
const SPEED = 150, COMP_SPEED = 140, ACCEL = 14, FRICTION = 10;
const JUMP_V = 330, JUMP_V_RUN = 28, GRAVITY_HOLD = 750, GRAVITY_FALL = 1300, MAX_FALL = 475, MAX_HOLD = 0.4;
const GOAL = 10, FISH_ON_MAP = 3, PICK_R = 20;
const FOOT_W = 18, FOOT_H = 6;
export { GOAL };

/**
 * The game for one yard. G: { W, H, VW, VH, CELL, GW, SOLID, TALL, LOW, DOOR_X, BLOSSOM, CRESTS, anims }
 * (SOLID: the 8 px collision grid, TALL | LOW bits per cell; anims: the atlas animation names).
 */
export function createWorld(G) {
  const { W, H, VW, VH, CELL, GW, SOLID, TALL, LOW, DOOR_X, BLOSSOM, CRESTS } = G, ANIMS = new Set(G.anims);
  /** is the foot box at (x, y, w, h) blocked? `air`: only TALL things count (as yard.js blocked) */
  const blocked = (x, y, w, h, air = false) => {
    const mask = air ? TALL : TALL | LOW;
    if (x < 0 || x + w > W || y < 0 || y + h > H) return true;
    for (let cy = Math.floor(y / CELL); cy <= Math.floor((y + h - 1) / CELL); cy++)
      for (let cx = Math.floor(x / CELL); cx <= Math.floor((x + w - 1) / CELL); cx++) if (SOLID[cy * GW + cx] & mask) return true;
    return false;
  };

  /** no sound (a headless check, a capture) */
  const SILENT = { jump() {}, land() {}, collect() {}, fanfare() {} };

  // ---------- a cat: foot box + height, the user's sheet as its look
  class Cat {
    /** @param {'cassandra' | 'mingau'} name @param {number} x @param {number} y */
    constructor(name, x, y) {
      this.name = name;
      this.x = x; this.y = y; this.rx = 0; this.ry = 0;           // foot centre (whole px) + sub-px remainders
      this.vx = 0; this.vy = 0; this.h = 0; this.vh = 0; this.holdT = 0;
      this.state = 'idle'; this.dir = 'front'; this.side = 'right'; this.poseT = 0; this.idleT = 0; this.blockedT = 0;
    }
    get air() { return this.h > 0 || this.vh > 0; }
    /** the foot box at (x, y) */
    hit(x, y, air = this.h > 10) { return blocked(x - (FOOT_W >> 1), y - FOOT_H, FOOT_W, FOOT_H, air); }
    setPose(s) { if (s !== this.state) { this.state = s; this.poseT = 0; } }
    /** steer toward a wanted velocity, then move px by px against the grid. Returns true if a wall stopped it. */
    move(dt, wx, wy) {
      const k = Math.min(1, (wx || wy ? ACCEL : FRICTION) * dt) * (this.air ? 0.35 : 1);   // less grip in the air
      this.vx += (wx - this.vx) * k; this.vy += (wy - this.vy) * k;
      if (Math.abs(this.vx) < 2 && !wx) this.vx = 0;
      if (Math.abs(this.vy) < 2 && !wy) this.vy = 0;
      let hitWall = false;
      this.rx += this.vx * dt; let n = Math.trunc(this.rx); this.rx -= n;
      for (const s = Math.sign(n); n !== 0; n -= s) {
        if (!this.hit(this.x + s, this.y)) { this.x += s; continue; }
        const nudge = [1, -1, 2, -2, 3, -3, 4, -4].find((d) => Math.sign(d) * this.vy >= -1e-3 && !this.hit(this.x + s, this.y + d) && !this.hit(this.x, this.y + d));
        if (nudge !== undefined && Math.abs(this.vy) < Math.abs(this.vx) * 2) { this.y += Math.sign(nudge); this.x += s; continue; }   // round the corner
        this.vx = 0; this.rx = 0; hitWall = true; break;
      }
      this.ry += this.vy * dt; n = Math.trunc(this.ry); this.ry -= n;
      for (const s = Math.sign(n); n !== 0; n -= s) {
        if (!this.hit(this.x, this.y + s)) { this.y += s; continue; }
        const nudge = [1, -1, 2, -2, 3, -3, 4, -4].find((d) => Math.sign(d) * this.vx >= -1e-3 && !this.hit(this.x + d, this.y + s) && !this.hit(this.x + d, this.y));
        if (nudge !== undefined && Math.abs(this.vx) < Math.abs(this.vy) * 2) { this.x += Math.sign(nudge); this.y += s; continue; }
        this.vy = 0; this.ry = 0; hitWall = true; break;
      }
      const sp = Math.hypot(this.vx, this.vy);
      if (sp > 8) {
        if (Math.abs(this.vx) > Math.abs(this.vy) * 0.8) this.dir = this.side = this.vx < 0 ? 'left' : 'right';
        else this.dir = this.vy < 0 ? 'back' : 'front';
      }
      if (!this.air) this.setPose(sp > 20 ? 'walk' : this.state === 'walk' ? 'idle' : this.state);
      return hitWall;
    }
    jump(running) {
      if (this.air) return false;
      this.vh = JUMP_V + (running ? JUMP_V_RUN : 0); this.holdT = 0; this.setPose('jump'); this.idleT = 0;
      return true;
    }
    /** height: Mario-style variable jump. Returns true on the tick it lands. */
    physics(dt, held) {
      if (!this.air) return false;
      let g = GRAVITY_FALL;
      if (this.vh > 0 && held && this.holdT < MAX_HOLD) { g = GRAVITY_HOLD; this.holdT += dt; }
      this.vh = Math.max(-MAX_FALL, this.vh - g * dt);
      this.h += this.vh * dt;
      if (this.h > 0) return false;
      this.h = 0; this.vh = 0;
      if (this.hit(this.x, this.y, false)) this.settle();              // came down on a pot: step off it
      this.setPose(Math.hypot(this.vx, this.vy) > 20 ? 'walk' : 'idle');
      return true;
    }
    /** the nearest free spot (a spiral of 2 px steps) */
    settle() {
      for (let r = 2; r < 40; r += 2) for (let a = 0; a < 16; a++) {
        const x = Math.round(this.x + Math.cos((a / 16) * Math.PI * 2) * r), y = Math.round(this.y + Math.sin((a / 16) * Math.PI * 2) * r);
        if (!this.hit(x, y, false)) { this.x = x; this.y = y; return; }
      }
    }
    rest(dt, sitAfter, sleepAfter) {
      if (this.state === 'walk' || this.state === 'jump') { this.idleT = 0; return; }
      this.idleT += dt;
      if (this.idleT > sleepAfter) this.setPose('sleep'); else if (this.idleT > sitAfter) this.setPose('sit'); else if (this.state !== 'sit' && this.state !== 'sleep') this.setPose('idle');
    }
    /** the atlas animation this cat shows now (art/atlas.json names) */
    anim() {
      if (this.state === 'sit' || this.state === 'sleep') return this.state;
      if (this.state === 'jump') return `jump_${this.side}`;
      const n = `${this.state}_${this.dir}`;
      return ANIMS.has(n) ? n : `idle_${this.dir}`;
    }
    /** the frame of that animation: `a` = its atlas entry ({ frames, fps, loop }) */
    frameIndex(a) { const f = Math.floor(this.poseT * a.fps); return a.loop === false ? Math.min(f, a.frames - 1) : f % a.frames; }
  }

  // ---------- the afternoon: everything that changes, built fresh on reset (same seed = the same run)
  /** walkable for a fish: no solid cell within 2 cells */
  const openAt = (x, y) => {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (cy + j) * GW + cx + i; if (cx + i < 0 || cx + i >= GW || cy + j < 0 || SOLID[k] === undefined || SOLID[k] & (TALL | LOW)) return false; }
    return true;
  };

  // ---------- navigation: a distance field over the 8 px grid, through cells where the whole foot box fits
  const GHH = SOLID.length / GW;
  /** cell (cx, cy) holds a standing cat: its foot box centred on the cell, feet on the cell's bottom row */
  const FITS = new Uint8Array(GW * GHH);
  for (let cy = 0; cy < GHH; cy++) for (let cx = 0; cx < GW; cx++) FITS[cy * GW + cx] = blocked(cx * CELL + 4 - (FOOT_W >> 1), cy * CELL + 8 - FOOT_H, FOOT_W, FOOT_H) ? 0 : 1;
  const DIST = new Int32Array(GW * GHH), QUEUE = new Int32Array(GW * GHH);
  const N8 = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
  /** the nearest cell that fits to a px point */
  function fitCell(x, y) {
    const cx0 = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL))), cy0 = Math.max(0, Math.min(GHH - 1, Math.floor((y - 1) / CELL)));
    for (let r = 0; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const cx = cx0 + i, cy = cy0 + j;
      if (cx >= 0 && cy >= 0 && cx < GW && cy < GHH && FITS[cy * GW + cx]) return cy * GW + cx;
    }
    return -1;
  }
  /** fill DIST from the goal (Dijkstra-lite: a bucketed BFS is plenty at this size; diagonals never cut a corner) */
  function flowTo(x, y) {
    DIST.fill(1 << 30);
    const g = fitCell(x, y); if (g < 0) return false;
    let head = 0, tail = 0; DIST[g] = 0; QUEUE[tail++] = g;
    while (head < tail) {
      const c = QUEUE[head++], cx = c % GW, cy = (c / GW) | 0, d = DIST[c];
      for (const [dx, dy, w] of N8) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GHH) continue;
        const n = ny * GW + nx;
        if (!FITS[n] || (dx && dy && (!FITS[cy * GW + nx] || !FITS[ny * GW + cx]))) continue;
        if (d + w < DIST[n]) { DIST[n] = d + w; QUEUE[tail++] = n; if (tail >= QUEUE.length) tail = head; }
      }
    }
    return true;
  }
  /** the way to go from (x, y) down the field: a unit vector toward a cell a few steps ahead (smooth, no zigzag) */
  function downhill(x, y) {
    let c = fitCell(x, y); if (c < 0 || DIST[c] >= 1 << 30) return null;
    const start = c;
    for (let k = 0; k < 3; k++) {
      const cx = c % GW, cy = (c / GW) | 0; let best = c;
      for (const [dx, dy] of N8) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= GW || ny >= GHH) continue; const n = ny * GW + nx; if (DIST[n] < DIST[best]) best = n; }
      if (best === c) break; c = best;
    }
    if (c === start) return null;
    const tx = (c % GW) * CELL + 4, ty = ((c / GW) | 0) * CELL + 8, dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }
  /** a planner per cat: re-plans every 0.25 s or when its goal moves a cell */
  const planner = () => {
    let gx = -1e9, gy = -1e9, t = 0;
    const field = new Int32Array(GW * GHH);
    return (x, y, tx, ty, dt) => {
      t -= dt;
      if (t <= 0 || Math.abs(tx - gx) > CELL || Math.abs(ty - gy) > CELL) { gx = tx; gy = ty; t = 0.25; flowTo(tx, ty); field.set(DIST); }
      DIST.set(field);
      return downhill(x, y);
    };
  };

  /** under the crowns a fish would be hidden: none spawn there */
  const HIDDEN = [[816, 100, 144, 196], [176, 84, 120, 120]];

  function createSim(seed, heroName, SFX = SILENT) {
    const rnd = mulberry(seed);
    const hero = new Cat(heroName, DOOR_X - 50, 400), buddy = new Cat(heroName === 'cassandra' ? 'mingau' : 'cassandra', DOOR_X + 36, 392);
    hero.dir = buddy.dir = 'front';
    const camStart = { x: Math.max(0, Math.min(W - VW, Math.round(hero.x - VW / 2))), y: Math.max(0, Math.min(H - VH, Math.round(hero.y - 30 - VH / 2))) };
    const sim = {
      hero, buddy, cats: [hero, buddy], score: 0, won: false, wonT: 0, t: 0,
      /** @type {{ x: number, y: number, t: number }[]} */ fish: [],
      /** @type {{ x: number, y: number, vx: number, vy: number, t: number }[]} */ sparks: [],
      butterflies: Array.from({ length: 3 }, (_, i) => ({ cx: [300, 640, 520][i], cy: [440, 260, 470][i], ax: 60 + rnd() * 60, ay: 30 + rnd() * 30, ph: rnd() * 6, sp: 0.25 + rnd() * 0.2, x: 0, y: 0, alt: 0 })),
      petals: Array.from({ length: 16 }, () => ({ x: 0, y: 0, ground: 0, t: -rnd() * 6, ph: rnd() * 6, c: rnd() < 0.5 ? 0xe9a9b4 : 0xd88a9a })),
      glints: Array.from({ length: 7 }, () => ({ i: 0, t: -rnd() })),
      phase: 0, phaseTo: 0,
      /** the follow camera: a dead zone round the hero, eased, a little look-ahead, clamped to the yard (whole px) */
      cam: { x: camStart.x, y: camStart.y, fx: camStart.x, fy: camStart.y },
      fireflies: Array.from({ length: 14 }, () => ({ cx: 60 + rnd() * (W - 120), cy: 250 + rnd() * (H - 290), ph: rnd() * 9, sp: 0.15 + rnd() * 0.2, x: 0, y: 0, on: 0 })),
      buddyHop: 2 + rnd() * 4,
    };
    const spawnFish = () => {
      for (let tries = 0; tries < 200; tries++) {
        const x = 24 + rnd() * (W - 48), y = 214 + rnd() * (H - 240);
        if (!openAt(x, y) || HIDDEN.some(([hx, hy, hw, hh]) => x > hx && x < hx + hw && y > hy && y < hy + hh)) continue;
        if (sim.cats.some((c) => Math.hypot(c.x - x, c.y - y) < 90)) continue;
        if (sim.fish.some((f) => Math.hypot(f.x - x, f.y - y) < 80)) continue;
        sim.fish.push({ x: Math.round(x), y: Math.round(y), t: rnd() * 2 }); return;
      }
    };
    for (let i = 0; i < FISH_ON_MAP; i++) spawnFish();

    /** the autopilot: walks the distance field to the nearest fish (by path, not by air) */
    const pilotPlan = planner();
    const pilot = () => {
      const f = sim.fish.reduce((b, f) => (!b || Math.hypot(f.x - hero.x, f.y - hero.y) < Math.hypot(b.x - hero.x, b.y - hero.y) ? f : b), null);
      if (!f) return { x: 0, y: 0, jump: false };
      const dx = f.x - hero.x, dy = f.y - hero.y, d = Math.hypot(dx, dy) || 1;
      const v = d < 20 ? { x: dx / d, y: dy / d } : pilotPlan(hero.x, hero.y, f.x, f.y, 1 / 60) ?? { x: dx / d, y: dy / d };
      return { x: v.x, y: v.y, jump: hero.blockedT > 0.3 };
    };
    const buddyPlan = planner();

    sim.step = (dt, input) => {
      sim.t += dt;
      // --- the hero
      let ix = input.x, iy = input.y;
      const len = Math.hypot(ix, iy); if (len > 1) { ix /= len; iy /= len; }
      if (input.jumpPressed && hero.jump(len > 0.1 && Math.hypot(hero.vx, hero.vy) > 80)) { SFX.jump(); if (rnd() < 0.5) buddy.jump(false); }
      const wall = hero.move(dt, ix * SPEED, iy * SPEED * 0.85);          // a touch slower up and down: the lawn recedes
      hero.blockedT = wall && len > 0.1 ? hero.blockedT + dt : 0;
      if (hero.physics(dt, input.jumpHeld)) SFX.land();
      hero.rest(dt, 5, 12);
      // --- the buddy: trails the hero, steps aside round what blocks it, hops now and then, sits, dozes
      const tx = hero.x + (hero.side === 'left' ? 46 : -46), ty = hero.y + 6;   // its place: a cat's width behind
      const dx = tx - buddy.x, dy = ty - buddy.y, d = Math.hypot(dx, dy);
      let bx = 0, by = 0;
      if (d > 26) {
        const sp = Math.min(COMP_SPEED, d * 2.2), v = d < 48 ? { x: dx / d, y: dy / d } : buddyPlan(buddy.x, buddy.y, tx, ty, dt) ?? { x: dx / d, y: dy / d };
        bx = v.x * sp; by = v.y * sp;
      }
      // never on top of the hero (both cats always seen): walked into, the buddy steps out of the way
      const hx = buddy.x - hero.x, hy = (buddy.y - hero.y) * 1.6, hd = Math.hypot(hx, hy);
      if (hd < 46) { const k = COMP_SPEED / Math.max(1, hd); bx = (hd > 1 ? hx : (hero.side === 'left' ? 1 : -1)) * k; by = (hd > 1 ? hy / 1.6 : 0) * k; }
      const bwall = buddy.move(dt, bx, by);
      buddy.blockedT = bwall && d > 26 ? buddy.blockedT + dt : 0;
      if (d > 300 && bwall) buddy.jump(true);
      sim.buddyHop -= dt;
      if (sim.buddyHop < 0) { sim.buddyHop = 4 + rnd() * 6; if (d < 80 && buddy.state !== 'sleep') buddy.jump(false); }
      buddy.physics(dt, true);
      buddy.rest(dt, 3, 9);
      for (const c of sim.cats) c.poseT += dt;
      // --- fish: either cat picks them up
      for (let i = sim.fish.length - 1; i >= 0 && !sim.won; i--) {
        const f = sim.fish[i]; f.t += dt;
        const by = sim.cats.find((c) => c.h < 20 && Math.hypot(c.x - f.x, c.y - 2 - f.y) < PICK_R);
        if (!by) continue;
        sim.fish.splice(i, 1); sim.score++; SFX.collect();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; sim.sparks.push({ x: f.x, y: f.y - 6, vx: Math.cos(a) * 70, vy: Math.sin(a) * 50 - 30, t: 0 }); }
        if (sim.score >= GOAL && !sim.won) { sim.won = true; sim.wonT = 0; SFX.fanfare(); hero.jump(true); buddy.jump(true); }
        else spawnFish();
      }
      if (sim.won) { sim.wonT += dt; if (sim.wonT % 1.2 < dt) { hero.jump(false); buddy.jump(false); } }
      for (let i = sim.sparks.length - 1; i >= 0; i--) { const s = sim.sparks[i]; s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 160 * dt; if (s.t > 0.55) sim.sparks.splice(i, 1); }
      // --- life: butterflies wander, petals fall from the blossom, the water glints
      for (const b of sim.butterflies) {
        const u = sim.t * b.sp + b.ph;
        b.x = b.cx + Math.sin(u * 1.3) * b.ax + Math.sin(u * 3.1) * 8; b.y = b.cy + Math.sin(u * 0.9 + 1) * b.ay; b.alt = 22 + Math.sin(u * 5) * 5;
        // a sleeping cat is not disturbed; a moving one sends them off a little
        for (const c of sim.cats) { const ex = b.x - c.x, ey = b.y - c.y, e = Math.hypot(ex, ey); if (e < 40 && c.state === 'walk') { b.cx += (ex / (e || 1)) * 30 * dt; b.cy += (ey / (e || 1)) * 30 * dt; } }
        b.cx = Math.max(60, Math.min(W - 60, b.cx)); b.cy = Math.max(240, Math.min(H - 40, b.cy));
      }
      for (const p of sim.petals) {
        p.t += dt;
        if (p.t < 0) continue;
        if (p.ground === 0) { p.x = BLOSSOM.x + 8 + rnd() * (BLOSSOM.w - 16); p.y = BLOSSOM.y + 20 + rnd() * 50; p.ground = 240 + rnd() * 70; p.t = 0; }
        if (p.y < p.ground) { p.y += 16 * dt; p.x += Math.sin(p.t * 2.2 + p.ph) * 14 * dt + 6 * dt; }
        else if (p.t > 9) { p.ground = 0; p.t = -rnd() * 3; }
      }
      // at the garden gate (the way to the levels): the front-end shows the prompt and switches scenes
    const gate = (G.GATES ?? (G.GATE ? [G.GATE] : [])).find((g) => hero.x > g.x - 4 && hero.x < g.x + g.w + 4 && hero.y < 206 && !hero.air);
    sim.atGate = gate ? (gate.level ?? true) : null;                 // the level id behind the gate the hero stands in
    // the camera: ease toward the hero (and where she is heading), never past the yard's edges
      {
        const c = sim.cam, tx = hero.x + hero.vx * 0.35 - VW / 2, ty = hero.y - 30 - hero.h * 0.3 + hero.vy * 0.3 - VH / 2;
        const k = 1 - Math.exp(-dt * 4);
        c.fx += (tx - c.fx) * k; c.fy += (ty - c.fy) * k;
        c.fx = Math.max(0, Math.min(W - VW, c.fx)); c.fy = Math.max(0, Math.min(H - VH, c.fy));
        c.x = Math.round(c.fx); c.y = Math.round(c.fy);
      }
      // the afternoon follows the fish: each one moves the sun lower
      sim.phase += (Math.min(1, sim.score / GOAL) - sim.phase) * Math.min(1, dt * 0.6);
      for (const f of sim.fireflies) {
        const u = sim.t * f.sp + f.ph;
        f.x = f.cx + Math.sin(u * 1.7) * 30 + Math.sin(u * 4.3) * 6; f.y = f.cy + Math.sin(u * 1.1 + 2) * 18;
        f.on = Math.sin(u * 6.5) > 0.2 ? 1 : 0;                            // they blink
      }
      for (const g of sim.glints) { g.t += dt; if (g.t > 0.5 || g.i === 0) { g.t = -rnd() * 0.8; g.i = 2 * Math.floor(rnd() * (CRESTS.length / 2)); } }
    };
    sim.pilot = pilot;
    return sim;
  }
  return { createSim, Cat, blocked };
}
