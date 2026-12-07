// @ts-check
// The forest: level 1, a side-view run from the yard's gate to a burrow door at the far end. Data only (no renderer):
// the solid shapes, what each one IS (the art reads that), the fish, the start and the way home. px, y down.
//
// v2, the moody overgrown wood. The shapes are cut to the ART (art/forest/*.png, sizes in art/forest/sizes.json):
//   a TREE is slim: a 32 px trunk core (trunk.png's columns 8–39) you climb, rising out of the top of the level; one
//   branch reaching RIGHT from it 150 px up (branch.png's bar, 135 px long, top row 6) to walk on. The trunk is solid
//   only up to the branch, so the cat climbs to the fork, steps out along the branch and drops off its end.
//   Every tree — roots, trunk, branch and the leaves hanging off its end — stands over solid ground (checked below:
//   a tree over a pit throws). The ground's grass walk line is 14 px under its art's top; a log is 40 tall, a stump 42,
//   a stone stack 41, one stone 21.
// Left to right: a warm-up with a log, a tree to climb (fish on its branch), a pit, stump + stones as steps, a second
// tree, a pit, a CLIFF too tall to jump (climb it), a pit you drop across from the cliff, a third tree, a wide pit,
// a stone stair, and the last cliff with the burrow door on top.
export const FOREST = (() => {
  const W = 3840, H = 512, CELL = 8, G = 448;              // G: the ground's top (where the cats walk)
  const TRUNK_W = 32, BRANCH_UP = 150, BRANCH_W = 128, BRANCH_H = 12;
  const TREE_LEFT = 22, TREE_RIGHT = TRUNK_W + 161;         // art reach either side of the trunk core: roots, branch + leaves
  /** a slim tree whose trunk core starts at x: the art (drawn by forest.js), the trunk to climb, the branch to walk */
  const tree = (x) => {
    const top = G - BRANCH_UP;
    return [
      { kind: 'tree', x, y: 0, w: TRUNK_W, h: G, art: true },
      { kind: 'trunk', x, y: top, w: TRUNK_W, h: G - top },
      { kind: 'branch', x: x + TRUNK_W, y: top, w: BRANCH_W, h: BRANCH_H, oneway: true },   // jump up through it from below
    ];
  };
  const ground = (x, w) => ({ kind: 'ground', x, y: G, w, h: H - G });
  /** @type {{ kind: string, x: number, y: number, w: number, h: number, art?: boolean, oneway?: boolean }[]} */
  const shapes = [
    // the ground between the pits, and the two cliffs
    ground(0, 600), ground(680, 520), ground(1300, 200),
    { kind: 'cliff', x: 1500, y: 320, w: 400, h: H - 320 },
    ground(2010, 690), ground(2790, 510),
    { kind: 'cliff', x: 3300, y: 288, w: 540, h: H - 288 },
    // things to stand on and to climb
    { kind: 'log', x: 220, y: G - 40, w: 112, h: 40 },
    ...tree(360),
    { kind: 'stump', x: 760, y: G - 42, w: 64, h: 42 },
    { kind: 'stones2', x: 860, y: G - 41, w: 50, h: 41 },
    ...tree(960),
    ...tree(2300),
    { kind: 'stump', x: 2110, y: G - 42, w: 64, h: 42 },
    { kind: 'stones1', x: 3000, y: G - 21, w: 44, h: 21 },
    { kind: 'stones2', x: 3060, y: G - 41, w: 50, h: 41 },
    { kind: 'stump', x: 3150, y: G - 42, w: 64, h: 42 },
  ];
  // no tree over a pit: its whole reach must sit on one piece of ground
  for (const t of shapes.filter((s) => s.kind === 'tree')) {
    const x0 = t.x - TREE_LEFT, x1 = t.x + TREE_RIGHT;
    if (!shapes.some((g) => (g.kind === 'ground' || g.kind === 'cliff') && g.x <= x0 && g.x + g.w >= x1 && g.y === G))
      throw new Error(`forest-map: the tree at x ${t.x} reaches over a pit or a cliff (${x0}–${x1})`);
  }
  const GW = W / CELL, GH = H / CELL, solid = new Uint8Array(GW * GH);
  for (const s of shapes) {
    if (s.art) continue;                                    // pictures only (the tree's trunk and branch are the solids)
    const one = !!s.oneway;                                 // one-way: only its top row of cells, marked 2 (side.js)
    for (let cy = Math.floor(s.y / CELL); cy < (one ? Math.floor(s.y / CELL) + 1 : Math.ceil((s.y + s.h) / CELL)); cy++)
      for (let cx = Math.floor(s.x / CELL); cx < Math.ceil((s.x + s.w) / CELL); cx++) if (cx >= 0 && cy >= 0 && cx < GW && cy < GH && solid[cy * GW + cx] !== 1) solid[cy * GW + cx] = one ? 2 : 1;
  }
  const BT = G - BRANCH_UP;                                 // the branches' top
  const fish = [
    [140, 430], [276, 380], [430, BT - 18], [480, BT - 18], [790, 380], [884, 380], [1030, BT - 18], [1080, BT - 18],
    [1400, 430], [1620, 300], [1800, 300], [2140, 380], [2370, BT - 18], [2420, BT - 18], [3082, 380], [3500, 270],
  ];
  /** hedgehogs patrolling the ground (side.js: stomp them; touch one and a fish is lost) */
  const enemies = [{ kind: 'hedgehog', h: 22, x: 1100, y: G }, { kind: 'hedgehog', h: 22, x: 2180, y: G }, { kind: 'hedgehog', h: 22, x: 2950, y: G }];
  return { W, H, CELL, G, shapes, solid, fish, enemies, start: [80, G], exit: [3686, 230, 70, 60], burrow: [3660, 288] };
})();
