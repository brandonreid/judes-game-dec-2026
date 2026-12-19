// Prop part-builders + planet ground + sky + Star Bubble for tiny planets.
//
// Part-builders return an UNPLACED THREE.Group of bake `part()`s (origin = base, +Y up). Hand them to
// `planet.bake(group, dir, heading)` (static, merged into 2 draw calls), or `bakeGroup()` for a live prop.
// MiniPlanet's addTree / addRock / addCrystal / addLantern / addMushroom / addBouncePad wrap these and
// add matching solids for you.
//
//   coneTreeParts({ greens, trunk, topper })      ~5 m pine with a glowing star on top
//   puffTreeParts({ colors, trunk, height })      lollipop tree (round puffs)
//   rockParts(size, color)                        squashed dodecahedron
//   crystalParts({ colors, n, height })           glowing crystal cluster
//   lanternParts({ color, height })               post + glowing lamp
//   mushroomParts({ capR, capH, stemH, stemR, cap, dots, dotGlow }) -> { g, cap }  (cap = sub-group)
//   gemParts(color)                               glowing collectible gem (~0.6 m)
//   buildGroundGeometry(world, opts)              the planet sphere with vertex colors, hills, grass tufts
//   makePlanetSky({ top, horizon, bottom })       gradient sky relative to the player's up (set sky.setUp(v))
//   makeStarBubble(radius)                        { group, update(dt), pop() } shiny bubble (arrival / rescue)
import * as THREE from 'three';
import { PALETTE, makeGlow } from '../../../engine/fx.js';
import { part, colored } from './bake.js';

// ---------------------------------------------------------------- props
export function coneTreeParts({ greens = [0x2f8f6a, 0x37a374, 0x45b87d], trunk = PALETTE.wood, topper = PALETTE.star, berries = [PALETTE.pink, PALETTE.stardust] } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.22, 0.32, 1.4, 7), trunk, { pos: [0, 0.7, 0] }));
  [[1.7, 2.3, 1.9], [1.3, 1.9, 3.1], [0.85, 1.5, 4.1]].forEach(([r, h, y], i) => {
    g.add(part(new THREE.ConeGeometry(r, h, 8), greens[i % greens.length], { pos: [0, y, 0], rot: [0, i * 0.4, 0] }));
  });
  if (topper !== null) g.add(part(new THREE.OctahedronGeometry(0.22, 0), topper, { pos: [0, 5.0, 0], glow: 1.5 }));
  if (berries) for (let i = 0; i < 5; i++) {
    const a = i * 2.4, y = 1.6 + (i % 3) * 1.1, r = 1.45 - (i % 3) * 0.38;
    g.add(part(new THREE.SphereGeometry(0.1, 6, 5), berries[i % berries.length], { pos: [Math.cos(a) * r, y - 0.6, Math.sin(a) * r], glow: 1.6 }));
  }
  return g;
}

export function puffTreeParts({ colors = [0xff8fb1, 0xffb3cf], trunk = 0xfff1dc, height = 2.6 } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.12, 0.18, height, 7), trunk, { pos: [0, height / 2, 0] }));
  g.add(part(new THREE.SphereGeometry(1.05, 14, 10), colors[0], { pos: [0, height + 0.5, 0] }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    g.add(part(new THREE.SphereGeometry(0.55, 10, 8), colors[(i + 1) % colors.length], { pos: [Math.cos(a) * 0.8, height + 0.2 + (i % 2) * 0.4, Math.sin(a) * 0.8] }));
  }
  return g;
}

export function rockParts(size = 0.4, color = null) {
  const g = new THREE.Group();
  const c = color ?? [0x6c6a9a, 0x8582b8, 0x5b5a86][Math.floor(Math.random() * 3)];
  g.add(part(new THREE.DodecahedronGeometry(size, 0), c, { scale: [1.2, 0.7, 1], rot: [Math.random(), Math.random() * 3, 0], pos: [0, size * 0.25, 0] }));
  return g;
}

