// Chapter 3 helper models: planets, Zoomie Dwarf Planet rings, comets, space junk,
// speed streaks, the Moon (intro) and the Star Map (outro). Primitives + canvas textures only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, toon, glowMat, makeGlow, rand } from '../../engine/fx.js';

// ------------------------------------------------------------------ canvas textures
/** Horizontal grayscale bands for gas-giant style planets (multiplied by the material color). */
export function bandTexture() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const g = c.getContext('2d');
  let y = 0;
  while (y < 128) {
    const h = 4 + Math.floor(Math.random() * 14);
    const v = Math.floor(rand(175, 255));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, 8, h);
    y += h;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** Concentric stripes with alpha for RingGeometry (its UVs are planar, so draw rings radially). */
export function ringTexture(innerFrac) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const R = S / 2;
  let r = R * innerFrac;
  while (r < R) {
    const w = rand(2, 9);
    const a = rand(0.25, 0.85);
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath(); g.arc(R, R, r + w / 2, 0, Math.PI * 2); g.stroke();
    r += w + rand(0, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The Star Map: a navy disc with stars, constellation lines and a gold "home" star. */
export function starMapTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#ffd23f';
  g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1f5e';
  g.beginPath(); g.arc(128, 128, 114, 0, Math.PI * 2); g.fill();
  const pts = [];
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(20, 95);
    pts.push([128 + Math.cos(a) * r, 128 + Math.sin(a) * r]);
  }
  g.strokeStyle = 'rgba(92,225,230,0.8)'; g.lineWidth = 3;
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(rand(30, 226), rand(30, 226), rand(1, 2.2), 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#5ce1e6';
  for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
  // home star
  g.fillStyle = '#ffd23f';
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const r = i % 2 ? 11 : 26, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ asteroid geometry
/** Lumpy flat-shaded rock (radius ~1). */
export function asteroidGeometry() {
  let geo = new THREE.IcosahedronGeometry(1, 1);
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  // weld, jitter, then split again for flat faces
  const pos = geo.attributes.position;
  const key = (i) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  const jit = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    if (!jit.has(k)) jit.set(k, rand(0.78, 1.12));
  }
  const keys = [];
  for (let i = 0; i < pos.count; i++) keys.push(key(i));
  for (let i = 0; i < pos.count; i++) {
    const s = jit.get(keys[i]);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s, pos.getZ(i) * s);
  }
  geo.computeVertexNormals();
  return geo;
}

// ------------------------------------------------------------------ vertex-colored merged models (space junk)
function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...s),
  );
  g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(parts) {
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  geo.computeBoundingSphere();
  return geo;
}

