// StarMapTrail: Chapter 4's Star Map: hold Shift and a stream of sparkles flows from Pip along the
// planet toward a target point (one Points object = one draw call). MiniPlanet drives it from
// `objective()`; you only need this file to use it outside MiniPlanet.
//
//   const trail = new StarMapTrail(scene, world);
//   trail.update(dt, active, player.body, targetWorldPointOrNull)
//   trail.stopShort = 5   // fade out this many meters before the target (hide-and-seek style)
import * as THREE from 'three';
import { glowTexture, damp, lerp } from '../../../engine/fx.js';
import { slerpDir, angDist } from './math.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();

export class StarMapTrail {
  constructor(scene, world, { count = 36, size = 0.75 } = {}) {
    this.world = world;
    this.N = count;
    this.k = 0;
    this.t = 0;
    this.stopShort = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ size, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** Is the trail showing (even fading)? */
  get visible() { return this.points.visible; }

  update(dt, active, body, target) {
    this.t += dt;
    this.k = damp(this.k, active && target ? 1 : 0, active ? 10 : 6, dt);
    if (this.k < 0.02 || !target) { this.points.visible = false; return; }
    const W = this.world, R = W.R;
    _d.copy(target).normalize();
    const tLift = target.length() - R;
    const L = Math.max(0.5, angDist(body.up, _d) * R);
    const span = Math.max(0.01, Math.min(L - this.stopShort, 16));
    if (span < 0.3) { this.points.visible = false; return; }
    this.points.visible = true;
    const pos = this.points.geometry.attributes.position, col = this.points.geometry.attributes.color;
    const h0 = body.h + 0.6;
    for (let i = 0; i < this.N; i++) {
      const s = (this.t * 7 + (i / this.N) * span) % span;
      const f = s / L;
      slerpDir(body.up, _d, f, _v);
      const lift = lerp(h0, tLift, Math.min(1, f)) + Math.sin(Math.min(1, f) * Math.PI) * Math.min(2.5, L * 0.12) + Math.sin(this.t * 6 + i) * 0.08;
      _v.multiplyScalar(R + lift);
      pos.setXYZ(i, _v.x, _v.y, _v.z);
      const fade = Math.sin((s / span) * Math.PI) * this.k;
      const warm = i % 3 === 0;
      col.setXYZ(i, (warm ? 1.4 : 0.5) * fade, (warm ? 1.2 : 1.3) * fade, (warm ? 0.5 : 1.4) * fade);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}