export function crystalParts({ colors = [PALETTE.stardust, PALETTE.planetViolet], n = 5, height = 1.6, glow = 1.3 } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.DodecahedronGeometry(0.55, 0), 0x6c6a9a, { scale: [1.3, 0.5, 1.1], pos: [0, 0.1, 0] }));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, h = height * (i === 0 ? 1 : 0.55 + (i % 3) * 0.15), r = i === 0 ? 0 : 0.35;
    const c = part(new THREE.ConeGeometry(0.22 * (i === 0 ? 1.4 : 1), h, 5), colors[i % colors.length], { glow, pos: [Math.cos(a) * r, h / 2, Math.sin(a) * r] });
    c.rotation.set(Math.sin(a) * 0.35 * (i ? 1 : 0), 0, -Math.cos(a) * 0.35 * (i ? 1 : 0));
    g.add(c);
  }
  return g;
}

export function lanternParts({ color = PALETTE.lamp, height = 1.4, post = 0x3b3f6b } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.06, 0.09, height, 6), post, { pos: [0, height / 2, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 8), post, { pos: [0, height + 0.22, 0] }));
  g.add(part(new THREE.SphereGeometry(0.2, 10, 8), color, { pos: [0, height + 0.05, 0], glow: 1.8 }));
  return g;
}

export function mushroomParts({ capR = 1.35, capH = 0.6, stemH = 0.6, stemR = 0.4, cap = PALETTE.bounce, dots = 0xffffff, dotGlow = 0, stem = 0xfff1dc } = {}) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(stemR * 0.85, stemR, stemH, 12), stem, { pos: [0, stemH / 2, 0] }));
  const capG = new THREE.Group();
  capG.position.y = stemH;
  capG.add(part(new THREE.SphereGeometry(capR, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), cap, { scale: [1, capH / capR, 1] }));
  capG.add(part(new THREE.CylinderGeometry(capR * 0.98, capR * 0.75, 0.15, 20), stem, { pos: [0, 0.02, 0] }));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996, rr = i === 0 ? 0 : 0.35 + (i % 3) * 0.2;
    const n = new THREE.Vector3(Math.cos(a) * rr, Math.sqrt(Math.max(0.05, 1 - rr * rr)), Math.sin(a) * rr);
    const dot = part(new THREE.SphereGeometry(capR * 0.13, 8, 6), dots, { glow: dotGlow, scale: [1, 0.35, 1] });
    dot.position.set(n.x * capR, n.y * capH, n.z * capR);
    dot.lookAt(dot.position.clone().multiplyScalar(2));
    dot.rotateX(Math.PI / 2);
    capG.add(dot);
  }
  g.add(capG);
  return { g, cap: capG };
}

export function gemParts(color = PALETTE.star) {
  const g = new THREE.Group();
  g.add(part(new THREE.OctahedronGeometry(0.3, 0), color, { glow: 1.7, scale: [1, 1.35, 1] }));
  g.add(part(new THREE.TorusGeometry(0.42, 0.035, 4, 20), 0xffffff, { glow: 1.4, rot: [Math.PI / 2, 0, 0] }));
  return g;
}

// ---------------------------------------------------------------- ground
function noise3(x, y, z) {
  return Math.sin(x * 0.31 + 1.7) * Math.sin(y * 0.27 + 0.3) * Math.sin(z * 0.33 + 2.1)
    + 0.5 * Math.sin(x * 0.83 + z * 0.6) * Math.sin(y * 0.71 - 1.2);
}

/**
 * The planet ground as ONE geometry with vertex colors: a sphere raised over hills, color variation
 * from a little noise, and optional grass tufts. Build it AFTER adding hills/solids (tufts avoid solids).
 *   colors: [base, dark, highlight] (a single color = no variation)
 *   variation: 0..1 how much the colors mix · noiseScale: bigger = smaller blotches
 *   tufts: number of tuft clusters (3 cones each; 0 = none) · tuftColors: [...]
 *   segments: sphere resolution (96 is plenty for R <= 16)
 */
