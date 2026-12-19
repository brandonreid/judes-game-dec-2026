// Chapter 2 visuals. Static scenery is merged into TWO meshes (toon + glow) with vertex colors,
// so the whole neighborhood costs 2 draw calls. Dynamic things (clouds that move/puff/bounce,
// bars, sleeping stars, checkpoint bulbs) are built separately by the chapter.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, toon } from '../../engine/fx.js';
import { STREET_Y } from './level.js';

// ------------------------------------------------------------------ shared unit geometries
function flat(g) { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  sphere: new THREE.SphereGeometry(0.5, 16, 10),
  blob: flat(new THREE.IcosahedronGeometry(0.5, 1)),
  // square frustum, base 1x1, top 0.85x0.85, height 1, base at y=0 (hip roof with a flat top)
  frustum: (() => { const g = new THREE.CylinderGeometry(0.85 * Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, 0.5, 0); return flat(g); })(),
  // gable roof prism (ridge along X), base 1x1 at y=0, height 1
  gable: (() => {
    const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); g.rotateY(Math.PI / 2); return flat(g);
  })(),
  cone: new THREE.ConeGeometry(0.5, 1, 4),
  // puffy cloud: top at y=0, fits in x/z [-0.5, 0.5], bottom about -0.9
  cloud: (() => {
    const parts = [];
    const add = (x, y, z, r) => { const g = new THREE.SphereGeometry(r, 16, 10); g.translate(x, y, z); parts.push(g); };
    add(0, -0.42, 0, 0.5); add(0.26, -0.45, 0.14, 0.32); add(-0.27, -0.44, 0.1, 0.3);
    add(0.08, -0.47, 0.27, 0.3); add(-0.12, -0.46, -0.27, 0.3); add(0.25, -0.5, -0.2, 0.28);
    add(-0.26, -0.5, -0.18, 0.26); add(0.12, -0.3, -0.05, 0.3); add(-0.15, -0.32, 0.08, 0.28);
    const g = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; }));
    parts.forEach((p) => p.dispose());
    return g;
  })(),
};

// ------------------------------------------------------------------ static batch
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
export class Batch {
  constructor() { this.toon = []; this.glow = []; }

  /** Add a transformed copy of geo. color hex; glow = unlit + bloom (intensity > 1 blooms). */
  add(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], color = 0xffffff, glow = false, intensity = 1 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    _m.compose(new THREE.Vector3(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(...scale));
    g.applyMatrix4(_m);
    _c.set(color).multiplyScalar(intensity);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (glow ? this.glow : this.toon).push(g);
    return g;
  }
  /** Box by center + size. */
  box(cx, cy, cz, w, h, d, color, extra = {}) { return this.add(GEO.box, { pos: [cx, cy, cz], scale: [w, h, d], color, ...extra }); }
  /** Box by bottom-center. */
  boxB(cx, by, cz, w, h, d, color, extra = {}) { return this.box(cx, by + h / 2, cz, w, h, d, color, extra); }
  /** Cylinder from a to b (for limbs, ropes, poles). */
  rod(a, b, r, color, extra = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    return this.add(extra.geo || GEO.cyl6, { pos: A.add(B).multiplyScalar(0.5).toArray(), rot: [e.x, e.y, e.z], scale: [r * 2, len, r * 2], color, ...extra });
  }

  build(scene) {
    const out = [];
    if (this.toon.length) {
      const g = mergeGeometries(this.toon);
      const m = new THREE.Mesh(g, toon(0xffffff, { vertexColors: true, emissive: 0x161a48, emissiveIntensity: 1 }));
      m.frustumCulled = false;
      scene.add(m); out.push(m);
    }
    if (this.glow.length) {
      const g = mergeGeometries(this.glow);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
      m.frustumCulled = false;
      scene.add(m); out.push(m);
    }
    for (const g of [...this.toon, ...this.glow]) g.dispose();
    this.toon.length = 0; this.glow.length = 0;
    return out;
  }
}

