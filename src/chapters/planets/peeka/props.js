// Peekaboo Grove part-builders. Each returns an UNPLACED THREE.Group of bake part()s
// (origin = base on the ground, +Y up, +Z = the heading you bake it with). All of them are baked by
// MiniPlanet.bake(), so the whole forest costs the kit's 2 static draw calls.
import * as THREE from 'three';
import { part } from '../../shared/sphere/index.js';

export const COL = {
  ground: 0x3b2a5c, groundDark: 0x2c1f4a, groundHi: 0x5a4486,
  capTeal: 0x5ce1e6, capPink: 0xff4fd8, stem: 0xf4ebc1,
  firefly: 0xfff6c8, peeka: 0x6ec6ff,
  bark: 0x7a5442, barkDark: 0x5a3b32, wood: 0xd9b98a, hole: 0x140b22,
  moss: 0x3fae8f, leafA: 0x2f7f86, leafB: 0x4a9a8c, leafC: 0x6a4fa8,
};

const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();

/** Big glowing mushroom: tall stem, domed cap with glowing spots, softly glowing gills. */
export function bigMushroomParts({ capR = 2.2, capH = 1.2, stemH = 3, stemR = 0.45, cap = COL.capTeal, lean = 0 } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(stemR * 0.8, stemR * 1.15, stemH, 12), COL.stem, { glow: 0.62, pos: [0, stemH / 2, 0], rot: [lean, 0, 0] }));
  // little skirt ring on the stem
  g.add(part(new THREE.CylinderGeometry(stemR * 1.35, stemR * 0.85, 0.18, 12), lighten(COL.stem, 0.3), { glow: 0.8, pos: [0, stemH * 0.72, 0] }));
  const top = new THREE.Group();
  top.position.set(0, stemH, Math.sin(lean) * stemH * 0.5);
  top.add(part(new THREE.SphereGeometry(capR, 22, 11, 0, Math.PI * 2, 0, Math.PI / 2), cap, { scale: [1, capH / capR, 1] }));
  // glowing gills underneath (a soft disc in the cap color)
  top.add(part(new THREE.CylinderGeometry(capR * 0.97, stemR * 1.1, 0.22, 22, 1, true), cap, { glow: 0.55, pos: [0, -0.1, 0] }));
  top.add(part(new THREE.CircleGeometry(capR * 0.97, 22), lighten(cap, 0.2), { glow: 0.45, rot: [Math.PI / 2, 0, 0], pos: [0, 0.0, 0] }));
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996, rr = i === 0 ? 0 : 0.3 + (i % 3) * 0.2;
    const n = new THREE.Vector3(Math.cos(a) * rr, Math.sqrt(Math.max(0.05, 1 - rr * rr)), Math.sin(a) * rr);
    const dot = part(new THREE.SphereGeometry(capR * 0.12, 8, 6), COL.firefly, { glow: 1.25, scale: [1, 0.35, 1] });
    dot.position.set(n.x * capR, n.y * capH, n.z * capR);
    dot.lookAt(dot.position.clone().multiplyScalar(2));
    dot.rotateX(Math.PI / 2);
    top.add(dot);
  }
  g.add(top);
  return g;
}

/** A cluster of 2-4 tiny mushrooms with glowing caps (ground decoration). */
export function miniShroomParts({ n = 3, colors = [COL.capTeal, COL.capPink, COL.firefly], size = 1 } = {}) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random(), r = i === 0 ? 0 : 0.22 + Math.random() * 0.15;
    const s = size * (i === 0 ? 1 : 0.55 + Math.random() * 0.35);
    const h = 0.28 * s, cr = 0.13 * s;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.add(part(new THREE.CylinderGeometry(0.025 * s, 0.035 * s, h, 5), COL.stem, { pos: [x, h / 2, z] }));
    g.add(part(new THREE.SphereGeometry(cr, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), colors[(i + Math.floor(Math.random() * 3)) % colors.length], { glow: 1.1, pos: [x, h, z], scale: [1, 0.7, 1] }));
  }
  return g;
}

