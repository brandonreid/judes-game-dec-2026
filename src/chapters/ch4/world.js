// Builds Pip's tiny planet: ground, props, collision "solids", seeds, secrets.
// Static props are baked into two meshes (see bake.js); animated bits stay live.
//
// A solid is a vertical cylinder standing on the planet (in the local frame of `dir`):
//   { dir, rad (m), bottom, top (m above the surface), dome?: H (rounded top: top - H at the rim),
//     bounce?: launch speed, hill?: true (smooth walkable bump, top = H at center) }
import * as THREE from 'three';
import { PALETTE, toon, glowMat, makeGlow } from '../../engine/fx.js';
import { makeUFO } from '../shared/Zib.js';
import { R, dirLL, along, placeOn, angDist, walk, towards, tangentOf, frameQuat, slerpDir } from './sphere.js';
import { Baker, part, colored, bakeGroup } from './bake.js';

export const LAYOUT = {
  house: dirLL(30, 0),
  ufo: dirLL(22, 36),
  swing: dirLL(50, 48),
  pond: dirLL(-4, -36), pondRad: 4.6,
  arch: dirLL(16, -94),
  hill: dirLL(-40, -64), hillRad: 7.5, hillH: 2.4,
  wish: dirLL(-20, 122),
  tall: dirLL(6, 152),
  trees: [dirLL(8, -14), dirLL(54, -34), dirLL(-18, 22), dirLL(-58, 20), dirLL(62, 118), dirLL(-48, 178), dirLL(32, -150), dirLL(-12, -128)],
};

// ---------------------------------------------------------------- ground
function hillTop(d, s) { return d >= s.rad ? 0 : s.H * (Math.cos((d / s.rad) * Math.PI) + 1) / 2; }

/** Height of a solid's top surface at surface-distance d from its center. */
export function topAt(s, d) {
  if (s.hill) return hillTop(d, s);
  if (!s.dome) return s.top;
  const k = Math.min(1, d / s.rad);
  return s.top - s.dome + s.dome * Math.sqrt(Math.max(0, 1 - k * k));
}

function noise3(p) {
  return Math.sin(p.x * 0.31 + 1.7) * Math.sin(p.y * 0.27 + 0.3) * Math.sin(p.z * 0.33 + 2.1)
    + 0.5 * Math.sin(p.x * 0.83 + p.z * 0.6) * Math.sin(p.y * 0.71 - 1.2);
}

function planetGeometry(hill, solids, pond) {
  const sphere = new THREE.SphereGeometry(R, 120, 80);
  const g = colored(sphere, 0xffffff);
  sphere.dispose();
  const pos = g.attributes.position, col = g.attributes.color;
  const a = new THREE.Color(0x5fc46a), b = new THREE.Color(0x369a62), c = new THREE.Color(0xa6e08c), tmp = new THREE.Color();
  const p = new THREE.Vector3();
  const fill = (geo) => {
    const ps = geo.attributes.position, cs = geo.attributes.color;
    for (let i = 0; i < ps.count; i++) {
      p.fromBufferAttribute(ps, i);
      const n = noise3(p);
      tmp.copy(a).lerp(b, Math.max(0, Math.min(1, 0.5 + n * 0.6)));
      if (n > 0.75) tmp.lerp(c, Math.min(1, (n - 0.75) * 2));
      cs.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
  };
  fill(g);
  // the hill: a smooth bump built in polar rings around its center
  const rings = 14, segs = 40;
  const hv = [], idx = [];
  const t0 = tangentOf(hill.dir, new THREE.Vector3());
  const t = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const r = (i / rings) * hill.rad;
    for (let j = 0; j < segs; j++) {
      t.copy(t0).applyAxisAngle(hill.dir, (j / segs) * Math.PI * 2);
      walk(hill.dir, t, r, d);
      const h = hillTop(r, hill) - (i === rings ? 0.06 : 0);
      hv.push(d.x * (R + h), d.y * (R + h), d.z * (R + h));
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a0 = i * segs + j, a1 = i * segs + (j + 1) % segs, b0 = a0 + segs, b1 = a1 + segs;
    idx.push(a0, b0, a1, a1, b0, b1);
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hv, 3));
  hg.setIndex(idx);
  hg.computeVertexNormals();
  const hillG = colored(hg, 0xffffff);
  hg.dispose();
  fill(hillG);
  // grass tufts
  const tufts = [];
  const cone = new THREE.ConeGeometry(0.07, 0.38, 4);
  cone.translate(0, 0.17, 0);
  const o = new THREE.Object3D();
  const shades = [0x4fbf5f, 0x3f9f59, 0x77d36a, 0x5cc86e];
  let placed = 0, tries = 0;
  while (placed < 320 && tries < 3000) {
    tries++;
    const dir = new THREE.Vector3().randomDirection();
    if (blocked(dir, solids, 0.3) || angDist(dir, pond.dir) * R < pond.rad + 0.4) continue;
    const h = groundHeight(dir, solids);
    for (let k = 0; k < 3; k++) {
      const dd = along(dir, Math.random() * 360, Math.random() * 0.25);
      placeOn(o, dd, Math.random() * 360, h - 0.03);
      o.rotateX((Math.random() - 0.5) * 0.6);
      o.scale.setScalar(0.7 + Math.random() * 0.7);
      o.updateMatrix();
      tufts.push(colored(cone, shades[(placed + k) % shades.length], o.matrix));
    }
    placed++;
  }
  cone.dispose();
  return [g, hillG, ...tufts];
}

