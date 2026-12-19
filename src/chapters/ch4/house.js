// Pip's house, post-game: the glowing open front door (outside) and the cozy room inside.
//
// The room is built in the same scene, far below the planet (ROOM_O), and only made visible while
// Pip is inside (the planet is hidden then). It is baked into a couple of meshes:
//   static (lit) + glow + window view + photo wall + 2 flame cones + fire glow + chimney tube (blast only)
// Room-local coordinates: floor y = 0, x/z in [-4, 4]. The camera looks from +Z (south) toward the
// fireplace on the north wall (-Z). The front door is on the west wall (-X).
import * as THREE from 'three';
import { PALETTE, makeGlow } from '../../engine/fx.js';
import { Baker, part, bakeGroup } from './bake.js';
import { paintWindow, paintPortraits } from './paint.js';

export const ROOM_O = new THREE.Vector3(0, -2000, 0);
export const ROOM = {
  half: 4, wallH: 3,
  doorZ: [1.3, 2.7],            // door gap on the west wall
  enter: new THREE.Vector3(-2.9, 0, 2.0),
  hearth: new THREE.Vector3(0, 0, -3.45),
  hopOut: new THREE.Vector3(0, 0, -2.2),
  flueY: 1.3,
};
// Photo wall slots (north wall, right of the fireplace): [x, y] centers, room-local.
const FRAMES = [[1.85, 2.42], [2.72, 2.5], [3.55, 2.4], [2.25, 1.6], [3.15, 1.62]];
const FRAME_COLORS = [0xffc43d, 0xff8fb1, 0x5ce1e6, 0x9b5de5, 0xff8c42];

const DARK = 0x2b1d33, BRICK = 0xc8566e, BRICK2 = 0xa84358, WOOD = 0x9c6a48, WOOD2 = PALETTE.wood;
const WALL = 0xc9b6ea, CAP = 0x8d6fc0, TRIM = 0xff9fc0;