/**
 * Hollow log lying along +Z with a knot hole on top in the middle (Peeka pokes out of it).
 * Returns { g, top } where top = height of the log's top surface.
 */
export function hollowLogParts({ len = 3.2, r = 0.55 } = {}) {
  const g = new THREE.Group();
  const y = r;
  const bark = part(new THREE.CylinderGeometry(r, r * 1.04, len, 16, 1, true), COL.bark, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  g.add(bark);
  for (const s of [-1, 1]) {
    // dark hollow inside + a pale cut ring at each end
    g.add(part(new THREE.CircleGeometry(r * 0.78, 16), COL.hole, { pos: [0, y, s * (len / 2 - 0.12)], rot: [0, s > 0 ? 0 : Math.PI, 0] }));
    g.add(part(new THREE.RingGeometry(r * 0.76, r * 1.0, 18), COL.wood, { pos: [0, y, s * (len / 2 + 0.005)], rot: [0, s > 0 ? 0 : Math.PI, 0] }));
  }
  // knot hole on top + a lip around it
  g.add(part(new THREE.CircleGeometry(0.34, 16), COL.hole, { pos: [0, 2 * r + 0.012, 0], rot: [-Math.PI / 2, 0, 0], scale: [1, 1.25, 1] }));
  g.add(part(new THREE.TorusGeometry(0.36, 0.06, 6, 16), COL.barkDark, { pos: [0, 2 * r + 0.0, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1.25, 1] }));
  // moss + a few glowing mushrooms growing on it
  g.add(part(new THREE.SphereGeometry(0.4, 10, 6), COL.moss, { pos: [0, 2 * r - 0.08, len * 0.32], scale: [1.1, 0.35, 1.4] }));
  g.add(part(new THREE.SphereGeometry(0.3, 10, 6), COL.moss, { pos: [0.1, 2 * r - 0.08, -len * 0.3], scale: [1.1, 0.35, 1.2] }));
  for (const [z, c] of [[len * 0.38, COL.capPink], [len * 0.28, COL.capTeal], [-len * 0.36, COL.capTeal]]) {
    g.add(part(new THREE.CylinderGeometry(0.03, 0.04, 0.2, 5), COL.stem, { pos: [0.18, 2 * r + 0.02, z] }));
    g.add(part(new THREE.SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c, { glow: 1.1, pos: [0.18, 2 * r + 0.12, z], scale: [1, 0.7, 1] }));
  }
  // a branch stub
  g.add(part(new THREE.CylinderGeometry(0.08, 0.12, 0.6, 6), COL.bark, { pos: [-r * 0.9, y + 0.35, -len * 0.15], rot: [0, 0, 0.9] }));
  return { g, top: 2 * r };
}

/** Round leafy bush with glowing berries. Returns { g, top }. */
export function bushParts({ size = 1, colors = [COL.leafA, COL.leafB, COL.leafC] } = {}) {
  const g = new THREE.Group();
  const blobs = [[0, 0.55, 0, 0.72], [0.55, 0.42, 0.15, 0.5], [-0.5, 0.45, 0.1, 0.52], [0.15, 0.42, 0.55, 0.48], [-0.1, 0.44, -0.55, 0.5], [0.2, 0.85, -0.1, 0.42]];
  blobs.forEach(([x, y, z, r], i) => g.add(part(new THREE.SphereGeometry(r * size, 12, 9), colors[i % colors.length], { pos: [x * size, y * size, z * size] })));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, yy = 0.35 + (i % 4) * 0.17;
    const rr = Math.sqrt(Math.max(0.1, 1 - ((yy - 0.5) / 0.75) ** 2)) * 0.78;
    g.add(part(new THREE.SphereGeometry(0.055 * size, 6, 4), i % 3 ? COL.firefly : COL.capPink, { glow: 1.4, pos: [Math.cos(a) * rr * size, yy * size, Math.sin(a) * rr * size] }));
  }
  return { g, top: 1.05 * size };
}

