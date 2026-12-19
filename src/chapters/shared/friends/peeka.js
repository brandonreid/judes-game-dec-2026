// Peeka: the shy little hide-and-seek alien from Peekaboo Grove (docs/GALAXY_DESIGN.md §5).
// A small blue teardrop with the biggest eyes in the game, a leaf antenna and two little hands
// that cover the eyes when Peeka "hides".
//
//   const p = makeFriend({ scale });
//   p.group                       origin = feet, facing +Z, ~0.95 m tall (leaf tip) at scale 1
//   p.update(dt, { walking, speed })
//   p.hop() / p.wave() / p.spin()  one-shot animations (safe to call any time)
//   p.coverEyes(on)               hands slide up over the eyes (true) or back down (false)
//   p.peek(amount, side = 1)      0 = tucked upright, 1 = leaning out to one side (+1 = Peeka's left,
//                                 which is screen-right when Peeka faces you) with a hand gripping
//                                 an imaginary edge. For peeking around a mushroom stem.
//   p.setEyeGlow(k)               0 = normal eyes, 1 = glowing in the dark, 2+ = extra bright
//   p.setHappy(on)                big smile + rosy cheeks (default) or a shy little "o" mouth
//   p.giggle()                    a quick wiggle (pair it with a giggle sound)
//
// 12 meshes. The body uses the shared cached toon() material (never edited); everything that
// animates its color (eyes) has its own material per instance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon, clamp, damp } from '../../../engine/fx.js';

const BLUE = 0x6ec6ff;
const BLUE_DARK = 0x3d8fd6;
const BLUE_LIGHT = 0x9fdcff;
const LEAF = 0x7cfc6b;
const INK = 0x0b1033;
const IRIS = 0x2a7fff;
const CHEEK = 0xff8fb1;

const H = 0.78;            // body height (feet to the tip of the drop)
const W = 0.34;            // widest body radius
const EYE_Y = 0.36, EYE_X = 0.125, EYE_R = 0.125;
const _c = new THREE.Color();

/** Teardrop profile (x = sin t * sin(t/2)^0.9, y = -cos t): round bottom, soft point on top. */
function teardropGeometry() {
  const pts = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const t = Math.PI - (i / N) * Math.PI;           // bottom -> top
    const x = Math.sin(t) * Math.pow(Math.sin(t / 2), 0.9);
    let y = (1 - Math.cos(t)) / 2;                   // 0 at the bottom... (t = PI -> 1)
    y = 1 - y;                                       // flip: bottom = 0, tip = 1
    pts.push(new THREE.Vector2(Math.max(0.0001, x) * W * 1.08, y * H));
  }
  // flatten the very bottom a touch so Peeka sits on the ground
  pts[0].set(0.0001, 0.015);
  const g = new THREE.LatheGeometry(pts, 26);
  g.computeVertexNormals();
  return g;
}

