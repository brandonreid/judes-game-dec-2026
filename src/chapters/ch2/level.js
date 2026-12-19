// Chapter 2 level data. Pure data (no three.js) so it can be validated in node.
//
// Every solid thing Pip can stand on is ONE entry in PLATFORMS:
//   { id, type, p: [x, topY, z], s: [w, h, d], ...extra }
// p is the TOP-CENTER of the box (that is how platformers are designed: "where do I stand").
// The collider box is x ± w/2, y from topY - h to topY, z ± d/2.
// `route: true` entries form the intended path, in order (used by the jump checker + bot).
//
// Physics (doc): run 7, gravity -22, jump 9 (1.84 m high), double 8, glide 2.5.
// Gaps: single <= 4 m, double <= 7 m. Run `node scratch/check-level.mjs` to verify.

export const STREET_Y = -3;           // the low ground under the rooftops (touching it = poof)
export const MOON = { center: [0, 100, 200], radius: 20 };
export const LEDGE = { p: [0, 82, 182], s: [8, 1.5, 12] };   // the Moon's chin (reaches back to the Moon)
export const SUPER_TARGET = [0, 82, 179.5]; // where the super-bounce cloud throws Pip

const H = (top) => top - STREET_Y; // house height from the street to its roof top

export const PLATFORMS = [
  // ------------------------------------------------------------------ A. Backyard (safe floor)
  { id: 'yard', type: 'ground', p: [0, 0, 3], s: [34, 1, 46] },
  { id: 'home', type: 'bighouse', p: [0, 7.5, -15], s: [18, 7.5, 8] },
  { id: 'fenceL', type: 'fence', p: [-17, 1.5, 3], s: [0.3, 1.5, 46], posts: 'z' },
  { id: 'fenceR', type: 'fence', p: [17, 1.5, 3], s: [0.3, 1.5, 46], posts: 'z' },
  { id: 'wallBack', type: 'wall', p: [0, 1.2, 26], s: [34, 1.2, 0.5] },
  { id: 'cans', type: 'cans', p: [0, 1.1, 5], s: [4.2, 1.1, 2], route: true },
  { id: 'fenceMid', type: 'fence', p: [0, 1.5, 8.5], s: [34, 1.5, 0.3], posts: 'x' },
  { id: 'doghouse', type: 'doghouse', p: [-5, 1.3, 13], s: [2.6, 1.3, 2.6] },
  { id: 'crates', type: 'crates', p: [2.5, 2.2, 14], s: [3, 2.2, 3], route: true },
  { id: 'tramp', type: 'tramp', p: [-2.5, 0.5, 17.5], s: [3, 0.5, 3], bounce: 14 },
  { id: 'shed', type: 'shed', p: [1, 4.0, 22], s: [4.4, 4, 4], route: true },

  // ------------------------------------------------------------------ B. Rooftops
  { id: 'street', type: 'street', p: [0, STREET_Y, 112], s: [140, 1, 172] },
  { id: 'h1', type: 'house', p: [0, 5.5, 31], s: [10, H(5.5), 8], roof: 0x8e3b5e, route: true },
  { id: 'line', type: 'line', p: [0, 5.5, 38], s: [1.6, 0.25, 6], route: true },
  { id: 'h2', type: 'house', p: [0, 7.0, 45], s: [10, H(7.0), 8], roof: 0x3d6a9e, route: true },
  { id: 'chim1', type: 'chimney', p: [1.5, 8.2, 51.5], s: [2, H(8.2), 2], route: true },
  { id: 'chim2', type: 'chimney', p: [4, 9.4, 55], s: [2, H(9.4), 2], route: true },
  { id: 'chim3', type: 'chimney', p: [6.5, 10.6, 58.5], s: [2, H(10.6), 2], route: true },
  { id: 'h3', type: 'house', p: [9, 11.5, 65], s: [10, H(11.5), 8], roof: 0x2f8f7f, route: true },
  { id: 'h4', type: 'house', p: [2, 12.8, 75], s: [10, H(12.8), 8], roof: 0xb0603a, route: true },
  // the big tree: branch platforms spiral up around the trunk at (-7, 85.5)
  { id: 'br1', type: 'branch', p: [-2.0, 14.0, 82.5], s: [2.6, 0.5, 2.6], route: true },
  { id: 'br2', type: 'branch', p: [-4.0, 15.2, 87.5], s: [2.6, 0.5, 2.6], route: true },
  { id: 'br3', type: 'branch', p: [-8.5, 16.4, 89.5], s: [2.6, 0.5, 2.6], route: true },
  { id: 'br4', type: 'branch', p: [-11.5, 17.6, 85.5], s: [2.6, 0.5, 2.6], route: true },
  { id: 'nest', type: 'nest', p: [-7, 19.0, 83.5], s: [3.2, 0.6, 3.2], route: true },

  // ------------------------------------------------------------------ C. Cloud Steps
  { id: 'c1', type: 'cloud', p: [-4, 20.0, 89], s: [4, 1, 4], route: true },
  { id: 'c2', type: 'cloud', p: [0, 21.0, 94], s: [3.6, 1, 3.6], route: true },
  { id: 'c3', type: 'bounce', p: [4.5, 21.5, 97.5], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 'c4', type: 'cloud', p: [8, 26.5, 101], s: [4, 1, 4], route: true },
  { id: 'c5', type: 'puff', p: [6, 27.5, 106.5], s: [3, 0.8, 3], route: true },
  { id: 'c6', type: 'cloud', p: [2, 28.5, 110], s: [4, 1, 4], route: true },
  { id: 'c7', type: 'move', p: [-2, 29.0, 114.5], s: [3.6, 0.8, 3.6], travel: [-6, 0, 0], route: true },
  { id: 'c8', type: 'bounce', p: [-9, 29.5, 119.5], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 'c9', type: 'cloud', p: [-6, 34.5, 123], s: [4, 1, 4], route: true },
  { id: 'c10', type: 'puff', p: [-2, 35.5, 126.5], s: [3, 0.8, 3], route: true },
  { id: 'c11', type: 'puff', p: [2, 36.5, 129], s: [3, 0.8, 3], route: true },
  { id: 'c12', type: 'bounce', p: [6, 37.0, 131], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 'c13', type: 'cloud', p: [9.5, 42.0, 127.5], s: [4, 1, 4], route: true },
  { id: 'c14', type: 'move', p: [12.5, 43.0, 132], s: [3.6, 0.8, 3.6], travel: [0, 0, 6], route: true },
  { id: 'c15', type: 'bounce', p: [9, 43.5, 141], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 'c16', type: 'cloud', p: [5, 48.5, 143.5], s: [4, 1, 4], route: true },
  { id: 'c17', type: 'puff', p: [1, 49.5, 147], s: [3, 0.8, 3], route: true },
  { id: 'c18', type: 'bounce', p: [-3, 50.0, 149], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 'c19', type: 'cloud', p: [-7, 55.0, 146.5], s: [4, 1, 4], route: true },

  // ------------------------------------------------------------------ D. Sleepy Star Bridge
  { id: 's1', type: 'sstar', p: [-7, 56.2, 151], s: [2.4, 0.5, 2.4], route: true },
  { id: 's2', type: 'sstar', p: [-3.5, 57.4, 153.5], s: [2.4, 0.5, 2.4], route: true },
  { id: 'bar1', type: 'bar', p: [3, 58.0, 154], s: [9.2, 0.4, 2], spin: 0.35, route: true },
  { id: 's3', type: 'sstar', p: [9.5, 59.2, 154], s: [2.4, 0.5, 2.4], route: true },
  { id: 's4', type: 'sstar', p: [11, 60.4, 158], s: [2.4, 0.5, 2.4], route: true },
  { id: 's5', type: 'sstar', p: [7.5, 61.6, 161], s: [2.4, 0.5, 2.4], route: true },
  { id: 'bar2', type: 'bar', p: [1, 62.2, 163], s: [9.2, 0.4, 2], spin: -0.35, route: true },
  { id: 's6', type: 'sstar', p: [-5.5, 63.4, 164], s: [2.4, 0.5, 2.4], route: true },
  { id: 's7', type: 'sstar', p: [-7.5, 64.6, 160], s: [2.4, 0.5, 2.4], route: true },
  { id: 'cD', type: 'bounce', p: [-4.5, 65.0, 157.5], s: [3, 0.8, 3], bounce: 16, route: true },
  { id: 's8', type: 'cloud', p: [-0.5, 70.0, 156.5], s: [4, 1, 4], route: true },
  { id: 'super', type: 'super', p: [3.5, 70.5, 159.5], s: [3.4, 0.8, 3.4], route: true },
  { id: 'ledge', type: 'ledge', p: LEDGE.p, s: LEDGE.s, route: true },
  // invisible wall so Pip can't walk into the Moon from the ledge
  { id: 'moonWall', type: 'invisible', p: [0, 118, 199], s: [26, 36, 21] },
];

