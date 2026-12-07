// @ts-check
// Side-view levels, with no renderer: a cat on a tile grid with the user's game's Mario-style jump, and CLIMBING.
//
//   const level = createSideLevel(L);          // L: { W, H, CELL, solid: Uint8Array (1 = solid), fish: [[x, y]…],
//                                              //      start: [x, y], exit: [x, y, w, h] }  — px, y down
//   level.step(1 / 60, { x, up, down, jumpPressed, jumpHeld });
//   level.hero → { x, y (feet), vx, vy, state, side, climb, grounded, … }   draw it any way you like
//
// THE CAT is a 20 × 28 px box that moves ONE PX AT A TIME per axis against the grid (no tunnelling), with:
//   walk / RUN   walks at RUN px/s; holding RUN (Shift) builds up — over SPRINT_RAMP s, like Mario's run meter — to
//                SPRINT px/s. Brakes harder than it speeds up; reversing above walk speed SKIDS (dust, a slower turn).
//                In the air the speed you took off with is kept (no speeding up past it) and turning is harder at speed.
//   jump         speed feeds the jump: higher with speed (JUMP_V_RUN at full sprint) and, carried by the momentum, far
//                longer — a full-speed jump clears gaps a walking jump can't
//   jump         an instant impulse; weak gravity while rising with jump held (≤ MAX_HOLD s), strong once released
//                or falling; a terminal speed; a bonus on the run; coyote time and a jump buffer (forgiving)
//   corners      a jump that clips a ceiling corner by ≤ 4 px slides round it; a run that meets a 1–4 px lip hops it
//   CLIMB        push into a tall wall in the air (or press ↑ at it on the ground) to grab it; ↑ / ↓ climb, ↔ away lets
//                go, jump kicks off the wall (a wall jump). At the top the cat PULLS UP onto the ledge by itself.
//   falling off  a pit sends the cat back to the last safe ground it stood on
//   ONE-WAY      cells marked 2 in the grid: jump up through them, land on top; ↓ + jump drops through
//   LADDERS      cells marked 3 (4 = its top rung: a ladder you can also stand on, like a one-way). ↑ in front of a
//                ladder (on the ground or in mid-air) grabs it, ↓ on its top climbs down onto it; on it ↑ / ↓ climb,
//                no gravity, centred on it; at the top the cat steps off onto the top rung; ← / → at a floor the ladder
//                passes steps off onto it; jump hops off (← / → aim it)
//   wall jump    jump while touching a wall in the air (or up to WALL_GRACE s after leaving it) kicks off it, as in
//                Micro Mages (../rea/micromages/measure/PHYSICS.md) — no need to grab it first
//   landings     a long fall at terminal speed lands HARD: a small bounce, dust, a screen shake (Micro Mages' hard
//                landing); every landing and take-off puffs dust; a ceiling bump starts the fall at once
//   ATTACK       a paw swipe (attackPressed): wind-up, strike, recover (ATTACK_T s); an enemy in reach in front is
//                swatted (it tumbles away). On the ground or in the air.
//   ENEMIES      L.enemies [{ kind, x, y }]: they patrol, turn at walls and edges; land on one = STOMP (it is squashed,
//                the cat bounces — hold jump to bounce higher); touch one from the side = knocked back, a fish lost
//                (it goes back to where it was found), a moment of blinking safety. No dying: it is a cat game.
// Feedback for the renderer: level.dust (particles), level.shake (px, decays), level.events (this step's names).
// THE BUDDY retraces the hero's own path 0.5 s behind (every pose, climb and jump), so it can never get stuck.

