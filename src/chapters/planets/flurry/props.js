// Chilly Ball props: part-builders (baked into the planet's 2 static draw calls) and a few live
// effect meshes (ice rinks, beacon light pools, aurora, falling snow). All the live ones are
// ShaderMaterials with no textures, so they're cheap and don't need real lights.
import * as THREE from 'three';
import { part } from '../../shared/sphere/index.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const C = {
  snow: 0xeaf6ff, snowShade: 0xc6dcf2, snowBright: 0xffffff, ice: 0x9fd8ff,
  sky: 0x1b3b6f, beaconOff: 0x5a6a80, beaconOn: 0xffb347,
  auroraG: 0x7cfc6b, auroraM: 0xff4fd8, post: 0x3b4660, coal: 0x1a1d2e, carrot: 0xff8c42,
};

// ------------------------------------------------------------------ part-builders (origin = base)
export function iglooParts() {
  const g = new THREE.Group();
  const R = 2.1;
  // dome, with a little skirt below ground so the curved planet never shows a gap
  g.add(part(new THREE.SphereGeometry(R, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), 0xf4faff, { pos: [0, -0.1, 0] }));
  // ice-block rows
  [0.45, 0.95, 1.4, 1.78].forEach((y) => {
    const r = Math.sqrt(Math.max(0.01, R * R - (y + 0.1) * (y + 0.1)));
    g.add(part(new THREE.TorusGeometry(r, 0.045, 4, 32), C.snowShade, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }));
  });
  // a few vertical block seams per row
  for (let row = 0; row < 3; row++) {
    const y0 = [0, 0.45, 0.95][row], y1 = [0.45, 0.95, 1.4][row];
    const ym = (y0 + y1) / 2, r = Math.sqrt(R * R - (ym + 0.1) * (ym + 0.1)) + 0.01;
    const n = 9 - row * 2;
    for (let i = 0; i < n; i++) {
      const a = (i + row * 0.5) / n * Math.PI * 2;
      if (Math.abs(Math.sin(a)) < 0.35 && Math.cos(a) > 0) continue; // keep the doorway clear
      g.add(part(new THREE.BoxGeometry(0.07, y1 - y0 - 0.06, 0.05), C.snowShade, { pos: [Math.sin(a) * r, ym, Math.cos(a) * r], rot: [0, a, 0] }));
    }
  }
  // entrance tunnel (half cylinder) + dark doorway
  const tun = new THREE.CylinderGeometry(0.85, 0.85, 1.3, 16, 1, false, -Math.PI / 2, Math.PI);
  g.add(part(tun, 0xf4faff, { pos: [0, 0, R - 0.15], rot: [Math.PI / 2, 0, 0] }));
  g.add(part(new THREE.TorusGeometry(0.85, 0.06, 4, 16, Math.PI), C.snowShade, { pos: [0, 0, R + 0.5] }));
  g.add(part(new THREE.CircleGeometry(0.72, 16, 0, Math.PI), 0x16203a, { pos: [0, 0, R + 0.52] }));
  // snow lumps at the base
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 1.2;
    g.add(part(new THREE.SphereGeometry(0.35 + (i % 3) * 0.08, 8, 6), C.snow, { pos: [Math.sin(a) * (R + 0.1), 0.02, Math.cos(a) * (R + 0.1)], scale: [1.3, 0.55, 1] }));
  }
  return g;
}

