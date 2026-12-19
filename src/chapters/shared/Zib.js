// Zib (the lonely little alien) and Zib's wobbly UFO. Shared by Chapters 3 and 4
// so the character looks the same everywhere.
//
//   const zib = makeZib();       // ~0.9 m tall standing alien. zib.group; zib.update(dt, {walking, speed}); zib.wave(); zib.hop()
//   const ufo = makeUFO();       // ~6 m wide saucer with Zib in the dome. ufo.group; ufo.update(dt); ufo.setBeam(on); ufo.openHatch(t 0..1)
//   ufo.zib -> the Zib inside the dome (so you can animate them)
import * as THREE from 'three';
import { PALETTE, toon, glowMat, makeGlow } from '../../engine/fx.js';

export function makeZib({ scale = 1 } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  group.add(root);
  const green = toon(PALETTE.alien);
  const black = new THREE.MeshBasicMaterial({ color: 0x0b1033 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.22, 4, 10), green);
  body.position.y = 0.38;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), green);
  head.scale.set(1.15, 0.95, 1);
  head.position.y = 0.78;
  root.add(body, head);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), black);
    eye.scale.set(0.9, 1.25, 0.5);
    eye.position.set(s * 0.11, 0.8, 0.23);
    eye.rotation.z = s * -0.3;
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), white);
    shine.position.set(s * 0.1 + 0.025, 0.85, 0.28);
    root.add(eye, shine);
    eyes.push(eye);
    // little arms + legs
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 3, 6), green);
    arm.position.set(s * 0.24, 0.42, 0);
    arm.rotation.z = s * 0.5;
    root.add(arm);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.1, 3, 6), green);
    leg.position.set(s * 0.1, 0.1, 0);
    root.add(leg);
    if (s === 1) group.userData.armR = arm; else group.userData.armL = arm;
  }
  // antenna with glowing ball
  const antenna = new THREE.Group();
  antenna.position.set(0, 1.0, 0);
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.25, 5), green);
  stalk.position.y = 0.12;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), glowMat(PALETTE.alien, 2.2));
  ball.position.y = 0.27;
  const ballGlow = makeGlow(PALETTE.alien, 0.6, 0.6);
  ballGlow.position.y = 0.27;
  antenna.add(stalk, ball, ballGlow);
  root.add(antenna);
  // smile
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), black);
  mouth.position.set(0, 0.68, 0.255);
  mouth.rotation.z = Math.PI;
  root.add(mouth);

  let t = Math.random() * 10, hopT = 0, waveT = 0;
  const api = {
    group, root, antenna, eyes,
    hop() { hopT = 0.45; },
    wave() { waveT = 1.5; },
    setSad(sad) { mouth.rotation.z = sad ? 0 : Math.PI; mouth.position.y = sad ? 0.64 : 0.68; },
    update(dt, { walking = false, speed = 0 } = {}) {
      t += dt;
      antenna.rotation.z = Math.sin(t * 5) * 0.25 + (walking ? Math.sin(t * 12) * 0.2 : 0);
      antenna.rotation.x = Math.cos(t * 3.7) * 0.15;
      if (hopT > 0) { hopT -= dt; root.position.y = Math.sin((1 - hopT / 0.45) * Math.PI) * 0.5; }
      else root.position.y = walking ? Math.abs(Math.sin(t * 10)) * 0.08 * Math.min(1, speed / 3) : Math.sin(t * 2) * 0.02;
      root.rotation.z = walking ? Math.sin(t * 10) * 0.08 : 0;
      const armR = group.userData.armR;
      if (waveT > 0) { waveT -= dt; armR.rotation.z = -2.4 + Math.sin(t * 14) * 0.4; }
      else armR.rotation.z = 0.5;
      const blink = (t % 3.3) < 0.12;
      for (const e of eyes) e.scale.y = blink ? 0.15 : 1.25;
    },
  };
  return api;
}

export function makeUFO({ scale = 1, withZib = true } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  group.add(root);
  const silver = toon(PALETTE.ufoSilver);
  const saucer = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 10), silver);
  saucer.scale.set(1, 0.28, 1);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.18, 8, 32), toon(0x8892a6));
  rim.rotation.x = Math.PI / 2;
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.4, 20), toon(0x8892a6));
  bottom.position.y = -0.75;
  const glass = new THREE.MeshToonMaterial({ color: PALETTE.alien, transparent: true, opacity: 0.35, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  dome.position.y = 0.55;
  dome.renderOrder = 2;
  root.add(saucer, rim, bottom, dome);
  // blinking rim lights (one InstancedMesh)
  const N = 12;
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), N);
  const m = new THREE.Matrix4();
  const cols = [PALETTE.alien, PALETTE.boost, PALETTE.star];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    m.makeTranslation(Math.cos(a) * 2.95, 0.05, Math.sin(a) * 2.95);
    lights.setMatrixAt(i, m);
    lights.setColorAt(i, new THREE.Color(cols[i % 3]).multiplyScalar(2));
  }
  root.add(lights);
  // tractor beam (hidden by default)
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.alien).multiplyScalar(1.4), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.6, 8, 20, 1, true), beamMat);
  beam.position.y = -4.8;
  beam.visible = false;
  root.add(beam);
  const glow = makeGlow(PALETTE.alien, 9, 0.35);
  glow.position.y = -0.4;
  root.add(glow);

  let zib = null;
  if (withZib) {
    zib = makeZib({ scale: 1.1 });
    zib.group.position.y = 0.25;
    root.add(zib.group);
  }

  let t = 0;
  const base = new THREE.Color();
  return {
    group, root, dome, beam, zib,
    setBeam(on) { beam.visible = on; },
    openHatch(k) { dome.position.y = 0.55 + k * 1.6; dome.rotation.z = k * 0.6; },
    update(dt) {
      t += dt;
      root.rotation.z = Math.sin(t * 2.1) * 0.06;  // wobbly!
      root.rotation.x = Math.cos(t * 1.7) * 0.05;
      saucer.rotation.y += dt * 0.6;
      for (let i = 0; i < N; i++) {
        const on = Math.floor(t * 6 + i) % 3 === 0;
        lights.setColorAt(i, base.set(cols[i % 3]).multiplyScalar(on ? 2.5 : 0.6));
      }
      lights.instanceColor.needsUpdate = true;
      beamMat.opacity = 0.2 + Math.sin(t * 9) * 0.06;
      zib?.update(dt);
    },
  };
}