// ------------------------------------------------------------------ helpers
let _seed = 7;
const rnd = () => { _seed = (_seed * 16807) % 2147483647; return (_seed - 1) / 2147483646; };
const WINDOW_LIT = [0xffc15e, 0xffb347, 0xffd98a, 0xff9e5e];
const WALLS = [PALETTE.houseWall, 0x3b4a85, 0x35406f, 0x4a3f7a];

function windows(b, { x0, x1, z0, z1, y0, y1 }, faces = ['-z', '+x', '-x', '+z'], litChance = 0.75) {
  const rows = Math.max(1, Math.floor((y1 - y0) / 2.6));
  const put = (cx, cy, cz, alongX) => {
    const lit = rnd() < litChance;
    const w = 0.95, h = 1.15;
    if (lit) {
      b.box(cx, cy, cz, alongX ? w : 0.1, h, alongX ? 0.1 : w, WINDOW_LIT[Math.floor(rnd() * WINDOW_LIT.length)], { glow: true, intensity: 1.35 });
    } else {
      b.box(cx, cy, cz, alongX ? w : 0.1, h, alongX ? 0.1 : w, 0x1a1d4a);
    }
    // little sill
    b.box(cx, cy - h / 2 - 0.06, cz, alongX ? w + 0.25 : 0.2, 0.1, alongX ? 0.2 : w + 0.25, 0xd8d2f0);
  };
  for (let r = 0; r < rows; r++) {
    const cy = y1 - 1.5 - r * 2.6;
    if (cy < y0 + 1) break;
    for (const f of faces) {
      const alongX = f.endsWith('z');
      const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1;
      const n = Math.max(1, Math.floor((a1 - a0) / 2.6));
      for (let i = 0; i < n; i++) {
        const a = a0 + ((i + 0.5) / n) * (a1 - a0);
        if (f === '-z') put(a, cy, z0 - 0.03, true);
        if (f === '+z') put(a, cy, z1 + 0.03, true);
        if (f === '-x') put(x0 - 0.03, cy, a, false);
        if (f === '+x') put(x1 + 0.03, cy, a, false);
      }
    }
  }
}

/** A house whose ROOF TOP is the walkable collider top (hip roof with a flat top). */
export function house(b, { x, z, w, d, bottom, top, roof = 0x6b3a5e, wall = null, roofH = 0.75, faces, chimney = false, door = true }) {
  const wallTop = top - roofH;
  const wallCol = wall ?? WALLS[Math.floor(rnd() * WALLS.length)];
  b.boxB(x, bottom, z, w, wallTop - bottom, d, wallCol);
  // roof: frustum + a lighter flat top so it reads as "stand here"
  b.add(GEO.frustum, { pos: [x, wallTop, z], scale: [w + 0.02, roofH, d + 0.02], color: roof });
  b.boxB(x, top - 0.04, z, w * 0.84, 0.06, d * 0.84, new THREE.Color(roof).lerp(new THREE.Color(0xffffff), 0.18).getHex());
  // trim under the roof
  b.boxB(x, wallTop - 0.18, z, w + 0.2, 0.18, d + 0.2, 0xd8d2f0);
  windows(b, { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: bottom, y1: wallTop }, faces);
  if (door) {
    b.boxB(x + w * 0.22, bottom, z - d / 2 - 0.04, 1.3, 2.3, 0.1, 0x8b5a3c);
    b.box(x + w * 0.22, bottom + 2.7, z - d / 2 - 0.1, 0.25, 0.25, 0.25, PALETTE.lamp, { glow: true, intensity: 2.2 });
  }
  if (chimney) {
    b.boxB(x - w * 0.28, wallTop, z + d * 0.2, 1.1, roofH + 1.6, 1.1, 0x9b4a3a);
    b.boxB(x - w * 0.28, top + 0.85, z + d * 0.2, 1.4, 0.25, 1.4, 0x6b2f2a);
  }
}