// Checkpoints, in order. `at` = where the lantern/antenna stands, `spawn` = where Pip reappears.
// major = one of the doc's A-D checkpoints (the Moon cheers). Digit1..5 warp to the `warp` ones.
export const CHECKPOINTS = [
  { id: 'A', kind: 'lantern', at: [-2.4, 0, 1.2], spawn: [0, 0, 1], facing: 0, major: true, warp: 1 },
  { id: 'B', kind: 'antenna', at: [12, 11.5, 66.5], spawn: [9, 11.5, 64.5], facing: 0, major: true, warp: 2,
    moon: 'Great climbing! Keep going, little star!' },
  { id: 'nest', kind: 'flag', at: [-6.2, 19.0, 84.4], spawn: [-7, 19.0, 83.3], facing: 0.3 },
  { id: 'C', kind: 'lantern', at: [3.2, 28.5, 111.2], spawn: [2, 28.5, 110], facing: -0.9, major: true, warp: 3,
    moon: 'Cloud hopping! Pink clouds are super bouncy!' },
  { id: 'C2', kind: 'flag', at: [10.6, 42.0, 126.6], spawn: [9.5, 42.0, 127.5], facing: 0.6 },
  { id: 'C3', kind: 'flag', at: [-8.2, 55.0, 145.6], spawn: [-7, 55.0, 146.5], facing: 0 },
  { id: 'D', kind: 'lantern', at: [10.2, 60.4, 157.3], spawn: [11, 60.4, 158], facing: -0.86, major: true, warp: 4,
    moon: 'Almost here! Wake up the sleepy stars!' },
  { id: 'final', kind: 'flag', at: [0.1, 70.0, 155.6], spawn: [-0.5, 70.0, 156.8], facing: 1.0, warp: 5,
    moon: 'Jump on the big pink cloud!' },
];

