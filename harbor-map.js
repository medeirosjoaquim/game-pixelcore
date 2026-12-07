// @ts-check
// Level 3, THE HARBOUR AT SUNSET: a side-view run along the piers from the yard's third door to the red fishing boat
// moored at the far end. Data only (no renderer): the solids, what each one IS (harbor.js draws that), the fish, the
// lanterns, the start and the way home. px, y down. Same rules as the other levels (side.js).
//
// Cut to the ART (art/harbor/*.png, sizes in art/harbor/sizes.json): a PIER is the plank deck (its walk line 2 px under
// the deck picture's top) on piles standing in the sea; between the piers is open water (≤ 90 px: a running jump
// clears ~110) — fall in and you're back where you last stood. A QUAY is a stone wall with a plank edge (the left face,
// with the seaweed, is the one you climb). A crate of fish is 28 tall, a stack of crates 46 (hops). The goal: the boat
// moored past the last pier — jump down onto its deck.
// Left to right: the market (a stall), a gap, a stack of crates and the shed, quay A to climb (fish on top), a pier
// with crates, a gap, the net pier with a second stall, quay B, a pier, the fish pier with a third stall and a crate
// stack, quay C (the tallest), the last pier, the boat.
export const HARBOR = (() => {
  const W = 4200, H = 512, CELL = 8, G = 448, SEA = G + 40;  // SEA: the water's surface under the piers
  const pier = (x, w) => ({ kind: 'pier', x, y: G, w, h: H - G });
  /** @type {{ kind: string, x: number, y: number, w: number, h: number, oneway?: boolean }[]} */
  const shapes = [
    pier(0, 560), pier(650, 500), pier(1500, 400), pier(1990, 410), pier(2650, 300), pier(3040, 380), pier(3640, 340),
    { kind: 'quay', x: 1150, y: G - 140, w: 350, h: H - G + 140 },
    { kind: 'quay', x: 2400, y: G - 120, w: 250, h: H - G + 120 },
    { kind: 'quay', x: 3420, y: G - 150, w: 220, h: H - G + 150 },               // C: the tallest, between the last piers
    { kind: 'fishcrate', x: 270, y: G - 28, w: 46, h: 28 },
    { kind: 'crates', x: 780, y: G - 46, w: 50, h: 46 },
    { kind: 'fishcrate', x: 1640, y: G - 28, w: 46, h: 28 },
    { kind: 'crates', x: 1790, y: G - 46, w: 50, h: 46 },
    { kind: 'fishcrate', x: 2780, y: G - 28, w: 46, h: 28 },
    { kind: 'fishcrate', x: 3110, y: G - 28, w: 46, h: 28 },
    { kind: 'crates', x: 3300, y: G - 46, w: 50, h: 46 },
    { kind: 'boat', x: 4025, y: G + 10, w: 126, h: 18 },      // its deck (the picture is drawn round it)
    // the market stalls' striped awnings: one-way (jump up onto them; harbor.js draws the stall under its awning)
    { kind: 'awning', x: 368, y: G - 64, w: 92, h: 6, oneway: true }, { kind: 'awning', x: 2188, y: G - 64, w: 92, h: 6, oneway: true },
    { kind: 'awning', x: 3184, y: G - 64, w: 92, h: 6, oneway: true },
  ];
  const GW = W / CELL, GH = H / CELL, solid = new Uint8Array(GW * GH);
  for (const s of shapes) {
    const one = !!s.oneway;                                 // one-way: only its top row of cells, marked 2 (side.js)
    for (let cy = Math.floor(s.y / CELL); cy < (one ? Math.floor(s.y / CELL) + 1 : Math.ceil((s.y + s.h) / CELL)); cy++)
      for (let cx = Math.floor(s.x / CELL); cx < Math.ceil((s.x + s.w) / CELL); cx++) if (cx >= 0 && cy >= 0 && cx < GW && cy < GH && solid[cy * GW + cx] !== 1) solid[cy * GW + cx] = one ? 2 : 1;
  }
  /** scenery standing on the piers, behind the cats: [art, x] (feet on the deck) */
  const scenery = [ ['barrel', 140], ['rope', 520], ['shed', 900], ['barrel', 1080], ['bollard', 1120], ['pot', 1560],
    ['buoy', 1880], ['net', 2040], ['barrel', 2330], ['rope', 2700], ['bollard', 2930], ['pot', 2860], ['bollard', 620],
    ['barrel', 3060], ['rope', 3380], ['bollard', 3660], ['net', 3740], ['pot', 3880], ['buoy', 3950]];
  const fish = [
    [120, 430], [293, 390], [414, 360], [605, 400], [805, 370], [960, 430], [1220, 280], [1330, 280], [1450, 280],
    [1663, 390], [1815, 370], [1945, 400], [2234, 360], [2470, 300], [2600, 300], [2760, 430], [3133, 402],
    [3230, 366], [3325, 384], [3480, 280], [3580, 280], [3720, 430], [3920, 430],
  ];
  /** crabs scuttling along the piers */
  const enemies = [500, 1000, 1700, 2300, 3240, 3820].map((x) => ({ kind: 'crab', h: 22, x, y: G }));
  return { W, H, CELL, G, SEA, shapes, solid, fish, scenery, enemies, start: [80, G], exit: [4035, G - 60, 110, 80] };
})();