/** Box from min/max corners (room-local), as a bake part. */
function bx(x0, y0, z0, x1, y1, z1, color, glow = 0) {
  return part(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color, { glow, pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
}

function flatStar(r, color, glow, pos, rotY = 0) {
  return part(new THREE.OctahedronGeometry(r, 0), color, { glow, pos, scale: [1, 1, 0.3], rot: [0, rotY, Math.PI / 4] });
}

/**
 * @param {object} ch      the chapter (uses ch.mats.lit, ch.scene)
 * @param {string[]} photos  5 ids for the photo wall (null = empty frame), left-to-right slots
 */
export function buildInterior(ch, photos) {
  const O = ROOM_O;
  const group = new THREE.Group();
  group.position.copy(O);
  group.visible = false;
  const root = new THREE.Group();
  const add = (...p) => root.add(...p);
  const colliders = [];
  const solid = (x0, y0, z0, x1, y1, z1, extra = {}) => {
    const c = { box: new THREE.Box3(new THREE.Vector3(x0 + O.x, y0 + O.y, z0 + O.z), new THREE.Vector3(x1 + O.x, y1 + O.y, z1 + O.z)), ...extra };
    colliders.push(c);
    return c;
  };

  // ---- floor: planks running toward the fireplace
  add(bx(-4.3, -0.3, -4.3, 4.3, -0.02, 4.3, 0x5a3a2a));
  const planks = [0xb07a52, 0xa36c47, 0xb98559, 0xa87048];
  for (let i = 0; i < 16; i++) {
    const x0 = -4 + i * 0.5;
    add(bx(x0 + 0.01, -0.1, -4, x0 + 0.49, 0, 4, planks[(i * 3) % 4]));
  }
  solid(-6, -1, -6, 6, 0, 6);

  // ---- walls (north, east full height; west full with the door; south cut low = dollhouse view)
  const H = ROOM.wallH;
  const wainscot = (x0, z0, x1, z1) => { add(bx(x0, 0, z0, x1, 1.0, z1, WOOD)); add(bx(x0, 1.0, z0, x1, 1.08, z1, TRIM)); };
  // north
  add(bx(-4.3, 0, -4.3, 4.3, H, -4, WALL));
  wainscot(-4, -4.03, -1.35, -3.96); wainscot(1.35, -4.03, 4, -3.96);
  add(bx(-4.35, H, -4.35, 4.35, H + 0.08, -3.95, CAP));
  // east
  add(bx(4, 0, -4.3, 4.3, H, 4.3, WALL));
  wainscot(3.96, -4, 4.03, 4);
  add(bx(3.95, H, -4.35, 4.35, H + 0.08, 4.35, CAP));
  // west, with the door gap
  const [dz0, dz1] = ROOM.doorZ, DH = 2.2;
  add(bx(-4.3, 0, -4.3, -4, H, dz0, WALL));
  add(bx(-4.3, 0, dz1, -4, H, 4.3, WALL));
  add(bx(-4.3, DH, dz0, -4, H, dz1, WALL));
  wainscot(-4.03, -4, -3.96, dz0); wainscot(-4.03, dz1, -3.96, 4);
  add(bx(-4.35, H, -4.35, -3.95, H + 0.08, 4.35, CAP));
  // door frame + the bright doorway (the planet's dawn light) + the door, swung open against the wall
  add(bx(-4.08, 0, dz0 - 0.12, -3.92, DH + 0.1, dz0, WOOD2));
  add(bx(-4.08, 0, dz1, -3.92, DH + 0.1, dz1 + 0.12, WOOD2));
  add(bx(-4.08, DH, dz0 - 0.12, -3.92, DH + 0.14, dz1 + 0.12, WOOD2));
  add(bx(-4.29, 0, dz0, -4.27, DH, dz1, 0xffd9a8, 1.35));
  add(bx(-3.98, 0.02, dz1 + 0.14, -3.9, DH - 0.05, dz1 + 1.3, 0xa8714c));
  add(part(new THREE.SphereGeometry(0.06, 8, 6), PALETTE.star, { glow: 1.5, pos: [-3.86, 1.0, dz1 + 1.15] }));
  add(bx(-3.98, 0.002, dz0, -3.0, 0.02, dz1, PALETTE.pink)); // welcome mat
  // south: low wall
  add(bx(-4.3, 0, 4, 4.3, 0.55, 4.3, WALL));
  add(bx(-4.35, 0.55, 3.95, 4.35, 0.63, 4.35, CAP));
  // wall colliders (tall so Pip can't hop over the low front wall)
  solid(-5, 0, -5, 5, 6, -4);
  solid(4, 0, -5, 5, 6, 5);
  solid(-5, 0, 4, 5, 6, 5);
  solid(-5, 0, -5, -4, 6, dz0);
  solid(-5, 0, dz1, -4, 6, 5);
  solid(-5, 0, dz0, -4.35, 6, dz1); // the doorway leads nowhere: the exit trigger fires first
  // wallpaper stars
  for (const [x, y] of [[-3.7, 2.7], [-1.35, 2.55], [1.2, 2.8], [0.55, 2.6]]) add(flatStar(0.08, 0xfff1a0, 1.3, [x, y, -3.97]));
  for (const [z, y] of [[-3.2, 2.5], [-1.9, 2.75], [2.4, 2.6], [3.4, 2.2]]) add(flatStar(0.08, 0xfff1a0, 1.3, [3.97, y, z], Math.PI / 2));
  for (const [z, y] of [[-0.4, 2.6], [3.5, 2.5]]) add(flatStar(0.08, 0xfff1a0, 1.3, [-3.97, y, z], Math.PI / 2));

  // ---- fireplace (north wall, center): opening 1.5 wide x 1.35 tall
  add(bx(-1.35, 0, -4, -0.75, 1.35, -3.05, BRICK));
  add(bx(0.75, 0, -4, 1.35, 1.35, -3.05, BRICK));
  add(bx(-1.35, 1.35, -4, 1.35, 1.85, -3.05, BRICK));
  add(bx(-1.55, 1.85, -4, 1.55, 1.99, -2.92, WOOD2));
  add(bx(-1.0, 1.99, -4, 1.0, H, -3.45, BRICK));
  add(bx(-0.75, 0, -4, 0.75, 1.35, -3.85, DARK));
  add(bx(-0.75, 1.3, -3.9, 0.75, 1.36, -3.05, DARK));
  add(bx(-0.75, 0, -3.85, 0.75, 0.03, -3.05, 0x3a2c44));
  add(bx(-1.6, 0, -3.05, 1.6, 0.06, -2.55, 0x8e86a8));
  // bricks
  const bricks = [[-1.2, 0.3], [-0.95, 0.75], [-1.15, 1.15], [1.0, 0.45], [1.15, 0.95], [-0.5, 1.6], [0.45, 1.5], [0.9, 1.7], [-1.0, 1.65], [-0.6, 2.3], [0.5, 2.6], [0.1, 2.15], [-0.3, 2.8]];
  for (const [x, y] of bricks) add(bx(x - 0.15, y - 0.06, y > 1.99 ? -3.46 : -3.06, x + 0.15, y + 0.06, y > 1.99 ? -3.42 : -3.02, BRICK2));
  // logs + ash
  add(part(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 7), 0x6b4630, { pos: [0, 0.12, -3.5], rot: [0, 0.5, Math.PI / 2] }));
  add(part(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 7), 0x5a3a26, { pos: [0, 0.2, -3.5], rot: [0, -0.5, Math.PI / 2] }));
  add(part(new THREE.SphereGeometry(0.4, 12, 6), 0x77728a, { pos: [0, 0.03, -3.5], scale: [1.4, 0.2, 0.9] }));
  add(part(new THREE.SphereGeometry(0.05, 6, 4), 0xff7a3d, { glow: 1.8, pos: [0.25, 0.08, -3.3] }));
  add(part(new THREE.SphereGeometry(0.04, 6, 4), 0xffb347, { glow: 1.8, pos: [-0.3, 0.07, -3.35] }));
  // mantel: candles, a mini UFO toy, a gold star
  for (const x of [-1.3, 1.3]) {
    add(part(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 8), 0xfff1dc, { pos: [x, 2.11, -3.3] }));
    add(part(new THREE.ConeGeometry(0.035, 0.1, 6), 0xffc860, { glow: 1.8, pos: [x, 2.29, -3.3] }));
  }
  add(part(new THREE.CylinderGeometry(0.2, 0.12, 0.07, 12), 0xb8c4d6, { pos: [-0.55, 2.05, -3.3] }));
  add(part(new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.alien, { glow: 1.1, pos: [-0.55, 2.08, -3.3] }));
  add(flatStar(0.14, PALETTE.star, 1.4, [0.55, 2.16, -3.3]));
  solid(-1.35, 0, -4.3, -0.75, 6, -3.05);
  solid(0.75, 0, -4.3, 1.35, 6, -3.05);
  solid(-0.75, 1.35, -4.3, 0.75, 6, -3.05);

  // ---- window (north wall, left): the view is its own textured mesh
  add(bx(-3.42, 0.98, -4.0, -1.78, 1.06, -3.86, WOOD2));
  add(bx(-3.42, 2.32, -4.0, -1.78, 2.4, -3.9, WOOD2));
  add(bx(-3.42, 1.06, -4.0, -3.34, 2.32, -3.9, WOOD2));
  add(bx(-1.86, 1.06, -4.0, -1.78, 2.32, -3.9, WOOD2));
  add(bx(-2.63, 1.06, -3.96, -2.57, 2.32, -3.92, WOOD2));
  add(bx(-3.34, 1.66, -3.96, -1.86, 1.72, -3.92, WOOD2));
  add(bx(-3.7, 2.48, -3.98, -1.5, 2.53, -3.9, 0xffc43d));
  add(bx(-3.68, 0.9, -3.97, -3.4, 2.5, -3.89, PALETTE.pink));
  add(bx(-1.8, 0.9, -3.97, -1.52, 2.5, -3.89, PALETTE.pink));
  const winTex = paintWindow();
  const view = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 1.26), new THREE.MeshBasicMaterial({ map: winTex, toneMapped: false }));
  view.position.set(-2.6, 1.69, -3.98);

  // ---- photo wall (north wall, right): frames are baked, photos are one atlas mesh
  FRAMES.forEach(([x, y], i) => {
    add(bx(x - 0.33, y - 0.4, -4.0, x + 0.33, y + 0.4, -3.95, FRAME_COLORS[i]));
    add(part(new THREE.SphereGeometry(0.035, 6, 4), 0xfff6c8, { glow: 1.4, pos: [x, y + 0.47, -3.97] }));
  });
  // a little pennant garland over the photos
  add(part(new THREE.CylinderGeometry(0.008, 0.008, 2.6, 3), 0xfff1dc, { pos: [2.7, 2.98, -3.96], rot: [0, 0, Math.PI / 2] }));
  for (let i = 0; i < 9; i++) {
    const x = 1.5 + i * 0.3;
    add(part(new THREE.CircleGeometry(0.11, 3, -Math.PI / 2), [PALETTE.pink, PALETTE.star, PALETTE.stardust, PALETTE.planetViolet][i % 4], { pos: [x, 2.92, -3.95] }));
  }
  const photoGeo = [];
  FRAMES.forEach(([x, y], i) => {
    const g = new THREE.PlaneGeometry(0.54, 0.66);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / FRAMES.length);
    g.translate(x, y, -3.94);
    photoGeo.push(g);
  });
  const photoTex = paintPortraits(photos);
  const photoMesh = new THREE.Mesh(Baker.merge(photoGeo), new THREE.MeshBasicMaterial({ map: photoTex }));

  // ---- bed (east wall), a bouncy one
  add(bx(2.35, 0, -1.2, 3.97, 0.35, 1.8, WOOD2));
  add(bx(2.4, 0.35, -1.15, 3.92, 0.55, 1.75, 0xf4f0ff));
  add(bx(2.38, 0.5, -0.25, 3.94, 0.62, 1.78, 0x5b6ee1));
  add(bx(2.36, 0.3, -0.25, 2.4, 0.6, 1.78, 0x4a5bc8));
  for (const [x, z] of [[2.8, 0.2], [3.5, 0.6], [2.9, 1.2], [3.6, 1.45], [3.2, -0.05]]) add(part(new THREE.OctahedronGeometry(0.07, 0), PALETTE.star, { glow: 1.3, pos: [x, 0.63, z], scale: [1, 0.3, 1] }));
  add(part(new THREE.SphereGeometry(1, 14, 8), 0xffffff, { pos: [3.15, 0.66, -0.8], scale: [0.6, 0.16, 0.3] }));
  add(bx(2.35, 0, -1.4, 3.97, 1.3, -1.2, WOOD2));
  add(part(new THREE.CylinderGeometry(0.82, 0.82, 0.2, 20, 1, false, 0, Math.PI), WOOD2, { pos: [3.16, 1.3, -1.3], rot: [Math.PI / 2, 0, Math.PI / 2] }));
  add(flatStar(0.2, PALETTE.star, 1.5, [3.16, 1.32, -1.18]));
  add(bx(2.35, 0, 1.75, 3.97, 0.72, 1.88, WOOD2));
  const bed = solid(2.35, 0, -1.2, 3.97, 0.58, 1.75, { bounce: 9.5, name: 'bed' });
  solid(2.35, 0, -1.45, 3.97, 1.3, -1.2);
  solid(2.35, 0, 1.75, 3.97, 0.72, 1.9);

  // ---- floor lamp (south-east)
  add(part(new THREE.CylinderGeometry(0.22, 0.25, 0.06, 14), 0x3b3f6b, { pos: [3.5, 0.03, 3.4] }));
  add(part(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), 0x3b3f6b, { pos: [3.5, 0.78, 3.4] }));
  add(part(new THREE.SphereGeometry(0.13, 10, 8), PALETTE.lamp, { glow: 1.8, pos: [3.5, 1.5, 3.4] }));
  add(part(new THREE.CylinderGeometry(0.2, 0.4, 0.38, 14, 1, true), 0xff8fb1, { pos: [3.5, 1.62, 3.4] }));
  solid(3.25, 0, 3.15, 3.75, 1.8, 3.65);

  // ---- round table + 2 stools (south, middle)
  add(part(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 20), 0xc58c5c, { pos: [1.2, 0.72, 2.8] }));
  add(part(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 8), WOOD2, { pos: [1.2, 0.36, 2.8] }));
  add(part(new THREE.CylinderGeometry(0.3, 0.32, 0.05, 14), WOOD2, { pos: [1.2, 0.025, 2.8] }));
  add(part(new THREE.CylinderGeometry(0.07, 0.06, 0.1, 10), 0xffffff, { pos: [1.0, 0.81, 2.7] }));
  add(part(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), 0x8b5a3c, { pos: [1.0, 0.86, 2.7] }));
  add(part(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 14), 0xfff1dc, { pos: [1.4, 0.77, 2.95] }));
  for (const [x, z] of [[1.33, 2.92], [1.47, 2.98], [1.4, 3.05]]) add(part(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), 0xd8a05a, { pos: [x, 0.8, z] }));
  solid(0.62, 0, 2.22, 1.78, 0.76, 3.38);
  for (const [x, z, col] of [[0.25, 2.95, PALETTE.planetTeal], [2.1, 3.3, PALETTE.pink]]) {
    add(part(new THREE.CylinderGeometry(0.28, 0.26, 0.08, 14), col, { pos: [x, 0.46, z] }));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.44, 5), WOOD2, { pos: [x + Math.cos(a) * 0.17, 0.22, z + Math.sin(a) * 0.17] }));
    }
    solid(x - 0.27, 0, z - 0.27, x + 0.27, 0.5, z + 0.27);
  }

  // ---- bookshelf (west wall, north)
  add(bx(-3.98, 0, -3.3, -3.5, 2.0, -1.5, WOOD2));
  add(bx(-3.5, 0.05, -3.24, -3.45, 1.95, -1.56, 0x6e4530));
  const bookCols = [0xff5a5f, 0xffd23f, 0x5ce1e6, 0x9b5de5, 0x7be07b, 0xff8c42, 0xff8fb1];
  for (let s = 0; s < 3; s++) {
    const y0 = 0.1 + s * 0.63;
    add(bx(-3.98, y0 - 0.04, -3.3, -3.42, y0, -1.5, 0x6e4530));
    let z = -3.22, k = s * 3;
    while (z < -1.62) {
      const w = 0.09 + ((k * 7) % 5) * 0.015, h = 0.36 + ((k * 5) % 4) * 0.05;
      add(bx(-3.9, y0, z, -3.5, y0 + h, z + w, bookCols[k % bookCols.length]));
      z += w + 0.012; k++;
    }
  }
  add(flatStar(0.12, PALETTE.star, 1.4, [-3.7, 2.15, -2.4], Math.PI / 2));
  solid(-4, 0, -3.3, -3.42, 2.0, -1.5);

  // ---- round rug (center)
  add(part(new THREE.CylinderGeometry(1.8, 1.8, 0.02, 36), PALETTE.planetTeal, { pos: [-0.4, 0.01, 0.5] }));
  add(part(new THREE.CylinderGeometry(1.35, 1.35, 0.02, 36), PALETTE.pink, { pos: [-0.4, 0.02, 0.5] }));
  add(part(new THREE.CylinderGeometry(0.9, 0.9, 0.02, 36), 0xfff1dc, { pos: [-0.4, 0.03, 0.5] }));
  {
    const sh = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
      const r = i % 2 ? 0.24 : 0.55, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    add(part(new THREE.ShapeGeometry(sh), PALETTE.star, { pos: [-0.4, 0.042, 0.5], rot: [-Math.PI / 2, 0, 0] }));
  }

  // ---- potted plant (south-west corner)
  add(part(new THREE.CylinderGeometry(0.3, 0.22, 0.45, 12), 0xd9774a, { pos: [-3.4, 0.22, 3.45] }));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const leaf = part(new THREE.ConeGeometry(0.1, 0.8, 5), k % 2 ? 0x3fae6a : 0x5ccf6a, { pos: [-3.4 + Math.cos(a) * 0.12, 0.75, 3.45 + Math.sin(a) * 0.12] });
    leaf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    add(leaf);
  }
  add(part(new THREE.SphereGeometry(0.1, 8, 6), PALETTE.pink, { glow: 1.6, pos: [-3.4, 1.18, 3.45] }));
  solid(-3.72, 0, 3.13, -3.08, 1.0, 3.77);

  // ---- bake
  const B = new Baker();
  B.addTree(root);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const staticMesh = new THREE.Mesh(Baker.merge(B.solid), ch.mats.lit);
  const glowMesh = new THREE.Mesh(Baker.merge(B.glow), glowMat);
  B.disposeSources();
  group.add(staticMesh, glowMesh, view, photoMesh);

  // ---- the fire: gold outside, blue inside, plus a glow and a warm light
  const flameMat = (c, o) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.25), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 10, 1, true), flameMat(0xffb347, 0.85));
  outer.geometry.translate(0, 0.5, 0);
  outer.position.set(0, 0.12, -3.5);
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 8, 1, true), flameMat(0x5ce1e6, 0.9));
  inner.geometry.translate(0, 0.35, 0);
  inner.position.set(0, 0.12, -3.42);
  const fireGlow = makeGlow(0xffb347, 2.6, 0.5);
  fireGlow.position.set(0, 0.6, -3.35);
  const light = new THREE.PointLight(0xffa860, 7, 11, 1.4);
  light.position.set(0, 0.9, -2.7);
  group.add(outer, inner, fireGlow, light);

  // ---- chimney tube for the blast-off (hidden otherwise): bricks inside, bright sky at the top
  const TUBE_H = 16;
  const tg = new THREE.CylinderGeometry(0.62, 0.62, TUBE_H, 14, 40, true);
  tg.translate(0, ROOM.flueY + TUBE_H / 2, 0);
  {
    const p = tg.attributes.position, col = new Float32Array(p.count * 3);
    const a = new THREE.Color(0x6a2a3c), b = new THREE.Color(0x2e1220), m = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const row = Math.floor((p.getY(k) - ROOM.flueY) / 0.4);
      const ang = Math.atan2(p.getZ(k), p.getX(k));
      const brick = Math.floor((ang / (Math.PI * 2)) * 7 + (row % 2) * 0.5);
      m.copy((row + brick) % 2 ? a : b);
      const fade = 1 - Math.min(1, (p.getY(k) - ROOM.flueY) / (TUBE_H * 1.1));
      m.multiplyScalar(0.55 + 0.6 * fade);
      col[k * 3] = m.r; col[k * 3 + 1] = m.g; col[k * 3 + 2] = m.b;
    }
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const tube = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  const sky = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd6f0).multiplyScalar(2.2), toneMapped: false }));
  sky.rotation.x = Math.PI / 2;
  sky.position.y = ROOM.flueY + TUBE_H - 0.05;
  const tubeG = new THREE.Group();
  tubeG.position.copy(ROOM.hearth).setY(0);
  tubeG.add(tube, sky);
  tubeG.visible = false;
  group.add(tubeG);

  ch.scene.add(group);

  /** Room-local -> world. */
  const W = (x, y, z, out = new THREE.Vector3()) => out.set(x + O.x, y + O.y, z + O.z);
  let t = 0, boost = 0;
  return {
    group, colliders, bed, tube: tubeG, light, outer, inner, fireGlow,
    textures: [winTex, photoTex], W,
    frameWorld: (i, out) => W(FRAMES[i][0], FRAMES[i][1], -3.85, out),
    /** fire size boost 0..1 (the countdown makes it roar) */
    setBoost(k) { boost = k; },
    update(dt) {
      t += dt;
      const f = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23.7) * 0.05 + boost * 0.45;
      outer.scale.set(1 + Math.sin(t * 7) * 0.05 + boost * 0.15, f, 1 + Math.cos(t * 9) * 0.05 + boost * 0.15);
      outer.rotation.y = t * 1.3;
      inner.scale.set(1, 1 + Math.sin(t * 15 + 1) * 0.12 + boost * 0.5, 1);
      inner.rotation.y = -t * 2;
      fireGlow.material.opacity = 0.42 + Math.sin(t * 13) * 0.06 + boost * 0.12;
      light.intensity = (6.5 + Math.sin(t * 12) * 0.6 + Math.sin(t * 31) * 0.4) * (1 + boost * 0.35);
    },
  };
}

