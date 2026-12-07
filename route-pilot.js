// @ts-check
// A scripted autopilot for levels a "run right" pilot can't play (the vertical rooftops): it follows the map's
// `route`, a list of steps, giving side.js the same inputs a player would. Used by ?demo=1 and by the Node checks.
//
//   ['go', x]           walk to x (run if ['go', x, 'run'])
//   ['up', y?]          hold ↑: grab the ladder / wall in front and climb it to its top (done when off it), or on a
//                       ladder up to y (then a 'go' steps off sideways onto the floor there)
//   ['jump', dir, t]    jump, holding dir (−1 / 0 / 1) and the button for t s (default 0.4); done on landing or a grab
//   ['grab', dir]       jump toward a wall and push into it until the cat grabs it (then ['up'] climbs it)
//   ['walljump', dir]   on a wall: kick off it, steering dir; done when touching the next wall or landing
//   ['wait', t]         stand still t s
//
/** @param {any} level the side.js level @param {any[]} route */
export function routePilot(level, route) {
  let i = 0, t = 0, phase = 0;
  const next = () => { i++; t = 0; phase = 0; };
  return () => {
    const h = level.hero, inp = { x: 0, up: false, down: false, jumpPressed: false, jumpHeld: false, run: false };
    const s = route[i]; if (!s) return inp;
    t += 1 / 60;
    switch (s[0]) {
      case 'go': {
        const dx = s[1] - h.x;
        if (Math.abs(dx) < 3 && h.grounded) { if (Math.abs(h.vx) < 20) next(); break; }
        if (h.grounded && Math.abs(h.vx) < 1 && t > 0.3) { next(); break; }        // walked into a wall: as far as it goes
        inp.x = Math.abs(dx) < 3 ? 0 : Math.sign(dx); inp.run = s[2] === 'run';
        // an enemy in the way: swat it, as a player would
        const foe = level.enemies.some((e) => e.alive && (e.x - h.x) * inp.x > 10 && (e.x - h.x) * inp.x < 44 && Math.abs(e.y - h.y) < 10);
        if (foe && h.grounded) inp.attackPressed = true;                         // swat it (side.js: the paw swipe)
        break;
      }
      case 'up':                                       // ['up', y]: stop at y (on a ladder: the next step's ← / → steps off)
        inp.up = !(s[1] !== undefined && h.ladder && h.y <= s[1]);
        if (!inp.up) { next(); break; }
        if (h.ladder || h.climb) phase = 1; else if (phase === 1 || t > 6) next();
        break;
      case 'jump':
        inp.x = s[1]; inp.jumpHeld = t < (s[2] ?? 0.4); inp.jumpPressed = phase === 0; inp.run = !!s[3];
        if (phase === 0) phase = 1; else if (!h.grounded) phase = 2;
        if (phase === 2 && (h.grounded || h.climb || h.ladder) || t > 4) next();
        break;
      case 'grab':
        inp.x = s[1]; inp.jumpHeld = true; inp.jumpPressed = phase === 0; phase = 1;
        if (h.climb || t > 3) next();
        break;
      case 'walljump':
        inp.x = s[1]; inp.jumpHeld = true; inp.jumpPressed = phase === 0;
        if (phase === 0) phase = 1; else if (t > 0.15) phase = 2;
        if (phase === 2 && (h.grounded || h.climb || h.wallT > 0) || t > 3) next();
        break;
      case 'wait': if (t >= s[1]) next(); break;
      default: next();
    }
    return inp;
  };
}
