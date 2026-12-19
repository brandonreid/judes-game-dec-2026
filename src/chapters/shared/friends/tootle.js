// PLACEHOLDER model for 'tootle' (a colored blob). The tootle planet builder replaces this file with the real
// character from docs/GALAXY_DESIGN.md, keeping the same API:
//   makeFriend({ scale }) -> { group, update(dt, { walking, speed }), hop(), wave(), setHappy?(bool) }
// Model origin = feet on the ground, facing +Z, about 0.8-1.0 m tall at scale 1.
import * as THREE from 'three';
import { toon } from '../../../engine/fx.js';

export function makeFriend({ scale = 1 } = {}) {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  group.add(root);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), toon(0xff9f45));
  body.position.y = 0.4;
  root.add(body);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0b1033 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), eyeMat);
    e.position.set(s * 0.13, 0.5, 0.35);
    e.scale.y = 1.3;
    root.add(e);
  }
  let t = 0, hopT = 0;
  return {
    group,
    hop() { hopT = 0.4; },
    wave() { hopT = 0.4; },
    update(dt, { walking = false } = {}) {
      t += dt;
      if (hopT > 0) { hopT -= dt; root.position.y = Math.sin((1 - hopT / 0.4) * Math.PI) * 0.4; }
      else root.position.y = walking ? Math.abs(Math.sin(t * 10)) * 0.06 : 0;
    },
  };
}
