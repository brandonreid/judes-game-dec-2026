// The five little map planets, built from a few primitives each (palettes from docs/GALAXY_DESIGN.md §4-7).
// Every planet is two baked parts: `spin` (the ball + its themed props, slowly turning) and `top`
// (things that must keep facing the camera: flag, house, sign). The top of the ball (the pole) stays
// clear for Pip. Anchors are plain Object3Ds the map uses to place Pip / badges / friends.
import * as THREE from 'three';
import { PALETTE } from '../../engine/fx.js';
import { part, rng, dirOf, stand } from './bake.js';

const _a = new THREE.Color(), _b = new THREE.Color();

/** Ball with soft two-tone blotches (vertex tinted, so still one draw call). */
function ball(R, c1, c2, freq = 1.6, seg = 36) {
  const a = new THREE.Color(c1), b = new THREE.Color(c2);
  return part(new THREE.SphereGeometry(R, seg, Math.round(seg * 0.6)), 0xffffff, {
    colorFn: (p, out) => {
      const n = Math.sin(p.x * freq + Math.sin(p.z * freq * 1.3)) * Math.cos(p.y * freq * 1.1 + p.x * 0.7) + Math.sin(p.z * freq * 2.1) * 0.35;
      out.copy(a).lerp(b, THREE.MathUtils.smoothstep(n, -0.15, 0.35));
    },
  });
}

/** n directions spread over a band of the sphere (polar between p0 and p1), golden-angle spaced. */
function band(n, p0, p1, r, az0 = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const polar = Math.acos(THREE.MathUtils.lerp(Math.cos(p0), Math.cos(p1), k)) + (r() - 0.5) * 0.12;
    out.push(dirOf(polar, az0 + i * 2.39996 + (r() - 0.5) * 0.3));
  }
  return out;
}

function onBall(parent, R, dir, build, yaw = 0, sink = 0.05) {
  const g = new THREE.Group();
  build(g);
  stand(g, R, dir, yaw, sink);
  parent.add(g);
  return g;
}

function flag(top, R, color) {
  const dir = dirOf(0.62, -2.35);
  const g = onBall(top, R, dir, (g) => {
    g.add(part(new THREE.CylinderGeometry(0.045, 0.055, 1.5, 6), 0xfff6e0, { pos: [0, 0.75, 0] }));
    g.add(part(new THREE.SphereGeometry(0.09, 8, 6), PALETTE.star, { pos: [0, 1.52, 0], glow: 1.5 }));
    g.add(part(new THREE.BoxGeometry(0.62, 0.42, 0.04), color, { pos: [0.33, 1.22, 0] }));
  }, 0.5);
  const anchor = new THREE.Object3D();
  anchor.position.set(0.33, 1.22, 0.05);
  g.add(anchor);
  return anchor;
}

function anchorsFor(top, R, friendPolar = 0.55, friendAz = 1.05, pipPolar = 0, pipAz = 0) {
  const pip = new THREE.Object3D();
  pip.position.copy(dirOf(pipPolar, pipAz)).multiplyScalar(R - 0.04);
  top.add(pip);
  const friend = new THREE.Object3D();
  stand(friend, R, dirOf(friendPolar, friendAz), -friendAz * 0.85, 0.04);
  top.add(friend);
  return { pip, friend };
}

