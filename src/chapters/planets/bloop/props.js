// Puffball Meadow props: part-builders (unplaced groups of bake part()s, origin = base, +Y up) for
// MiniPlanet.bake(), plus the stream ribbon. Everything here ends up in the planet's 2 baked meshes.
import * as THREE from 'three';
import { part } from '../../shared/sphere/index.js';

export const COL = {
  grass: 0xb8f2a0, grassDark: 0x8fd88a, grassLight: 0xe6ffd0,
  sky: 0x1e3a5f, pink: 0xff8fb1, pinkLight: 0xffc2d6, puff: 0xfff4fa, gold: 0xffd23f,
  leaf: 0x6fcf6a, leafDark: 0x4fb35a, straw: 0xe8b86b, strawDark: 0xc98f4a, wood: 0xd99a62,
  water: 0x7fd8ff, waterLight: 0xc4f1ff, mint: 0x9ff0d0, lilac: 0xc9a8ff,
};

/** Candy lollipop tree: white stick + a big swirly disc (concentric rings). */
export function lollipopParts({ colors = [COL.pink, COL.puff], height = 2.4, r = 1.0 } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.08, 0.11, height, 8), 0xfff8f0, { pos: [0, height / 2, 0] }));
  const y = height + r * 0.82;
  g.add(part(new THREE.CylinderGeometry(r, r, 0.26, 28), colors[0], { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }));
  const rings = 3;
  for (let i = 0; i < rings; i++) {
    const rr = r * (0.84 - i * 0.26);
    for (const s of [-1, 1]) {
      g.add(part(new THREE.TorusGeometry(rr, 0.075, 6, 28), colors[(i + 1) % colors.length], { pos: [0, y, s * 0.13] }));
    }
  }
  g.add(part(new THREE.SphereGeometry(0.13, 10, 8), COL.gold, { pos: [0, y, 0.14], scale: [1, 1, 0.4], glow: 1.4 }));
  g.add(part(new THREE.SphereGeometry(0.13, 10, 8), COL.gold, { pos: [0, y, -0.14], scale: [1, 1, 0.4], glow: 1.4 }));
  // a ribbon bow under the candy
  for (const s of [-1, 1]) g.add(part(new THREE.ConeGeometry(0.14, 0.3, 6), COL.gold, { pos: [s * 0.16, height - 0.02, 0], rot: [0, 0, s * Math.PI / 2] }));
  return g;
}

/** Round bush: a few green puffs with glowing berries. */
export function bushParts({ size = 1, berry = COL.pink } = {}) {
  const g = new THREE.Group();
  const puffs = [[0, 0.5, 0, 0.62], [0.5, 0.38, 0.15, 0.45], [-0.45, 0.36, -0.1, 0.48], [0.05, 0.34, 0.5, 0.4], [-0.1, 0.36, -0.48, 0.42]];
  puffs.forEach(([x, y, z, r], i) => g.add(part(new THREE.SphereGeometry(r * size, 12, 9), i % 2 ? COL.leaf : COL.leafDark, { pos: [x * size, y * size, z * size] })));
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, rr = 0.55 * size, y = (0.35 + (i % 3) * 0.2) * size;
    g.add(part(new THREE.SphereGeometry(0.075 * size, 6, 5), berry, { pos: [Math.cos(a) * rr, y, Math.sin(a) * rr], glow: 1.5 }));
  }
  return g;
}

/** Grassy mound: steep sides + a rounded top (pairs with a dome solid: top H, dome D). */
export function moundParts({ rad = 2.2, H = 1.5, dome = 0.5 } = {}) {
  const g = new THREE.Group();
  const side = H - dome;
  g.add(part(new THREE.CylinderGeometry(rad, rad * 1.15, side, 28, 1), COL.grassDark, { pos: [0, side / 2, 0] }));
  g.add(part(new THREE.TorusGeometry(rad * 1.12, 0.12, 6, 32), 0x7fcf78, { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.SphereGeometry(rad, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), COL.grass, { pos: [0, side - 0.01, 0], scale: [1, dome / rad, 1] }));
  // a lip of lighter grass and a ring of flowers around the top
  g.add(part(new THREE.TorusGeometry(rad * 0.99, 0.09, 6, 32), COL.grassLight, { pos: [0, side, 0], rot: [Math.PI / 2, 0, 0] }));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.add(part(new THREE.SphereGeometry(0.11, 7, 5), [COL.pink, COL.puff, COL.gold][i % 3], { pos: [Math.cos(a) * rad * 0.92, side + 0.08, Math.sin(a) * rad * 0.92], scale: [1, 0.6, 1], glow: i % 3 === 2 ? 1.3 : 0 }));
  }
  return g;
}