/** Fence: posts + 2 rails + pickets. along = 'x' | 'z'. */
function fence(b, e) {
  const [x, top, z] = e.p, [w, h, d] = e.s;
  const along = e.posts;
  const len = along === 'x' ? w : d;
  const wood = 0xa07050, dark = 0x6e4a34;
  const at = (a, y, sx, sy, sz, c) => (along === 'x' ? b.box(x - len / 2 + a, y, z, sx, sy, sz, c) : b.box(x, y, z - len / 2 + a, sz, sy, sx, c));
  for (let a = 0.25; a < len; a += 0.55) at(a, top - h / 2 - 0.05, 0.38, h - 0.1, 0.1, wood);
  for (let a = 0; a <= len; a += 3) at(a, top - h / 2, 0.22, h + 0.1, 0.22, dark);
  at(len / 2, top - 0.35, len, 0.14, 0.16, dark);
  at(len / 2, top - h + 0.35, len, 0.14, 0.16, dark);
}

// ------------------------------------------------------------------ world
/**
 * Builds every STATIC visual for the level into the batch.
 * Returns refs the chapter animates (trampoline mat).
 */
export function buildStatic(b, platforms) {
  _seed = 7;
  const refs = {};
  for (const e of platforms) {
    const [x, top, z] = e.p, [w, h, d] = e.s;
    const bottom = top - h;
    switch (e.type) {
      case 'ground': {
        b.boxB(x, bottom, z, w, h, d, PALETTE.grass);
        // lawn stripes + garden path + flower beds
        for (let i = -3; i <= 3; i++) b.boxB(x + i * 4.6, top, z, 2.3, 0.02, d, 0x2a6449);
        for (let k = 0; k < 9; k++) b.boxB(0, top, -8 + k * 2.2, 1.3, 0.04, 1.4, 0x8d8aa8);
        for (let k = 0; k < 18; k++) {
          const fx = (k % 2 ? -1 : 1) * (12 + rnd() * 3.5), fz = -8 + k * 1.8;
          b.add(GEO.blob, { pos: [fx, 0.35, fz], scale: [1.3, 0.9, 1.3], color: 0x1f5a45 });
          b.add(GEO.sphere, { pos: [fx + 0.3, 0.8, fz], scale: [0.25, 0.25, 0.25], color: [0xff8fb1, 0xffd23f, 0x9fd0ff, 0xffffff][k % 4], glow: true, intensity: 1.1 });
        }
        break;
      }
      case 'street': {
        b.boxB(x, bottom, z, w, h, d, 0x1c3a40);
        // a road running along z on the left, sidewalk strips
        b.boxB(-18, top, z, 7, 0.03, d, 0x262a4a);
        for (let k = 0; k < 30; k++) b.boxB(-18, top + 0.03, 30 + k * 5.5, 0.25, 0.02, 2.2, 0xd9d39a);
        b.boxB(-14, top, z, 1.2, 0.06, d, 0x4a4e78);
        break;
      }
      case 'bighouse': {
        // Mr. Pickles' house, seen from the back yard
        b.boxB(x, bottom, z, w, h, d, PALETTE.houseWall);
        b.add(GEO.gable, { pos: [x, top, z], scale: [w + 1, 4.5, d + 1], color: 0x5a2f4e });
        b.boxB(x - 4, top + 1, z - 1, 1.4, 4.5, 1.4, 0x9b4a3a);
        windows(b, { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: bottom, y1: top }, ['+z', '+x', '-x'], 0.85);
        b.boxB(x, 0, z + d / 2 + 0.05, 1.6, 2.4, 0.12, 0x8b5a3c); // back door
        b.boxB(x + 0.45, 0.05, z + d / 2 + 0.13, 0.5, 0.4, 0.04, 0x5c3a28); // cat flap
        b.boxB(x, 0, z + d / 2 + 1.0, 4, 0.25, 2, 0x8b5a3c); // porch step
        break;
      }
      case 'fence': fence(b, e); break;
      case 'wall': {
        b.boxB(x, bottom - 3.2, z, w, h + 3.2, d, 0x5b4a7a);
        b.boxB(x, top, z, w + 0.1, 0.15, d + 0.2, 0x7a6a9a);
        break;
      }
      case 'cans': {
        for (const sx of [-1, 1]) {
          const cx = x + sx * w / 4;
          b.add(GEO.cyl, { pos: [cx, bottom + h / 2 - 0.05, z], scale: [1.9, h - 0.1, 1.9], color: 0x7d8bb0 });
          b.add(GEO.cyl, { pos: [cx, top - 0.06, z], scale: [2.0, 0.12, 2.0], color: 0x56628a });
          b.boxB(cx, top, z, 0.6, 0.12, 0.15, 0x3d4668);
          for (const ry of [0.3, 0.65]) b.add(GEO.cyl, { pos: [cx, bottom + h * ry, z], scale: [1.95, 0.05, 1.95], color: 0x56628a });
        }
        break;
      }
      case 'crates': {
        const ch = h / 2;
        for (const [ox, oy] of [[-0.75, 0], [0.75, 0], [-0.75, ch], [0.75, ch]]) {
          const cx = x + ox * (w / 3), by = bottom + oy;
          b.boxB(cx, by, z, w / 2 - 0.04, ch - 0.02, d, 0xb07a4c);
          for (const t of [0.15, 0.85]) b.boxB(cx, by + ch * t - 0.08, z, w / 2, 0.16, d + 0.04, 0x7a4f30);
        }
        break;
      }
      case 'doghouse': {
        b.boxB(x, bottom, z, w, h - 0.4, d, 0xc0603a);
        b.add(GEO.frustum, { pos: [x, top - 0.4, z], scale: [w + 0.3, 0.4, d + 0.3], color: 0x6b3a2e });
        b.boxB(x, bottom, z - d / 2 - 0.02, 0.9, 0.85, 0.06, 0x2a1a1a);
        break;
      }
      case 'tramp': {
        b.add(new THREE.TorusGeometry(0.5, 0.06, 8, 24), { pos: [x, top - 0.05, z], rot: [Math.PI / 2, 0, 0], scale: [w, w, 1.5], color: 0x3a3f6a });
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.6; b.boxB(x + Math.cos(a) * w * 0.42, bottom, z + Math.sin(a) * w * 0.42, 0.12, h - 0.05, 0.12, 0x3a3f6a); }
        refs.tramp = { x, top, z, w };
        break;
      }
      case 'shed': {
        b.boxB(x, bottom, z, w, h - 0.6, d, 0x6a5a8a);
        b.add(GEO.frustum, { pos: [x, top - 0.6, z], scale: [w + 0.02, 0.6, d + 0.02], color: 0x3d6a9e });
        b.boxB(x, top - 0.04, z, w * 0.84, 0.06, d * 0.84, 0x5a86b8);
        b.boxB(x, bottom, z - d / 2 - 0.03, 1.4, 2.2, 0.08, 0x8b5a3c);
        b.box(x - 1.3, bottom + 2.2, z - d / 2 - 0.05, 0.6, 0.6, 0.06, 0xffd98a, { glow: true, intensity: 1.5 });
        break;
      }
      case 'house':
        house(b, { x, z, w, d, bottom, top, roof: e.roof, roofH: 0.75 });
        break;
      case 'line': {
        // two ropes between the houses + laundry hanging below
        for (const sx of [-0.45, 0.45]) {
          b.rod([x + sx, top - 0.05, z - d / 2 - 0.2], [x + sx, top - 0.05, z + d / 2 + 0.2], 0.06, 0xf0ead0);
          b.box(x + sx, top - 0.12, z - d / 2 + 0.1, 0.18, 0.3, 0.18, 0x6b4a34);
          b.box(x + sx, top - 0.12, z + d / 2 - 0.1, 0.18, 0.3, 0.18, 0x6b4a34);
        }
        const clothes = [[0xff8fb1, 0.9, 1.0], [0x5ce1e6, 0.5, 0.7], [0xffd23f, 1.1, 0.9], [0x9b5de5, 0.5, 0.6], [0x7be07b, 0.8, 1.1], [0xff8c42, 0.5, 0.7]];
        clothes.forEach(([c, cw, ch], i) => {
          const sx = i % 2 ? 0.45 : -0.45;
          const cz = z - d / 2 + 0.7 + i * ((d - 1.2) / (clothes.length - 1));
          b.box(x + sx, top - 0.1 - ch / 2, cz, 0.05, ch, cw, c);
          b.box(x + sx, top - 0.02, cz, 0.1, 0.16, 0.06, 0xffffff);
        });
        break;
      }
      case 'chimney': {
        b.boxB(x, bottom, z, w, h - 0.3, d, 0x9b4a3a);
        for (let y = bottom + 1; y < top - 0.5; y += 1.1) b.boxB(x, y, z, w + 0.04, 0.08, d + 0.04, 0x7d3a2e);
        b.boxB(x, top - 0.3, z, w + 0.3, 0.3, d + 0.3, 0x6b2f2a);
        b.boxB(x, top - 0.02, z, w * 0.8, 0.03, d * 0.8, 0x2a1a24);
        break;
      }
      case 'branch': {
        b.boxB(x, bottom, z, w, h, d, 0x9a6a44);
        b.boxB(x, top - 0.02, z, w - 0.25, 0.05, d - 0.25, 0xb88a5c);
        b.rod([x, bottom + 0.1, z], [TREE.x, bottom - 0.6, TREE.z], 0.28, 0x6e4a34);
        b.add(GEO.blob, { pos: [x + (x - TREE.x) * 0.25, top + 0.15, z + (z - TREE.z) * 0.25], scale: [1.3, 0.8, 1.3], color: 0x2e7a55 });
        break;
      }
      case 'nest': {
        b.add(new THREE.TorusGeometry(0.5, 0.14, 8, 20), { pos: [x, top - 0.12, z], rot: [Math.PI / 2, 0, 0], scale: [w, w, 2.5], color: 0x8b6a44 });
        b.add(GEO.cyl, { pos: [x, top - h / 2, z], scale: [w * 0.95, h, w * 0.95], color: 0x6e5034 });
        for (let i = 0; i < 3; i++) b.add(GEO.sphere, { pos: [x - 0.9 + i * 0.35, top + 0.18, z + 1.0 - i * 0.15], scale: [0.32, 0.42, 0.32], color: [0xc8f0ff, 0xfff0c8, 0xffd6e8][i] });
        refs.nest = e;
        break;
      }
      case 'cloud':
        b.add(GEO.cloud, { pos: [x, top + 0.08, z], scale: [w, Math.max(1.2, h * 1.3), d], color: PALETTE.cloud });
        break;
      case 'ledge': {
        // the Moon's chin: a cream shelf with a rounded lip
        b.boxB(x, bottom, z, w, h, d, PALETTE.moon);
        b.add(GEO.cyl, { pos: [x, top - h / 2, z - d / 2], rot: [0, 0, Math.PI / 2], scale: [h, w, h], color: PALETTE.moonShadow });
        break;
      }
      default: break;
    }
  }
  return refs;
}

