// Bloop: a pink jelly blob with big shiny eyes and a green leaf-cone hat (docs/GALAXY_DESIGN.md §4).
// Bubbly, worried, talks fast. Lives on Puffball Meadow, then by the pond on Pip's planet.
//
//   const bloop = makeFriend({ scale });   // ~1.05 m tall, origin at the feet, facing +Z, 10 meshes
//   bloop.update(dt, { walking, speed })   // jelly jiggle + bouncy "walk" (SurfaceNPC calls this)
//   bloop.hop() / bloop.wave() / bloop.spin() / bloop.squish(k)
//   bloop.setMood('happy' | 'worried')     // smile or little worried "o" mouth (setHappy(bool) works too)
//   bloop.homeIdle(dt)                     // at-home idle: happy little bounces (call instead of update)
//
//   const pup = makePuffpup();             // fuzzy white ball (r 0.35) with tiny eyes, 2 meshes
//   pup.update(dt, { walking }) / pup.hop() / pup.squish(k)
//   puffpupGeometries() -> { body, face } and PUFFPUP_MATS for InstancedMesh herds (Puffball Meadow
//   draws all 5 pups with 2 InstancedMeshes). Both geometries have their origin at the feet.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from '../../../engine/fx.js';

export const BLOOP_PINK = 0xff8fb1;
const INK = 0x0b1033;

// ------------------------------------------------------------------ geometry helpers
/** Geometry with a flat vertex color (for multi-color merged meshes drawn with one material). */
function paint(geo, color, matrix = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (matrix) g.applyMatrix4(matrix);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  return _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scale)).clone();
}
function mergeAll(list) {
  const g = mergeGeometries(list);
  for (const x of list) x.dispose();
  return g;
}

// ------------------------------------------------------------------ Bloop
const BODY_R = 0.48;            // sphere radius before the 1 x 0.8 x 1 squash
const BODY_H = BODY_R * 0.8;    // half height (body center height)

/** Front surface z of the body ellipsoid at (x, y above the center). */
function surfZ(x, dy) { return BODY_R * Math.sqrt(Math.max(0, 1 - (x / BODY_R) ** 2 - (dy / BODY_H) ** 2)); }

