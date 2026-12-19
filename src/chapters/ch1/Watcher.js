// Watcher: anything that can spot Pip (Mr. Pickles, Sweepy the robot vacuum).
// Vision = a 2D cone on the floor (XZ). Facing angle convention matches CharacterController.facing:
// direction = (sin(facing), cos(facing)).
//
// Pip is seen when: watcher active AND Pip not hidden AND inside the cone angle AND within range
// AND the floor line between them isn't blocked by a blocker rectangle {x0, z0, x1, z1}.
// Range: full when bright; dimFactor x when dim (unless Pip is in a lamp pool); 0 when dim and !seesDim.
import * as THREE from 'three';
import { PALETTE, clamp, damp } from '../../engine/fx.js';
import { textTexture } from './props.js';

const TAU = Math.PI * 2;
export const deg = (d) => (d * Math.PI) / 180;
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Slab test: distance along a 2D ray/segment (origin a, dir d (not normalized), t in [0,tMax]) to a rect. */
function rectHit(ax, az, dx, dz, r, tMax) {
  let tmin = -Infinity, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) { if (ax < r.x0 || ax > r.x1) return Infinity; } else {
    let t1 = (r.x0 - ax) / dx, t2 = (r.x1 - ax) / dx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
  }
  if (Math.abs(dz) < 1e-9) { if (az < r.z0 || az > r.z1) return Infinity; } else {
    let t1 = (r.z0 - az) / dz, t2 = (r.z1 - az) / dz;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
  }
  if (tmin > tmax || tmax < 0 || tmin > tMax) return Infinity;
  if (tmin < 0) return Infinity; // origin inside the rect (e.g. standing in a doorway): ignore it
  return tmin;
}

export function segmentBlocked(ax, az, bx, bz, rects) {
  const dx = bx - ax, dz = bz - az;
  for (const r of rects) if (r.enabled !== false && rectHit(ax, az, dx, dz, r, 1) < 1) return true;
  return false;
}

export function rayDistance(ax, az, dx, dz, maxD, rects) {
  let best = maxD;
  for (const r of rects) {
    if (r.enabled === false) continue;
    const t = rectHit(ax, az, dx, dz, r, best);
    if (t < best) best = t;
  }
  return best;
}

const _safe = new THREE.Color(PALETTE.coneSafe);
const _alert = new THREE.Color(PALETTE.coneAlert);