/** The giant stump: hollow top Peeka hides in, big roots, rings, moss and glowing mushrooms. */
export function stumpParts({ r = 1.3, h = 1.4 } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(r, r * 1.12, h, 18, 1, true), COL.bark, { pos: [0, h / 2, 0] }));
  g.add(part(new THREE.RingGeometry(r * 0.48, r * 1.0, 24, 3), COL.wood, { pos: [0, h, 0], rot: [-Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.TorusGeometry(r * 0.74, 0.025, 4, 28), lighten(COL.barkDark, 0.15), { pos: [0, h + 0.01, 0], rot: [Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.CircleGeometry(r * 0.5, 20), COL.hole, { pos: [0, h - 0.05, 0], rot: [-Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.TorusGeometry(r * 0.99, 0.07, 6, 26), COL.barkDark, { pos: [0, h - 0.02, 0], rot: [Math.PI / 2, 0, 0] }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const root = part(new THREE.ConeGeometry(0.32, 1.5, 6), i % 2 ? COL.bark : COL.barkDark);
    root.position.set(Math.cos(a) * (r + 0.35), 0.22, Math.sin(a) * (r + 0.35));
    root.lookAt(new THREE.Vector3(Math.cos(a) * 10, -1.5, Math.sin(a) * 10));
    root.rotateX(Math.PI / 2);
    g.add(root);
  }
  g.add(part(new THREE.SphereGeometry(0.5, 10, 6), COL.moss, { pos: [r * 0.75, h - 0.05, r * 0.35], scale: [1, 0.3, 1] }));
  // shelf mushrooms on the side (glowing)
  for (const [a, y, c] of [[0.6, 0.6, COL.capTeal], [0.95, 0.85, COL.capTeal], [3.6, 0.5, COL.capPink], [4.0, 0.8, COL.capPink]]) {
    g.add(part(new THREE.SphereGeometry(0.28, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), c, { glow: 0.9, pos: [Math.cos(a) * (r + 0.05), y, Math.sin(a) * (r + 0.05)], scale: [1, 0.35, 1] }));
  }
  return { g, top: h };
}

/** A little burrow hole: dark opening with a soft dirt ring and two leaves. */
export function burrowParts() {
  const g = new THREE.Group();
  g.add(part(new THREE.CircleGeometry(0.36, 16), COL.hole, { pos: [0, 0.035, 0], rot: [-Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.TorusGeometry(0.4, 0.1, 6, 18), COL.groundDark, { pos: [0, 0.02, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6] }));
  for (const [a, c] of [[0.5, COL.leafB], [2.6, COL.leafC]]) {
    g.add(part(new THREE.SphereGeometry(0.18, 8, 5), c, { pos: [Math.cos(a) * 0.55, 0.04, Math.sin(a) * 0.55], scale: [1.4, 0.15, 0.6], rot: [0, -a, 0] }));
  }
  return { g, top: 0 };
}

/** A clump of curly fern fronds (flattened cones fanned out). */
export function fernParts({ n = 5, colors = [0x3fb3a0, 0x2f9a96, 0x5cc8a8], size = 1 } = {}) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const len = (0.6 + Math.random() * 0.35) * size;
    const f = part(new THREE.ConeGeometry(0.12 * size, len, 4), colors[i % colors.length], { scale: [1, 1, 0.3] });
    f.position.set(Math.cos(a) * 0.18 * size, len * 0.42, Math.sin(a) * 0.18 * size);
    f.rotation.set(0, -a, 0);
    f.rotateZ(-0.75);
    g.add(f);
  }
  g.add(part(new THREE.SphereGeometry(0.05 * size, 6, 4), COL.firefly, { glow: 1.3, pos: [0, 0.5 * size, 0] }));
  return g;
}