export const SIDE = {
  BODY_W: 20, BODY_H: 28,
  RUN: 150, ACCEL: 900, BRAKE: 1400, AIR: 0.85,          // air control near full, as in Micro Mages (was .6)
  SPRINT: 250, SPRINT_ACCEL: 260, SPRINT_RAMP: 0.45, SKID: 700,
  JUMP_V: 330, JUMP_V_RUN: 50, GRAVITY_HOLD: 750, GRAVITY_FALL: 1300, MAX_FALL: 475, MAX_HOLD: 0.4,
  COYOTE: 0.08, BUFFER: 0.12,
  MIN_CLIMB_HEIGHT: 64,             // exposed vertical face in px; low obstacles are hops
  CLIMB_UP: 80, CLIMB_DOWN: 120, LADDER_UP: 95, LADDER_DOWN: 150, WALL_JUMP_X: 190, WALL_JUMP_LOCK: 0.16, WALL_GRACE: 0.06,
  HARD_FALL: 0.32, HARD_BOUNCE: 150, CEIL_BUMP: 40, DROP: 0.22,
  STOMP_V: 300, ENEMY_RUN: 34, ENEMY_RANGE: 90, HURT_KICK_X: 170, HURT_KICK_Y: 220, HURT_SAFE: 1.3,
  ATTACK_T: 0.3, ATTACK_ON: 0.07, ATTACK_OFF: 0.2, ATTACK_REACH: 34, ATTACK_CD: 0.12,   // the paw swipe (s, px)
  BUDDY_LAG: 30,                    // ticks the buddy trails the hero
  BUDDY_GAP: 40, BUDDY_HISTORY: 600, // px it keeps from the hero (a cat is ~48 wide); ticks of trail kept to step back along
};

/**
 * @param {{ W: number, H: number, CELL: number, solid: Uint8Array, fish: number[][], start: number[], exit: number[] }} L
 * @param {{ jump?: () => void, land?: () => void, collect?: () => void, climb?: () => void, fall?: () => void }} [sfx]
 */