export function buildGroundGeometry(world, {
  colors = [0x5fc46a, 0x369a62, 0xa6e08c], variation = 0.6, noiseScale = 1, tufts = 0,
  tuftColors = [0x4fbf5f, 0x3f9f59, 0x77d36a, 0x5cc86e], tuftHeight = 0.38, segments = 96,
} = {}) {
  const R = world.R;
  const sphere = new THREE.SphereGeometry(R, segments, Math.round(segments * 0.66));
  const hasHills = world.solids.some((s) => s.hill);
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  if (hasHills) {
    const pos = sphere.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      p.copy(d).multiplyScalar(R + world.hillHeight(d));
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    sphere.computeVertexNormals();
  }
  const g = colored(sphere, 0xffffff);
  sphere.dispose();
  const cols = (Array.isArray(colors) ? colors : [colors]).map((c) => new THREE.Color(c));
  const [a, b = a, c = a] = cols;
  const tmp = new THREE.Color();
  const ps = g.attributes.position, cs = g.attributes.color;
  const k = noiseScale * (25 / R); // same blotch size in "planet terms" as Chapter 4
  for (let i = 0; i < ps.count; i++) {
    p.fromBufferAttribute(ps, i).normalize().multiplyScalar(25 * k);
    const n = noise3(p.x, p.y, p.z);
    tmp.copy(a).lerp(b, Math.max(0, Math.min(1, 0.5 + n * variation)));
    if (n > 0.75) tmp.lerp(c, Math.min(1, (n - 0.75) * 2));
    cs.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  const parts = [g];
  if (tufts > 0) {
    const cone = new THREE.ConeGeometry(0.07, tuftHeight, 4);
    cone.translate(0, tuftHeight * 0.45, 0);
    const o = new THREE.Object3D();
    let placed = 0, tries = 0;
    while (placed < tufts && tries < tufts * 10) {
      tries++;
      const dir = new THREE.Vector3().randomDirection();
      if (world.blocked(dir, 0.3)) continue;
      for (let j = 0; j < 3; j++) {
        const dd = world.along(dir, Math.random() * 360, Math.random() * 0.25);
        world.placeOn(o, dd, Math.random() * 360, world.hillHeight(dd) - 0.03);
        o.rotateX((Math.random() - 0.5) * 0.6);
        o.scale.setScalar(0.7 + Math.random() * 0.7);
        o.updateMatrix();
        parts.push(colored(cone, tuftColors[(placed + j) % tuftColors.length], o.matrix));
      }
      placed++;
    }
    cone.dispose();
  }
  return parts;
}

// ---------------------------------------------------------------- sky
/** Gradient sky dome measured against the PLAYER's up (call sky.setUp(camera.up) each frame). */
export function makePlanetSky({ top = PALETTE.night, horizon = PALETTE.twilight, bottom = null, radius = 600 } = {}) {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uTop: { value: new THREE.Color(top) },
      uHorizon: { value: new THREE.Color(horizon) },
      uBottom: { value: new THREE.Color(bottom ?? horizon) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uUp, uTop, uHorizon, uBottom; varying vec3 vP;
      void main(){
        float y = dot(normalize(vP), uUp);
        vec3 col = y > 0.0 ? mix(uHorizon, uTop, smoothstep(0.0, 0.75, y)) : mix(uHorizon, uBottom, smoothstep(0.0, 0.5, -y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  m.setUp = (v) => mat.uniforms.uUp.value.copy(v);
  return m;
}

// ---------------------------------------------------------------- star bubble
/** A shiny soap-bubble with a soft glow. group origin = bubble center. pop() hides it (add your own burst). */
export function makeStarBubble(radius = 0.9, color = 0xbfe9ff) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCol: { value: new THREE.Color(color) }, uT: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uT; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
        vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (f * 0.8 + uT * 0.15 + vec3(0.0, 0.33, 0.67)));
        gl_FragColor = vec4(mix(uCol, rainbow, 0.35) * (0.08 + f * 1.1), 1.0); }`,
  });
  const group = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), mat);
  const glow = makeGlow(color, radius * 3.2, 0.25);
  group.add(ball, glow);
  let t = 0;
  return {
    group,
    update(dt) {
      t += dt;
      mat.uniforms.uT.value = t;
      const w = Math.sin(t * 5) * 0.03;
      ball.scale.set(1 + w, 1 - w, 1 + w);
    },
    pop() { group.visible = false; },
  };
}
