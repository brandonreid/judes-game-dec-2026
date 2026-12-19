// Flurry: a fluffy white snowball with a long red scarf, a blue button nose and red mittens.
// Shivers all the time (until the beacons warm them up). Upbeat anyway.
//
//   const f = makeFriend({ scale });   // origin = feet, facing +Z, ~0.9 m tall, 11 meshes
//   f.update(dt, { walking, speed })   // idle shiver + scarf flap + waddle
//   f.hop() / f.wave() / f.spin()      // one-shots (spin = happy twirl with the scarf flying out)
//   f.setShiver(bool)                  // false once Flurry is toasty (cheeks get rosier)
//   f.homeIdle(dt)                     // at-home idle: a happy spin every few seconds (call instead of nothing)
//   f.line                             // at-home line
import * as THREE from 'three';
import { toon } from '../../../engine/fx.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SNOW = 0xeaf6ff, SCARF = 0xe8384f, STRIPE = 0xfff4f4, NOSE = 0x3f8cff, INK = 0x0b1033;

// one cached set of geometries for every Flurry (home planet, galaxy map and the quest planet can share)
let GEO = null;
function geos() {
  if (GEO) return GEO;
  // fluffy body: a sphere with soft bumps (cel shading turns them into little fur clumps)
  const body = new THREE.SphereGeometry(0.36, 44, 32);
  const p = body.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const bump = Math.sin(n.x * 13 + n.y * 3) * Math.sin(n.y * 14 - n.z * 4) * Math.sin(n.z * 12 + n.x * 5);
    const fine = Math.sin(n.x * 29 + 1) * Math.sin(n.y * 27 + 2) * Math.sin(n.z * 31);
    v.multiplyScalar(1 + bump * 0.028 + fine * 0.022);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  body.computeVertexNormals();
  body.scale(1, 0.94, 1);
  body.translate(0, 0.37, 0);
  // a little fluffy tuft on top
  const tuft = [];
  [[0, 0.74, 0.02, 0.1], [-0.07, 0.72, -0.03, 0.075], [0.075, 0.715, -0.02, 0.07], [0.0, 0.8, -0.04, 0.06]].forEach(([x, y, z, r]) => {
    const s = new THREE.SphereGeometry(r, 10, 8);
    s.translate(x, y, z);
    tuft.push(s);
  });
  const bodyAll = mergeGeometries([body.toNonIndexed(), ...tuft.map((g) => g.toNonIndexed())]);

  // eyes (both in one geometry, origin at eye height so scaling y = blink)
  const eyeL = new THREE.SphereGeometry(0.05, 12, 10); eyeL.scale(0.85, 1.25, 0.55); eyeL.translate(-0.11, 0, 0);
  const eyeR = eyeL.clone(); eyeR.translate(0.22, 0, 0);
  const eyes = mergeGeometries([eyeL, eyeR]);
  const shL = new THREE.SphereGeometry(0.016, 6, 5); shL.translate(-0.095, 0.022, 0.03);
  const shR = shL.clone(); shR.translate(0.22, 0, 0);
  const shine = mergeGeometries([shL, shR]);
  const nose = new THREE.SphereGeometry(0.048, 14, 10); nose.scale(1, 0.9, 0.8);
  const ckL = new THREE.CircleGeometry(0.05, 14); ckL.translate(-0.19, 0, 0);
  const ckR = new THREE.CircleGeometry(0.05, 14); ckR.translate(0.19, 0, 0);
  const cheeks = mergeGeometries([ckL, ckR]);
  const mouth = new THREE.TorusGeometry(0.04, 0.011, 5, 12, Math.PI); mouth.rotateZ(Math.PI);

  // scarf wrap: a chunky ring with knit stripes (vertex colors)
  const wrap = new THREE.TorusGeometry(0.3, 0.065, 8, 48);
  wrap.rotateX(Math.PI / 2);
  wrap.scale(1, 1.15, 1);
  const wrapP = paint(wrap, (x, y, z) => (Math.floor((Math.atan2(z, x) / Math.PI) * 6 + 6) % 3 === 0 ? STRIPE : SCARF));

  // scarf tail: a long strip hanging from the back-left, with fringe; bent per frame in update()
  const strip = new THREE.BoxGeometry(0.13, 0.56, 0.028, 1, 14, 1);
  strip.translate(0, -0.28, 0);
  const fr = [];
  for (let i = 0; i < 4; i++) { const f = new THREE.BoxGeometry(0.018, 0.06, 0.018); f.translate(-0.048 + i * 0.032, -0.59, 0); fr.push(f); }
  const tail = mergeGeometries([strip, ...fr]);
  const tailP = paint(tail, (x, y) => (y < -0.555 ? STRIPE : Math.floor(-y / 0.1) % 2 === 1 ? STRIPE : SCARF));

  // mitten: palm + thumb + white cuff
  const palm = new THREE.SphereGeometry(0.075, 12, 10); palm.scale(1, 1.1, 0.85);
  const thumb = new THREE.SphereGeometry(0.032, 8, 6); thumb.translate(0, 0.02, 0.06);
  const cuff = new THREE.CylinderGeometry(0.06, 0.065, 0.04, 12); cuff.translate(0, -0.08, 0);
  const mit = mergeGeometries([palm.toNonIndexed(), thumb.toNonIndexed(), cuff.toNonIndexed()]);
  const mitP = paint(mit, (x, y) => (y < -0.055 ? STRIPE : SCARF));

  // two little blue boots
  const fL = new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); fL.scale(1, 0.75, 1.3); fL.translate(-0.13, 0, 0.04);
  const fR = fL.clone(); fR.translate(0.26, 0, 0);
  const feet = mergeGeometries([fL, fR]);

  GEO = { body: bodyAll, eyes, shine, nose, cheeks, mouth, wrap: wrapP, tail: tailP, mit: mitP, feet };
  return GEO;
}