// ------------------------------------------------------------------ Home (Pip's planet)
function home() {
  const R = 2.4, r = rng(11);
  const spin = new THREE.Group(), top = new THREE.Group();
  spin.add(ball(R, PALETTE.homeGrass, 0x4fbf5f, 1.4));
  // pond, trees, mushrooms, flowers around the sides
  onBall(spin, R, dirOf(1.55, 2.2), (g) => {
    g.add(part(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 20), 0x3d7bff, { glow: 0.9, scale: [1, 1, 0.7] }));
  }, 0, 0.0);
  for (const d of band(7, 0.95, 2.0, r, 0.4)) {
    const k = 0.75 + r() * 0.45;
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.07 * k, 0.1 * k, 0.4 * k, 6), PALETTE.wood, { pos: [0, 0.2 * k, 0] }));
      g.add(part(new THREE.ConeGeometry(0.38 * k, 0.75 * k, 8), [0x2f8f6a, 0x37a374, 0x45b87d][Math.floor(r() * 3)], { pos: [0, 0.68 * k, 0] }));
      g.add(part(new THREE.ConeGeometry(0.28 * k, 0.55 * k, 8), 0x45b87d, { pos: [0, 0.98 * k, 0] }));
    }, r() * 6);
  }
  for (const d of band(4, 1.1, 1.9, r, 2.0)) {
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 6), 0xfff1dc, { pos: [0, 0.15, 0] }));
      g.add(part(new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.pink, { pos: [0, 0.28, 0] }));
    });
  }
  for (const d of band(16, 0.75, 2.2, r, 1.0)) {
    onBall(spin, R, d, (g) => g.add(part(new THREE.SphereGeometry(0.06, 6, 4), [PALETTE.pink, PALETTE.star, 0xffffff, PALETTE.planetViolet][Math.floor(r() * 4)], { glow: 1.25, pos: [0, 0.05, 0] })));
  }

  // the tiny dome house (a mini Chapter 4 house), behind Pip, door facing the camera
  const s = 0.3;
  const chimney = new THREE.Object3D();
  const house = onBall(top, R, dirOf(0.72, Math.PI - 0.45), (g) => {
    const cream = 0xf3ead2, wood = PALETTE.wood;
    g.add(part(new THREE.SphereGeometry(3.2 * s, 22, 11, 0, Math.PI * 2, 0, Math.PI / 2), cream));
    g.add(part(new THREE.CylinderGeometry(3.35 * s, 3.45 * s, 0.45 * s, 24), 0xb9a3d6, { pos: [0, 0.2 * s, 0] }));
    g.add(part(new THREE.TorusGeometry(2.62 * s, 0.1 * s, 6, 30), 0xffb0c8, { pos: [0, 1.85 * s, 0], rot: [Math.PI / 2, 0, 0] }));
    g.add(part(new THREE.BoxGeometry(1.25 * s, 1.4 * s, 0.5 * s), wood, { pos: [0, 0.75 * s, 3.0 * s] }));
    g.add(part(new THREE.CylinderGeometry(0.625 * s, 0.625 * s, 0.5 * s, 14), wood, { pos: [0, 1.45 * s, 3.0 * s], rot: [Math.PI / 2, 0, 0] }));
    for (const a of [-0.9, 0.9]) {
      const w = part(new THREE.SphereGeometry(0.5 * s, 12, 8), PALETTE.lamp, { glow: 1.7, scale: [1, 1, 0.35] });
      const n = new THREE.Vector3(Math.sin(a) * Math.cos(0.5), Math.sin(0.5), Math.cos(a) * Math.cos(0.5));
      w.position.copy(n).multiplyScalar(3.12 * s);
      w.lookAt(n.clone().multiplyScalar(10));
      g.add(w);
    }
    g.add(part(new THREE.CylinderGeometry(0.42 * s, 0.48 * s, 1.9 * s, 10), 0xd0607a, { pos: [-1.3 * s, 2.95 * s, -0.9 * s] }));
    g.add(part(new THREE.CylinderGeometry(0.55 * s, 0.55 * s, 0.25 * s, 10), 0x9a3c58, { pos: [-1.3 * s, 3.9 * s, -0.9 * s] }));
    g.add(part(new THREE.CylinderGeometry(0.34 * s, 0.34 * s, 0.05, 10), 0x1b1740, { pos: [-1.3 * s, 4.03 * s, -0.9 * s] }));
    g.add(part(new THREE.OctahedronGeometry(0.45 * s, 0), PALETTE.star, { pos: [0, 3.55 * s, 0], glow: 1.7, scale: [1, 1.3, 0.5] }));
    for (const x of [-1, 1]) g.add(part(new THREE.SphereGeometry(0.22 * s, 8, 6), PALETTE.lamp, { pos: [x * 1.5 * s, 1.7 * s, 4.1 * s], glow: 1.9 }));
    chimney.position.set(-1.3 * s, 4.05 * s, -0.9 * s);
    g.add(chimney);
  }, 0.55);

  // signpost (posts + board baked; the painted face is a separate textured plane made by the map)
  const signFace = new THREE.Object3D();
  // upright and facing the camera so the population is readable
  const sign = new THREE.Group();
  for (const x of [-1, 1]) sign.add(part(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), PALETTE.wood, { pos: [x * 0.52, 0.3, 0] }));
  sign.add(part(new THREE.BoxGeometry(1.24, 0.66, 0.07), PALETTE.wood, { pos: [0, 0.92, 0] }));
  signFace.position.set(0, 0.92, 0.04);
  sign.add(signFace);
  sign.position.copy(dirOf(0.62, -0.95)).multiplyScalar(R - 0.12);
  sign.rotation.set(-0.25, 0.45, 0);
  top.add(sign);

  return { R, spin, top, atmo: 0x7be07b, anchors: { ...anchorsFor(top, R, 0.55, 1.05, 0.34, 0.3), chimney, signFace, house } };
}