export function makeFriend({ scale = 1 } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();     // hops (position.y) + spin
  root.scale.setScalar(scale);
  group.add(root);
  const jelly = new THREE.Group();    // squash & stretch, anchored at the feet
  root.add(jelly);

  // materials: our own (never mutate the cached toon() ones)
  const pinkMat = toon(BLOOP_PINK, {});
  const faceMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xff5f93, transparent: true, opacity: 0.55, depthWrite: false });
  const hatMat = toon(0x4fbf5f);
  const leafMat = toon(0x8be07a);

  // 1. body: the jelly blob
  const body = new THREE.Mesh(new THREE.SphereGeometry(BODY_R, 28, 20), pinkMat);
  body.scale.set(1, 0.8, 1);
  body.position.y = BODY_H;
  jelly.add(body);

  // 2. glossy jelly shine (two highlights in one mesh)
  const sh1 = new THREE.SphereGeometry(0.09, 10, 8), sh2 = new THREE.SphereGeometry(0.04, 8, 6);
  const shine = new THREE.Mesh(mergeAll([
    sh1.applyMatrix4(mat4([-0.22, BODY_H + 0.17, surfZ(-0.22, 0.17) - 0.012], [-0.75, -0.45, 0.5], [1, 0.55, 0.3])),
    sh2.applyMatrix4(mat4([-0.1, BODY_H + 0.25, surfZ(-0.1, 0.25) - 0.008], [-0.9, -0.2, 0], [1, 0.7, 0.3])),
  ]), shineMat);
  shine.renderOrder = 2;
  jelly.add(shine);

  // 3. big shiny eyes (both eyes + highlights in one vertex-colored mesh; blink = scale.y)
  const EY = 0.07, EX = 0.15;                       // eye height above body center, eye spacing
  const eyes = new THREE.Mesh(mergeAll([
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.105, 16, 12), INK, mat4([s * EX, 0, 0], [0, s * 0.3, 0], [0.85, 1.2, 0.55]))),
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.03, 8, 6), 0xe8eeff, mat4([s * EX + 0.03, 0.05, 0.05]))),
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.018, 6, 4), 0xffffff, mat4([s * EX - 0.035, -0.045, 0.05]))),
  ]), faceMat);
  eyes.position.set(0, BODY_H + EY, surfZ(EX, EY) - 0.035);
  jelly.add(eyes);

  // 4. smile  5. worried "o" mouth
  const MY = -0.1;
  const smile = new THREE.Mesh(paint(new THREE.TorusGeometry(0.075, 0.017, 6, 14, Math.PI), INK), faceMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, BODY_H + MY + 0.035, surfZ(0, MY) - 0.012);
  const worry = new THREE.Mesh(paint(new THREE.TorusGeometry(0.035, 0.015, 6, 14), INK), faceMat);
  worry.scale.set(1, 1.25, 1);
  worry.position.set(0, BODY_H + MY + 0.01, surfZ(0, MY) - 0.005);
  jelly.add(smile, worry);

  // 6. rosy cheeks
  const blush = new THREE.Mesh(mergeAll([-1, 1].map((s) => {
    const g = new THREE.CircleGeometry(0.055, 14);
    const z = surfZ(0.25, -0.05);
    return g.applyMatrix4(mat4([s * 0.25, BODY_H - 0.05, z + 0.004], [0, s * 0.55, 0], [1.25, 0.8, 1]));
  })), blushMat);
  blush.renderOrder = 2;
  jelly.add(blush);

  // 7. little jelly arms (nubs) for waving
  const armGeo = new THREE.SphereGeometry(0.09, 10, 8);
  armGeo.translate(0, 0.07, 0);
  const armL = new THREE.Mesh(armGeo, pinkMat), armR = new THREE.Mesh(armGeo, pinkMat);
  armL.position.set(0.42, BODY_H - 0.08, 0.04);
  armR.position.set(-0.42, BODY_H - 0.08, 0.04);
  armL.scale.set(0.8, 1.1, 0.8); armR.scale.copy(armL.scale);
  jelly.add(armL, armR);

  // 8. leaf-cone hat  9. curly leaf on the tip
  const hat = new THREE.Group();
  hat.position.set(0.02, BODY_H * 2 - 0.07, -0.02);
  hat.rotation.z = -0.18;
  const coneGeo = new THREE.ConeGeometry(0.21, 0.38, 7, 1);
  coneGeo.translate(0, 0.19, 0);
  const cone = new THREE.Mesh(coneGeo, hatMat);
  cone.rotation.y = 0.3;
  const leafGeo = new THREE.SphereGeometry(0.1, 10, 6);
  leafGeo.scale(0.55, 0.12, 1.15);
  leafGeo.translate(0, 0, 0.1);
  const leaf = new THREE.Mesh(leafGeo, leafMat);
  leaf.position.set(0, 0.36, 0);
  leaf.rotation.set(-0.5, 0.9, 0.25);
  hat.add(cone, leaf);
  jelly.add(hat);

  // ------------------------------------------------------------------ animation state
  let t = Math.random() * 10, hopT = 0, waveT = 0, spinT = 0, blinkT = 2;
  let sq = 0, sqv = 0;          // jelly spring (+ = stretched tall)
  let walkPh = 0, lastWalkY = 0, mood = 'happy';
  const HOP = 0.55;

  function setMood(m) {
    mood = m;
    smile.visible = m !== 'worried';
    worry.visible = m === 'worried';
  }
  setMood('happy');

  const api = {
    group, root, jelly,
    hop() { if (hopT <= 0) { hopT = HOP; sqv -= 5; } },
    wave() { waveT = 1.6; sqv += 2; },
    spin() { spinT = 0.6; },
    /** Kick the jelly spring (k > 0 squashes, < 0 stretches). */
    squish(k = 1) { sqv -= 7 * k; },
    setMood,
    setHappy(h) { setMood(h ? 'happy' : 'worried'); },
    get mood() { return mood; },
    update(dt, { walking = false, speed = 0 } = {}) {
      t += dt;
      // hops and bouncy walking
      let y = 0;
      if (hopT > 0) {
        const prev = hopT;
        hopT -= dt;
        const k = 1 - Math.max(0, hopT) / HOP;
        y = Math.sin(k * Math.PI) * 0.5;
        if (k < 0.25) sq = Math.max(sq, 0.12);          // stretch on take-off
        if (prev > 0 && hopT <= 0) sqv -= 6;             // splat on landing
      } else if (walking) {
        walkPh += dt * (6 + Math.min(speed, 4) * 1.4);
        const s = Math.abs(Math.sin(walkPh));
        y = s * 0.13 * Math.min(1, 0.4 + speed / 3);
        if (lastWalkY > 0.02 && y < lastWalkY && y < 0.015) sqv -= 3.5; // little splat each bounce
        lastWalkY = y;
      } else lastWalkY = 0;
      root.position.y = y;
      // jelly spring + idle jiggle
      sqv += (-sq * 160 - sqv * 7) * dt;
      sq += sqv * dt;
      const idle = Math.sin(t * 3.1) * 0.035;
      const sy = 1 + sq + idle, sxz = 1 / Math.sqrt(Math.max(0.3, sy));
      jelly.scale.set(sxz * (1 + Math.sin(t * 5.3) * 0.012), sy, sxz * (1 - Math.sin(t * 5.3) * 0.012));
      jelly.rotation.z = Math.sin(t * 2.3) * 0.03 + (walking ? Math.sin(walkPh) * 0.06 : 0);
      hat.rotation.z = -0.18 + Math.sin(t * 2.3 + 0.8) * 0.08 - sqv * 0.012;
      hat.rotation.x = Math.cos(t * 1.9) * 0.05;
      // spin
      if (spinT > 0) { spinT -= dt; root.rotation.y = (1 - Math.max(0, spinT) / 0.6) * Math.PI * 2; } else root.rotation.y = 0;
      // arms: wave the left nub, wiggle both a little
      if (waveT > 0) {
        waveT -= dt;
        armL.rotation.z = -2.1 + Math.sin(t * 16) * 0.45;
        armL.position.y = BODY_H + 0.02;
      } else {
        armL.rotation.z = -0.5 + Math.sin(t * 3) * 0.1;
        armL.position.y = BODY_H - 0.08;
      }
      armR.rotation.z = 0.5 - Math.sin(t * 3 + 1) * 0.1 + (mood === 'worried' ? Math.sin(t * 9) * 0.25 : 0);
      // blink
      blinkT -= dt;
      if (blinkT < -0.12) blinkT = 1.8 + Math.random() * 2.5;
      eyes.scale.y = blinkT < 0 ? 0.12 : 1;
    },
    /** At-home idle: happy little bounces in place. */
    homeIdle(dt) {
      if (hopT <= 0 && Math.random() < dt * 0.5) api.hop();
      api.update(dt, {});
    },
  };
  return api;
}