/** Is dir inside any solid's footprint (with margin)? */
export function blocked(dir, solids, margin = 0) {
  for (const s of solids) {
    if (s.hill) continue;
    if (angDist(dir, s.dir) * R < s.rad + margin) return true;
  }
  return false;
}

/** Height of the walkable ground (hill bumps only; ignores props). */
export function groundHeight(dir, solids) {
  let h = 0;
  for (const s of solids) if (s.hill) h = Math.max(h, hillTop(angDist(dir, s.dir) * R, s));
  return h;
}

// ---------------------------------------------------------------- props
function house(B, dir, heading) {
  const g = new THREE.Group();
  const cream = 0xf3ead2, wood = PALETTE.wood, roofStar = PALETTE.star;
  g.add(part(new THREE.SphereGeometry(3.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), cream));
  g.add(part(new THREE.CylinderGeometry(3.35, 3.45, 0.45, 28), 0xb9a3d6, { pos: [0, 0.2, 0] }));
  // stripes on the dome
  g.add(part(new THREE.TorusGeometry(2.62, 0.09, 6, 36), 0xffb0c8, { pos: [0, 1.85, 0], rot: [Math.PI / 2, 0, 0] }));
  // door (arched) on +Z
  g.add(part(new THREE.BoxGeometry(1.25, 1.4, 0.5), wood, { pos: [0, 0.75, 3.0] }));
  g.add(part(new THREE.CylinderGeometry(0.625, 0.625, 0.5, 16), wood, { pos: [0, 1.45, 3.0], rot: [Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.SphereGeometry(0.08, 8, 6), PALETTE.star, { pos: [0.38, 0.95, 3.28], glow: 1.4 }));
  g.add(part(new THREE.BoxGeometry(1.7, 0.06, 1.0), PALETTE.pink, { pos: [0, 0.03, 3.9] }));
  // round glowing windows
  for (const a of [-0.9, 0.9, 2.4]) {
    const w = part(new THREE.SphereGeometry(0.5, 14, 10), PALETTE.lamp, { glow: 1.6, scale: [1, 1, 0.35] });
    const n = new THREE.Vector3(Math.sin(a) * Math.cos(0.5), Math.sin(0.5), Math.cos(a) * Math.cos(0.5));
    w.position.copy(n).multiplyScalar(3.12);
    w.lookAt(n.clone().multiplyScalar(10));
    g.add(w);
    const frame = part(new THREE.TorusGeometry(0.5, 0.07, 6, 18), wood);
    frame.position.copy(n).multiplyScalar(3.2);
    frame.lookAt(n.clone().multiplyScalar(10));
    g.add(frame);
  }
  // chimney + star on top
  // wide enough for Pip to fit inside when blasting off
  g.add(part(new THREE.CylinderGeometry(0.6, 0.66, 1.6, 12), 0xd0607a, { pos: [-1.3, 2.9, -0.9] }));
  g.add(part(new THREE.CylinderGeometry(0.72, 0.72, 0.2, 12), 0x9a3c58, { pos: [-1.3, 3.7, -0.9] }));
  g.add(part(new THREE.OctahedronGeometry(0.45, 0), roofStar, { pos: [0, 3.55, 0], glow: 1.6, scale: [1, 1.3, 0.5] }));
  // little lanterns by the door
  for (const s of [-1, 1]) {
    g.add(part(new THREE.CylinderGeometry(0.06, 0.08, 1.6, 6), 0x3b3f6b, { pos: [s * 1.5, 0.8, 4.1] }));
    g.add(part(new THREE.SphereGeometry(0.22, 10, 8), PALETTE.lamp, { pos: [s * 1.5, 1.7, 4.1], glow: 1.8 }));
  }
  // mailbox
  g.add(part(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), wood, { pos: [2.6, 0.5, 3.4] }));
  g.add(part(new THREE.BoxGeometry(0.45, 0.35, 0.6), 0x4ecdc4, { pos: [2.6, 1.15, 3.4] }));
  g.add(part(new THREE.BoxGeometry(0.05, 0.3, 0.12), PALETTE.coneAlert, { pos: [2.85, 1.35, 3.3] }));
  placeOn(g, dir, heading, -0.05);
  B.addTree(g);
}

function coneTree(B, dir, k = 1) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.22, 0.32, 1.4, 7), PALETTE.wood, { pos: [0, 0.7, 0] }));
  const greens = [0x2f8f6a, 0x37a374, 0x45b87d];
  [[1.7, 2.3, 1.9], [1.3, 1.9, 3.1], [0.85, 1.5, 4.1]].forEach(([r, h, y], i) => {
    g.add(part(new THREE.ConeGeometry(r, h, 8), greens[i], { pos: [0, y, 0], rot: [0, i * 0.4, 0] }));
  });
  g.add(part(new THREE.OctahedronGeometry(0.22, 0), PALETTE.star, { pos: [0, 5.0, 0], glow: 1.5 }));
  // glowing berries
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, y = 1.6 + (i % 3) * 1.1, r = 1.45 - (i % 3) * 0.38;
    g.add(part(new THREE.SphereGeometry(0.1, 6, 5), i % 2 ? PALETTE.pink : PALETTE.stardust, { pos: [Math.cos(a) * r, y - 0.6, Math.sin(a) * r], glow: 1.6 }));
  }
  g.scale.setScalar(k);
  placeOn(g, dir, Math.random() * 360, -0.05);
  B.addTree(g);
}

