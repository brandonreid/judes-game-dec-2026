// Mr. Pickles (big friendly night owl in striped pajamas) and Sweepy (the robot vacuum).
// Both built from primitives. Pose helpers only; the chapter drives where they go.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, toon, glowMat, makeGlow, damp } from '../../engine/fx.js';
import { stripeTexture } from './props.js';

/** Two mirrored copies (x = ±dx) of a geometry merged into one (one draw call). */
function pair(geo, dx, rotZ = 0) {
  const a = geo.clone().rotateZ(rotZ).translate(dx, 0, 0);
  const b = geo.clone().rotateZ(-rotZ).translate(-dx, 0, 0);
  const m = mergeGeometries([a, b]);
  a.dispose(); b.dispose(); geo.dispose();
  return m;
}

export function makePickles() {
  const stripeTex = stripeTexture('#ff9f45', '#fff4e6', 8, false);
  const capTex = stripeTexture('#ff9f45', '#fff4e6', 6, true);
  const pj = toon(0xffffff, { map: stripeTex });
  const capMat = toon(0xffffff, { map: capTex });
  const skin = toon(0xffcfa8);
  const white = toon(0xf4f1ff);
  const slipper = toon(0x5b7bff);
  const ink = new THREE.MeshBasicMaterial({ color: PALETTE.ink });
  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xff8f8f, transparent: true, opacity: 0.55 });
  const glassMat = toon(0x3a2a55);
  const mats = [pj, capMat, ink, cheekMat];
  const texs = [stripeTex, capTex];

  const root = new THREE.Group();
  root.name = 'MrPickles';
  const hips = new THREE.Group();
  hips.position.y = 0.72;
  root.add(hips);

  // legs: thigh pivot at the hip, knee pivot below
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = new THREE.Group();
    thigh.position.set(s * 0.17, 0, 0);
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.38, 10), pj);
    tm.position.y = -0.19;
    thigh.add(tm);
    const knee = new THREE.Group();
    knee.position.y = -0.36;
    const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.32, 10), pj);
    sm.position.y = -0.16;
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), slipper);
    foot.scale.set(0.95, 0.55, 1.5);
    foot.position.set(0, -0.32, 0.08);
    knee.add(sm, foot);
    thigh.add(knee);
    hips.add(thigh);
    legs.push({ thigh, knee });
  }

  // body: a big round egg
  const torso = new THREE.Group();
  hips.add(torso);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), pj);
  body.scale.set(1, 1.2, 0.92);
  body.position.y = 0.3;
  torso.add(body);
  // buttons
  const btnGeo = new THREE.SphereGeometry(0.035, 8, 6);
  const buttons = mergeGeometries([0, 1, 2].map((i) => btnGeo.clone().translate(0, 0.48 - i * 0.17, 0.385 - Math.abs(i - 1) * 0.02)));
  btnGeo.dispose();
  torso.add(new THREE.Mesh(buttons, white));

  // arms (pivot at shoulder)
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(s * 0.43, 0.6, 0);
    const am = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.52, 10), pj);
    am.position.y = -0.26;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skin);
    hand.position.y = -0.54;
    sh.add(am, hand);
    sh.rotation.z = s * 0.25;
    torso.add(sh);
    arms.push({ sh, hand });
  }
  // flashlight in the right hand
  const flash = new THREE.Group();
  flash.position.set(0, -0.56, 0.06);
  const fb = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.3, 10), toon(0x6c7894));
  fb.rotation.x = Math.PI / 2;
  fb.position.z = 0.1;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 12), glowMat(PALETTE.lamp, 2.2));
  lens.position.z = 0.256;
  const lensGlow = makeGlow(PALETTE.lamp, 0.9, 0.7);
  lensGlow.position.z = 0.3;
  flash.add(fb, lens, lensGlow);
  arms[0].sh.add(flash);
  mats.push(lens.material, lensGlow.material);

  // head
  const head = new THREE.Group();
  head.position.y = 0.7;
  head.scale.setScalar(1.18);
  torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 16), skin);
  skull.position.y = 0.26;
  skull.scale.set(1, 0.98, 0.95);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), toon(0xff9f8a));
  nose.position.set(0, 0.22, 0.33);
  nose.scale.set(1, 0.85, 0.9);
  const ears = new THREE.Mesh(pair(new THREE.SphereGeometry(0.08, 10, 8).scale(0.5, 1, 0.8), 0.33), skin);
  ears.position.y = 0.25;
  const cheeks = new THREE.Mesh(pair(new THREE.CircleGeometry(0.06, 12), 0.19, 0), cheekMat);
  cheeks.position.set(0, 0.17, 0.29);
  cheeks.rotation.y = 0;
  // eyes behind big round glasses
  const eyeWhites = new THREE.Mesh(pair(new THREE.SphereGeometry(0.085, 12, 10).scale(1, 1.1, 0.6), 0.12), white);
  eyeWhites.position.set(0, 0.34, 0.27);
  const pupils = new THREE.Mesh(pair(new THREE.SphereGeometry(0.042, 10, 8).scale(1, 1.2, 0.6), 0.12), ink);
  pupils.position.set(0, 0.33, 0.32);
  const glasses = new THREE.Mesh(pair(new THREE.TorusGeometry(0.1, 0.016, 6, 20), 0.125), glassMat);
  glasses.position.set(0, 0.34, 0.31);
  const brows = new THREE.Mesh(pair(new THREE.CapsuleGeometry(0.025, 0.09, 3, 6).rotateZ(Math.PI / 2), 0.13, 0.15), toon(0xcfd3e6));
  brows.position.set(0, 0.48, 0.28);
  // bushy mustache (two puffy blobs)
  const stache = new THREE.Mesh(pair(new THREE.SphereGeometry(0.075, 10, 8).scale(1.4, 0.7, 0.8), 0.075, -0.25), toon(0xcfd3e6));
  stache.position.set(0, 0.12, 0.32);
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), ink);
  mouth.position.set(0, 0.05, 0.31);
  mouth.scale.set(1.2, 0.25, 0.5);
  // floppy nightcap with pompom
  const capPivot = new THREE.Group();
  capPivot.position.set(0, 0.5, -0.02);
  capPivot.rotation.set(-0.2, 0, 0.15);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.3, 0.32, 14, 1, true), capMat);
  cap.position.y = 0.1;
  capMat.side = THREE.DoubleSide;
  const tipPivot = new THREE.Group();     // floppy tip hangs to the side
  tipPivot.position.set(0, 0.26, 0);
  tipPivot.rotation.z = -1.9;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 12, 1, true), capMat);
  tip.position.y = 0.2;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), white);
  pom.position.y = 0.43;
  tipPivot.add(tip, pom);
  const capRim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.05, 6, 18), white);
  capRim.rotation.x = Math.PI / 2;
  capRim.position.y = -0.06;
  capPivot.add(cap, capRim, tipPivot);
  head.add(skull, nose, ears, cheeks, eyeWhites, pupils, glasses, brows, stache, mouth, capPivot);

  // flashlight beam (soft additive cone in front of the hand)
  const beamGeo = new THREE.ConeGeometry(0.9, 3, 16, 1, true);
  beamGeo.translate(0, -1.5, 0);
  beamGeo.rotateX(-Math.PI / 2); // tip at origin, opening toward +Z
  const beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.lamp, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.z = 0.25;
  flash.add(beam);
  mats.push(beamMat);

  const state = { tip: tipPivot, walkT: 0, sit: 0, sitTarget: 0, headYaw: 0, flashlight: false, mouthOpen: 0, reach: 0, lean: 0, bob: 0 };

  return {
    group: root, head, skull, beam, flash,
    state,
    /** world-ish position for the indicator above his head */
    headWorld(target) { return skull.getWorldPosition(target).add(new THREE.Vector3(0, 0.75, 0)); },
    setFlashlight(on) { state.flashlight = on; flash.visible = on; },
    update(dt, { walking = false, speed = 1.6 } = {}) {
      const st = state;
      st.sit = damp(st.sit, st.sitTarget, 6, dt);
      if (walking) st.walkT += dt * speed * 4.2;
      const sw = walking ? Math.sin(st.walkT) : 0;
      st.bob = damp(st.bob, walking ? Math.abs(Math.cos(st.walkT)) * 0.05 : 0, 12, dt);
      // sitting: thighs forward, knees bent, hips lower
      hips.position.y = 0.72 - st.sit * 0.22 + st.bob;
      legs.forEach((l, i) => {
        const sgn = i === 0 ? 1 : -1;
        l.thigh.rotation.x = -st.sit * 1.45 + sw * 0.5 * sgn * (1 - st.sit);
        l.knee.rotation.x = st.sit * 1.45 + Math.max(0, -sw * sgn) * 0.5 * (1 - st.sit);
      });
      // arms: swing when walking; right arm holds the flashlight forward
      arms.forEach((a, i) => {
        const sgn = i === 0 ? -1 : 1;
        let rx = walking ? sw * 0.45 * sgn : 0;
        if (i === 0 && st.flashlight) rx = -1.15 + Math.sin(performance.now() * 0.002) * 0.04;
        rx -= st.reach * 1.4;
        a.sh.rotation.x = damp(a.sh.rotation.x, rx, 10, dt);
        a.sh.rotation.z = damp(a.sh.rotation.z, (i === 0 ? -1 : 1) * (0.25 + st.sit * 0.15) * (1 - st.reach * 0.7), 8, dt);
      });
      flash.rotation.x = 0.5 - arms[0].sh.rotation.x; // keep the beam aiming forward-down at the floor
      torso.rotation.x = damp(torso.rotation.x, st.lean, 6, dt);
      torso.rotation.z = walking ? Math.sin(st.walkT) * 0.04 : damp(torso.rotation.z, 0, 6, dt);
      head.rotation.y = st.headYaw;
      tipPivot.rotation.z = -1.9 + Math.sin(st.walkT * 2) * (walking ? 0.15 : 0) + Math.sin(performance.now() * 0.002) * 0.05;
      // breathing / idle
      const breathe = Math.sin(performance.now() * 0.0025) * 0.015;
      body.scale.set(1 + breathe, 1.2 - breathe, 0.92 + breathe);
      mouth.scale.set(1.2 - st.mouthOpen * 0.4, 0.25 + st.mouthOpen * 1.2, 0.5);
    },
    dispose() {
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}

export function makeSweepy() {
  const root = new THREE.Group();
  root.name = 'Sweepy';
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.16, 24), toon(0xd9deea));
  shell.position.y = 0.1;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.05, 24), toon(0x3a4266));
  top.position.y = 0.2;
  const bumper = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 6, 24, Math.PI * 0.9), toon(0x5a6488));
  bumper.rotation.set(Math.PI / 2, 0, Math.PI * 0.05);
  bumper.position.y = 0.09;
  const eyeMat = glowMat(0xff3b47, 2.4);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), eyeMat);
  eye.scale.set(1.6, 0.8, 0.6);
  eye.position.set(0, 0.16, 0.42);
  const eyeGlow = makeGlow(0xff3b47, 0.9, 0.6);
  eyeGlow.position.copy(eye.position);
  // spinning side brush
  const brush = new THREE.Group();
  brush.position.set(0.3, 0.025, 0.3);
  const bristleGeo = mergeGeometries([0, 1, 2].map((i) => new THREE.BoxGeometry(0.03, 0.01, 0.22).translate(0, 0, 0.11).rotateY((i * Math.PI * 2) / 3)));
  brush.add(new THREE.Mesh(bristleGeo, toon(0x4ecdc4)));
  root.add(shell, top, bumper, eye, eyeGlow, brush);
  const mats = [eyeMat, eyeGlow.material];
  return {
    group: root, eye,
    update(dt, moving) {
      brush.rotation.y += dt * (moving ? 18 : 4);
      shell.position.y = 0.1 + (moving ? Math.sin(performance.now() * 0.04) * 0.004 : 0);
      eyeGlow.material.opacity = 0.45 + Math.sin(performance.now() * 0.006) * 0.15;
    },
    dispose() { for (const m of mats) m.dispose(); },
  };
}