export function snowmanParts(hat = 0x2a3358) {
  const g = new THREE.Group();
  g.add(part(new THREE.SphereGeometry(0.62, 16, 12), C.snow, { pos: [0, 0.5, 0] }));
  g.add(part(new THREE.SphereGeometry(0.46, 16, 12), C.snow, { pos: [0, 1.38, 0] }));
  g.add(part(new THREE.SphereGeometry(0.34, 16, 12), C.snow, { pos: [0, 2.05, 0] }));
  g.add(part(new THREE.ConeGeometry(0.07, 0.38, 8), C.carrot, { pos: [0, 2.05, 0.48], rot: [Math.PI / 2, 0, 0] }));
  for (const s of [-1, 1]) {
    g.add(part(new THREE.SphereGeometry(0.045, 6, 5), C.coal, { pos: [s * 0.12, 2.16, 0.29] }));
    g.add(part(new THREE.CylinderGeometry(0.025, 0.035, 0.85, 5), 0x6b4a33, { pos: [s * 0.68, 1.55, 0], rot: [0, 0, s * -1.0] }));
  }
  for (let i = 0; i < 3; i++) g.add(part(new THREE.SphereGeometry(0.05, 6, 5), C.coal, { pos: [0, 1.2 + i * 0.17, 0.43 - i * 0.03] }));
  // smile
  for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; g.add(part(new THREE.SphereGeometry(0.025, 5, 4), C.coal, { pos: [Math.sin(a) * 0.17, 1.95 - Math.cos(a) * 0.05 + 0.05, 0.3] })); }
  // hat
  g.add(part(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 16), hat, { pos: [0, 2.33, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.21, 0.23, 0.36, 16), hat, { pos: [0, 2.52, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.235, 0.235, 0.07, 16), 0xe8384f, { pos: [0, 2.39, 0] }));
  return g;
}

/** Static part of a beacon: base stone, post, two arms holding the lamp and a snowy cone cap. Lamp sits at y = LAMP_Y. */
export const LAMP_Y = 1.75;
export function beaconParts() {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.42, 0.5, 0.25, 8), 0x6c7a92, { pos: [0, 0.1, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.09, 0.12, LAMP_Y - 0.25, 8), C.post, { pos: [0, (LAMP_Y - 0.25) / 2 + 0.05, 0] }));
  g.add(part(new THREE.CylinderGeometry(0.2, 0.14, 0.12, 10), C.post, { pos: [0, LAMP_Y - 0.28, 0] }));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    g.add(part(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 5), C.post, { pos: [Math.cos(a) * 0.25, LAMP_Y, Math.sin(a) * 0.25] }));
  }
  g.add(part(new THREE.ConeGeometry(0.48, 0.42, 10), C.post, { pos: [0, LAMP_Y + 0.5, 0] }));
  g.add(part(new THREE.ConeGeometry(0.36, 0.24, 10), C.snowBright, { pos: [0, LAMP_Y + 0.66, 0] }));
  g.add(part(new THREE.SphereGeometry(0.07, 8, 6), C.post, { pos: [0, LAMP_Y + 0.8, 0] }));
  return g;
}

/** Snow drift: a low wall (rim) with a rounded top, matching a solid { rad, top: rim + dome, dome }. */
export function driftParts(rad, rim, dome) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(rad, rad * 1.08, rim + 0.45, 24), C.snow, { pos: [0, (rim - 0.45) / 2, 0] }));
  g.add(part(new THREE.SphereGeometry(rad, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), C.snowBright, { pos: [0, rim - 0.01, 0], scale: [1, dome / rad, 1] }));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    g.add(part(new THREE.SphereGeometry(0.4 + (i % 2) * 0.15, 8, 6), C.snow, { pos: [Math.sin(a) * rad * 1.05, 0.05, Math.cos(a) * rad * 1.05], scale: [1.3, 0.6, 1] }));
  }
  return g;
}

export function iceSpikeParts(height = 2.4) {
  const g = new THREE.Group();
  g.add(part(new THREE.DodecahedronGeometry(0.6, 0), C.snow, { scale: [1.3, 0.45, 1.2], pos: [0, 0.05, 0] }));
  const spec = [[0, 0, 1, 0, 0], [0.3, 0.1, 0.65, 0.3, 0.2], [-0.25, 0.2, 0.55, -0.35, 0.1], [0.05, -0.3, 0.45, 0.1, -0.4]];
  spec.forEach(([x, z, k, tz, tx], i) => {
    const h = height * k;
    g.add(part(new THREE.ConeGeometry(0.26 * (0.6 + k * 0.5), h, 5), i % 2 ? 0xbfe6ff : C.ice, { pos: [x, h / 2, z], rot: [tx, i, tz] }));
  });
  // a faint glowing core in the big spike (readable at night)
  g.add(part(new THREE.ConeGeometry(0.1, height * 0.7, 4), 0x9fd8ff, { glow: 0.8, pos: [0, height * 0.35, 0.06] }));
  return g;
}