function wishTree(B, dir) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.6, 1.0, 5.6, 10), 0x7a4e36, { pos: [0, 2.8, 0] }));
  g.add(part(new THREE.CylinderGeometry(1.1, 1.5, 0.6, 10), 0x7a4e36, { pos: [0, 0.2, 0] }));
  for (const a of [0.3, 2.4, 4.4]) {
    const br = part(new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6), 0x7a4e36, { pos: [Math.cos(a) * 0.9, 4.6, Math.sin(a) * 0.9] });
    br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
    g.add(br);
  }
  // canopy: flattened top you can stand on (top = 8.2) + puffs around it
  g.add(part(new THREE.SphereGeometry(3.6, 24, 14), 0xc58cff, { pos: [0, 6.4, 0], scale: [1, 0.5, 1] }));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(part(new THREE.SphereGeometry(1.25, 14, 10), i % 2 ? 0xff9fd0 : 0xb07cf0, { pos: [Math.cos(a) * 3.2, 5.5 + (i % 2) * 0.3, Math.sin(a) * 3.2] }));
  }
  // hanging wish lanterns
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2, r = 2.2 + (i % 3) * 0.6;
    g.add(part(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 3), 0xffffff, { pos: [Math.cos(a) * r, 4.55, Math.sin(a) * r] }));
    g.add(part(new THREE.SphereGeometry(0.17, 8, 6), [PALETTE.star, PALETTE.stardust, PALETTE.pink][i % 3], { pos: [Math.cos(a) * r, 4.15, Math.sin(a) * r], glow: 1.8 }));
  }
  placeOn(g, dir, 0, -0.05);
  B.addTree(g);
}