/** Iris + pupil + 2 shines as one vertex-colored geometry (+Z = looking forward). */
function irisGeometry() {
  const parts = [];
  const add = (geo, color, m) => {
    geo.applyMatrix4(m);
    const n = geo.attributes.position.count, c = new THREE.Color(color), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geo.deleteAttribute('uv');
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const M = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  add(new THREE.SphereGeometry(EYE_R * 0.74, 16, 12), IRIS, M(0, -0.006, 0.045, 1, 1.12, 0.6));
  add(new THREE.SphereGeometry(EYE_R * 0.46, 14, 10), INK, M(0, -0.01, 0.068, 1, 1.12, 0.55));
  add(new THREE.SphereGeometry(EYE_R * 0.2, 10, 8), 0xffffff, M(0.035, 0.04, 0.097, 1, 1, 0.5));
  add(new THREE.SphereGeometry(EYE_R * 0.09, 8, 6), 0xffffff, M(-0.03, -0.035, 0.097, 1, 1, 0.5));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

export function makeFriend({ scale = 1 } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();         // scale + hop / squash
  root.scale.setScalar(scale);
  group.add(root);
  const lean = new THREE.Group();         // peek lean + wiggle (pivot at the feet)
  root.add(lean);

  const blue = toon(BLUE), blueDark = toon(BLUE_DARK), blueLight = toon(BLUE_LIGHT), leafMat = toon(LEAF);

  // 1. body
  const body = new THREE.Mesh(teardropGeometry(), blue);
  lean.add(body);

  // 2-5. eyes (white + iris per eye) in an "eyes" group so a blink is one scale
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const irisMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const whiteGeo = new THREE.SphereGeometry(EYE_R, 18, 14);
  const irisGeo = irisGeometry();
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * EYE_X, EYE_Y, 0.235);
    eye.rotation.y = s * 0.28;
    const white = new THREE.Mesh(whiteGeo, whiteMat);
    white.scale.set(1, 1.18, 0.62);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.z = 0.012;
    eye.add(white, iris);
    eye.userData.iris = iris;
    lean.add(eye);
    eyes.push(eye);
  }

  // 6. mouth: a tiny smile (torus arc) that turns into a shy "o"
  const mouthMat = new THREE.MeshBasicMaterial({ color: INK });
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.011, 5, 12, Math.PI), mouthMat);
  mouth.position.set(0, 0.215, 0.286);
  mouth.rotation.set(-0.25, 0, Math.PI);
  lean.add(mouth);

  // 7. cheeks (both in one geometry)
  const cheekGeo = mergeGeometries([-1, 1].map((s) => {
    const g = new THREE.SphereGeometry(0.045, 10, 6);
    g.scale(1, 0.55, 0.35);
    g.rotateY(s * 0.75);
    g.translate(s * 0.2, 0.245, 0.2);
    return g;
  }));
  const cheekMat = new THREE.MeshBasicMaterial({ color: CHEEK, transparent: true, opacity: 0.85 });
  const cheeks = new THREE.Mesh(cheekGeo, cheekMat);
  lean.add(cheeks);

  // 8. feet (both in one geometry)
  const feetGeo = mergeGeometries([-1, 1].map((s) => {
    const g = new THREE.SphereGeometry(0.075, 10, 7);
    g.scale(1, 0.55, 1.35);
    g.translate(s * 0.12, 0.03, 0.1);
    return g;
  }));
  const feet = new THREE.Mesh(feetGeo, blueDark);
  root.add(feet);

  // 9-10. hands (little spheres; rest at the sides, cover the eyes, wave)
  const handGeo = new THREE.SphereGeometry(0.075, 12, 9);
  const hands = [-1, 1].map((s) => {
    const h = new THREE.Mesh(handGeo, blueLight);
    h.scale.set(1, 0.9, 0.8);
    lean.add(h);
    return h;
  });
  const handRest = (s, out) => out.set(s * 0.34, 0.2, 0.07);
  const handCover = (s, out) => out.set(s * 0.115, EYE_Y + 0.005, 0.37);
  const handPeek = (s, out) => out.set(s * 0.25, EYE_Y + 0.1, 0.2);     // gripping an edge beside the face

  // 11-12. leaf antenna: curly stalk + leaf, on a pivot at the tip of the drop
  const antenna = new THREE.Group();
  antenna.position.set(0, H - 0.03, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01, 0.06, -0.01), new THREE.Vector3(0.05, 0.11, -0.02), new THREE.Vector3(0.1, 0.13, -0.01),
  ]);
  const stalk = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.014, 5, false), leafMat);
  const leafGeo = new THREE.SphereGeometry(0.075, 12, 8);
  leafGeo.scale(1, 0.22, 0.5);
  leafGeo.translate(0.07, 0, 0);
  const leaf = new THREE.Mesh(leafGeo, leafMat);
  leaf.position.set(0.09, 0.13, -0.01);
  leaf.rotation.set(0.15, 0.4, 0.35);
  antenna.add(stalk, leaf);
  lean.add(antenna);

  // ------------------------------------------------------------- state
  let t = Math.random() * 10;
  let hopT = 0, waveT = 0, spinT = 0, wiggleT = 0;
  let cover = 0, coverTarget = 0;
  let peekAmt = 0, peekTarget = 0, peekSide = 1;
  let glow = 0, glowTarget = 0;
  let happy = true;
  let blinkT = 2 + Math.random() * 2;
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3();
  const irisCol = new THREE.Color(), whiteCol = new THREE.Color();

  const api = {
    group, root, eyes, hands, antenna,
    hop() { hopT = 0.42; },
    wave() { waveT = 1.4; },
    spin() { spinT = 0.7; },
    giggle() { wiggleT = 0.5; },
    coverEyes(on = true) { coverTarget = on ? 1 : 0; },
    peek(amount = 1, side = 1) { peekTarget = clamp(amount, 0, 1); peekSide = side >= 0 ? 1 : -1; },
    setEyeGlow(k = 1) { glowTarget = Math.max(0, k); },
    setHappy(on = true) { happy = on; },
    setSad(sad) { happy = !sad; },
    get covered() { return cover > 0.5; },

    update(dt, { walking = false, speed = 0 } = {}) {
      t += dt;
      cover = damp(cover, coverTarget, 14, dt);
      peekAmt = damp(peekAmt, peekTarget, 9, dt);
      glow = damp(glow, glowTarget, 10, dt);

      // body bob / squash / hop
      let y = 0, sq = Math.sin(t * 2.4) * 0.025;
      if (hopT > 0) {
        hopT -= dt;
        const k = 1 - hopT / 0.42;
        y = Math.sin(k * Math.PI) * 0.45;
        sq = k < 0.15 ? -0.12 : Math.sin(k * Math.PI) * 0.08;
      } else if (walking) {
        const w = Math.min(1, speed / 3);
        y = Math.abs(Math.sin(t * 11)) * 0.09 * w;
        sq = -Math.abs(Math.cos(t * 11)) * 0.06 * w;
      }
      root.position.y = y;
      root.scale.set(scale * (1 - sq * 0.6), scale * (1 + sq), scale * (1 - sq * 0.6));

      // spin + lean + wiggle
      if (spinT > 0) { spinT -= dt; root.rotation.y = (1 - Math.max(0, spinT) / 0.7) * Math.PI * 2; }
      else root.rotation.y = 0;
      let wig = 0;
      if (wiggleT > 0) { wiggleT -= dt; wig = Math.sin(wiggleT * 40) * 0.12 * (wiggleT / 0.5); }
      const pk = peekAmt * peekSide;
      lean.rotation.z = -pk * 0.42 + wig + (walking ? Math.sin(t * 11) * 0.07 : Math.sin(t * 1.3) * 0.03);
      lean.position.x = pk * 0.12;
      lean.rotation.x = walking ? 0.12 : 0;

      // antenna sways (more when walking / hopping)
      antenna.rotation.z = Math.sin(t * 3.1) * 0.18 + (walking ? Math.sin(t * 11) * 0.22 : 0) + pk * 0.3;
      antenna.rotation.x = Math.cos(t * 2.3) * 0.12 + (hopT > 0 ? -0.35 : 0);

      // hands: rest -> cover the eyes; peek grips an edge; wave lifts the right hand
      hands.forEach((h, i) => {
        const s = i === 0 ? -1 : 1;
        handRest(s, _p);
        _p.y += Math.sin(t * 2.4 + i) * 0.012 + (walking ? Math.sin(t * 11 + i * Math.PI) * 0.03 : 0);
        if (cover > 0.001) _p.lerp(handCover(s, _q), cover);
        const grip = s === peekSide ? peekAmt : 0;
        if (grip > 0.001) _p.lerp(handPeek(s, _r), grip * (1 - cover));
        if (waveT > 0 && s === 1 && cover < 0.5) {
          _p.set(0.36, 0.52 + Math.sin(t * 16) * 0.04, 0.05 + Math.sin(t * 16) * 0.05);
        }
        h.position.copy(_p);
        const big = 1 + cover * 0.65;   // hands puff up a little to cover those big eyes
        h.scale.set(big, big * 0.9, big * 0.8);
      });
      if (waveT > 0) waveT -= dt;

      // blink (skip while glowing bright so the "eyes in the dark" read clearly)
      blinkT -= dt;
      if (blinkT < -0.12) blinkT = 2.2 + Math.random() * 2.4;
      const blink = blinkT < 0 ? 0.12 : 1;
      for (const e of eyes) e.scale.y = blink;

      // glowing eyes: white + iris brighten (bloom picks them up)
      // (base colors sit just under the bloom threshold, so normal eyes don't glow)
      const g = glow;
      whiteCol.setRGB(0.7, 0.7, 0.7).multiplyScalar(1 + g * 1.1);
      if (g > 0.01) whiteCol.lerp(_c.setRGB(0.9, 1.5, 1.7).multiplyScalar(0.5 + g * 0.5), Math.min(1, g) * 0.5);
      whiteMat.color.copy(whiteCol);
      irisCol.setRGB(0.75, 0.75, 0.75).multiplyScalar(1 + g * 1.4);
      irisMat.color.copy(irisCol);

      // mouth + cheeks
      mouth.scale.set(happy ? 1 : 0.55, happy ? 1 : 0.5, 1);
      cheekMat.opacity = happy ? 0.85 : 0.45;
    },
  };
  api.update(0);
  return api;
}