/** Per-triangle vertex colors (crisp knit stripes). fn(centroid x, y, z) -> color. Returns a non-indexed geometry. */
function paint(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, c = new THREE.Color(), arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    c.set(fn(x, y, z));
    for (let k = 0; k < 3; k++) c.toArray(arr, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export function makeFriend({ scale = 1 } = {}) {
  const G = geos();
  const group = new THREE.Group();
  const root = new THREE.Group();   // hop / spin / waddle
  const jiggle = new THREE.Group(); // shiver
  root.scale.setScalar(scale);
  group.add(root);
  root.add(jiggle);

  // own material with a soft blue-white glow so Flurry stays snowy-white even on a dark planet
  const white = toon(SNOW, { emissive: 0xa8c0e0, emissiveIntensity: 0.5 });
  const knit = toon(0xffffff, { vertexColors: true }); // own instance: per-vertex stripes
  const ink = new THREE.MeshBasicMaterial({ color: INK });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9fb8, transparent: true, opacity: 0.55, depthWrite: false });

  const body = new THREE.Mesh(G.body, white);
  const feet = new THREE.Mesh(G.feet, toon(0x4f8fe0));
  // face (on the front of the ball, slightly tilted down so it reads from the chase camera)
  const face = new THREE.Group();
  face.position.set(0, 0.42, 0);
  const eyes = new THREE.Mesh(G.eyes, ink); eyes.position.set(0, 0.06, 0.315);
  const shine = new THREE.Mesh(G.shine, new THREE.MeshBasicMaterial({ color: 0xffffff })); shine.position.copy(eyes.position);
  const nose = new THREE.Mesh(G.nose, toon(NOSE)); nose.position.set(0, -0.01, 0.36);
  const cheeks = new THREE.Mesh(G.cheeks, blush); cheeks.position.set(0, -0.04, 0.3); cheeks.rotation.x = -0.15;
  cheeks.scale.set(1, 0.7, 1);
  // the circles sit flat in XY; bend each toward the sides of the ball
  const mouth = new THREE.Mesh(G.mouth, ink); mouth.position.set(0, -0.085, 0.33); mouth.rotation.x = -0.35;
  face.add(eyes, shine, nose, cheeks, mouth);
  const wrap = new THREE.Mesh(G.wrap, knit); wrap.position.y = 0.2;
  // scarf tail: own geometry copy because update() bends it
  const tailGeo = G.tail.clone();
  const tailBase = tailGeo.attributes.position.array.slice();
  const tail = new THREE.Mesh(tailGeo, knit);
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.14, 0.2, -0.27);
  tailPivot.rotation.set(1.15, -0.5, 0.1); // streams out behind, a little to the left
  tailPivot.add(tail);
  const mitL = new THREE.Mesh(G.mit, knit), mitR = new THREE.Mesh(G.mit, knit);
  mitL.position.set(-0.4, 0.32, 0.05); mitR.position.set(0.4, 0.32, 0.05);
  jiggle.add(body, feet, face, wrap, tailPivot, mitL, mitR);

  let t = Math.random() * 10, hopT = 0, waveT = 0, spinT = 0, shiver = true, shiverK = 1, flapK = 0.3;
  const blinkAt = 2.7 + Math.random();

  function bendTail(dt, amount) {
    const arr = tailGeo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      const y = tailBase[i + 1];
      const k = Math.min(1, -y / 0.62);           // 0 at the knot .. 1 at the fringe
      const wave = Math.sin(t * 9 - k * 5);
      // drapes over the bottom of the ball, then streams out behind; flaps more with `amount`
      arr[i] = tailBase[i] + Math.sin(t * 6.3 - k * 4) * 0.05 * k * amount;
      arr[i + 1] = y + k * k * 0.06 * amount;
      arr[i + 2] = tailBase[i + 2] + k * k * (0.06 - 0.1 * amount) - wave * 0.06 * k * (0.4 + amount);
    }
    tailGeo.attributes.position.needsUpdate = true;
    tailGeo.computeVertexNormals();
  }

  const api = {
    group, root, line: 'I never had a swing before! Wheee!',
    hop() { hopT = 0.45; },
    wave() { waveT = 1.6; },
    spin() { spinT = 0.9; },
    setShiver(on) { shiver = !!on; },
    get shivering() { return shiver; },
    setHappy(h) { shiver = !h; },
    homeIdle(dt) {
      if (spinT <= 0 && hopT <= 0 && Math.random() < dt * 0.25) (Math.random() < 0.7 ? api.spin() : api.hop());
    },
    update(dt, { walking = false, speed = 0 } = {}) {
      t += dt;
      shiverK += ((shiver ? 1 : 0) - shiverK) * Math.min(1, dt * 3);
      // shiver: tiny fast jitter + a "brr" squeeze
      const sh = shiverK * (0.012 + Math.max(0, Math.sin(t * 1.3)) * 0.01);
      jiggle.position.set(Math.sin(t * 61) * sh, Math.abs(Math.sin(t * 47)) * sh * 0.5, Math.sin(t * 53 + 1) * sh * 0.5);
      jiggle.rotation.z = Math.sin(t * 57) * 0.03 * shiverK;
      blush.opacity = 0.45 + (1 - shiverK) * 0.35;
      // hop / waddle / idle bob
      let y = 0, sq = 0;
      if (hopT > 0) { hopT -= dt; const k = 1 - Math.max(0, hopT) / 0.45; y = Math.sin(k * Math.PI) * 0.5; sq = -Math.sin(k * Math.PI) * 0.12; }
      else if (walking) { y = Math.abs(Math.sin(t * 11)) * 0.07 * Math.min(1, speed / 3); }
      else { sq = Math.sin(t * 2.4) * 0.025; }
      root.position.y = y;
      jiggle.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
      root.rotation.z = walking ? Math.sin(t * 11) * 0.1 : 0;
      // happy spin
      if (spinT > 0) { spinT -= dt; root.rotation.y = smooth(1 - Math.max(0, spinT) / 0.9) * Math.PI * 2; }
      else root.rotation.y = 0;
      // mittens: float at the sides, flap when walking, one waves
      const swing = walking ? Math.sin(t * 11) * 0.06 : Math.sin(t * 2.2) * 0.015;
      mitL.position.set(-0.41, 0.31 + swing, 0.05 + swing);
      mitL.rotation.z = 0.3;
      if (waveT > 0) {
        waveT -= dt;
        mitR.position.set(0.42, 0.62, 0.08);
        mitR.rotation.z = -0.3 + Math.sin(t * 14) * 0.45;
      } else {
        mitR.position.set(0.41, 0.31 - swing, 0.05 - swing);
        mitR.rotation.z = -0.3;
      }
      // scarf tail flaps harder when moving or spinning
      const want = 0.3 + Math.min(1, speed / 4) * 0.7 + (spinT > 0 ? 1.2 : 0) + (hopT > 0 ? 0.5 : 0);
      flapK += (want - flapK) * Math.min(1, dt * 4);
      bendTail(dt, flapK);
      // blink
      eyes.scale.y = (t % blinkAt) < 0.12 ? 0.15 : 1;
    },
  };
  return api;
}
