// Cheap space backdrop for the Star Map: nebula sky (1 draw), twinkling stars (1 draw),
// and a tiny pool of additive glow billboards drawn as ONE Points object.
import * as THREE from 'three';
import { glowTexture, rand, pick } from '../../engine/fx.js';

/** Inverted sphere: night gradient + soft fbm nebula clouds. */
export function makeNebulaSky(radius = 450) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x070a26) },
      bottom: { value: new THREE.Color(0x2a1550) },
      neb1: { value: new THREE.Color(0x7a2f9c) },
      neb2: { value: new THREE.Color(0x1f6f9a) },
      neb3: { value: new THREE.Color(0xc2477a) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, bottom, neb1, neb2, neb3; varying vec3 vP;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * n3(p); p *= 2.03; a *= 0.5; } return s; }
      void main(){
        float t = smoothstep(-0.6, 0.8, vP.y);
        vec3 c = mix(bottom, top, t);
        float a = fbm(vP * 2.4 + vec3(3.1, 0.0, 1.7));
        float b = fbm(vP * 3.1 + vec3(-2.0, 5.0, 0.3));
        float band = exp(-pow((vP.y - 0.15 + vP.x * 0.35) * 2.6, 2.0));
        c += neb1 * smoothstep(0.45, 0.85, a) * 0.55 * (0.4 + band);
        c += neb2 * smoothstep(0.5, 0.9, b) * 0.5 * (0.3 + band);
        c += neb3 * smoothstep(0.62, 0.95, a * b * 1.6) * 0.45;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  return m;
}

/** Bigger stars that twinkle (per-star phase in a shader). Call .tick(time). */
export function makeTwinkleStars(count = 260, radius = 380) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), ph = new Float32Array(count), sz = new Float32Array(count);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(-0.5, 1), rand(-1, 1)).normalize().multiplyScalar(radius);
    pos.set([v.x, v.y, v.z], i * 3);
    c.setHSL(pick([0.13, 0.55, 0.85, 0.6]), 0.7, rand(0.75, 0.95));
    col.set([c.r, c.g, c.b], i * 3);
    ph[i] = rand(0, 6.28);
    sz[i] = rand(3, 7.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { map: { value: glowTexture() }, time: { value: 0 }, px: { value: 1 } },
    vertexShader: `attribute float phase; attribute float size; attribute vec3 color; uniform float time; uniform float px;
      varying vec3 vC; varying float vA;
      void main(){ vC = color; float tw = 0.5 + 0.5 * sin(time * (1.2 + fract(phase) * 2.5) + phase);
        vA = 0.25 + 0.75 * tw * tw; gl_PointSize = size * px * (0.7 + 0.5 * tw);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
      void main(){ float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vC * 1.4, a * vA); }`,
  });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  p.renderOrder = -1;
  p.tick = (t) => { mat.uniforms.time.value = t; mat.uniforms.px.value = Math.min(window.devicePixelRatio, 1.75); };
  return p;
}

/**
 * A fixed pool of additive glow billboards in ONE draw call.
 *   const glows = new GlowPoints(scene, 16);
 *   const i = glows.add(color, size, alpha);  glows.set(i, { pos, size, alpha, color })
 */
export class GlowPoints {
  constructor(scene, max = 16) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: glowTexture() }, scale: { value: 1 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float scale;
        varying vec3 vC; varying float vA;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
        void main(){ float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vC, a * vA); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this._c = new THREE.Color();
  }
  add(color, size = 2, alpha = 0.5) {
    const i = this.n++;
    this.set(i, { color, size, alpha });
    this.geo.setDrawRange(0, this.n);
    return i;
  }
  set(i, { pos, color, size, alpha } = {}) {
    if (pos) { this.pos[i * 3] = pos.x; this.pos[i * 3 + 1] = pos.y; this.pos[i * 3 + 2] = pos.z; }
    if (color !== undefined) { this._c.set(color); this.col[i * 3] = this._c.r; this.col[i * 3 + 1] = this._c.g; this.col[i * 3 + 2] = this._c.b; }
    if (size !== undefined) this.size[i] = size;
    if (alpha !== undefined) this.alpha[i] = alpha;
  }
  update(camera, heightPx) {
    // world-size billboards: px = size * (h/2) / (tan(fov/2) * depth)
    this.mat.uniforms.scale.value = (heightPx / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.min(window.devicePixelRatio, 1.75);
    for (const k of ['position', 'color', 'size', 'alpha']) this.geo.attributes[k].needsUpdate = true;
  }
}
