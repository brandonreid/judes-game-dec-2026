// Galaxy-map baking: lots of little primitives -> ONE vertex-colored mesh with ONE shared material.
// Each vertex also carries `aGlow`: 0 = cel-shaded (lit), > 0 = unlit color x glow (bright parts bloom).
// That keeps every planet at a single draw call, and lets friend models be squashed down to one too.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from '../../engine/fx.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();

/** A mesh that only carries a color for baking. glow > 0 = unlit + bright. colorFn(localPos, outColor) = per-vertex tint. */
export function part(geo, color, { glow = 0, pos, rot, scale, colorFn } = {}) {
  const m = new THREE.Mesh(geo);
  m.userData.color = color;
  m.userData.glow = glow;
  if (colorFn) m.userData.colorFn = colorFn;
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale !== undefined) {
    if (typeof scale === 'number') m.scale.setScalar(scale); else m.scale.set(scale[0], scale[1], scale[2]);
  }
  return m;
}

/** geometry -> non-indexed (position, normal, color, aGlow), transformed by matrix. */
function colored(geo, matrix, color, glow, colorFn = null, srcColors = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const local = colorFn ? g.attributes.position.clone() : null;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.morphAttributes = {};
  g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const gl = new Float32Array(n).fill(glow);
  const base = new THREE.Color(color);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    _c.copy(base);
    if (colorFn) { v.fromBufferAttribute(local, i); colorFn(v, _c); }
    if (srcColors) _c.multiply(new THREE.Color().fromBufferAttribute(srcColors, i));
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
  return g;
}

/** Bake every part() under root into one geometry, in root's local space. Disposes the source geometries. */
export function bakeParts(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const list = [];
  const sources = new Set();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.color === undefined) return;
    _m.copy(o.matrixWorld).premultiply(inv);
    sources.add(o.geometry);
    list.push(colored(o.geometry, _m, o.userData.color, o.userData.glow, o.userData.colorFn));
  });
  for (const g of sources) g.dispose();
  if (!list.length) return null;
  const merged = mergeGeometries(list);
  for (const g of list) g.dispose();
  return merged;
}

/** The one material every baked mesh shares (cel-shaded, vertex colors, per-vertex unlit glow). */
export function makeBakedMaterial() {
  const m = toon(0xffffff, { vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aGlow;\nvarying float vGlow;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    sh.fragmentShader = 'varying float vGlow;\n' +
      sh.fragmentShader.replace('#include <opaque_fragment>', 'if (vGlow > 0.0) outgoingLight = diffuseColor.rgb * vGlow;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'galaxy-baked-v1';
  return m;
}

/**
 * Squash any model (e.g. a friend from makeFriend()) into one baked mesh: lit materials -> cel-shaded
 * vertex colors, MeshBasic -> unlit. Faint transparent bits and sprites are dropped. Returns a Mesh,
 * or null if nothing could be baked (caller should fall back to the live model).
 */
export function bakeModel(obj, material) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const list = [];
  const im = new THREE.Matrix4();
  const ic = new THREE.Color();
  obj.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat || !mat.color || mat.visible === false) return;
    if (mat.transparent && mat.opacity < 0.5) return;
    if (mat.blending === THREE.AdditiveBlending) return;
    const unlit = mat.isMeshBasicMaterial;
    const color = mat.color.clone();
    if (!unlit && mat.emissive) color.add(_c.copy(mat.emissive).multiplyScalar((mat.emissiveIntensity ?? 1) * 0.6));
    const src = mat.vertexColors ? o.geometry.attributes.color : null;
    const count = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < count; i++) {
      _m.copy(o.matrixWorld);
      let c = color;
      if (o.isInstancedMesh) {
        o.getMatrixAt(i, im);
        _m.multiply(im);
        if (o.instanceColor) { o.getColorAt(i, ic); c = ic.clone().multiply(color); }
      }
      _m.premultiply(inv);
      list.push(colored(o.geometry, _m, c, unlit ? 1 : 0, null, src));
    }
  });
  if (!list.length) return null;
  const merged = mergeGeometries(list);
  for (const g of list) g.dispose();
  if (!merged) return null;
  return new THREE.Mesh(merged, material);
}

/** Deterministic little RNG so the planets look the same every visit. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _up = new THREE.Vector3(0, 1, 0);
/** Direction on a unit sphere from polar angle (0 = top) and azimuth (0 = +Z, toward the camera). */
export function dirOf(polar, az) {
  return new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
}
/** Stand obj on a sphere of radius R at direction dir (unit), sunk by `sink`, spun by `yaw` about the normal. */
export function stand(obj, R, dir, yaw = 0, sink = 0.05) {
  obj.position.copy(dir).multiplyScalar(R - sink);
  obj.quaternion.setFromUnitVectors(_up, dir);
  if (yaw) obj.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(_up, yaw));
  return obj;
}