/** The open, glowing front door (outside). Baked; placed in the house's frame. */
export function makeOpenDoor(ch, frame) {
  const root = new THREE.Group();
  root.add(part(new THREE.BoxGeometry(1.25, 1.4, 0.04), 0xffa860, { glow: 0.95, pos: [0, 0.75, 3.27] }));
  root.add(part(new THREE.CylinderGeometry(0.625, 0.625, 0.04, 18), 0xffa860, { glow: 0.95, pos: [0, 1.45, 3.27], rot: [Math.PI / 2, 0, 0] }));
  root.add(part(new THREE.BoxGeometry(0.7, 0.95, 0.02), 0xffe0b0, { glow: 1.1, pos: [0, 0.8, 3.29] }));
  const hinge = new THREE.Group();
  hinge.position.set(-0.64, 0, 3.3);
  hinge.rotation.y = -1.8;
  hinge.add(part(new THREE.BoxGeometry(1.25, 1.4, 0.1), PALETTE.wood, { pos: [0.625, 0.75, 0] }));
  hinge.add(part(new THREE.CylinderGeometry(0.625, 0.625, 0.1, 16, 1, false, 0, Math.PI), PALETTE.wood, { pos: [0.625, 1.45, 0], rot: [Math.PI / 2, 0, -Math.PI / 2] }));
  hinge.add(part(new THREE.SphereGeometry(0.08, 8, 6), PALETTE.star, { glow: 1.4, pos: [1.03, 0.95, 0.07] }));
  hinge.add(part(new THREE.SphereGeometry(0.08, 8, 6), PALETTE.star, { glow: 1.4, pos: [1.03, 0.95, -0.07] }));
  root.add(hinge);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const g = bakeGroup(root, ch.mats.lit, glow);
  g.position.copy(frame.position);
  g.quaternion.copy(frame.quaternion);
  return g;
}