function mushroomParts(capR, capH, stemH, stemR, capColor, dotColor, dotGlow = 0) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(stemR * 0.85, stemR, stemH, 12), 0xfff1dc, { pos: [0, stemH / 2, 0] }));
  const cap = new THREE.Group();
  cap.position.y = stemH;
  cap.add(part(new THREE.SphereGeometry(capR, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), capColor, { scale: [1, capH / capR, 1] }));
  cap.add(part(new THREE.CylinderGeometry(capR * 0.98, capR * 0.75, 0.15, 20), 0xfff1dc, { pos: [0, 0.02, 0] }));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996, rr = i === 0 ? 0 : 0.35 + (i % 3) * 0.2;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const n = new THREE.Vector3(x, Math.sqrt(Math.max(0.05, 1 - rr * rr)), z);
    const dot = part(new THREE.SphereGeometry(capR * 0.13, 8, 6), dotColor, { glow: dotGlow, scale: [1, 0.35, 1] });
    dot.position.set(n.x * capR, n.y * capH, n.z * capR);
    dot.lookAt(dot.position.clone().multiplyScalar(2));
    dot.rotateX(Math.PI / 2);
    cap.add(dot);
  }
  g.add(cap);
  return { g, cap };
}

function crystalArch(B, dir, heading) {
  const g = new THREE.Group();
  const cyan = PALETTE.stardust, violet = PALETTE.planetViolet;
  const arch = part(new THREE.TorusGeometry(2.9, 0.38, 6, 18, Math.PI), violet, { glow: 1.2, pos: [0, 0.6, 0] });
  g.add(arch);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const h = 1.2 + i * 0.4;
      const c = part(new THREE.ConeGeometry(0.32, h, 5), i % 2 ? cyan : violet, { glow: 1.3, pos: [s * 2.9 + (i - 1.5) * 0.28 * s, h / 2, (i % 2 ? 0.3 : -0.3)] });
      c.rotation.set((i % 2 ? 0.25 : -0.25), 0, s * (0.15 - i * 0.08));
      g.add(c);
    }
    g.add(part(new THREE.DodecahedronGeometry(0.7, 0), 0x6c6a9a, { pos: [s * 2.9, 0.2, 0], scale: [1.3, 0.6, 1.1] }));
  }
  // crystal studs along the arch
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    g.add(part(new THREE.OctahedronGeometry(0.28, 0), i % 2 ? cyan : 0xffffff, { glow: 1.7, pos: [Math.cos(a) * 2.9, 0.6 + Math.sin(a) * 2.9, 0], scale: [1, 1.5, 1] }));
  }
  placeOn(g, dir, heading, -0.05);
  B.addTree(g);
  return g;
}

function telescope(B, dir, lift, heading) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = part(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 5), PALETTE.wood, { pos: [Math.cos(a) * 0.38, 0.68, Math.sin(a) * 0.38] });
    leg.rotation.set(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32);
    g.add(leg);
  }
  const tube = new THREE.Group();
  tube.position.y = 1.45;
  tube.rotation.x = -0.75;
  tube.add(part(new THREE.CylinderGeometry(0.2, 0.26, 1.9, 14), PALETTE.planetViolet, { rot: [Math.PI / 2, 0, 0] }));
  tube.add(part(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 14), 0xffc43d, { pos: [0, 0, 0.95], rot: [Math.PI / 2, 0, 0] }));
  tube.add(part(new THREE.CircleGeometry(0.22, 14), PALETTE.stardust, { glow: 1.5, pos: [0, 0, 1.07] }));
  tube.add(part(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 14), 0xffc43d, { pos: [0, 0, -0.2], rot: [Math.PI / 2, 0, 0] }));
  tube.add(part(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 8), 0x3b3f6b, { pos: [0, 0, -1.1], rot: [Math.PI / 2, 0, 0] }));
  g.add(tube);
  placeOn(g, dir, heading, lift - 0.05);
  B.addTree(g);
}