export function snowyPineParts(scale = 1) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 7), 0x6b4a33, { pos: [0, 0.6, 0] }));
  [[1.5, 2.0, 1.6], [1.15, 1.7, 2.7], [0.75, 1.35, 3.6]].forEach(([r, h, y], i) => {
    g.add(part(new THREE.ConeGeometry(r, h, 8), [0x2c5a6e, 0x316b7c, 0x3a7a8a][i], { pos: [0, y, 0], rot: [0, i * 0.4, 0] }));
    g.add(part(new THREE.ConeGeometry(r * 0.72, h * 0.5, 8), C.snowBright, { pos: [0, y + h * 0.28, 0], rot: [0, i * 0.4, 0] }));
  });
  g.scale.setScalar(scale);
  return g;
}

/** A lumpy snowbank ring around a rink (baked). Built in the rink's local frame (origin = rink center on the surface). */
export function rinkRimParts(planetR, rad, n = 22) {
  const g = new THREE.Group();
  const th = (rad + 0.25) / planetR, ringR = planetR * Math.sin(th), drop = planetR * (1 - Math.cos(th));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.sin(i * 7.3) * 0.08;
    const s = 0.32 + ((i * 37) % 5) * 0.04;
    g.add(part(new THREE.SphereGeometry(s, 8, 6), i % 3 ? C.snow : C.snowBright, { pos: [Math.cos(a) * ringR, -drop + 0.02, Math.sin(a) * ringR], scale: [1.5, 0.6, 1.1], rot: [0, -a, 0] }));
  }
  return g;
}

// ------------------------------------------------------------------ live effect meshes
/** A spherical cap geometry centered on +Y (radius planetR + lift, angular radius rad / planetR), uv.y = 1 at center. */
export function capGeometry(planetR, rad, lift = 0.03, seg = 40) {
  return new THREE.SphereGeometry(planetR + lift, seg, 8, 0, Math.PI * 2, 0, rad / planetR);
}

/** All rinks in ONE mesh with a shiny ice shader. rinks: [{ dir, rad }]. */
export function makeRinks(world, rinks) {
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const geos = rinks.map((r) => {
    const g = capGeometry(world.R, r.rad, 0.035, 48);
    g.applyQuaternion(q.setFromUnitVectors(up, r.dir));
    return g;
  });
  const geo = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uBright: { value: 0 } },
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uBright; varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vV;
      void main(){
        float r = 1.0 - vUv.y;
        vec3 base = mix(vec3(0.40, 0.66, 0.90), vec3(0.27, 0.50, 0.80), r * r);
        base *= 0.5 + 0.5 * uBright;
        float sc = sin(vW.x * 2.7 + vW.z * 1.9 + sin(vW.y * 1.3) * 2.0) * sin(vW.y * 2.1 - vW.x * 1.1);
        float streak = smoothstep(0.85, 0.98, sc) * 0.16;
        float crack = smoothstep(0.985, 1.0, sin(vW.x * 5.3 - vW.y * 3.1) * sin(vW.z * 4.7 + vW.x * 2.2)) * 0.25;
        float f = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 4.0);
        float glint = smoothstep(0.975, 1.0, sin(dot(vW, vec3(0.7, 0.25, 0.55)) * 1.1 - uTime * 1.4)) * 0.3;
        vec3 col = base + vec3(0.7, 0.85, 1.0) * (f * 0.22 + streak + crack + glint);
        col = mix(col, vec3(0.80, 0.90, 0.98), smoothstep(0.88, 1.0, r) * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 0;
  return m;
}