export const TREE = { x: -7, z: 84 };

/** The big backyard-to-clouds tree trunk + foliage, and the scenery around the level. */
export function buildScenery(b) {
  // tree
  b.rod([TREE.x, STREET_Y, TREE.z], [TREE.x, 18.5, TREE.z], 0.9, 0x6e4a34, { geo: GEO.cyl });
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4, r = 2 + (i % 3);
    b.add(GEO.blob, { pos: [TREE.x - 2.5 + Math.cos(a) * r, 6 + (i % 5) * 1.7, TREE.z + 2 + Math.sin(a) * r], scale: [4.2, 3.4, 4.2], color: i % 2 ? 0x1f5a45 : 0x2a6a50 });
  }
  b.add(GEO.blob, { pos: [TREE.x - 4.5, 14, TREE.z + 5], scale: [4, 3.6, 4], color: 0x2a6a50 });

  // neighborhood decor houses (not on the route) with glowing windows
  for (let k = 0; k < 22; k++) {
    const side = k % 2 ? 1 : -1;
    const x = side * (20 + rnd() * 18);
    const z = 30 + Math.floor(k / 2) * 14 + rnd() * 4;
    const w = 7 + rnd() * 4, d = 6 + rnd() * 3, top = 3 + rnd() * 6;
    house(b, { x, z, w, d, bottom: STREET_Y, top, roof: [0x6b3a5e, 0x3d5a80, 0x2f6f6f, 0x8b4a3c][k % 4], roofH: 1.4, chimney: rnd() < 0.5, faces: ['-z', side > 0 ? '-x' : '+x'] });
  }
  // street lamps
  for (let k = 0; k < 14; k++) {
    const z = 30 + k * 11;
    b.boxB(-13.6, STREET_Y, z, 0.18, 5, 0.18, 0x2a2e50);
    b.boxB(-13.6 - 0.6, STREET_Y + 5, z, 1.4, 0.12, 0.14, 0x2a2e50);
    b.box(-14.4, STREET_Y + 4.8, z, 0.45, 0.35, 0.45, PALETTE.lamp, { glow: true, intensity: 2.4 });
  }
  // backyard lamp post next to the start
  b.boxB(5.5, 0, 0.5, 0.16, 2.6, 0.16, 0x2a2e50);
  b.box(5.5, 2.75, 0.5, 0.4, 0.4, 0.4, PALETTE.lamp, { glow: true, intensity: 2.4 });
  // far hills ring (dark silhouettes)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    b.add(GEO.blob, { pos: [Math.cos(a) * 190, -14, 100 + Math.sin(a) * 190], scale: [110, 34 + (k % 3) * 12, 70], color: 0x161a45 });
  }
}

