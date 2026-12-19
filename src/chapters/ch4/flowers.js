// ~200 flowers in 3 InstancedMeshes (stems, petals, centers). They start as closed grey buds
// and pop open with a springy overshoot when a Glow Seed wakes them up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, toon } from '../../engine/fx.js';
import { R, frameQuat, tangentOf, angDist } from './sphere.js';

const COLORS = [PALETTE.pink, PALETTE.star, PALETTE.planetViolet, PALETTE.planetTeal, PALETTE.planetOrange, 0xfff6c8, 0xff6fa8];
const BUD = new THREE.Color(0x6a6f8e);
const STEM_H = 0.42;

/** Toon material whose instance color also glows a little (flowers light up at night). */
function glowyToon(glow) {
  const m = toon(0xffffff, {});
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance += vColor.rgb * ${glow.toFixed(2)};\n#endif`);
  };
  m.customProgramCacheKey = () => `ch4glowy${glow}`;
  return m;
}

export class Flowers {
  constructor(scene, dirs) {
    this.n = dirs.length;
    const petal = new THREE.SphereGeometry(0.11, 7, 5);
    petal.scale(1, 0.32, 0.6);
    const petals = [];
    for (let i = 0; i < 5; i++) {
      const g = petal.clone();
      g.rotateX(-0.45);           // tilt up
      g.translate(0, 0, 0.12);
      g.rotateY((i / 5) * Math.PI * 2);
      petals.push(g);
    }
    const headGeo = mergeGeometries(petals);
    petals.forEach((g) => g.dispose());
    petal.dispose();
    const stemGeo = new THREE.CylinderGeometry(0.018, 0.026, STEM_H, 4);
    stemGeo.translate(0, STEM_H / 2, 0);
    const centerGeo = new THREE.SphereGeometry(0.065, 8, 6);

    this.stems = new THREE.InstancedMesh(stemGeo, toon(0x3f9a5a), this.n);
    this.heads = new THREE.InstancedMesh(headGeo, glowyToon(0.35), this.n);
    this.centers = new THREE.InstancedMesh(centerGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe066).multiplyScalar(1.6), toneMapped: false }), this.n);
    for (const m of [this.stems, this.heads, this.centers]) { m.frustumCulled = false; scene.add(m); }

    this.items = dirs.map((d) => {
      const fwd = tangentOf(d, new THREE.Vector3()).applyAxisAngle(d, Math.random() * Math.PI * 2);
      const q = frameQuat(d, fwd, new THREE.Quaternion());
      return {
        dir: d.clone(), q, side: new THREE.Vector3().crossVectors(d, fwd).normalize(),
        size: 0.8 + Math.random() * 0.55, color: new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]),
        b: 0, v: 0, target: 0, delay: 0, phase: Math.random() * 10,
      };
    });
    this._m = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._qs = new THREE.Quaternion();
    this._c = new THREE.Color();
    this.t = 0;
    this.update(0);
  }

  /** Open every flower within `meters` (surface distance) of dir, rippling outward. */
  bloomAround(dir, meters = 10, stagger = 0.07) {
    let n = 0;
    for (const it of this.items) {
      if (it.target === 1) continue;
      const d = angDist(dir, it.dir) * R;
      if (d <= meters) { it.target = 1; it.delay = d * stagger; n++; }
    }
    return n;
  }

  bloomAll(fromDir, stagger = 0.03) {
    for (const it of this.items) {
      if (it.target === 1) continue;
      it.target = 1;
      it.delay = angDist(fromDir, it.dir) * R * stagger;
    }
  }

  get openCount() { return this.items.filter((i) => i.target === 1).length; }

  update(dt) {
    this.t += dt;
    const { _m, _p, _s, _q, _qs, _c } = this;
    for (let i = 0; i < this.n; i++) {
      const it = this.items[i];
      if (it.delay > 0) it.delay -= dt;
      else {
        // springy pop open
        it.v += ((it.target - it.b) * 140 - it.v * 11) * dt;
        it.b += it.v * dt;
      }
      const b = Math.max(0, it.b);
      const sway = Math.sin(this.t * 1.7 + it.phase) * (0.05 + b * 0.05);
      _qs.setFromAxisAngle(it.side, sway);
      _q.copy(_qs).multiply(it.q);
      // stem
      _p.copy(it.dir).multiplyScalar(R - 0.02);
      _s.set(it.size, it.size * (0.75 + Math.min(1.2, b) * 0.25), it.size);
      _m.compose(_p, _q, _s);
      this.stems.setMatrixAt(i, _m);
      // head sits on top of the stem (follow the sway)
      const stemTop = STEM_H * _s.y;
      _p.set(0, stemTop, 0).applyQuaternion(_q).addScaledVector(it.dir, R - 0.02);
      const open = Math.min(1.25, b);
      const sx = it.size * (0.32 + 0.68 * open), sy = it.size * (1.9 - 0.9 * Math.min(1, b));
      _s.set(sx, sy, sx);
      _m.compose(_p, _q, _s);
      this.heads.setMatrixAt(i, _m);
      _c.copy(BUD).lerp(it.color, Math.min(1, b));
      this.heads.setColorAt(i, _c);
      _s.setScalar(it.size * Math.max(0.001, Math.min(1.2, b)));
      _p.addScaledVector(it.dir, 0.02 * it.size);
      _m.compose(_p, _q, _s);
      this.centers.setMatrixAt(i, _m);
    }
    this.stems.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    this.heads.instanceColor.needsUpdate = true;
    this.centers.instanceMatrix.needsUpdate = true;
  }
}
