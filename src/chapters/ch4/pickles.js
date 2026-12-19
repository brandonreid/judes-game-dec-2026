// The telescope secret: a tiny far-away window on Earth with Mr. Pickles (orange striped
// pajamas, magnifying glass) still hunting for shiny things. Hidden unless the telescope is used.
import * as THREE from 'three';
import { PALETTE, toon, glowMat } from '../../engine/fx.js';

export function makePicklesWindow() {
  const g = new THREE.Group();
  g.visible = false;
  const wall = toon(PALETTE.houseWall);
  const wood = toon(PALETTE.wood);
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };

  // house front with a window hole (4 wall blocks around a 2.6 x 2 opening)
  box(10, 3, 0.4, wall, 0, -2.5, 0);
  box(10, 2.4, 0.4, wall, 0, 2.2, 0);
  box(3.7, 2, 0.4, wall, -3.15, 0, 0);
  box(3.7, 2, 0.4, wall, 3.15, 0, 0);
  // roof edge
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 6.5, 2.2, 4, 1), toon(0x5a2f4f));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.15, 1, 0.3);
  roof.position.set(0, 4.5, -0.3);
  g.add(roof);
  // window frame + cross
  box(2.9, 0.18, 0.55, wood, 0, 1.05, 0.05);
  box(3.1, 0.22, 0.8, wood, 0, -1.05, 0.2);       // sill
  box(0.18, 2.2, 0.55, wood, -1.38, 0, 0.05);
  box(0.18, 2.2, 0.55, wood, 1.38, 0, 0.05);
  // curtains
  const curtain = toon(0xff8fb1);
  box(0.5, 2.0, 0.08, curtain, -1.05, 0, -0.25);
  box(0.5, 2.0, 0.08, curtain, 1.05, 0, -0.25);
  // warm lit room behind
  const room = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), glowMat(PALETTE.lamp, 0.85));
  room.position.set(0, 0, -2.2);
  g.add(room);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), glowMat(0xfff1c0, 2));
  lamp.position.set(0.9, 0.7, -1.9);
  g.add(lamp);

  // Mr. Pickles (upper body in the window)
  const pj = new THREE.Group();
  pj.position.set(-0.1, -1.35, -1.1);
  g.add(pj);
  const orange = toon(PALETTE.pajamas), white = toon(0xffffff), skin = toon(0xf2c29b), ink = new THREE.MeshBasicMaterial({ color: PALETTE.ink });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.7, 4, 12), orange);
  torso.position.y = 0.75;
  pj.add(torso);
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.56 + (i === 0 ? -0.02 : 0), 0.06, 6, 20), white);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.35 + i * 0.3;
    pj.add(stripe);
  }
  const head = new THREE.Group();
  head.position.y = 1.85;
  pj.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), skin);
  head.add(face);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), toon(0xe8a07a));
  nose.position.set(0, -0.02, 0.45);
  head.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), ink);
    eye.position.set(s * 0.16, 0.1, 0.4);
    head.add(eye);
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 16), ink);
    lens.position.set(s * 0.16, 0.1, 0.42);
    head.add(lens);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), white);
    hair.position.set(s * 0.42, 0.08, -0.05);
    head.add(hair);
  }
  const moust = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 3, 6), toon(0xdddddd));
  moust.rotation.z = Math.PI / 2;
  moust.position.set(0, -0.14, 0.42);
  head.add(moust);
  // night cap
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 12), orange);
  cap.position.set(0, 0.55, -0.05);
  cap.rotation.z = -0.5;
  head.add(cap);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), white);
  pom.position.set(0.42, 0.88, -0.05);
  head.add(pom);
  // arm + magnifying glass
  const arm = new THREE.Group();
  arm.position.set(0.55, 1.2, 0.1);
  pj.add(arm);
  const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.55, 3, 8), orange);
  sleeve.rotation.z = -0.9;
  sleeve.position.set(0.25, 0.2, 0.2);
  arm.add(sleeve);
  const glass = new THREE.Group();
  glass.position.set(0.3, 0.6, 0.65);
  arm.add(glass);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 20), toon(0x444a66));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.24, 20), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.5 }));
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.4, 6), wood);
  handle.position.y = -0.45;
  glass.add(ring, lens, handle);
  // the jar of shiny things on the sill
  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 14), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.3, depthWrite: false }));
  jar.position.set(-0.85, -0.6, 0.3);
  g.add(jar);
  const shiny = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), glowMat(PALETTE.stardust, 1.8));
  for (const [x, y] of [[-0.95, -0.75], [-0.78, -0.62], [-0.88, -0.5]]) { const s = shiny.clone(); s.position.set(x, y, 0.3); g.add(s); }

  let t = 0;
  return {
    group: g,
    update(dt) {
      t += dt;
      head.rotation.y = Math.sin(t * 1.6) * 0.6;
      head.rotation.z = Math.sin(t * 0.8) * 0.08;
      arm.rotation.z = Math.sin(t * 1.6 + 0.6) * 0.35;
      glass.rotation.y = Math.sin(t * 1.6) * 0.4;
      pj.position.y = -1.35 + Math.abs(Math.sin(t * 3.2)) * 0.04;
    },
  };
}