// ------------------------------------------------------------------ Puffball Meadow (Bloop)
function meadow() {
  const R = 2.0, r = rng(21);
  const spin = new THREE.Group(), top = new THREE.Group();
  spin.add(ball(R, 0xb8f2a0, 0x8fdc7c, 1.8));
  const pink = 0xff8fb1, puff = 0xfff4fa, gold = 0xffd23f;
  for (const d of band(5, 0.8, 1.9, r, 0.3)) { // lollipop trees
    const k = 0.8 + r() * 0.4;
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.04, 0.05, 0.8 * k, 6), 0xfff4fa, { pos: [0, 0.4 * k, 0] }));
      g.add(part(new THREE.SphereGeometry(0.3 * k, 12, 8), r() < 0.5 ? pink : 0xffb3d0, { pos: [0, 0.85 * k, 0] }));
      g.add(part(new THREE.TorusGeometry(0.2 * k, 0.05 * k, 5, 14), puff, { pos: [0, 0.85 * k, 0.12 * k] }));
    });
  }
  for (const d of band(6, 0.9, 2.1, r, 1.6)) { // puffpups-ish puffs + bushes
    const bush = r() < 0.5;
    onBall(spin, R, d, (g) => {
      if (bush) {
        g.add(part(new THREE.SphereGeometry(0.28, 10, 8), 0x6fcf5a, { pos: [0, 0.15, 0] }));
        g.add(part(new THREE.SphereGeometry(0.2, 10, 8), 0x86e06e, { pos: [0.2, 0.12, 0.05] }));
      } else {
        g.add(part(new THREE.SphereGeometry(0.17, 10, 8), puff, { pos: [0, 0.17, 0] }));
        for (const x of [-1, 1]) g.add(part(new THREE.SphereGeometry(0.03, 6, 4), 0x1b1740, { pos: [x * 0.06, 0.22, 0.15], glow: 1 }));
      }
    }, r() * 6);
  }
  onBall(spin, R, dirOf(1.3, 3.6), (g) => { // Bloop's nest
    g.add(part(new THREE.TorusGeometry(0.42, 0.13, 6, 16), 0xc98a4b, { pos: [0, 0.1, 0], rot: [Math.PI / 2, 0, 0] }));
    g.add(part(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 14), 0xffe08a, { pos: [0, 0.05, 0] }));
  });
  for (const d of band(18, 0.7, 2.3, r, 0.8)) {
    onBall(spin, R, d, (g) => g.add(part(new THREE.SphereGeometry(0.06, 6, 4), r() < 0.6 ? gold : pink, { glow: 1.3, pos: [0, 0.05, 0] })));
  }
  return { R, spin, top, atmo: 0xff8fb1, anchors: { ...anchorsFor(top, R), flag: flag(top, R, pink) } };
}

