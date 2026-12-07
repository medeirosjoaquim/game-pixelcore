// @ts-check
// Level 4, THE ROOFTOPS AT NOON: a VERTICAL level, Micro Mages style (../rea/micromages): a tower one screen wide
// (640 px), climbed from the street to the stairwell door on the top roof, about six and a half screens up. Data only (no renderer):
// the solids, what each one IS (rooftops.js draws that), the fish, the pigeons, the start and the way home.
// px, y down; heights below are written as h = px above the street (y = G - h).
//
// Two brick apartment buildings with a 48 px gap between them (A: x 0–296, B: x 344–640). Their facades are
// SCENERY (behind the cats); what you stand on is in front of them:
//   fire-escape landings, scaffold planks, awnings, AC units, ledges, laundry lines, roofs — ONE-WAY (jump up through)
//   ladders — cells 3 (4 = the top rung, also a one-way to stand on): ↑ climbs (side.js)
//   the buildings' stone corner columns (quoins) and the chimney — SOLID: climb them like the forest's trees
// The route zig-zags like a Micro Mages tower: up building A's fire escape (ladders), across the gap on a laundry
// line, up building B's fire escape, then THE SHAFT between the two corner columns (wall-jump up it, or climb a
// column's outer face), the scaffolding on A, A's roof, a jump to B's taller corner column, B's upper fire escape
// (open sky beside it), a ladder onto B's roof, and THE WAY HOME: the stairwell hut's open green door on B's roof (a glowing arrow over it), ↑ / E. The water
// tower beside it is a bonus climb (fish on its deck and its rim). Fall, and you land on what's below — nothing is lost.
/** the autopilot's way up (route-pilot.js): ?demo=1, and the Node check that every step is reachable */
const ROUTE = [
  ['go', 272], ['up'], ['go', 96], ['up'], ['go', 256], ['up'],                 // A's fire escape
  ['go', 266], ['jump', 1, 0.25], ['go', 384], ['jump', 0], ['go', 544], ['up'], ['go', 400], ['up'],   // the line, B's escape
  ['go', 380], ['up'],                                                         // B's corner column, up its face
  ['go', 206], ['jump', -1], ['go', 150], ['jump', 0], ['go', 160], ['up'], ['go', 48], ['up'],   // the scaffolding
  ['go', 176], ['grab', 1], ['up'], ['go', 286], ['grab', 1], ['up'],          // up the chimney, B's column
  ['go', 544], ['up'], ['go', 400], ['up'],                                    // B's upper fire escape
  ['go', 552], ['jump', 0], ['jump', 0], ['go', 408], ['up'],                  // the flower box, the last landing, the ladder
  ['go', 439],                                                                 // the stairwell door: home
];
export const ROOFTOPS = (() => {
  const W = 640, H = 2400, CELL = 8, G = 2352;
  const y = (h) => G - Math.round(h / CELL) * CELL;            // on the 8 px grid (heights below are rounded to it)
  /** @type {{ kind: string, x: number, y: number, w: number, h: number, oneway?: boolean, ladder?: boolean, art?: boolean }[]} */
  const shapes = [];
  const add = (kind, x, h, w, t, o = {}) => shapes.push({ kind, x, y: y(h), w, h: Math.round(t / CELL) * CELL || t, ...o });
  const one = (kind, x, h, w, t = 8) => add(kind, x, h, w, t, { oneway: true });
  /** a ladder from h0 (its foot) up to h1 (its top rung, level with what it leads to); 32 px wide (two thirds of a
   *  cat), centred on x + 8 */
  const ladder = (x, h0, h1) => add('ladder', x - 8, h1, 32, y(h0) - y(h1), { ladder: true });   // ends exactly at its foot
  /** a solid column from h0 up to h1 */
  const column = (kind, x, w, h0, h1) => add(kind, x, h1, w, h1 - h0);

  // the buildings (pictures only): their facades from the street up to their roofs
  add('buildingA', 0, 1440, 296, 1440, { art: true });
  add('buildingB', 344, 2080, 296, 2080, { art: true });
  add('street', 0, 0, W, H - G);

  // 1. the street, the shop awnings, building A's fire escape (landings every 120 px, ladders between)
  one('awning', 24, 64, 96); one('awning', 160, 64, 96); one('awning', 376, 64, 96); one('awning', 520, 64, 96);
  one('landing', 80, 140, 200); ladder(264, 0, 140);
  one('ac', 20, 210, 52);
  one('landing', 80, 260, 200); ladder(88, 140, 260);
  one('ledge', 154, 330, 64);
  one('landing', 80, 380, 200); ladder(248, 260, 380);
  // 2. across the gap on a laundry line, up building B's fire escape
  one('line', 232, 440, 168, 4);
  one('landing', 360, 496, 200);
  one('landing', 360, 620, 200); ladder(536, 496, 620);
  one('ac', 584, 690, 52); one('ledge', 432, 690, 64);
  one('landing', 384, 740, 216); ladder(392, 620, 740);
  // 3. THE SHAFT: the two buildings' corner columns, 48 px apart — wall-jump up between them, or climb one's face
  column('quoin', 344, 32, 760, 1100);                // B's corner (its outer face rises from the top landing)
  column('quoin', 264, 32, 820, 1100);                // A's corner
  // 4. the scaffolding on A: planks (the first across the shaft's top), a ladder, a ladder onto A's roof
  one('plank', 200, 1100, 240);
  one('plank', 56, 1160, 144);
  one('plank', 136, 1216, 160);
  one('plank', 24, 1340, 176); ladder(152, 1216, 1340);
  // 5. A's roof and its chimney; B's corner column (jump to it from A's roof, climb) up onto B's upper fire escape
  one('roof', 0, 1440, 296, 16); ladder(40, 1340, 1440);
  column('chimney', 200, 40, 1440, 1520);
  column('quoin', 344, 32, 1360, 1600);
  // 6. B's upper storeys (above A's roof: open sky on the left): its fire escape — ladders, then a flower box to jump
  // from, the last landing, a ladder onto B's roof
  one('landing', 344, 1600, 216);                     // rests on the column's top
  one('landing', 384, 1720, 216); ladder(536, 1600, 1720);
  one('ac', 584, 1790, 52);
  one('landing', 384, 1840, 216); ladder(392, 1720, 1840);
  one('ledge', 520, 1896, 64);
  one('landing', 384, 1952, 216);
  one('roof', 344, 2080, 296, 16); ladder(400, 1952, 2080);
  // THE WAY HOME on B's roof: the stairwell hut (rooftops.js draws stairhut.png, 128 × 111, at HUT; its open door is
  // the picture's x 43–91): stand in the doorway, ↑ / E
  const HUT = 372;
  // the water tower beside it, a BONUS climb (rooftops.js draws tower.png, 122 × 208, at TX, its deck — row 108 — on
  // DECK): one long ladder in front of it from the roof past the deck (← / → steps off there) to the rim of the tank
  const TX = 508;
  one('deck', TX, 2176, 122); ladder(TX + 80, 2080, 2176); ladder(TX + 80, 2176, 2256);
  one('tanktop', TX + 16, 2256, 88);

  const GW = W / CELL, GH = H / CELL, solid = new Uint8Array(GW * GH);
  for (const s of shapes) {
    if (s.art) continue;
    const r0 = Math.floor(s.y / CELL), r1 = s.oneway ? r0 + 1 : Math.ceil((s.y + s.h) / CELL);
    for (let cy = r0; cy < r1; cy++)
      for (let cx = Math.floor(s.x / CELL); cx < Math.ceil((s.x + s.w) / CELL); cx++) {
        if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) continue;
        const i = cy * GW + cx;
        if (s.ladder) { if (solid[i] !== 1) solid[i] = cy === r0 ? 4 : 3; }        // over anything but solid (it stops at its foot)
        else if (s.oneway) { if (solid[i] === 0) solid[i] = 2; }
        else solid[i] = 1;
      }
  }
  /** fish: [x, h of what it floats over] → [x, y] */
  const fish = [
    [70, 64], [216, 64], [44, 210], [180, 140], [186, 330], [150, 380], [316, 440], [470, 496], [612, 690], [460, 740],
    [320, 920], [396, 1000], [120, 1160], [60, 1340], [130, 1440], [460, 1600], [600, 1720], [612, 1790], [552, 1896],
    [480, 1952], [470, 2080], [528, 2176], [548, 2256],
  ].map(([x, h]) => [x, y(h) - 18]);
  /** pigeons strutting on the landings and the roofs */
  const enemies = [[540, 496], [500, 744], [250, 1100], [440, 1600], [440, 1952], [600, 2080]].map(([x, h]) => ({ kind: 'pigeon', h: 24, x, y: y(h) }));
  return { W, H, CELL, G, shapes, solid, fish, enemies, start: [60, G], exit: [HUT + 44, y(2080) - 40, 46, 40], door: [HUT + 67, y(2080)], hut: [HUT, y(2080)], tower: [TX, y(2176) - 108],
    route: ROUTE };
})();
