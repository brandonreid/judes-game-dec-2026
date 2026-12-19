// Chapter 1 helpers: canvas textures, a static-geometry merger (few draw calls), text sprites.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from '../../engine/fx.js';

// ------------------------------------------------------------------ textures
function canvasTex(w, h, draw, { repeat = null, nearest = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  t.anisotropy = 4;
  return t;
}

/** Orange/white pajama stripes (vertical in UV space). */
export function stripeTexture(a = '#ff9f45', b = '#fff4e6', n = 6, horizontal = false) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = b; g.fillRect(0, 0, w, h);
    g.fillStyle = a;
    const s = (horizontal ? h : w) / n;
    for (let i = 0; i < n; i += 1) {
      if (i % 2) continue;
      if (horizontal) g.fillRect(0, i * s, w, s); else g.fillRect(i * s, 0, s, h);
    }
  });
}

export function plankTexture(base, line, repeat) {
  return canvasTex(256, 256, (g, w, h) => {
    const rows = 4;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5;
      for (let k = -1; k < 2; k++) {
        const x0 = (k + off) * w;
        const shade = 0.9 + ((r * 7 + k * 3) % 5) * 0.04;
        g.fillStyle = shadeHex(base, shade);
        g.fillRect(x0, r * rh, w, rh);
        g.fillStyle = line;
        g.fillRect(x0, r * rh, 3, rh);
      }
      g.fillStyle = line;
      g.fillRect(0, r * rh, w, 3);
    }
  }, { repeat });
}

export function tileTexture(a, b, repeat) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = b; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2);
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 3;
    g.strokeRect(0, 0, w / 2, h / 2); g.strokeRect(w / 2, h / 2, w / 2, h / 2);
    g.strokeRect(w / 2, 0, w / 2, h / 2); g.strokeRect(0, h / 2, w / 2, h / 2);
  }, { repeat });
}

/** Round rug with rings. */
export function rugTexture(colors) {
  return canvasTex(256, 256, (g, w) => {
    const n = colors.length;
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[i];
      g.beginPath(); g.arc(w / 2, w / 2, (w / 2) * (1 - i / n), 0, Math.PI * 2); g.fill();
    }
  });
}

function shadeHex(hex, k) {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return `#${c.getHexString()}`;
}

/** Soft round "pool of light" decal texture. */
let _poolTex = null;
export function poolTexture() {
  if (_poolTex) return _poolTex;
  _poolTex = canvasTex(128, 128, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.85, 'rgba(255,255,255,0.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  });
  return _poolTex;
}

/** Glowing floor disc (additive). */
export function makePool(color, radius, opacity = 0.35) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: poolTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  m.renderOrder = 2;
  return m;
}

// ------------------------------------------------------------------ text sprites
const _textTex = new Map();
export function textTexture(text, color = '#ffffff', stroke = '#0b1033') {
  const key = text + color;
  if (_textTex.has(key)) return _textTex.get(key);
  const t = canvasTex(128, 128, (g, w, h) => {
    g.font = '900 104px "Baloo 2", "Arial Black", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 18; g.strokeStyle = stroke; g.strokeText(text, w / 2, h / 2 + 6);
    g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 6);
  });
  _textTex.set(key, t);
  return t;
}
export function disposeTextTextures() {
  for (const t of _textTex.values()) t.dispose();
  _textTex.clear();
  _poolTex?.dispose(); _poolTex = null;
}

// ------------------------------------------------------------------ static builder
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * Collects static primitives and merges them into one mesh per material.
 *   const b = new StaticBuilder();
 *   b.box(x, y, z, w, h, d, color)   // y = bottom
 *   b.add(geometry, material, {pos, rot, scale})
 *   b.build(scene)
 */
export class StaticBuilder {
  constructor() { this.byMat = new Map(); }

  _mat(m) { return typeof m === 'number' ? toon(m) : m; }

  add(geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
    const g = geo.index ? geo : geo; // all primitives here are indexed
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _s.set(scale[0], scale[1], scale[2]);
    _p.set(pos[0], pos[1], pos[2]);
    _m4.compose(_p, _q, _s);
    const clone = g.clone().applyMatrix4(_m4);
    g.dispose();
    const m = this._mat(mat);
    if (!this.byMat.has(m)) this.byMat.set(m, []);
    this.byMat.get(m).push(clone);
  }

  /** Box with its BOTTOM at y. */
  box(x, y, z, w, h, d, mat, rotY = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), mat, { pos: [x, y + h / 2, z], rot: [0, rotY, 0] });
  }
  /** Box from min/max corners. */
  boxMinMax(x0, y0, z0, x1, y1, z1, mat) {
    this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat);
  }
  cyl(x, y, z, rTop, rBot, h, mat, seg = 12) {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat, { pos: [x, y + h / 2, z] });
  }
  sphere(x, y, z, r, mat, scale = [1, 1, 1], seg = 12) {
    this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.66 | 0)), mat, { pos: [x, y, z], scale });
  }

  build(parent) {
    const meshes = [];
    for (const [mat, geos] of this.byMat) {
      const nonIndexed = geos.some((g) => !g.index);
      const list = nonIndexed ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos;
      const merged = mergeGeometries(list, false);
      for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.byMat.clear();
    return meshes;
  }
}