/** Warm light pool on the ground (additive cap). Returns the Mesh; set mesh.material.uniforms.uOn.value 0..1. */
export function makeLightPool(world, dir, rad, lift, color = C.beaconOn) {
  const g = capGeometry(world.R, rad, lift, 32);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uOn: { value: 0 }, uCol: { value: new THREE.Color(color) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uOn, uTime; uniform vec3 uCol; varying vec2 vUv;
      void main(){ float k = pow(clamp(vUv.y, 0.0, 1.0), 1.6) * (0.92 + 0.08 * sin(uTime * 7.0));
        gl_FragColor = vec4(uCol * k * uOn * 0.75, 1.0); }`,
  }));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  m.visible = false;
  return m;
}

/** 3 wavy aurora ribbons around the planet in one mesh. mesh.material.uniforms: uTime, uOn (0..1). */
export function makeAurora(R) {
  const geos = [];
  const cols = [new THREE.Color(C.auroraG), new THREE.Color(C.auroraM), new THREE.Color(0x5ce1e6)];
  const axes = [new THREE.Vector3(0.3, 1, 0.2), new THREE.Vector3(1, 0.4, -0.3), new THREE.Vector3(-0.2, 0.5, 1)];
  axes.forEach((axis, i) => {
    axis.normalize();
    const u = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const rho = R + 16 + i * 3.5, H = 9, N = 160;
    const pos = [], col = [], prm = [], idx = [];
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2;
      const c = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      for (let k = 0; k < 2; k++) {
        const p = c.clone().multiplyScalar(rho + k * H * 0.6).addScaledVector(axis, k * H * 0.8);
        pos.push(p.x, p.y, p.z);
        const cc = k ? cols[(i + 1) % 3] : cols[i];
        col.push(cc.r, cc.g, cc.b);
        prm.push(a, k, i, 0);
      }
      if (j < N) { const b = j * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('prm', new THREE.Float32BufferAttribute(prm, 4));
    g.setAttribute('axis', new THREE.Float32BufferAttribute(new Array((N + 1) * 2).fill(0).flatMap(() => [axis.x, axis.y, axis.z]), 3));
    g.setIndex(idx);
    geos.push(g);
  });
  const geo = mergeGeometries(geos);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uOn: { value: 0 } },
    vertexShader: `attribute vec3 color; attribute vec4 prm; attribute vec3 axis; uniform float uTime;
      varying vec3 vC; varying float vK; varying float vA;
      void main(){
        float a = prm.x, k = prm.y, id = prm.z;
        vec3 p = position + axis * (sin(a * 5.0 + uTime * 0.7 + id * 2.0) * 2.2 + sin(a * 13.0 - uTime * 1.1) * 0.6)
                          + normalize(position) * sin(a * 3.0 - uTime * 0.5 + id) * 1.5 * k;
        vC = color; vK = k;
        vA = 0.55 + 0.45 * sin(a * 9.0 + uTime * 1.3 + id * 4.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uOn; varying vec3 vC; varying float vK; varying float vA;
      void main(){ float edge = max(0.0, sin(vK * 3.14159)); float fade = pow(edge, 0.7) * (1.0 - vK * 0.5);
        gl_FragColor = vec4(vC * fade * vA * uOn * 0.7, 1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  m.visible = false;
  return m;
}

/** Falling snow: ONE Points object in a shell around the whole planet, animated on the GPU. */
export function makeSnow(R, count = 3600, shell = 13) {
  const dir = new Float32Array(count * 3), seed = new Float32Array(count);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.randomDirection();
    dir.set([v.x, v.y, v.z], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dir, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uR: { value: R }, uH: { value: shell }, uScale: { value: window.innerHeight / 2 }, uBright: { value: 0 } },
    vertexShader: `attribute float seed; uniform float uTime, uR, uH, uScale; varying float vA;
      void main(){
        float sp = 0.9 + fract(seed * 7.31) * 0.8;
        float h = mod(seed * uH - uTime * sp, uH);
        vec3 d = normalize(position);
        vec3 t1 = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0)));
        vec3 t2 = cross(d, t1);
        float r = uR + h;
        vec3 p = d * r + (t1 * sin(uTime * 1.1 + seed * 40.0) + t2 * cos(uTime * 0.9 + seed * 23.0)) * 0.45;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min(5.0, (0.09 + fract(seed * 3.7) * 0.07) * uScale / max(0.1, -mv.z));
        vA = smoothstep(0.0, 1.2, h) * smoothstep(uH, uH - 3.0, h);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uBright; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, d) * vA * 0.9;
        gl_FragColor = vec4(mix(vec3(0.78, 0.88, 1.0), vec3(1.0), uBright), a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