/** Bloop's nest: a straw ring with a soft pink cushion inside. Pair with a low flat solid. */
export function nestParts({ R = 2.5 } = {}) {
  const g = new THREE.Group();
  const tube = 0.36;
  g.add(part(new THREE.TorusGeometry(R - tube, tube, 10, 36), COL.straw, { pos: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.8] }));
  g.add(part(new THREE.CylinderGeometry(R - tube * 1.2, R - tube * 1.2, 0.12, 32), COL.pinkLight, { pos: [0, 0.18, 0] }));
  g.add(part(new THREE.CylinderGeometry(R - tube * 2.4, R - tube * 2.4, 0.04, 32), COL.puff, { pos: [0, 0.25, 0] }));
  // twigs poking out of the straw
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.2;
    const tw = part(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 5), i % 2 ? COL.strawDark : COL.wood, { pos: [Math.cos(a) * (R - tube), 0.3 + (i % 3) * 0.05, Math.sin(a) * (R - tube)] });
    tw.rotation.set(Math.PI / 2, 0, 0);
    tw.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -a);
    tw.rotateX(0.4 * ((i % 3) - 1));
    g.add(tw);
  }
  // fluffy feather tufts on the rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.add(part(new THREE.SphereGeometry(0.16, 8, 6), i % 2 ? COL.puff : COL.pinkLight, { pos: [Math.cos(a) * (R - tube), 0.55, Math.sin(a) * (R - tube)], scale: [1, 0.7, 1] }));
  }
  return g;
}

/** Little arched wooden bridge, length along local Z. */
export function bridgeParts({ len = 3.4, wide = 1.5, arch = 0.45 } = {}) {
  const g = new THREE.Group();
  const N = 9;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1), z = (u - 0.5) * len, y = Math.sin(u * Math.PI) * arch + 0.08;
    const slope = Math.cos(u * Math.PI) * arch * Math.PI / len;
    g.add(part(new THREE.BoxGeometry(wide, 0.1, len / N * 0.92), i % 2 ? COL.wood : 0xe7ad75, { pos: [0, y, z], rot: [-Math.atan(slope), 0, 0] }));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const u = i / 3, z = (u - 0.5) * len * 0.9, y = Math.sin((0.05 + u * 0.9) * Math.PI) * arch;
      g.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.6, 6), 0xfff1dc, { pos: [s * wide * 0.5, y + 0.35, z] }));
      g.add(part(new THREE.SphereGeometry(0.08, 8, 6), [COL.pink, COL.gold][i % 2], { pos: [s * wide * 0.5, y + 0.68, z], glow: i % 2 ? 1.4 : 0 }));
    }
    // rail
    const rail = new THREE.CatmullRomCurve3([0, 1, 2, 3].map((i) => {
      const u = i / 3; return new THREE.Vector3(s * wide * 0.5, Math.sin((0.05 + u * 0.9) * Math.PI) * arch + 0.6, (u - 0.5) * len * 0.9);
    }));
    g.add(part(new THREE.TubeGeometry(rail, 12, 0.035, 5), 0xfff1dc));
  }
  return g;
}

/** A daisy-ish flower: stem + petal disc + glowing center (cheap: ~60 triangles). */
export function flowerParts(petal = COL.pink, center = COL.gold, s = 1) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.015 * s, 0.02 * s, 0.32 * s, 4), COL.leafDark, { pos: [0, 0.16 * s, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.12 * s, 0.07 * s, 0.035 * s, 10), petal, { pos: [0, 0.33 * s, 0], rot: [0.25, 0, 0.1] }));
  g.add(part(new THREE.SphereGeometry(0.045 * s, 6, 3), center, { pos: [0, 0.36 * s, 0], scale: [1, 0.6, 1], glow: 1.3 }));
  return g;
}

/**
 * A wiggly stream ribbon lying on the planet: a list of surface points (unit dirs) -> strips of
 * geometry in WORLD coordinates, [{ geo, color }] (grass bank | water | light middle | water | bank),
 * tapered at both ends. Bake each strip as a part() (see BloopPlanet.bakeWorld).
 */
export function streamStrips(world, pts, { width = 1.7, lift = 0.035 } = {}) {
  const side = new THREE.Vector3(), t = new THREE.Vector3(), p = new THREE.Vector3();
  const rows = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    t.copy(b).sub(a).normalize();
    side.crossVectors(pts[i], t).normalize();
    const u = i / (pts.length - 1), taper = Math.min(1, Math.sin(u * Math.PI) * 2.2);
    const w = width * 0.5 * taper, bank = 0.28 * taper;
    const offs = [-w - bank, -w, -0.22 * w, 0.22 * w, w, w + bank];
    rows.push(offs.map((o, k) => {
      p.copy(pts[i]).multiplyScalar(world.R).addScaledVector(side, o);
      return p.normalize().multiplyScalar(world.R + lift + (k === 0 || k === 5 ? -0.025 : 0) + (k === 2 || k === 3 ? 0.004 : 0)).clone();
    }));
  }
  const colors = [0x9fe3b0, COL.water, COL.waterLight, COL.water, 0x9fe3b0];
  return colors.map((color, k) => {
    const pos = [], nrm = [];
    for (let i = 0; i < rows.length - 1; i++) {
      const q = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]];
      for (const j of [0, 2, 1, 0, 3, 2]) {
        pos.push(q[j].x, q[j].y, q[j].z);
        const n = q[j].clone().normalize();
        nrm.push(n.x, n.y, n.z);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    return { geo, color };
  });
}
