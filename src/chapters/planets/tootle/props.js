// Jingle Rock props: the curved round stage, the 4 color pads, the chiming crystal pillars
// (one InstancedMesh) and the floating music notes (one InstancedMesh).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { part } from '../../shared/sphere/index.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();

export const STAGE_TOP = 0.3;
export const PAD_TOP = 0.36;

/**
 * The stage as parts in the PLANET frame (local +Y = the stage's center dir, origin = planet center).
 * Bake it with planet.bake(g, dir, 0, -R). It's a cap of the sphere, so it hugs the curve.
 */
export function stageParts(R, rad, { top = 0xeadfb2, side = 0xc9b47a, trim = 0xffd23f, inlay = 0xb79cff } = {}) {
  const g = new THREE.Group();
  const th = rad / R, Rt = R + STAGE_TOP, Rb = R - 0.4;
  g.add(part(new THREE.SphereGeometry(Rt, 56, 8, 0, Math.PI * 2, 0, th), top));
  const rT = Rt * Math.sin(th), yT = Rt * Math.cos(th), rB = Rb * Math.sin(th), yB = Rb * Math.cos(th);
  g.add(part(new THREE.CylinderGeometry(rT, rB, yT - yB, 56, 1, true), side, { pos: [0, (yT + yB) / 2, 0] }));
  g.add(part(new THREE.TorusGeometry(rT, 0.08, 6, 72), trim, { pos: [0, yT, 0], rot: [Math.PI / 2, 0, 0] }));
  // two thin inlay rings on the floor (a record / music-box look)
  for (const [d, c, w] of [[rad - 0.55, inlay, 0.05], [1.55, trim, 0.045]]) {
    const a = d / R, rr = (Rt + 0.005) * Math.sin(a), yy = (Rt + 0.005) * Math.cos(a);
    g.add(part(new THREE.TorusGeometry(rr, w, 4, 64), c, { glow: c === trim ? 0.9 : 0, pos: [0, yy, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.3] }));
  }
  return g;
}

/** Tootle's little drum podium (local frame on the stage center). */
export function podiumParts(top, { rad = 0.65 } = {}) {
  const g = new THREE.Group();
  const h = top - STAGE_TOP + 0.1;
  g.add(part(new THREE.CylinderGeometry(rad, rad, h, 20), 0xff5a5f, { pos: [0, STAGE_TOP - 0.1 + h / 2, 0] }));
  g.add(part(new THREE.CylinderGeometry(rad * 0.96, rad * 0.96, 0.04, 20), 0xfff8e6, { pos: [0, top, 0] }));
  for (const y of [STAGE_TOP + 0.04, top - 0.02]) g.add(part(new THREE.TorusGeometry(rad, 0.045, 5, 24), 0xffd23f, { glow: 1.1, pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }));
  // zig-zag drum strings
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = part(new THREE.BoxGeometry(0.035, h * 0.95, 0.02), 0xfff1dc, { pos: [Math.cos(a) * (rad + 0.005), STAGE_TOP + h / 2 - 0.08, Math.sin(a) * (rad + 0.005)] });
    s.rotation.set(0, -a, 0.55 * (i % 2 ? 1 : -1));
    g.add(s);
  }
  return g;
}

/** Dark rim under a pad (baked). */
export function padRimParts(color, rad = 1) {
  const g = new THREE.Group();
  const c = new THREE.Color(color).multiplyScalar(0.45);
  g.add(part(new THREE.TorusGeometry(rad + 0.04, 0.09, 5, 36), c.getHex(), { pos: [0, STAGE_TOP + 0.03, 0], rot: [Math.PI / 2, 0, 0] }));
  return g;
}

/** A glowing pad disc + its light beam (live, animated by the planet). */
export function makePad(color, rad = 1) {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), toneMapped: false });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.12, 36), mat);
  disc.position.y = PAD_TOP - 0.06;
  // a soft star-ish inner ring so it reads as a button, not a plate
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.35, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 0.55, rad * 0.68, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = PAD_TOP + 0.005;
  const H = 6;
  const bgeo = new THREE.CylinderGeometry(rad * 0.9, rad * 1.02, H, 24, 1, true);
  bgeo.translate(0, H / 2 + PAD_TOP, 0);
  const pos = bgeo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) { const f = Math.pow(1 - (pos.getY(i) - PAD_TOP) / H, 2); col[i * 3] = c.r * f; col[i * 3 + 1] = c.g * f; col[i * 3 + 2] = c.b * f; }
  bgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(bgeo, beamMat);
  beam.visible = false;
  root.add(disc, ring, beam);
  return { root, disc, mat, ring, ringMat, beam, beamMat, color: new THREE.Color(color) };
}