// ------------------------------------------------------------------ Peekaboo Grove (Peeka)
function grove() {
  const R = 2.0, r = rng(31);
  const spin = new THREE.Group(), top = new THREE.Group();
  spin.add(ball(R, 0x4a3670, 0x3b2a5c, 2.0));
  const caps = [0x5ce1e6, 0xff4fd8], stem = 0xf4ebc1;
  for (const d of band(7, 0.8, 2.0, r, 0.2)) {
    const k = 0.7 + r() * 0.6, c = caps[Math.floor(r() * 2)];
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.08 * k, 0.11 * k, 0.6 * k, 8), stem, { pos: [0, 0.3 * k, 0] }));
      g.add(part(new THREE.SphereGeometry(0.34 * k, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), c, { pos: [0, 0.55 * k, 0], scale: [1, 0.7, 1], glow: 1.05 }));
      g.add(part(new THREE.SphereGeometry(0.05 * k, 6, 4), 0xffffff, { pos: [0.15 * k, 0.72 * k, 0.12 * k], glow: 1.3 }));
    }, r() * 6);
  }
  for (const d of band(2, 1.3, 1.7, r, 1.4)) { // hollow logs
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 10, 1, true), 0x7a4e36, { pos: [0, 0.14, 0], rot: [0, 0, Math.PI / 2] }));
      g.add(part(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10), 0x2a1b3c, { pos: [0.35, 0.14, 0], rot: [0, 0, Math.PI / 2] }));
    }, r() * 6);
  }
  for (const d of band(16, 0.75, 2.2, r, 2.2)) { // fireflies hovering
    onBall(spin, R, d, (g) => g.add(part(new THREE.SphereGeometry(0.05, 6, 4), 0xfff6c8, { glow: 2.2, pos: [0, 0.35 + r() * 0.5, 0] })));
  }
  return { R, spin, top, atmo: 0x9b5de5, anchors: { ...anchorsFor(top, R), flag: flag(top, R, 0x5ce1e6) } };
}

// ------------------------------------------------------------------ Jingle Rock (Tootle)
function jingle() {
  const R = 1.85, r = rng(41);
  const spin = new THREE.Group(), top = new THREE.Group();
  spin.add(ball(R, 0x3a3d8f, 0x2b2d6b, 2.2));
  // stage with the 4 colored pads
  onBall(spin, R, dirOf(1.25, 0.6), (g) => {
    g.add(part(new THREE.CylinderGeometry(0.62, 0.66, 0.12, 20), 0xf4ebc1, { pos: [0, 0.04, 0] }));
    [0xff5a5f, 0xffd23f, 0x7cfc6b, 0x5ce1e6].forEach((c, i) => {
      const a = i * Math.PI / 2;
      g.add(part(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 12), c, { glow: 1.4, pos: [Math.cos(a) * 0.36, 0.12, Math.sin(a) * 0.36] }));
    });
  });
  const crystal = [0x5ce1e6, 0xff4fd8, 0xffffff, 0xa98bff];
  for (const d of band(8, 0.85, 2.1, r, 2.0)) {
    const k = 0.6 + r() * 0.6;
    onBall(spin, R, d, (g) => {
      const c = crystal[Math.floor(r() * crystal.length)];
      g.add(part(new THREE.OctahedronGeometry(0.2 * k, 0), c, { glow: 1.15, pos: [0, 0.32 * k, 0], scale: [0.8, 2.0, 0.8] }));
      g.add(part(new THREE.OctahedronGeometry(0.12 * k, 0), c, { glow: 1.15, pos: [0.15 * k, 0.18 * k, 0.05], scale: [0.8, 1.8, 0.8], rot: [0, 0, -0.5] }));
    }, r() * 6);
  }
  // a ring of floating music notes
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const g = new THREE.Group();
    g.add(part(new THREE.SphereGeometry(0.1, 8, 6), PALETTE.star, { glow: 1.6, scale: [1.2, 0.85, 0.6] }));
    g.add(part(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 4), PALETTE.star, { glow: 1.6, pos: [0.1, 0.19, 0] }));
    g.add(part(new THREE.BoxGeometry(0.16, 0.05, 0.03), PALETTE.star, { glow: 1.6, pos: [0.17, 0.36, 0], rot: [0, 0, -0.4] }));
    g.position.set(Math.cos(a) * (R + 0.55), -0.4 + Math.sin(a * 2) * 0.3, Math.sin(a) * (R + 0.55));
    g.rotation.y = -a + Math.PI / 2;
    spin.add(g);
  }
  return { R, spin, top, atmo: 0x5c7cff, anchors: { ...anchorsFor(top, R), flag: flag(top, R, 0xffd23f) } };
}

