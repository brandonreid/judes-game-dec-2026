// Sky that slowly turns from night to dawn (one step per Glow Seed), plus the winking Moon.
import * as THREE from 'three';
import { PALETTE, glowMat, makeGlow } from '../../engine/fx.js';

export function makeDawnSky(sunDir, radius = 650) {
  const geo = new THREE.SphereGeometry(radius, 40, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uP: { value: 0 },
      uSun: { value: sunDir.clone().normalize() },
      uNight: { value: new THREE.Color(PALETTE.night) },
      uIndigo: { value: new THREE.Color(PALETTE.indigo) },
      uDawnTop: { value: new THREE.Color(0x5a3a9e) },
      uDawnLow: { value: new THREE.Color(0xff8fb1) },
      uSunCol: { value: new THREE.Color(0xffc27a) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uP; uniform vec3 uSun, uNight, uIndigo, uDawnTop, uDawnLow, uSunCol; varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        float s = dot(d, uSun);
        vec3 night = mix(uNight, uIndigo, smoothstep(-0.2, 1.0, s) * 0.85);
        vec3 dawn = mix(uDawnTop, uDawnLow, smoothstep(0.15, 0.95, s));
        float k = uP * (0.45 + 0.55 * smoothstep(-0.7, 0.9, s));
        vec3 col = mix(night, dawn, k);
        col += uSunCol * pow(max(s, 0.0), 14.0) * (0.15 + uP * 1.1);
        col += uSunCol * pow(max(s, 0.0), 120.0) * uP * 1.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  return m;
}

/** The friendly Moon (far away). moon.wink() closes one eye for a moment. */
export function makeMoon(radius = 26) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), glowMat(PALETTE.moon, 0.82));
  group.add(body);
  const glow = makeGlow(PALETTE.moon, radius * 4.2, 0.2);
  group.add(glow);
  const face = new THREE.Group();
  face.position.z = radius * 0.93;
  group.add(face);
  const ink = new THREE.MeshBasicMaterial({ color: 0x2a2140 });
  const crater = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.moonShadow) });
  const eyeGeo = new THREE.SphereGeometry(radius * 0.15, 12, 8);
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, ink);
    e.position.set(s * radius * 0.3, radius * 0.18, 0);
    e.scale.set(0.8, 1.2, 0.6);
    face.add(e);
    eyes.push(e);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.27, radius * 0.05, 6, 20, Math.PI), ink);
  mouth.position.set(0, -radius * 0.12, 0);
  mouth.rotation.z = Math.PI;
  face.add(mouth);
  const cheekGeo = new THREE.CircleGeometry(radius * 0.12, 16);
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(cheekGeo, new THREE.MeshBasicMaterial({ color: 0xffb0a0, transparent: true, opacity: 0.6 }));
    c.position.set(s * radius * 0.5, -radius * 0.08, radius * 0.06);
    face.add(c);
  }
  // a couple of craters away from the face
  const craterGeo = new THREE.CircleGeometry(1, 14);
  for (const [x, y, r] of [[0.55, 0.55, 0.13], [-0.6, -0.5, 0.1], [0.62, -0.42, 0.08], [-0.2, 0.75, 0.07]]) {
    const n = new THREE.Vector3(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
    const c = new THREE.Mesh(craterGeo, crater);
    c.position.copy(n).multiplyScalar(radius * 1.004);
    c.lookAt(n.clone().multiplyScalar(radius * 3));
    c.scale.setScalar(radius * r);
    group.add(c);
  }
  let winkT = 0;
  return {
    group, eyes,
    wink() { winkT = 0.9; },
    update(dt, t) {
      if (winkT > 0) winkT -= dt;
      eyes[1].scale.y = winkT > 0.1 && winkT < 0.8 ? 0.12 : 1.2;
      eyes[0].scale.y = (t % 5) < 0.12 ? 0.12 : 1.2;
      group.rotation.z = Math.sin(t * 0.4) * 0.05;
    },
  };
}