// 30 stardust. [x, y, z] points, or { arc: [from, to], n, h } / { line: [from, to], n }.
export const STARDUST = [
  // A (6)
  { arc: [[0, 1.8, 6.6], [0, 1.6, 10.6]], n: 3, h: 1.4 },
  { arc: [[2.5, 2.8, 16], [1.2, 4.6, 20.6]], n: 3, h: 1.6 },
  // B (8)
  { line: [[0, 6.1, 35.8], [0, 6.1, 40.2]], n: 4 },
  [1.5, 8.9, 51.5], [4, 10.1, 55], [6.5, 11.3, 58.5],
  [-0.5, 13.5, 76.5],
  // C (10)
  { line: [[4.8, 23.5, 98.2], [7.2, 26.0, 100.6]], n: 3 },
  { line: [[-3.5, 29.7, 114.5], [-7.5, 29.7, 114.5]], n: 3 },
  { arc: [[-2, 36.2, 126.5], [2, 37.2, 129]], n: 2, h: 1.2 },
  [12.5, 43.8, 135], [5, 49.3, 143.5],
  // D (6)
  [-7, 57.0, 151], [-3.5, 58.2, 153.5], [9.5, 60.0, 154], [7.5, 62.4, 161], [-5.5, 64.2, 164], [-7.5, 65.4, 160],
];

// Little "teach me" moments: a trigger box (center + size) that shows a hint once.
export const HINTS = [
  { p: [2.5, 1, 10.5], s: [8, 4, 3], text: 'Press SPACE twice to double jump!' },
  { p: [0, 7, 38], s: [3, 4, 4], text: 'Walk the clothesline. Steady...' },
  { p: [-4, 21, 89], s: [5, 4, 5], text: 'Falling? Hold SPACE to glide!' },
];

/** Box of a platform entry: { min: [x,y,z], max: [x,y,z] } */
export function boxOf(e) {
  const [x, y, z] = e.p, [w, h, d] = e.s;
  return { min: [x - w / 2, y - h, z - d / 2], max: [x + w / 2, y, z + d / 2] };
}
