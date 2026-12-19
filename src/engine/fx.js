// Shared visual helpers: palette, toon materials, glow sprites, particles, starfields, math.
import * as THREE from 'three';

// Game-wide palette (keep chapters visually consistent). Hex numbers for three.js.
export const PALETTE = {
  night: 0x0b1033,      // night sky background
  indigo: 0x1b1f5e,     // shadows, far objects
  twilight: 0x4b2a7b,   // twilight purple
  houseWall: 0x2e3a6b,  // house walls (night-blue)
  wood: 0x8b5a3c,       // wood / furniture
  grass: 0x2d6a4f,      // night grass
  moon: 0xf4ebc1,       // moon cream
  moonShadow: 0xc9b98a, // moon craters
  alien: 0x7cfc6b,      // Zib / UFO green
  ufoSilver: 0xb8c4d6,
  boost: 0xff4fd8,      // dwarf-planet boost magenta
  planetOrange: 0xff8c42,
  planetTeal: 0x4ecdc4,
  planetViolet: 0x9b5de5,
  star: 0xffd23f,       // Pip gold
  starGlow: 0xfff6c8,   // Pip glow core / white-hot
  starDeep: 0xf5a623,   // Pip emissive edge
  stardust: 0x5ce1e6,   // stardust cyan
  lamp: 0xffb347,       // lamp / flashlight warm
  coneSafe: 0xffe066,   // vision cone (safe)
  coneAlert: 0xff5a5f,  // vision cone (alert)
  cloud: 0xa9b8ff,      // cloud lavender
  bounce: 0xff8fb1,     // bounce pink
  homeGrass: 0x7be07b,  // home planet grass (dawn)
  pajamas: 0xff9f45,    // Mr. Pickles
  white: 0xffffff,
  ink: 0x0b1033,
  pink: 0xff8fb1,
};

// ------------------------------------------------------------------ math
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent smoothing: move a toward b with `rate` (higher = snappier). */
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
/** Shortest-path angle damp. */
export function dampAngle(a, b, rate, dt) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-rate * dt));
}

// ------------------------------------------------------------------ materials
let _gradientMap = null;
function gradientMap() {
  if (_gradientMap) return _gradientMap;
  const data = new Uint8Array([90, 170, 255]); // 3-tone cel shading
  _gradientMap = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  _gradientMap.minFilter = THREE.NearestFilter;
  _gradientMap.magFilter = THREE.NearestFilter;
  _gradientMap.needsUpdate = true;
  return _gradientMap;
}

const _matCache = new Map();
/** Cached cel-shaded material. Pass {emissive, emissiveIntensity, transparent, opacity} etc. as extra. */
export function toon(color, extra = null) {
  const key = extra ? null : color;
  if (key !== null && _matCache.has(key)) return _matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...(extra || {}) });
  if (key !== null) _matCache.set(key, m);
  return m;
}

/** Unlit glowing material (good for bloom: lights, stars, UFO beams). */
export function glowMat(color, intensity = 1.5, extra = {}) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...extra });
}

// ------------------------------------------------------------------ glow sprite
let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

/** Additive billboard glow. sprite.material.opacity controls strength. */
export function makeGlow(color = PALETTE.starGlow, size = 2, opacity = 0.8) {
  const m = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}

// ------------------------------------------------------------------ starfield
/** Points sky dome. Returns THREE.Points (add to scene; it is cheap). */
export function makeStarfield(count = 1500, radius = 400, { size = 1.6, minY = -1 } = {}) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = Math.random(), v = Math.random();
    const theta = u * Math.PI * 2;
    let phi = Math.acos(2 * v - 1);
    let y = Math.cos(phi);
    if (y < minY) { y = -y; }
    const s = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(theta) * s * radius;
    pos[i * 3 + 1] = y * radius;
    pos[i * 3 + 2] = Math.sin(theta) * s * radius;
    c.setHSL(pick([0.12, 0.6, 0.0, 0.75]), 0.6, rand(0.75, 1));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size, sizeAttenuation: false, vertexColors: true, map: glowTexture(),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -1;
  return pts;
}

/** Big inverted sphere with a vertical gradient (sky). */
export function makeSkyDome(top = PALETTE.night, bottom = PALETTE.indigo, radius = 500) {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
      void main(){ float t = smoothstep(-0.2, 0.7, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  return m;
}

// ------------------------------------------------------------------ particles
/**
 * Pooled additive particle system (one draw call).
 *   const p = new Particles(scene, 800);
 *   p.burst(pos, { count: 20, color: 0xffd84a, speed: 4, size: 0.4, life: 0.8, gravity: -4 });
 *   p.emit(pos, { vel, color, size, life })  // single particle (trails)
 *   p.update(dt)  // every frame
 *   p.dispose()
 */
export class Particles {
  constructor(scene, max = 800) {
    this.max = max;
    this.scene = scene;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: glowTexture() }, scale: { value: window.innerHeight / 2 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vC; varying float vA; uniform float scale;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * 1.6, t.a * vA); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this._c = new THREE.Color();
  }

  emit(p, { vel = null, color = PALETTE.starGlow, size = 0.4, life = 0.8, gravity = 0, drag = 1 } = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = vel ? vel.x : 0; this.vel[i * 3 + 1] = vel ? vel.y : 0; this.vel[i * 3 + 2] = vel ? vel.z : 0;
    this._c.set(color);
    this.col[i * 3] = this._c.r; this.col[i * 3 + 1] = this._c.g; this.col[i * 3 + 2] = this._c.b;
    this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = gravity; this.drag[i] = drag;
  }

  burst(p, { count = 16, speed = 4, spread = 1, up = 0, ...rest } = {}) {
    const v = new THREE.Vector3();
    for (let n = 0; n < count; n++) {
      v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1) * spread);
      v.y += up;
      const colors = Array.isArray(rest.color) ? rest.color : null;
      this.emit(p, { ...rest, color: colors ? pick(colors) : rest.color, vel: v, size: (rest.size ?? 0.4) * rand(0.6, 1.2), life: (rest.life ?? 0.8) * rand(0.6, 1.1) });
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.pow(this.drag[i], dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k + this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.max(0, this.life[i] / this.maxLife[i]);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.mat.uniforms.scale.value = window.innerHeight / 2;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ------------------------------------------------------------------ disposal
/** Dispose all geometries/materials under an object (skips cached shared materials). */
export function disposeTree(obj) {
  const shared = new Set(_matCache.values());
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (!shared.has(m)) m.dispose();
    }
  });
}