/** Space junk models (each ~1.2 m radius). Returns [{name, geo, chunkColor}]. */
export function junkGeometries() {
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const C = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const S = (r) => new THREE.SphereGeometry(r, 14, 10);
  // toaster
  const toaster = merge([
    part(B(1.8, 1.2, 1.1), 0xd7dde8),
    part(B(1.84, 0.12, 1.14), 0x8892a6, { p: [0, -0.55, 0] }),
    part(B(0.5, 0.5, 0.9), 0xe0a050, { p: [-0.4, 0.75, 0] }),  // toast!
    part(B(0.5, 0.45, 0.9), 0xe0a050, { p: [0.4, 0.72, 0] }),
    part(B(0.25, 0.12, 0.3), 0x333a55, { p: [0.95, 0.2, 0] }), // lever
    part(C(0.12, 0.12, 0.08, 10), 0xff5a5f, { p: [0, 0.1, 0.58], r: [Math.PI / 2, 0, 0] }), // dial
  ]);
  // stripy sock
  const sockParts = [];
  for (let i = 0; i < 5; i++) {
    sockParts.push(part(C(0.42, 0.42, 0.36, 14), i % 2 ? 0xffffff : 0xff5a5f, { p: [0, 0.9 - i * 0.36, 0] }));
  }
  sockParts.push(part(S(0.45), 0xff5a5f, { p: [0.3, -0.75, 0], s: [1.6, 0.9, 1] }));
  sockParts.push(part(S(0.3), 0xffffff, { p: [0.85, -0.78, 0] }));
  sockParts.push(part(C(0.47, 0.47, 0.22, 14), 0xffffff, { p: [0, 1.15, 0] }));
  const sock = merge(sockParts);
  // rubber duck
  const duck = merge([
    part(S(0.75), 0xffd23f, { s: [1.25, 0.9, 1] }),
    part(S(0.48), 0xffd23f, { p: [0.55, 0.75, 0] }),
    part(new THREE.ConeGeometry(0.2, 0.45, 10), 0xff8c42, { p: [1.08, 0.7, 0], r: [0, 0, -Math.PI / 2] }),
    part(S(0.08), 0x0b1033, { p: [0.75, 0.9, 0.34] }),
    part(S(0.08), 0x0b1033, { p: [0.75, 0.9, -0.34] }),
    part(new THREE.ConeGeometry(0.3, 0.5, 8), 0xffd23f, { p: [-0.95, 0.2, 0], r: [0, 0, Math.PI / 2.5] }),
  ]);
  // tin can (with a label)
  const can = merge([
    part(C(0.7, 0.7, 1.7, 18), 0xb8c4d6),
    part(C(0.72, 0.72, 0.9, 18), 0x4ecdc4),
    part(C(0.73, 0.73, 0.18, 18), 0xff4fd8),
    part(C(0.6, 0.6, 0.06, 16), 0x8892a6, { p: [0, 0.87, 0] }),
  ]);
  return [
    { name: 'toaster', geo: toaster, chunk: 0xd7dde8 },
    { name: 'sock', geo: sock, chunk: 0xff5a5f },
    { name: 'duck', geo: duck, chunk: 0xffd23f },
    { name: 'can', geo: can, chunk: 0x4ecdc4 },
  ];
}

// ------------------------------------------------------------------ big ringed planet
export function makePlanet(bandTex) {
  const group = new THREE.Group();
  const mat = toon(0xffffff, { map: bandTex, emissive: 0x000000, emissiveIntensity: 1 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 22), mat);
  group.add(body);
  const ringTex = ringTexture(1.35 / 2.1);
  const ringMat = new THREE.MeshBasicMaterial({
    map: ringTex, color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.9,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 2.1, 72, 1), ringMat);
  group.add(ring);
  const glow = makeGlow(0xffffff, 3.2, 0.28);
  group.add(glow);
  return { group, body, mat, ring, ringMat, ringTex, glow };
}

// ------------------------------------------------------------------ Zoomie Dwarf Planet + its ring
export const HOOP_R = 3.2;
export function makeZoomie() {
  const group = new THREE.Group();
  const hoopMat = glowMat(PALETTE.boost, 2.2);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(HOOP_R, 0.32, 10, 48), hoopMat);
  group.add(hoop);
  // sparkly studs around the hoop (gives it spin + readability)
  const studMat = glowMat(0xffffff, 2.5);
  const studs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28, 0), studMat, 8);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    m.makeTranslation(Math.cos(a) * HOOP_R, Math.sin(a) * HOOP_R, 0.1);
    studs.setMatrixAt(i, m);
  }
  hoop.add(studs);
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.boost).multiplyScalar(0.9), transparent: true, opacity: 0.16,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(HOOP_R - 0.2, 40), fillMat);
  group.add(fill);
  // the dwarf planet itself orbits the hoop
  const orbit = new THREE.Group();
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), toon(PALETTE.boost, { emissive: PALETTE.boost, emissiveIntensity: 0.45 }));
  planet.position.set(HOOP_R + 1.9, 0, 0);
  const pglow = makeGlow(PALETTE.boost, 4.5, 0.55);
  pglow.position.copy(planet.position);
  orbit.add(planet, pglow);
  group.add(orbit);
  const glow = makeGlow(PALETTE.boost, 11, 0.35);
  group.add(glow);
  return { group, hoop, hoopMat, fill, fillMat, orbit, glow };
}

// ------------------------------------------------------------------ comet
export function makeComet() {
  const group = new THREE.Group();
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), glowMat(0xbff6ff, 1.8));
  group.add(head);
  const tailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.stardust).multiplyScalar(1.3), transparent: true, opacity: 0.45,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const tailGeo = new THREE.ConeGeometry(1.05, 12, 16, 1, true);
  tailGeo.translate(0, -6, 0); // apex at the head, wide end trailing along local -Y
  const tail = new THREE.Mesh(tailGeo, tailMat);
  const tailPivot = new THREE.Group();
  tailPivot.add(tail);
  group.add(tailPivot);
  const glow = makeGlow(PALETTE.stardust, 6, 0.7);
  group.add(glow);
  return { group, head, tailPivot };
}