function swingFrame(B, dir, heading) {
  // A-frames at x = ±1.7, bar along X at y = 3.2. The seat swings along Z.
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) {
      // bottom at z = ±0.9, top meets the bar at z = 0 (an A, not a V)
      const leg = part(new THREE.CylinderGeometry(0.1, 0.12, 3.4, 6), 0xff8c42, { pos: [s * 1.7, 1.6, z * 0.45] });
      leg.rotation.x = -z * 0.27;
      g.add(leg);
    }
    g.add(part(new THREE.SphereGeometry(0.16, 8, 6), PALETTE.star, { pos: [s * 1.7, 3.25, 0], glow: 1.5 }));
  }
  g.add(part(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 8), 0xffd23f, { pos: [0, 3.2, 0], rot: [0, 0, Math.PI / 2] }));
  placeOn(g, dir, heading, -0.05);
  B.addTree(g);
}

function lantern(B, dir) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.06, 0.09, 1.4, 6), 0x3b3f6b, { pos: [0, 0.7, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 8), 0x3b3f6b, { pos: [0, 1.62, 0] }));
  g.add(part(new THREE.SphereGeometry(0.2, 10, 8), PALETTE.lamp, { pos: [0, 1.45, 0], glow: 1.8 }));
  placeOn(g, dir, 0, -0.05);
  B.addTree(g);
}

function rock(B, dir, s) {
  const g = new THREE.Group();
  g.add(part(new THREE.DodecahedronGeometry(s, 0), [0x6c6a9a, 0x8582b8, 0x5b5a86][Math.floor(Math.random() * 3)], { scale: [1.2, 0.7, 1], rot: [Math.random(), Math.random() * 3, 0] }));
  placeOn(g, dir, Math.random() * 360, -s * 0.2);
  B.addTree(g);
}

function lilyPads(B, pondDir, rad) {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1, r = rad * (0.45 + (i % 3) * 0.15);
    const d = along(pondDir, a * 57.3, r);
    const pad = new THREE.Group();
    pad.add(part(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12, 1, false, 0.4, Math.PI * 1.8), 0x3fae6a));
    if (i % 2 === 0) pad.add(part(new THREE.SphereGeometry(0.12, 8, 6), PALETTE.pink, { pos: [0.1, 0.08, 0.05], glow: 1.3 }));
    placeOn(pad, d, i * 50, 0.06);
    g.add(pad);
  }
  for (let i = 0; i < 16; i++) {
    const d = along(pondDir, (i / 16) * 360, rad + 0.2);
    rock(B, d, 0.28 + (i % 3) * 0.1);
  }
  B.addTree(g);
}

function signpost(dir, facing) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const draw = (pop) => {
    const x = c.getContext('2d');
    x.fillStyle = '#8b5a3c'; x.fillRect(0, 0, 512, 256);
    x.fillStyle = '#a8714c'; x.fillRect(12, 12, 488, 232);
    x.textAlign = 'center';
    x.fillStyle = '#fff6c8';
    x.font = 'bold 66px system-ui, sans-serif';
    x.fillText("PIP'S PLANET", 256, 112);
    x.font = 'bold 40px system-ui, sans-serif';
    x.fillStyle = pop > 1 ? '#ffd23f' : '#ffe9d0';
    x.fillText(`Population: ${pop}${pop > 1 ? ' ♥' : ''}`, 256, 186);
    tex.needsUpdate = true;
  };
  draw(1);
  const g = new THREE.Group();
  const wood = toon(PALETTE.wood);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 6), wood);
    post.position.set(s * 1.0, 1.1, -0.05);
    g.add(post);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.1), [wood, wood, wood, wood, new THREE.MeshBasicMaterial({ map: tex, color: 0xb8b8b8 }), wood]);
  board.position.y = 1.6;
  g.add(board);
  g.position.copy(dir).multiplyScalar(R - 0.05);
  frameQuat(dir, facing, g.quaternion);
  return { group: g, board, setPopulation: draw, tex, dir: dir.clone(), facing: facing.clone() };
}