// ------------------------------------------------------------------ Chilly Ball (Flurry)
function chilly() {
  const R = 2.2, r = rng(51);
  const spin = new THREE.Group(), top = new THREE.Group();
  spin.add(ball(R, 0xd8ecff, 0xb2d6f4, 1.6));
  const ice = 0x9fd8ff;
  for (const d of band(7, 0.85, 2.1, r, 0.5)) { // ice spikes
    const k = 0.6 + r() * 0.6;
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.ConeGeometry(0.16 * k, 0.75 * k, 6), ice, { pos: [0, 0.35 * k, 0], glow: 1.05 }));
      g.add(part(new THREE.ConeGeometry(0.1 * k, 0.45 * k, 6), 0xd6f0ff, { pos: [0.14 * k, 0.2 * k, 0.04], rot: [0, 0, -0.35], glow: 1.05 }));
    }, r() * 6);
  }
  for (const d of band(2, 1.1, 1.6, r, 1.2)) { // snowmen
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.SphereGeometry(0.22, 10, 8), 0xffffff, { pos: [0, 0.2, 0] }));
      g.add(part(new THREE.SphereGeometry(0.15, 10, 8), 0xffffff, { pos: [0, 0.5, 0] }));
      g.add(part(new THREE.ConeGeometry(0.035, 0.16, 6), 0xff8c42, { pos: [0, 0.5, 0.18], rot: [Math.PI / 2, 0, 0] }));
    }, r() * 6);
  }
  onBall(spin, R, dirOf(1.35, 3.4), (g) => { // igloo
    g.add(part(new THREE.SphereGeometry(0.45, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff));
    g.add(part(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 10, 1, false, 0, Math.PI), 0x1b3b6f, { pos: [0, 0.08, 0.42], rot: [Math.PI / 2, 0, 0] }));
  });
  for (const d of band(3, 1.0, 1.8, r, 2.6)) { // warm beacons
    onBall(spin, R, d, (g) => {
      g.add(part(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 6), 0x5a6a80, { pos: [0, 0.3, 0] }));
      g.add(part(new THREE.SphereGeometry(0.1, 8, 6), 0xffb347, { glow: 2.0, pos: [0, 0.65, 0] }));
      g.add(part(new THREE.ConeGeometry(0.12, 0.1, 6), 0x5a6a80, { pos: [0, 0.78, 0] }));
    });
  }
  // a frosty ring
  spin.add(part(new THREE.TorusGeometry(R + 0.75, 0.05, 4, 48), 0xbfe6ff, { glow: 1.1, rot: [Math.PI / 2 + 0.25, 0, 0.15], scale: [1, 1, 0.3] }));
  return { R, spin, top, atmo: 0x9fd8ff, anchors: { ...anchorsFor(top, R), flag: flag(top, R, ice) } };
}

const BUILDERS = { home, bloop: meadow, peeka: grove, tootle: jingle, flurry: chilly };

/** Map layout: Home at the bottom (toward the camera), then clockwise in FRIENDS order. */
export const LAYOUT = {
  home: [0, 0, 7.2],
  bloop: [-12.5, 0, 1.2],
  peeka: [-7.2, 0, -8.2],
  tootle: [7.2, 0, -8.2],
  flurry: [12.5, 0, 1.2],
};

export function buildPlanet(id) { return BUILDERS[id](); }