export class Watcher {
  constructor(scene, {
    name = 'Watcher',
    range = 8,
    halfAngle = deg(35),
    dimFactor = 0.45,
    seesDim = true,
    fillBright = 0.8,
    fillDim = 1.4,
    drain = 0.5,
    rays = 30,
    indicatorHeight = 2.3,
    indicatorSize = 0.9,
  } = {}) {
    Object.assign(this, { name, range, halfAngle, dimFactor, seesDim, fillBright, fillDim, drain, rays, indicatorHeight, indicatorSize });
    this.x = 0; this.z = 0; this.facing = 0;
    this.sus = 0;
    this.active = true;
    this.sleepy = false;
    this.seeing = false;
    this._beep = 0;
    this._pop = 0;
    this._fade = 1;
    this.mode = 'idle'; // idle | ? | !

    // ---- cone fan: center + 3 verts per ray (inner edge, band start, outer edge)
    const n = rays;
    const verts = 1 + n * 3;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 4);
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = 1 + i * 3, b = 1 + (i + 1) * 3;
      idx.push(0, a, b);                       // inner (dim-range) zone
      idx.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1); // outer zone
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    geo.setIndex(idx);
    const inner = seesDim ? 0.46 : 0.36, band = seesDim ? 0.26 : 0.3, outer = seesDim ? 0.13 : 0.1;
    for (let i = 0; i < n; i++) {
      const a = 1 + i * 3;
      this.col.set([1, 1, 1, inner], a * 4);
      this.col.set([1, 1, 1, band], (a + 1) * 4);
      this.col.set([1, 1, 1, outer], (a + 2) * 4);
    }
    this.col.set([1, 1, 1, inner + 0.1], 0);
    this.coneMat = new THREE.MeshBasicMaterial({
      color: PALETTE.coneSafe, vertexColors: true, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false, opacity: 1,
    });
    this.cone = new THREE.Mesh(geo, this.coneMat);
    this.cone.frustumCulled = false;
    this.cone.renderOrder = 3;
    scene.add(this.cone);

    // ---- "?" / "!" / "z" over the head
    this.indicator = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('?', '#ffe066'), transparent: true, depthTest: false, toneMapped: false }));
    this.indicator.renderOrder = 10;
    this.indicator.visible = false;
    scene.add(this.indicator);
  }

  get effRange() { return this.range * (this.sleepy ? 0.75 : 1); }

  setPose(x, z, facing) { this.x = x; this.z = z; this.facing = facing; }

  reset() {
    this.sus = 0; this.seeing = false; this.mode = 'idle'; this._pop = 0;
    this.indicator.visible = false;
  }

  /** pip = { x, z, hidden, dim, inLamp } */
  canSee(pip, blockers) {
    if (!this.active || pip.hidden) return false;
    let r = this.effRange;
    if (pip.dim) {
      if (!this.seesDim) return false;
      if (!pip.inLamp) r *= this.dimFactor;
    }
    const dx = pip.x - this.x, dz = pip.z - this.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r || d2 < 0.04) return false;
    if (Math.abs(angleDiff(this.facing, Math.atan2(dx, dz))) > this.halfAngle) return false;
    return !segmentBlocked(this.x, this.z, pip.x, pip.z, blockers);
  }

  /**
   * Returns true the frame suspicion hits full ("caught").
   * headPos: world position for the indicator.
   */
  update(dt, pip, blockers, headPos, audio = null) {
    const was = this.sus;
    this.seeing = this.canSee(pip, blockers);
    if (this.seeing) this.sus += dt / (pip.dim ? this.fillDim : this.fillBright);
    else this.sus -= this.drain * dt;
    this.sus = clamp(this.sus, 0, 1);

    // suspicion rising tone
    if (this.seeing && audio) {
      this._beep -= dt;
      if (was === 0 || this._beep <= 0) {
        audio.tone({ freq: 420 + this.sus * 700, slideTo: 520 + this.sus * 800, dur: 0.1, type: 'triangle', vol: 0.12 });
        this._beep = 0.16;
      }
    }

    const caught = this.sus >= 1 && was < 1;
    // indicator
    const want = this.sus >= 1 ? '!' : this.sus > 0 ? '?' : (this.sleepy && this.active ? 'z' : 'idle');
    if (want !== this.mode) {
      this.mode = want;
      if (want !== 'idle') {
        const tex = want === '!' ? textTexture('!', '#ff5a5f') : want === '?' ? textTexture('?', '#ffe066') : textTexture('z', '#a9b8ff');
        this.indicator.material.map = tex;
        this.indicator.material.needsUpdate = true;
        this._pop = want === 'z' ? 0 : 1;
      }
    }
    this.indicator.visible = this.mode !== 'idle';
    if (this.indicator.visible && headPos) {
      this._pop = Math.max(0, this._pop - dt * 3.5);
      const bob = this.mode === 'z' ? Math.sin(performance.now() * 0.003) * 0.12 : 0;
      const s = this.indicatorSize * (this.mode === 'z' ? 0.6 : 1) * (1 + Math.sin(this._pop * Math.PI) * 0.6 + (this.mode === '?' ? this.sus * 0.25 : 0));
      this.indicator.scale.setScalar(s);
      this.indicator.position.set(headPos.x, headPos.y + bob + (this.mode === 'z' ? 0.1 : 0), headPos.z);
    }
    return caught;
  }

  /** Rebuild the floor fan (rays clipped by blockers) and its color. */
  updateCone(dt, blockers) {
    this._fade = damp(this._fade, this.active ? 1 : 0, 10, dt);
    this.cone.visible = this._fade > 0.02;
    if (!this.cone.visible) return;
    const n = this.rays, R = this.effRange;
    const rIn = this.seesDim ? R * this.dimFactor : R * 0.5;
    const y = 0.04;
    this.pos[0] = this.x; this.pos[1] = y; this.pos[2] = this.z;
    for (let i = 0; i < n; i++) {
      const a = this.facing - this.halfAngle + (2 * this.halfAngle * i) / (n - 1);
      const dx = Math.sin(a), dz = Math.cos(a);
      const hit = rayDistance(this.x, this.z, dx, dz, R, blockers);
      const ri = Math.min(rIn, hit);
      const k = (1 + i * 3) * 3;
      this.pos[k] = this.x + dx * ri; this.pos[k + 1] = y; this.pos[k + 2] = this.z + dz * ri;
      this.pos[k + 3] = this.pos[k]; this.pos[k + 4] = y; this.pos[k + 5] = this.pos[k + 2];
      this.pos[k + 6] = this.x + dx * hit; this.pos[k + 7] = y; this.pos[k + 8] = this.z + dz * hit;
    }
    this.cone.geometry.attributes.position.needsUpdate = true;
    this.coneMat.color.copy(_safe).lerp(_alert, Math.min(1, this.sus * 1.3));
    const pulse = this.seeing ? 0.85 + Math.sin(performance.now() * 0.03) * 0.15 : 1;
    this.coneMat.opacity = this._fade * pulse;
  }

  dispose() {
    this.cone.removeFromParent();
    this.indicator.removeFromParent();
    this.cone.geometry.dispose();
    this.coneMat.dispose();
    this.indicator.material.dispose();
  }
}