// ------------------------------------------------------------------ checkpoints
const DIM = new THREE.Color(0x5a5f8f);
/** Static parts into the batch; returns the bulb position. kind: lantern | antenna | flag */
export function checkpointStatic(b, cp) {
  const [x, y, z] = cp.at;
  if (cp.kind === 'antenna') {
    b.boxB(x, y, z, 0.14, 2.6, 0.14, 0x8a90b8);
    [[2.4, 1.8], [2.0, 1.4], [1.6, 1.0]].forEach(([h, w]) => b.box(x, y + h, z, w, 0.07, 0.07, 0x8a90b8));
    b.box(x, y + 1.2, z, 0.07, 0.07, 1.0, 0x8a90b8);
    return [x, y + 2.8, z];
  }
  if (cp.kind === 'flag') {
    b.boxB(x, y, z, 0.1, 1.7, 0.1, 0xd8d2f0);
    return [x, y + 1.85, z];
  }
  // lantern
  b.boxB(x, y, z, 0.16, 1.7, 0.16, 0x2a2e50);
  b.boxB(x, y + 1.7, z, 0.6, 0.08, 0.6, 0x2a2e50);
  b.boxB(x, y + 2.4, z, 0.7, 0.1, 0.7, 0x2a2e50);
  for (const [ox, oz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) b.boxB(x + ox, y + 1.75, z + oz, 0.05, 0.65, 0.05, 0x2a2e50);
  return [x, y + 2.08, z];
}
export { DIM as CP_DIM };