// ------------------------------------------------------------------ the Moon (intro)
export function makeMoon() {
  const group = new THREE.Group();
  const R = 26;
  const body = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), glowMat(PALETTE.moon, 0.8, { fog: false }));
  group.add(body);
  const ink = new THREE.MeshBasicMaterial({ color: 0x3a3060, fog: false });
  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xffa0b8, fog: false });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 10), ink);
    eye.scale.set(0.8, 1.25, 0.4);
    eye.position.set(s * 7.5, 6, -R + 1.6);
    group.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(5.5, 16, 10), cheekMat);
    cheek.scale.set(1, 0.8, 0.6);
    cheek.position.set(s * 12, -3, -R + 4.5);
    group.add(cheek);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(3.2, 1.3, 10, 20), ink);
  mouth.position.set(0, -6, -R + 0.6);
  group.add(mouth);
  const glow = makeGlow(PALETTE.moon, R * 3.6, 0.22);
  glow.material.fog = false;
  group.add(glow);
  return { group, mouth };
}

// ------------------------------------------------------------------ Star Map (outro)
export function makeStarMap(tex) {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 0.08, 32),
    [glowMat(PALETTE.star, 1.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }), glowMat(PALETTE.star, 1.4)],
  );
  disc.rotation.x = Math.PI / 2;
  group.add(disc);
  const glow = makeGlow(PALETTE.starGlow, 3.5, 0.7);
  group.add(glow);
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.star).multiplyScalar(1.6), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.CylinderGeometry(2.2, 0.1, 260, 16, 1, true); // narrow at the map, wide far away
  beamGeo.translate(0, 130, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.visible = false;
  return { group, disc, glow, beam, beamMat };
}

// ------------------------------------------------------------------ speed streaks (one LineSegments)
export class Streaks {
  constructor(count = 260, depth = 320) {
    this.n = count;
    this.depth = depth;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.z = new Float32Array(count);
    this.b = new Float32Array(count);
    this.pos = new Float32Array(count * 6);
    this.col = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) { this._reset(i); this.z[i] = -Math.random() * depth; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    this.mat = new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    this.lines = new THREE.LineSegments(geo, this.mat);
    this.lines.frustumCulled = false;
    this.tint = new THREE.Color(0xcfe6ff);
    this._boost = new THREE.Color(PALETTE.boost);
    this._c = new THREE.Color();
  }

  _reset(i) {
    const a = Math.random() * Math.PI * 2;
    const r = 3.5 + Math.pow(Math.random(), 0.8) * 34;
    this.x[i] = Math.cos(a) * r;
    this.y[i] = Math.sin(a) * r * 0.75;
    this.b[i] = rand(0.35, 1);
  }

  /** speed in m/s; boost 0..1 (longer, pinker, brighter). */
  update(dt, speed, boost) {
    const len = speed * (0.05 + boost * 0.09);
    const bright = Math.min(1.4, speed / 40) * (0.7 + boost * 0.8);
    const c = this._c.copy(this.tint).lerp(this._boost, boost * 0.7);
    for (let i = 0; i < this.n; i++) {
      let z = this.z[i] + speed * dt * 1.15;
      if (z > 6) { z -= this.depth; this._reset(i); }
      this.z[i] = z;
      const o = i * 6;
      this.pos[o] = this.x[i]; this.pos[o + 1] = this.y[i]; this.pos[o + 2] = z;
      this.pos[o + 3] = this.x[i]; this.pos[o + 4] = this.y[i]; this.pos[o + 5] = z - len;
      // fade in from the distance
      const k = this.b[i] * bright * Math.min(1, (z + this.depth) / 80);
      this.col[o] = c.r * k; this.col[o + 1] = c.g * k; this.col[o + 2] = c.b * k;
      this.col[o + 3] = 0; this.col[o + 4] = 0; this.col[o + 5] = 0;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