// ---------------------------------------------------------------- crystals (instanced, flashable)
/** Unit crystal: hexagonal prism (0..0.78) + pointy tip (..1), with faked facet shading in vertex colors. */
function crystalGeometry() {
  const prism = new THREE.CylinderGeometry(0.2, 0.24, 0.78, 6);
  prism.translate(0, 0.39, 0);
  const tip = new THREE.ConeGeometry(0.2, 0.22, 6);
  tip.translate(0, 0.89, 0);
  const parts = [prism, tip].map((g) => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); g.dispose(); return n; });
  const geo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  geo.computeVertexNormals();
  const L = new THREE.Vector3(0.5, 0.7, 0.5).normalize();
  const n = geo.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const k = 0.62 + 0.5 * Math.max(0, n.getX(i) * L.x + n.getY(i) * L.y + n.getZ(i) * L.z);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * All crystal pillars in one InstancedMesh. pillars: [{ dir, color, shards: [{ h, w, tilt, yaw, off }] }]
 * placeOn(obj, dir) is world.placeOn. Returns { mesh, flash(i), update(dt) }.
 */
export function makeCrystalPillars(pillars, placeOn) {
  const count = pillars.reduce((n, p) => n + p.shards.length, 0);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mesh = new THREE.InstancedMesh(crystalGeometry(), mat, count);
  mesh.frustumCulled = false;
  const holder = new THREE.Object3D(), shard = new THREE.Object3D();
  holder.add(shard);
  const ranges = [];
  let i = 0;
  for (const p of pillars) {
    placeOn(holder, p.dir, p.yaw ?? 0, -0.05);
    const start = i;
    for (const s of p.shards) {
      shard.position.set(s.off?.[0] ?? 0, 0, s.off?.[1] ?? 0);
      shard.rotation.set(0, s.yaw ?? 0, 0);
      shard.rotateZ(s.tilt ?? 0);
      shard.scale.set(s.w ?? 1, s.h, s.w ?? 1);
      holder.updateMatrixWorld(true);
      mesh.setMatrixAt(i, shard.matrixWorld);
      i++;
    }
    ranges.push({ start, end: i, color: new THREE.Color(p.color), k: 0 });
  }
  const tmp = new THREE.Color();
  const paint = () => {
    for (const r of ranges) {
      tmp.copy(r.color).multiplyScalar(0.78 + r.k * 1.9);
      for (let j = r.start; j < r.end; j++) mesh.setColorAt(j, tmp);
    }
    mesh.instanceColor.needsUpdate = true;
  };
  paint();
  return {
    mesh,
    flash(idx, k = 1) { ranges[idx].k = Math.max(ranges[idx].k, k); },
    update(dt) {
      let any = false;
      for (const r of ranges) if (r.k > 0) { r.k = Math.max(0, r.k - dt * 1.6); any = true; }
      if (any) paint();
    },
  };
}

// ---------------------------------------------------------------- floating music notes (instanced)
function noteGeometry() {
  const head = new THREE.SphereGeometry(0.17, 12, 8);
  head.scale(1.3, 0.95, 0.55);
  head.rotateZ(0.4);
  const stem = new THREE.BoxGeometry(0.055, 0.64, 0.06);
  stem.translate(0.19, 0.32, 0);
  const flag = new THREE.BoxGeometry(0.07, 0.32, 0.06);
  flag.rotateZ(0.7);
  flag.translate(0.29, 0.5, 0);
  const parts = [head, stem, flag].map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); if (n !== g) g.dispose(); return n; });
  const geo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  geo.translate(-0.12, -0.24, 0);
  return geo;
}

/** notes: [{ dir, lift, color, phase, size }]. update(dt, t, camera) bobs them and turns them to the camera. */
export function makeFloatingNotes(notes, R) {
  const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const mesh = new THREE.InstancedMesh(noteGeometry(), mat, notes.length);
  mesh.frustumCulled = false;
  const c = new THREE.Color();
  notes.forEach((n, i) => mesh.setColorAt(i, c.set(n.color).multiplyScalar(1.5)));
  return {
    mesh,
    update(t, camera) {
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        _y.copy(n.dir);
        _p.copy(n.dir).multiplyScalar(R + n.lift + Math.sin(t * 1.3 + n.phase) * 0.3);
        _z.copy(camera.position).sub(_p);
        _z.addScaledVector(_y, -_z.dot(_y)).normalize();
        _x.crossVectors(_y, _z).normalize();
        _m.makeBasis(_x, _y, _z);
        _q.setFromRotationMatrix(_m);
        _m.makeRotationZ(Math.sin(t * 2 + n.phase) * 0.25);
        _q.multiply(_q2.setFromRotationMatrix(_m));
        _s.setScalar(n.size ?? 1);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