// ---------------------------------------------------------------- the whole world
export function buildWorld(ch) {
  const scene = ch.scene;
  const L = LAYOUT;
  const B = new Baker();
  const solids = [];
  const addSolid = (s) => { solids.push(s); return s; };

  // --- landmarks
  const houseHeading = 200;
  house(B, L.house, houseHeading);
  addSolid({ name: 'house', dir: L.house, rad: 3.4, bottom: -1, top: 99 });
  const houseFwd = new THREE.Vector3();
  const hq = new THREE.Object3D();
  placeOn(hq, L.house, houseHeading);
  houseFwd.set(0, 0, 1).applyQuaternion(hq.quaternion);
  // the house's own frame (same transform as the baked house): door on local +Z, chimney at (-1.3, 3.8, -0.9)
  const houseFrame = new THREE.Object3D();
  placeOn(houseFrame, L.house, houseHeading, -0.05);
  houseFrame.updateMatrixWorld(true);
  const doorDir = walk(L.house, houseFwd, 5.2);
  const spawnDir = walk(L.house, houseFwd, 7.0);
  const behindHouse = walk(L.house, houseFwd, -5.6);

  // the UFO, parked on little legs
  const ufo = makeUFO({ withZib: false });
  placeOn(ufo.group, L.ufo, 30, 1.55);
  scene.add(ufo.group);
  {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const leg = part(new THREE.CylinderGeometry(0.08, 0.1, 1.5, 6), 0x8892a6, { pos: [Math.cos(a) * 1.7, 0.6, Math.sin(a) * 1.7] });
      leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      g.add(leg);
      g.add(part(new THREE.CylinderGeometry(0.3, 0.35, 0.1, 10), 0x8892a6, { pos: [Math.cos(a) * 1.95, 0.05, Math.sin(a) * 1.95] }));
    }
    placeOn(g, L.ufo, 30, -0.02);
    B.addTree(g);
  }
  addSolid({ name: 'ufo', dir: L.ufo, rad: 3.0, bottom: -1, top: 99 });

  // pond
  const pond = { dir: L.pond, rad: L.pondRad };
  {
    const geo = new THREE.SphereGeometry(R + 0.05, 48, 3, 0, Math.PI * 2, 0, pond.rad / R);
    const water = new THREE.Mesh(geo, toon(0x3d7bff, { emissive: 0x1b3a8a, emissiveIntensity: 0.6 }));
    water.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pond.dir);
    scene.add(water);
    pond.water = water;
    lilyPads(B, pond.dir, pond.rad);
  }

  // telescope hill (smooth walkable bump)
  const hill = addSolid({ name: 'hill', dir: L.hill, rad: L.hillRad, H: L.hillH, hill: true });
  const teleDir = L.hill;
  telescope(B, teleDir, L.hillH, 40);
  addSolid({ name: 'telescope', dir: teleDir, rad: 0.55, bottom: -1, top: 99 });

  // crystal arch: pillars are solid, walk under the middle
  const archHeading = 70;
  const archG = crystalArch(B, L.arch, archHeading);
  const archX = new THREE.Vector3(1, 0, 0).applyQuaternion(archG.quaternion);
  for (const s of [-1, 1]) addSolid({ name: 'pillar', dir: walk(L.arch, archX, s * 2.9), rad: 0.75, bottom: -1, top: 99 });

  // swing
  const swingHeading = 160;
  swingFrame(B, L.swing, swingHeading);
  const swingObj = new THREE.Object3D();
  placeOn(swingObj, L.swing, swingHeading);
  const swingX = new THREE.Vector3(1, 0, 0).applyQuaternion(swingObj.quaternion);
  for (const s of [-1, 1]) addSolid({ name: 'swingPost', dir: walk(L.swing, swingX, s * 1.7), rad: 0.45, bottom: -1, top: 99 });
  // live seat: pivot at the bar, ropes + seat hang below
  const swingPivot = new THREE.Group();
  swingPivot.position.set(0, 3.2, 0);
  {
    const sg = new THREE.Group();
    for (const s of [-1, 1]) sg.add(part(new THREE.CylinderGeometry(0.03, 0.03, 2.65, 4), 0xfff1dc, { pos: [s * 0.55, -1.32, 0] }));
    sg.add(part(new THREE.BoxGeometry(1.3, 0.12, 0.55), PALETTE.pink, { pos: [0, -2.68, 0] }));
    const seat = bakeGroup(sg, ch.mats.lit);
    swingPivot.add(seat);
  }
  swingObj.add(swingPivot);
  placeOn(swingObj, L.swing, swingHeading, -0.05);
  scene.add(swingObj);

  // wish tree + crown above it
  wishTree(B, L.wish);
  addSolid({ name: 'wishTrunk', dir: L.wish, rad: 1.0, bottom: -1, top: 8.2, dome: 1.8 });
  addSolid({ name: 'wishCanopy', dir: L.wish, rad: 3.7, bottom: 4.6, top: 8.2, dome: 1.8 });

  // mushroom grove
  const toTall = towards(L.wish, L.tall);
  const bouncers = [];
  const mkBouncer = (dir) => {
    const { g, cap } = mushroomParts(1.35, 0.6, 0.6, 0.4, PALETTE.bounce, 0xffffff);
    const capLive = bakeGroup(cap, ch.mats.lit);
    capLive.position.copy(cap.position);
    g.remove(cap);
    placeOn(g, dir, Math.random() * 360, -0.05);
    B.addTree(g);
    g.clear();
    g.add(capLive);
    scene.add(g);
    const s = addSolid({ name: 'bouncer', dir, rad: 1.35, bottom: -1, top: 1.2, dome: 0.6, bounce: 18 });
    const b = { dir, solid: s, cap: capLive, sq: 0, sqv: 0 };
    s.bouncer = b;
    bouncers.push(b);
    return b;
  };
  mkBouncer(walk(L.wish, toTall, 5.6));
  mkBouncer(walk(L.wish, toTall, 9.8));
  const awayDir = towards(L.tall, L.wish).negate();
  mkBouncer(walk(L.tall, awayDir, 5.4));
  {
    const { g } = mushroomParts(2.4, 1.4, 4.0, 0.7, PALETTE.planetTeal, PALETTE.stardust, 1.5);
    placeOn(g, L.tall, 0, -0.05);
    B.addTree(g);
    addSolid({ name: 'tallStem', dir: L.tall, rad: 0.8, bottom: -1, top: 5.4, dome: 1.4 });
    addSolid({ name: 'tallCap', dir: L.tall, rad: 2.4, bottom: 3.7, top: 5.4, dome: 1.4 });
    // tiny decorative mushrooms
    for (let i = 0; i < 6; i++) {
      const d = along(L.tall, i * 60 + 20, 3.2 + (i % 2) * 1.5);
      const m = mushroomParts(0.35, 0.25, 0.35, 0.1, [PALETTE.pink, PALETTE.planetViolet, PALETTE.planetOrange][i % 3], 0xffffff, 0);
      placeOn(m.g, d, i * 40, -0.03);
      B.addTree(m.g);
    }
  }

  // trees
  L.trees.forEach((d, i) => {
    coneTree(B, d, 0.85 + (i % 3) * 0.15);
    addSolid({ name: 'tree', dir: d, rad: 1.0 * (0.85 + (i % 3) * 0.15), bottom: -1, top: 99 });
  });

  // lanterns along the walks
  const lanternDirs = [
    slerpDir(spawnDir, L.pond, 0.35), slerpDir(spawnDir, L.pond, 0.7), slerpDir(spawnDir, L.ufo, 0.55),
    slerpDir(L.pond, L.arch, 0.5), slerpDir(L.pond, L.hill, 0.5), slerpDir(L.wish, L.ufo, 0.4),
    slerpDir(L.arch, L.hill, 0.5), slerpDir(L.tall, L.hill, 0.55), dirLL(80, 30), dirLL(-80, 60),
  ];
  for (const d of lanternDirs) {
    const side = along(d, 90, 1.7);
    const dd = blocked(side, solids, 0.5) ? along(d, 270, 1.7) : side;
    lantern(B, dd);
    addSolid({ name: 'lantern', dir: dd, rad: 0.25, bottom: -1, top: 99 });
  }

  // rocks
  for (let i = 0; i < 26; i++) {
    const d = new THREE.Vector3().randomDirection();
    if (blocked(d, solids, 1) || angDist(d, pond.dir) * R < pond.rad + 1) continue;
    rock(B, d, 0.25 + Math.random() * 0.35);
  }

  // signpost by the spawn, facing Pip's start
  const spawnFwd = towards(spawnDir, L.pond);
  const signDir = walk(walk(spawnDir, spawnFwd, 5.5), new THREE.Vector3().crossVectors(spawnDir, spawnFwd).normalize(), -2.6);
  const sign = signpost(signDir, towards(signDir, spawnDir));
  scene.add(sign.group);
  addSolid({ name: 'sign', dir: signDir, rad: 0.5, bottom: -1, top: 99 });

  // --- seeds (5) + the crown secret
  const seeds = [
    { name: 'pond', dir: pond.dir.clone(), lift: 0.95, hint: 'I saw something shiny by the pond!' },
    { name: 'house', dir: behindHouse, lift: 0.95, hint: 'Psst! Something glows behind your house!' },
    { name: 'arch', dir: L.arch.clone(), lift: 1.15, hint: 'The crystal arch is sparkly! Look under it!' },
    { name: 'mushroom', dir: L.tall.clone(), lift: 6.25, hint: 'Something shiny is on the TALL mushroom!' },
    { name: 'hill', dir: walk(L.hill, towards(L.hill, L.pond), 2.4), lift: 0, hint: 'Up the hill, by the telescope!' },
  ];
  seeds[4].lift = groundHeight(seeds[4].dir, solids) + 0.95;
  const crown = { dir: L.wish.clone(), lift: 10.1 };

  // --- planet ground (sphere + hill + grass tufts), tinted by ch.mats.ground
  const groundParts = planetGeometry(hill, solids, pond);
  const groundGeo = Baker.merge(groundParts);
  const planet = new THREE.Mesh(groundGeo, ch.mats.ground);
  scene.add(planet);

  // --- bake everything static
  const staticMesh = new THREE.Mesh(Baker.merge(B.solid), ch.mats.lit);
  const glowMesh = new THREE.Mesh(Baker.merge(B.glow), ch.mats.glow);
  staticMesh.frustumCulled = glowMesh.frustumCulled = false;
  scene.add(staticMesh, glowMesh);
  B.disposeSources();

  // flower spots: clusters around each seed + scattered
  const flowerDirs = [];
  const okFlower = (d) => !blocked(d, solids, 0.4) && angDist(d, pond.dir) * R > pond.rad + 0.3 && groundHeight(d, solids) < 0.05;
  let guard = 0;
  for (const s of seeds) {
    let n = 0;
    while (n < 24 && guard++ < 5000) {
      const d = along(s.dir, Math.random() * 360, 1.5 + Math.random() * 8.5);
      if (okFlower(d)) { flowerDirs.push(d); n++; }
    }
  }
  while (flowerDirs.length < 210 && guard++ < 10000) {
    const d = new THREE.Vector3().randomDirection();
    if (okFlower(d)) flowerDirs.push(d);
  }

  return {
    solids, seeds, crown, pond, bouncers, flowerDirs, sign, ufo, planet, staticMesh, glowMesh,
    spawnDir, spawnFwd, doorDir, houseDir: L.house, houseFwd, houseFrame,
    archDir: L.arch, archX, archHeading,
    swing: { obj: swingObj, pivot: swingPivot, dir: L.swing, x: swingX },
    tele: { dir: teleDir, lift: L.hillH, lookDir: along(teleDir, 40 + 180, 1) },
    wish: L.wish, tall: L.tall, ufoDir: L.ufo,
  };
}