/** Friendly Moon with a face (for the outro). Faces local +Z. */
export function makeMoon(radius = 14) {
  const g = new THREE.Group();
  const moonMat = glowMat(PALETTE.moon, 0.82);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), moonMat);
  g.add(moon);
  const craterMat = glowMat(PALETTE.moonShadow, 0.7);
  const craterGeo = mergeGeometries([[-0.45, 0.5, 0.22], [0.55, -0.35, 0.16], [-0.2, -0.55, 0.12], [0.62, 0.42, 0.1]].map(([x, y, r]) => {
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const c = new THREE.CircleGeometry(radius * r, 16);
    c.lookAt(new THREE.Vector3(x, y, z));
    c.translate(x * radius * 0.995, y * radius * 0.995, z * radius * 0.995);
    return c;
  }));
  g.add(new THREE.Mesh(craterGeo, craterMat));
  const face = new THREE.MeshBasicMaterial({ color: 0x4a3626 });
  const eyes = new THREE.Mesh(pair(new THREE.SphereGeometry(radius * 0.1, 10, 8).scale(0.8, 1.25, 0.3), radius * 0.28), face);
  eyes.position.set(0, radius * 0.18, radius * 0.97);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.26, radius * 0.05, 6, 16, Math.PI), face);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -radius * 0.08, radius * 0.97);
  g.add(eyes, smile);
  const halo = makeGlow(PALETTE.moon, radius * 4.5, 0.22);
  g.add(halo);
  const mats = [moonMat, craterMat, face, halo.material];
  return { group: g, dispose() { for (const m of mats) m.dispose(); } };
}
