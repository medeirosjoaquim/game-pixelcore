// @ts-check
// Level 2, THE NIGHT ALLEY: a side-view run from the yard's second door to the glowing fish vending machine at the
// far end. Data only (no renderer): the solids, what each one IS (alley.js draws that), the fish, the neon, the start
// and the way home. px, y down. Same rules as the forest (side.js): run, jump, climb walls.
//
// Cut to the ART (art/alley/*.png, sizes in art/alley/sizes.json): the street's walk line is its pavement top (4 px
// under the picture's top); a crate is 32 tall, a box pile 38, a stack of two crates 48 (hops), the dumpster 72 (a
// climb: taller than a jump); a BUILDING is brick under a concrete cap, its left face (with the drainpipe) is the one
// you climb up. The drains are ≤ 90 px: a running jump clears ~110.
// Left to right: a warm-up with a crate, a drain, the dumpster and a box pile, building A to climb (fish on its roof),
// a drop, a stack of crates, a second drain, building B, a crate and a third drain, building C (the tallest; two AC
// units on its face are steps), a last street of rats, and the vending machine.
export const ALLEY = (() => {
  const W = 4160, H = 512, CELL = 8, G = 448;
  const street = (x, w) => ({ kind: 'street', x, y: G, w, h: H - G });
  /** @type {{ kind: string, x: number, y: number, w: number, h: number, oneway?: boolean }[]} */
  const shapes = [
    street(0, 620), street(700, 550), street(1650, 400), street(2140, 360), street(2780, 300), street(3160, 1000),
    { kind: 'building', x: 1250, y: G - 150, w: 400, h: H - G + 150 },
    { kind: 'building', x: 2500, y: G - 130, w: 280, h: H - G + 130 },
    { kind: 'building', x: 3240, y: G - 170, w: 300, h: H - G + 170 },          // C: the tallest (two AC units are its steps)
    { kind: 'crate', x: 300, y: G - 32, w: 40, h: 32 },
    { kind: 'dumpster', x: 830, y: G - 72, w: 92, h: 72 },
    { kind: 'boxes', x: 1040, y: G - 38, w: 44, h: 38 },
    { kind: 'crates', x: 1820, y: G - 48, w: 44, h: 48 },
    { kind: 'crate', x: 2260, y: G - 32, w: 40, h: 32 },
    { kind: 'crate', x: 2860, y: G - 32, w: 40, h: 32 },
    { kind: 'boxes', x: 3660, y: G - 38, w: 44, h: 38 },
    // AC units bolted to the walls: one-way ledges (jump up through them), fish on top
    { kind: 'ac', x: 480, y: G - 64, w: 46, h: 6, oneway: true }, { kind: 'ac', x: 1960, y: G - 64, w: 46, h: 6, oneway: true },
    { kind: 'ac', x: 2040, y: G - 120, w: 46, h: 6, oneway: true },
    { kind: 'ac', x: 3176, y: G - 64, w: 46, h: 6, oneway: true }, { kind: 'ac', x: 3186, y: G - 120, w: 46, h: 6, oneway: true },
  ];
  const GW = W / CELL, GH = H / CELL, solid = new Uint8Array(GW * GH);
  for (const s of shapes) {
    const one = !!s.oneway;                                 // one-way: only its top row of cells, marked 2 (side.js)
    for (let cy = Math.floor(s.y / CELL); cy < (one ? Math.floor(s.y / CELL) + 1 : Math.ceil((s.y + s.h) / CELL)); cy++)
      for (let cx = Math.floor(s.x / CELL); cx < Math.ceil((s.x + s.w) / CELL); cx++) if (cx >= 0 && cy >= 0 && cx < GW && cy < GH && solid[cy * GW + cx] !== 1) solid[cy * GW + cx] = one ? 2 : 1;
  }
  /** neon on the walls behind the play plane: [art, x, y (top-left)], each with a light of its colour (alley.js) */
  const neon = [
    ['sign_fish', 110, 300], ['sign_kanji', 470, 318], ['sign_round', 640, 350], ['tube', 760, 330],
    ['bulbs', 1080, 300], ['sign_kanji', 1330, 188], ['sign_fish', 1500, 200], ['tube', 1720, 330],
    ['sign_round', 1960, 340], ['bulbs', 2160, 300], ['sign_kanji', 2380, 312], ['sign_fish', 2580, 210],
    ['bulbs', 2840, 300], ['tube', 3100, 320], ['sign_round', 3600, 330], ['sign_kanji', 3820, 300],
  ];
  const fish = [
    [150, 430], [320, 390], [503, 362], [660, 400], [870, 350], [1062, 380], [1330, 270], [1450, 270], [1580, 270],
    [1740, 430], [1842, 370], [2063, 306], [2280, 390], [2600, 290], [2700, 290], [2880, 390], [3000, 430],
    [3120, 400], [3209, 310], [3330, 250], [3460, 250], [3682, 380], [3860, 430],
  ];
  /** rats scurrying along the street */
  const enemies = [[560, G], [1150, G], [2350, G], [2980, G], [3420, G - 170], [3840, G]].map(([x, y]) => ({ kind: 'rat', h: 18, x, y }));   // one on building C's roof
  return { W, H, CELL, G, shapes, solid, fish, neon, enemies, vending: [3970, G], start: [80, G], exit: [3945, 380, 110, 70] };
})();