export function createSideLevel(L, sfx = {}) {
  const { W, H, CELL, solid } = L, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL);
  const S = SIDE;
  /** is any px of the box solid? (outside the level: the sides and the top are walls, below is a pit) */
  const hit = (x, y, w, h) => {
    if (x < 0 || x + w > W || y < -64) return true;
    for (let cy = Math.max(0, Math.floor(y / CELL)); cy <= Math.floor((y + h - 1) / CELL); cy++) {
      if (cy >= GH) continue;
      for (let cx = Math.floor(x / CELL); cx <= Math.floor((x + w - 1) / CELL); cx++) if (solid[cy * GW + cx] === 1) return true;
    }
    return false;
  };
  /** the feet (box bottom row y-1 → y) would step onto the top row of a one-way cell */
  const onewayAt = (x, y) => {
    if (y < 0 || y % CELL !== 0) return false;
    const cy = y / CELL; if (cy >= GH) return false;
    for (let cx = Math.max(0, Math.floor((x - (S.BODY_W >> 1)) / CELL)); cx <= Math.min(GW - 1, Math.floor((x + (S.BODY_W >> 1) - 1) / CELL)); cx++) if (solid[cy * GW + cx] === 2 || solid[cy * GW + cx] === 4) return true;
    return false;
  };
  /** the centre x of the ladder at the point (x, y), or null: a ladder is a run of 3 / 4 cells in one row */
  const ladderAt = (x, y) => {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return null;
    const isL = (c) => c >= 0 && c < GW && (solid[cy * GW + c] === 3 || solid[cy * GW + c] === 4);
    if (!isL(cx)) return null;
    let a = cx, b = cx; while (isL(a - 1)) a--; while (isL(b + 1)) b++;
    return ((a + b + 1) * CELL) / 2;
  };
  /** is anything (solid, or a one-way top) under these feet? */
  const standing = (x, y) => boxHit(x, y + 1) || (hero.dropT <= 0 && onewayAt(x, y));
  const hw = S.BODY_W >> 1;
  /** the hero's box at feet (x, y) */
  const boxHit = (x, y) => hit(x - hw, y - S.BODY_H, S.BODY_W, S.BODY_H);

  const hero = {
    x: L.start[0], y: L.start[1], rx: 0, ry: 0, vx: 0, vy: 0, side: 1,
    state: 'idle', grounded: true, climb: 0,                      // climb: the wall's side (-1 left, +1 right), 0 = not
    coyote: 0, buffer: 0, holdT: 0, lock: 0, idleT: 0, poseT: 0, safe: [L.start[0], L.start[1]],
    ladder: 0, atkT: 0, atkCd: 0, dropT: 0, wallT: 0, wallSide: 0, fallT: 0, hurtT: 0, runT: 0, skid: false, airTop: S.RUN,
  };
  const level = {
    hero, fish: L.fish.map(([x, y], i) => ({ x, y, t: (i * 0.37) % 2, got: false })),
    got: 0, done: false, t: 0,
    /** the buddy: the hero's pose some ticks ago */
    buddy: { x: hero.x - S.BUDDY_GAP, y: hero.y, state: 'idle', side: 1, climb: 0, poseT: 0 },   // starts a gap behind (both seen)
    trail: /** @type {any[]} */ ([]),
    sparks: /** @type {{ x: number, y: number, vx: number, vy: number, t: number }[]} */ ([]),
    dust: /** @type {{ x: number, y: number, vx: number, vy: number, t: number, life: number }[]} */ ([]),
    shake: 0, events: /** @type {string[]} */ ([]),
    enemies: (L.enemies ?? []).map((e, i) => ({ kind: e.kind, x: e.x, y: e.y, h: e.h ?? 18, x0: e.x, range: e.range ?? S.ENEMY_RANGE, dir: i % 2 ? 1 : -1, alive: true, t: 0, deadT: 0 })),
    falls: 0, stomps: 0, hurts: 0, swipes: 0,
  };
  /** a puff of n dust motes at the feet */
  const puff = (x, y, n, spread = 1) => { for (let k = 0; k < n; k++) { const a = (k / Math.max(1, n - 1) - 0.5) * Math.PI * 0.9; level.dust.push({ x: x + (k - n / 2) * 2, y: y - 1, vx: Math.sin(a) * 60 * spread, vy: -15 - Math.random() * 25, t: 0, life: 0.35 + Math.random() * 0.2 }); } };
  const setState = (s) => { if (s !== hero.state) { hero.state = s; hero.poseT = 0; } };

  /** move px by px on one axis; returns the sign of the wall it met (0 = none) */
  function moveX(dx) {
    hero.rx += dx; let n = Math.trunc(hero.rx); hero.rx -= n;
    for (const s = Math.sign(n); n !== 0; n -= s) {
      if (!boxHit(hero.x + s, hero.y)) { hero.x += s; continue; }
      // a low lip (1–4 px) on the ground is stepped onto
      const lip = hero.grounded ? [1, 2, 3, 4].find((d) => !boxHit(hero.x + s, hero.y - d)) : undefined;
      if (lip !== undefined) { hero.y -= lip; hero.x += s; continue; }
      hero.rx = 0; return s;
    }
    return 0;
  }
  function moveY(dy) {
    hero.ry += dy; let n = Math.trunc(hero.ry); hero.ry -= n;
    for (const s = Math.sign(n); n !== 0; n -= s) {
      if (!boxHit(hero.x, hero.y + s) && !(s > 0 && hero.dropT <= 0 && onewayAt(hero.x, hero.y))) { hero.y += s; continue; }
      if (s < 0) {                                                // a ceiling corner clipped by ≤ 4 px: slide round it
        const d = [1, -1, 2, -2, 3, -3, 4, -4].find((k) => !boxHit(hero.x + k, hero.y + s));
        if (d !== undefined) { hero.x += d; hero.y += s; continue; }
      }
      hero.ry = 0; return s;
    }
    return 0;
  }
  /** real terrain in the box (not the level's own edges: those stop you, but there is nothing there to climb) */
  const terrain = (x, y, w, h) => {
    for (let cy = Math.max(0, Math.floor(y / CELL)); cy <= Math.min(GH - 1, Math.floor((y + h - 1) / CELL)); cy++)
      for (let cx = Math.max(0, Math.floor(x / CELL)); cx <= Math.min(GW - 1, Math.floor((x + w - 1) / CELL)); cx++) if (solid[cy * GW + cx] === 1) return true;
    return false;
  };
  const sideHit = (side, dy) => terrain(hero.x + side - hw, hero.y - dy - S.BODY_H, S.BODY_W, S.BODY_H);
  /** wall contact for a kick-off, with at least 7 px of clearance from the feet to the lip */
  const wallAt = (side) => sideHit(side, 0) && sideHit(side, 6);

  const minClimbRows = Math.ceil(S.MIN_CLIMB_HEIGHT / CELL);
  /** Count exposed cells above and below contact, so a tall wall can be caught near its lip. */
  const canClimb = (side) => {
    const cx = Math.floor((hero.x + (side > 0 ? hw : -hw - 1)) / CELL);
    if (cx < 0 || cx >= GW || cx - side < 0 || cx - side >= GW) return false;
    const exposed = (row) => row >= 0 && row < GH && solid[row * GW + cx] === 1 && solid[row * GW + cx - side] !== 1;
    const last = Math.min(GH - 1, Math.floor((hero.y - 7) / CELL));
    for (let row = Math.max(0, Math.floor((hero.y - S.BODY_H) / CELL)); row <= last; row++) {
      if (!exposed(row)) continue;
      let top = row, bottom = row;
      while (bottom - top + 1 < minClimbRows && exposed(top - 1)) top--;
      while (bottom - top + 1 < minClimbRows && exposed(bottom + 1)) bottom++;
      if (bottom - top + 1 >= minClimbRows) return true;
      row = bottom;
    }
    return false;
  };

  level.step = (dt, inp) => {
    level.t += dt; hero.poseT += dt; level.buddy.poseT += dt;
    const ix = inp.x, wasGrounded = hero.grounded;
    level.events.length = 0;
    hero.buffer = inp.jumpPressed ? S.BUFFER : Math.max(0, hero.buffer - dt);
    hero.lock = Math.max(0, hero.lock - dt); hero.dropT = Math.max(0, hero.dropT - dt); hero.hurtT = Math.max(0, hero.hurtT - dt);
    level.shake = Math.max(0, level.shake - dt * 30);
    // ↓ + jump on a one-way top: drop through it
    if (hero.grounded && inp.down && hero.buffer > 0 && !boxHit(hero.x, hero.y + 1) && onewayAt(hero.x, hero.y)) { hero.dropT = S.DROP; hero.buffer = 0; hero.grounded = false; hero.coyote = 0; hero.y += 1; }

    // ---- a LADDER: ↑ in front of one grabs it (also in the air), ↓ on its top climbs down onto it
    if (!hero.ladder && !hero.climb && hero.lock <= 0 && hero.hurtT < S.HURT_SAFE - 0.3) {
      const mid = inp.up ? ladderAt(hero.x, hero.y - 14) ?? ladderAt(hero.x, hero.y - 2) : null;
      const below = !mid && inp.down && !inp.jumpPressed && hero.grounded ? ladderAt(hero.x, hero.y + 2) : null;
      const lx = mid ?? below;
      if (lx !== null && !boxHit(lx, hero.y + (below ? 1 : 0))) {
        hero.ladder = 1; hero.x = lx; hero.rx = 0; hero.vx = 0; hero.vy = 0; hero.grounded = false; hero.coyote = 0;
        if (below) { hero.y += 1; hero.dropT = 0.1; }
        setState('ladder'); sfx.climb?.();
      }
    }
    if (hero.ladder) {
      if (hero.buffer > 0) {                                      // hop off (← / → aim it)
        hero.buffer = 0; hero.ladder = 0; hero.vy = -S.JUMP_V * 0.8; hero.vx = ix * S.RUN; hero.airTop = S.RUN; hero.holdT = 0;
        if (ix) hero.side = ix; setState('jump'); sfx.jump?.(); level.events.push('ladderjump');
      } else {
        // ← / → (and no ↑ / ↓) beside a floor the ladder passes (within 3 px): step off onto it
        const floor = ix && !inp.up && !inp.down ? [0, -1, 1, -2, 2, -3, 3].find((d) => !boxHit(hero.x, hero.y + d) && standing(hero.x, hero.y + d)) : undefined;
        if (floor !== undefined) { hero.y += floor; hero.ry = 0; hero.ladder = 0; hero.grounded = true; hero.vy = 0; hero.side = ix; setState('idle'); }
        const vy = !hero.ladder ? 0 : inp.up ? -S.LADDER_UP : inp.down ? S.LADDER_DOWN : 0;
        hero.vy = vy; hero.vx = 0; if (ix) hero.side = ix;
        if (vy > 0) hero.dropT = Math.max(hero.dropT, 0.05);       // down through the top rung's one-way
        const met = hero.ladder ? moveY(vy * dt) : 0;
        if (!hero.ladder) { /* stepped off */ }
        else if (vy > 0 && met > 0) { hero.ladder = 0; hero.grounded = true; setState('idle'); }          // reached the floor
        else if (vy < 0 && ladderAt(hero.x, hero.y - 1) === null) {                                  // past the top: step off
          hero.y = Math.ceil(hero.y / CELL) * CELL; hero.ry = 0; hero.ladder = 0; hero.vy = 0;
          hero.grounded = standing(hero.x, hero.y); setState('idle');
        } else if (vy > 0 && ladderAt(hero.x, hero.y - 4) === null) { hero.ladder = 0; setState('fall'); }   // off its foot
        else setState('ladder');
      }
    }
    if (hero.climb) {
      // ---- on a wall: no gravity, ↑ / ↓ along it
      const side = hero.climb;
      if (hero.buffer > 0) {                                      // kick off the wall
        hero.buffer = 0; hero.climb = 0; hero.vx = -side * S.WALL_JUMP_X; hero.airTop = S.WALL_JUMP_X; hero.vy = -S.JUMP_V * 0.92; hero.holdT = 0;
        hero.lock = S.WALL_JUMP_LOCK; hero.side = -side; setState('jump'); sfx.jump?.(); puff(hero.x + side * 8, hero.y - 10, 4, 0.6); level.events.push('walljump');
      } else if (ix === -side) { hero.climb = 0; hero.vx = -side * 40; setState('fall'); }   // let go
      else {
        const vy = inp.up ? -S.CLIMB_UP : inp.down ? S.CLIMB_DOWN : 0;
        hero.vy = vy; hero.vx = 0;
        const met = moveY(vy * dt);
        if (inp.down && met > 0) { hero.climb = 0; hero.grounded = true; setState('idle'); }     // reached the ground
        else if (!canClimb(side)) {
          // the wall ended above: PULL UP onto the ledge — the lowest place beside the wall the body fits
          for (let up = 0; up <= S.BODY_H + 6; up++) {
            const nx = hero.x + side * (hw + 6), ny = hero.y - up;           // well onto the ledge, not on its lip
            if (!boxHit(nx, ny)) { hero.x = nx; hero.y = ny; break; }
          }
          hero.climb = 0; hero.vy = 0;
          hero.grounded = standing(hero.x, hero.y);
          setState(hero.grounded ? 'idle' : 'fall');
        } else setState('climb');
      }
    }
    if (!hero.climb && !hero.ladder) {
      // ---- run
      // RUN held on the ground while moving builds the run meter (runT); its top speed opens up as it fills
      const sprinting = !!inp.run && ix !== 0;
      if (hero.grounded) hero.runT = sprinting && Math.sign(hero.vx) === ix ? Math.min(S.SPRINT_RAMP, hero.runT + dt) : Math.max(0, hero.runT - dt * 2);
      const top = hero.grounded ? S.RUN + (S.SPRINT - S.RUN) * (hero.runT / S.SPRINT_RAMP) * (sprinting ? 1 : 0)
        : Math.max(S.RUN, hero.airTop);                                  // in the air: the take-off speed is the limit
      const want = hero.lock > 0 ? hero.vx : ix * top;
      const reversing = want !== 0 && hero.vx !== 0 && Math.sign(want) !== Math.sign(hero.vx);
      hero.skid = hero.grounded && reversing && Math.abs(hero.vx) > S.RUN * 1.05;
      let rate = want === 0 || reversing ? S.BRAKE : Math.abs(hero.vx) >= S.RUN ? S.SPRINT_ACCEL : S.ACCEL;
      if (hero.skid) rate = S.SKID;                                      // a skid: a slower turn from a run
      if (!hero.grounded) rate *= S.AIR * (reversing ? S.RUN / Math.max(S.RUN, Math.abs(hero.vx)) : 1);   // harder to turn at speed
      if (!hero.grounded && want === 0) rate = 120;                      // let go in the air: the momentum carries
      if (hero.lock <= 0) hero.vx += Math.max(-rate * dt, Math.min(rate * dt, want - hero.vx));
      if (hero.skid && Math.random() < 0.5) puff(hero.x - Math.sign(hero.vx) * 6, hero.y, 1, 0.4);
      if (hero.grounded) hero.airTop = Math.abs(hero.vx);
      if (ix) hero.side = ix;
      const wall = moveX(hero.vx * dt);
      if (wall) hero.vx = 0;
      // ---- jump (coyote time + buffer), variable height
      hero.coyote = hero.grounded ? S.COYOTE : Math.max(0, hero.coyote - dt);
      if (hero.buffer > 0 && hero.coyote > 0) {
        hero.buffer = 0; hero.coyote = 0; hero.grounded = false; hero.holdT = 0;
        // speed feeds the jump: up to JUMP_V_RUN more at full sprint (a little already at a walk)
        const speed = Math.min(1, Math.max(0, (Math.abs(hero.vx) - S.RUN * 0.5) / (S.SPRINT - S.RUN * 0.5)));
        hero.vy = -(S.JUMP_V + S.JUMP_V_RUN * speed); hero.airTop = Math.max(S.RUN, Math.abs(hero.vx)); setState('jump'); sfx.jump?.();
        puff(hero.x, hero.y, 5, 0.7); level.events.push('jump');
      } else if (hero.buffer > 0 && !hero.grounded && hero.wallT > 0 && hero.lock <= 0) {
        // a wall jump from touching a wall (no grab needed), or just after leaving it (Micro Mages' 3-frame grace)
        const side = hero.wallSide;
        hero.buffer = 0; hero.wallT = 0; hero.vx = -side * S.WALL_JUMP_X; hero.airTop = S.WALL_JUMP_X; hero.vy = -S.JUMP_V * 0.92; hero.holdT = 0;
        hero.lock = S.WALL_JUMP_LOCK; hero.side = -side; setState('jump'); sfx.jump?.(); puff(hero.x + side * 8, hero.y - 10, 4, 0.6); level.events.push('walljump');
      }
      let g = S.GRAVITY_FALL;
      if (hero.vy < 0 && inp.jumpHeld && hero.holdT < S.MAX_HOLD) { g = S.GRAVITY_HOLD; hero.holdT += dt; }
      hero.vy = Math.min(S.MAX_FALL, hero.vy + g * dt);
      hero.fallT = hero.vy >= S.MAX_FALL * 0.97 ? hero.fallT + dt : 0;
      const vyBefore = hero.vy;
      const met = moveY(hero.vy * dt);
      if (met > 0) {
        if (!wasGrounded && hero.fallT >= S.HARD_FALL) {                 // a HARD landing: bounce, dust, a shake
          sfx.land?.(); puff(hero.x, hero.y, 10, 1.4); level.shake = 4; level.events.push('hardland');
          hero.vy = -S.HARD_BOUNCE; hero.grounded = false; hero.holdT = S.MAX_HOLD; hero.fallT = 0;
        } else {
          if (!wasGrounded && vyBefore > 200) { sfx.land?.(); puff(hero.x, hero.y, 6); level.events.push('land'); }
          hero.vy = 0; hero.grounded = true;
        }
      }
      else if (met < 0) { hero.vy = S.CEIL_BUMP; hero.grounded = false; hero.holdT = S.MAX_HOLD; }   // bumped: the fall starts at once
      else hero.grounded = standing(hero.x, hero.y);
      // touching a wall in the air (for the wall jump and its grace)
      if (!hero.grounded && (wallAt(1) || wallAt(-1))) { hero.wallT = S.WALL_GRACE; hero.wallSide = wallAt(1) ? 1 : -1; } else hero.wallT = Math.max(0, hero.wallT - dt);
      // ---- grab a wall: pushing into it in the air, or ↑ at it on the ground
      const side = ix || hero.side;
      if (hero.lock <= 0 && ((!hero.grounded && ix === side) || (inp.up && (ix === side || !ix))) && canClimb(side)) {
        hero.climb = side; hero.side = side; hero.vx = 0; hero.vy = 0; hero.grounded = false; setState('climb'); sfx.climb?.();
      } else if (hero.grounded) {
        setState(Math.abs(hero.vx) > 12 ? 'run' : hero.state === 'sit' || hero.state === 'sleep' ? hero.state : 'idle');
        if (standing(hero.x - hw, hero.y) && standing(hero.x + hw, hero.y)) hero.safe = [hero.x, hero.y];   // both feet on ground: safe
      } else setState(hero.vy < 0 ? 'jump' : 'fall');
    }
    // ---- ATTACK: a paw swipe (on the ground or in the air; not on a wall or a ladder). Wind-up, a strike window
    // (ATTACK_ON–ATTACK_OFF s) that knocks out an enemy within ATTACK_REACH px in front, recovery. Movement goes on
    // (a swipe on the run keeps the run); the pose shows it.
    hero.atkCd = Math.max(0, hero.atkCd - dt);
    if (inp.attackPressed && !hero.atkT && !hero.atkCd && !hero.climb && !hero.ladder) { hero.atkT = 1e-6; level.events.push('swipe'); sfx.swipe?.(); }
    if (hero.atkT) {
      hero.atkT += dt;
      if (hero.atkT >= S.ATTACK_T) { hero.atkT = 0; hero.atkCd = S.ATTACK_CD; }
      else {
        if (hero.grounded) hero.vx *= Math.pow(0.08, dt);                   // a planted swipe: it slows the cat down
        setState('attack');
        if (hero.atkT >= S.ATTACK_ON && hero.atkT <= S.ATTACK_OFF) {
          const x0 = hero.side > 0 ? hero.x : hero.x - S.ATTACK_REACH - hw, x1 = x0 + S.ATTACK_REACH + hw;
          for (const e of level.enemies) {
            if (!e.alive || e.x + 10 < x0 || e.x - 10 > x1 || e.y < hero.y - S.BODY_H - 6 || e.y - e.h > hero.y + 4) continue;
            e.alive = false; e.deadT = 0; e.fly = { vx: hero.side * 140, vy: -230 }; level.swipes++;   // swatted: it tumbles off
            sfx.collect?.(); level.events.push('swat'); level.shake = 2;
            for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; level.sparks.push({ x: e.x, y: e.y - e.h / 2, vx: Math.cos(a) * 90 + hero.side * 40, vy: Math.sin(a) * 60 - 20, t: 0 }); }
          }
        }
      }
    }
    // ---- rest: sit, then sleep
    if (hero.state === 'idle' || hero.state === 'sit' || hero.state === 'sleep') {
      hero.idleT += dt;
      if (hero.idleT > 12) setState('sleep'); else if (hero.idleT > 5) setState('sit');
    } else hero.idleT = 0;
    // ---- a pit: back to safe ground
    if (hero.y > H + 40) { hero.x = hero.safe[0]; hero.y = hero.safe[1]; hero.vx = hero.vy = 0; hero.climb = 0; hero.ladder = 0; level.falls++; sfx.fall?.(); }
    // ---- fish
    for (const f of level.fish) {
      f.t += dt;
      if (!f.got && Math.abs(f.x - hero.x) < 18 && f.y > hero.y - S.BODY_H - 12 && f.y < hero.y + 8) {
        f.got = true; level.got++; sfx.collect?.();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; level.sparks.push({ x: f.x, y: f.y - 6, vx: Math.cos(a) * 70, vy: Math.sin(a) * 50 - 30, t: 0 }); }
      }
    }
    // ---- enemies: patrol, turn at walls and edges; stomp them, or be knocked back by them
    for (const e of level.enemies) {
      e.t += dt;
      if (!e.alive) { e.deadT += dt; if (e.fly) { e.x += e.fly.vx * dt; e.y += e.fly.vy * dt; e.fly.vy += 700 * dt; } continue; }
      const nx = e.x + e.dir * S.ENEMY_RUN * dt, ahead = nx + e.dir * 12;
      const cell = (x, y) => (x < 0 || x >= W || y < 0 || y >= H ? 1 : solid[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]);
      // turn at a wall, an edge, or the end of its beat (ENEMY_RANGE either side of where it started: so it keeps off
      // the ledges a cat lands on)
      if (cell(ahead, e.y - 6) === 1 || !cell(ahead, e.y + 2) || Math.abs(nx - e.x0) > e.range) e.dir = -e.dir; else e.x = nx;
      const dx = hero.x - e.x, top = e.y - e.h;
      if (Math.abs(dx) < 10 + 12 && hero.y > top && hero.y - S.BODY_H < e.y) {
        if (hero.vy > 40 && hero.y - top < 12) {                            // STOMP: from above
          e.alive = false; e.deadT = 0; level.stomps++; hero.vy = -S.STOMP_V; hero.holdT = 0; hero.y = top;
          hero.grounded = false; setState('jump'); sfx.collect?.(); level.events.push('stomp'); level.shake = 2;
          for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; level.sparks.push({ x: e.x, y: e.y - 8, vx: Math.cos(a) * 80, vy: Math.sin(a) * 60 - 20, t: 0 }); }
        } else if (hero.hurtT <= 0 && !hero.climb && !hero.ladder) {                         // touched from the side: knocked back
          const away = Math.sign(dx) || -e.dir;
          hero.vx = away * S.HURT_KICK_X; hero.airTop = S.HURT_KICK_X; hero.vy = -S.HURT_KICK_Y; hero.lock = 0.3; hero.hurtT = S.HURT_SAFE; hero.grounded = false;
          level.hurts++; level.shake = 3; level.events.push('hurt'); sfx.fall?.(); setState('jump');
          const lost = [...level.fish].reverse().find((f) => f.got);           // a fish jumps out: back where it was found
          if (lost) { lost.got = false; level.got--; level.sparks.push({ x: hero.x, y: hero.y - 20, vx: away * 40, vy: -80, t: 0 }); }
        }
      }
    }
    for (let i = level.dust.length - 1; i >= 0; i--) { const d = level.dust[i]; d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.9; d.vy += 40 * dt; if (d.t > d.life) level.dust.splice(i, 1); }
    for (let i = level.sparks.length - 1; i >= 0; i--) { const s = level.sparks[i]; s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 160 * dt; if (s.t > 0.55) level.sparks.splice(i, 1); }
    // ---- the way home
    const [ex, ey, ew, eh] = L.exit;
    level.atExit = hero.x > ex && hero.x < ex + ew && hero.y > ey && hero.y <= ey + eh && hero.grounded;
    // ---- the buddy retraces the hero: the pose BUDDY_LAG ticks ago — but never closer than BUDDY_GAP px (the two cats
    // are always both seen, never one drawn over the other). Too close (the hero stopped, turned back, waits at a
    // wall)? It takes an older pose from the trail instead: one at least BUDDY_GAP away, on something (the ground, a
    // wall, a ladder: never frozen in mid-air). Every place it stands is one the hero stood on, so it never floats
    // or sinks into a wall; turned back on, it backs away along the path.
    level.trail.push({ x: hero.x, y: hero.y, state: hero.state, side: hero.side, climb: hero.climb, ladder: hero.ladder,
      on: hero.grounded || !!hero.climb || !!hero.ladder });
    if (level.trail.length > S.BUDDY_HISTORY) level.trail.shift();
    const T = level.trail, b = level.buddy;
    if (T.length > S.BUDDY_LAG) {
      const far = (p) => Math.hypot(p.x - hero.x, (p.y - hero.y) * 0.8) >= S.BUDDY_GAP;
      let i = T.length - 1 - S.BUDDY_LAG;
      if (!far(T[i])) { let k = i; while (k > 0 && !(far(T[k]) && T[k].on)) k--; i = k; }
      const p = T[i], moved = Math.abs(p.x - b.x) + Math.abs(p.y - b.y) > 0.5, dx = p.x - b.x;
      // standing still: idle (or sitting / asleep with the hero), on a wall or a ladder: that pose, still
      const state = moved ? p.state : p.climb || p.ladder ? p.state : hero.state === 'sit' || hero.state === 'sleep' ? hero.state : p.on ? 'idle' : p.state;
      if (state !== b.state) b.poseT = 0;
      Object.assign(b, p, { state });
      if (moved && Math.abs(dx) > 0.5 && !p.climb && !p.ladder) b.side = Math.sign(dx);   // backing away: it faces where it goes
      if (!moved && !p.climb && !p.ladder) b.side = Math.sign(hero.x - b.x) || b.side;      // waiting: it looks at the hero
    }
  };
  return level;
}
