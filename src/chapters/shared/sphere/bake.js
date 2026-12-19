// Baking: build props from little primitive meshes, then merge them into ONE geometry with vertex
// colors, so a whole planet of static props costs two draw calls (lit + glowing).
// (Copied from Chapter 4's ch4/bake.js so the kit doesn't depend on Chapter 4 files.)
//
//   const g = new THREE.Group();
//   g.add(part(new THREE.ConeGeometry(1, 2, 8), 0x37a374, { pos: [0, 1, 0] }));
//   g.add(part(new THREE.SphereGeometry(0.2, 8, 6), 0xffd23f, { glow: 1.6, pos: [0, 2.1, 0] }));  // glow > 0 = unlit + bloom
//   planet.bake(g, dir, headingDeg)        // MiniPlanet does the Baker bookkeeping for you
//   const live = bakeGroup(g, litMat, glowMat)  // or: one live Mesh(es) for an animated prop
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _c = new THREE.Color();

/** A mesh that only carries a color for baking. glow > 0 = unlit + bright (bloom). */
export function part(geo, color, { glow = 0, pos, rot, scale } = {}) {
  const m = new THREE.Mesh(geo);
  m.userData.color = color;
  m.userData.glow = glow;
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale !== undefined) {
    if (typeof scale === 'number') m.scale.setScalar(scale); else m.scale.set(scale[0], scale[1], scale[2]);
  }
  return m;
}

/** Plain geometry (position, normal, color) from a geometry + color + matrix. */
export function colored(geo, color, matrix = null, glow = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.morphAttributes = {};
  if (matrix) g.applyMatrix4(matrix);
  _c.set(color);
  if (glow) _c.multiplyScalar(glow);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export class Baker {
  constructor() {
    this.solid = [];
    this.glow = [];
    this.sources = new Set();
  }

  /** Bake every part() under root (call after root is positioned). Removes nothing. */
  addTree(root, relativeTo = null) {
    root.updateMatrixWorld(true);
    const inv = relativeTo ? new THREE.Matrix4().copy(relativeTo.matrixWorld).invert() : null;
    const mat = new THREE.Matrix4();
    root.traverse((o) => {
      if (!o.isMesh || o.userData.color === undefined) return;
      mat.copy(o.matrixWorld);
      if (inv) mat.premultiply(inv);
      this.sources.add(o.geometry);
      const g = colored(o.geometry, o.userData.color, mat, o.userData.glow);
      (o.userData.glow ? this.glow : this.solid).push(g);
    });
  }

  addGeometry(g, glow = false) { (glow ? this.glow : this.solid).push(g); }

  static merge(list) {
    if (!list.length) return null;
    const g = mergeGeometries(list);
    for (const x of list) x.dispose();
    list.length = 0;
    return g;
  }

  /** Free the source primitives (call once everything is baked). */
  disposeSources() { for (const g of this.sources) g.dispose(); this.sources.clear(); }
}

/** Bake a little group of parts into a single live Mesh (for animated props). */
export function bakeGroup(root, material, glowMaterial = null) {
  const b = new Baker();
  b.addTree(root, root);
  const out = new THREE.Group();
  const s = Baker.merge(b.solid);
  if (s) out.add(new THREE.Mesh(s, material));
  const gl = Baker.merge(b.glow);
  if (gl) out.add(new THREE.Mesh(gl, glowMaterial));
  b.disposeSources();
  return out;
}