/** A striped party hat (one mesh, sits on its base, ~0.42 m tall at scale 1). */
export function makePartyHat(ch, colA, colB) {
  const root = new THREE.Group();
  const bands = 4, H = 0.42, R0 = 0.16;
  for (let i = 0; i < bands; i++) {
    const y0 = (i / bands) * H, y1 = ((i + 1) / bands) * H;
    const r0 = R0 * (1 - y0 / H), r1 = R0 * (1 - y1 / H);
    root.add(part(new THREE.CylinderGeometry(Math.max(0.004, r1), r0, y1 - y0, 14), i % 2 ? colB : colA, { pos: [0, (y0 + y1) / 2, 0] }));
  }
  root.add(part(new THREE.SphereGeometry(0.055, 8, 6), 0xffffff, { pos: [0, H + 0.02, 0] }));
  root.add(part(new THREE.TorusGeometry(0.155, 0.02, 5, 16), colB, { pos: [0, 0.01, 0], rot: [Math.PI / 2, 0, 0] }));
  return bakeGroup(root, ch.mats.lit);
}

/** Glowing copies of the crystal arch's studs (Tootle's at home). Same transform as the baked arch. */
export function makeArchGlow(transform) {
  const geos = [];
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const g = new THREE.OctahedronGeometry(0.4, 0);
    g.scale(1, 1.5, 1);
    g.translate(Math.cos(a) * 2.9, 0.6 + Math.sin(a) * 2.9, 0);
    geos.push(g);
  }
  const m = new THREE.Mesh(Baker.merge(geos), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.position.copy(transform.position);
  m.quaternion.copy(transform.quaternion);
  m.visible = false;
  return m;
}