// ------------------------------------------------------------------ Puffpups
export const PUFFPUP_R = 0.35;
const PUFF_WHITE = 0xf4e8f0;

/** The Puffpup's geometries (origin at the feet, facing +Z): a cotton-puff body and a vertex-colored face. */
export function puffpupGeometries() {
  const R = PUFFPUP_R, parts = [];
  const core = new THREE.SphereGeometry(R * 0.8, 16, 12);
  core.translate(0, R, 0);
  parts.push(core);
  // cotton-puff tufts on a Fibonacci sphere (deterministic, so every Puffpup looks the same)
  const N = 30, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * ga;
    const n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (n.z > 0.6 && Math.abs(n.y) < 0.4 && Math.abs(n.x) < 0.6) continue;   // keep the face smooth
    if (n.y < -0.8) continue;                                                   // flat-ish bottom
    const s = R * (0.3 + (i % 3) * 0.04);
    const g = new THREE.SphereGeometry(s, 9, 7);
    g.translate(n.x * R * 0.72, R + n.y * R * 0.72, n.z * R * 0.72);
    parts.push(g);
  }
  const body = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  const RC = R * 0.8, fz = (x, y) => Math.sqrt(Math.max(0, RC * RC - x * x - y * y));
  const face = mergeAll([
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.052, 10, 8), INK, mat4([s * 0.1, R + 0.05, fz(0.1, 0.05) - 0.01], [0, s * 0.35, 0], [0.85, 1.15, 0.6]))),
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.018, 6, 4), 0xffffff, mat4([s * 0.1 + 0.016, R + 0.075, fz(0.1, 0.075) + 0.018]))),
    paint(new THREE.SphereGeometry(0.03, 8, 6), 0xff8fb1, mat4([0, R - 0.025, fz(0, 0.025) + 0.006], [0, 0, 0], [1.3, 0.8, 0.6])),
    ...[-1, 1].map((s) => paint(new THREE.SphereGeometry(0.042, 8, 6), 0xffb3cf, mat4([s * 0.17, R - 0.035, fz(0.17, 0.035) - 0.004], [0, s * 0.6, 0], [1.2, 0.7, 0.4]))),
  ]);

  return { body, face };
}

/** Materials for Puffpups (fresh each call; safe to dispose with the scene). */
export function puffpupMaterials() {
  return { body: toon(PUFF_WHITE, { emissive: 0x3a3036 }), face: new THREE.MeshBasicMaterial({ vertexColors: true }) };
}

export function makePuffpup({ scale = 1 } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  group.add(root);
  const geo = puffpupGeometries(), mats = puffpupMaterials();
  const fluff = new THREE.Group();
  fluff.add(new THREE.Mesh(geo.body, mats.body), new THREE.Mesh(geo.face, mats.face));
  root.add(fluff);
  let t = Math.random() * 10, hopT = 0, sq = 0, sqv = 0, ph = 0;
  const HOP = 0.4;
  return {
    group, root,
    hop() { if (hopT <= 0) { hopT = HOP; sqv += 3; } },
    squish(k = 1) { sqv -= 6 * k; },
    update(dt, { walking = false } = {}) {
      t += dt;
      let y = 0;
      if (hopT > 0) {
        hopT -= dt;
        y = Math.sin((1 - Math.max(0, hopT) / HOP) * Math.PI) * 0.45;
        if (hopT <= 0) sqv -= 5;
      } else if (walking) { ph += dt * 11; y = Math.abs(Math.sin(ph)) * 0.12; }
      root.position.y = y;
      sqv += (-sq * 220 - sqv * 8) * dt;
      sq += sqv * dt;
      const sy = 1 + sq + Math.sin(t * 4) * 0.03;
      fluff.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      fluff.rotation.z = Math.sin(t * 2.6) * 0.08;
    },
  };
}
