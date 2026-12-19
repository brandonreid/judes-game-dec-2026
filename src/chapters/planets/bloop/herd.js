// The Puffpup herd for Puffball Meadow: 5 fuzzy pups drawn with 3 InstancedMeshes (bodies, faces,
// shadows = 3 draw calls for all of them), plus their little brains:
//   wander  stroll slowly (0.5 m/s) within `radius` of a home spot, staying on their level (a pup on
//           a mound stays on the mound)
//   join    booped! hop from where it is into its place in the conga line
//   follow  walk Pip's breadcrumb trail at 1.1 x k m behind him (copying his jumps); if it ever ends
//           up more than 6 m from its place it hop-teleports there in a sparkle puff
//   hopin   hop from the line into a spot in the nest
//   nest    sit in the nest, bouncing (party() makes them bounce together)
import * as THREE from 'three';
import { PALETTE, clamp, rand } from '../../../engine/fx.js';
import { frameQuat, towards, angDist, slerpDir, projectTangent, topAt, STEP } from '../../shared/sphere/index.js';
import { puffpupGeometries, puffpupMaterials, PUFFPUP_R } from '../../shared/friends/bloop.js';

const SPACING = 1.1;       // m between conga-line pups
const CATCH_UP = 6;        // m behind their spot before a pup hop-teleports
const WANDER_SPEED = 0.5;
const CRUMB = 0.2;         // m between breadcrumbs
const MAX_CRUMBS = 160;

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _up = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 2);

export class PuffHerd {
  /**
   * @param planet  the MiniPlanet (world, body, scene, particles, game)
   * @param homes   [{ dir, radius }] one per pup
   */
  constructor(planet, homes) {
    this.p = planet;
    this.W = planet.world;
    const N = this.N = homes.length;
    const geo = puffpupGeometries(), mats = puffpupMaterials();
    this.bodies = new THREE.InstancedMesh(geo.body, mats.body, N);
    this.faces = new THREE.InstancedMesh(geo.face, mats.face, N);
    const sg = new THREE.CircleGeometry(PUFFPUP_R * 1.05, 16);
    sg.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }), N);
    this.shadows.renderOrder = 1;
    for (const m of [this.bodies, this.faces, this.shadows]) { m.frustumCulled = false; planet.scene.add(m); }

    this.pups = homes.map((h, i) => {
      const up = h.dir.clone().normalize();
      const ground = this.W.groundAt(up, 50).top;
      return {
        i, home: up.clone(), radius: h.radius, state: 'wander', k: 0,
        up, fwd: towards(up, this.W.along(up, rand(0, 360), 1)), h: ground, ground,
        target: null, wait: rand(0.2, 2), wt: 0,
        arc: null,          // { from, fromH, t, dur, toFn, height, onEnd }
        bob: 0, ph: rand(0, 6), sq: 0, sqv: 0, spin: 0, moving: 0,
        nestDir: null, nestH: 0, party: 0, squeakT: rand(1, 4),
      };
    });
    this.crumbs = [];
    this.partyT = 0;
    this._writeAll(0);
  }

  get followers() { return this.pups.filter((q) => q.state === 'follow' || q.state === 'join').sort((a, b) => a.k - b.k); }
  get wanderers() { return this.pups.filter((q) => q.state === 'wander'); }
  inNest() { return this.pups.filter((q) => q.state === 'nest' || q.state === 'hopin').length; }

  /** World point of a pup (lift above its feet). */
  worldPos(q, lift = 0.4, out = new THREE.Vector3()) { return out.copy(q.up).multiplyScalar(this.W.R + q.h + lift); }

  // ------------------------------------------------------------------ commands
  /** Booped: join the end of the conga line. */
  join(q) {
    if (q.state !== 'wander') return;
    q.k = this.followers.length + 1;
    q.state = 'join';
    q.spin = 1;
    q.sqv -= 6;
    this._arc(q, (out) => this._slot(q.k, out), { dur: 0.5, height: 1.3, onEnd: () => { q.state = 'follow'; } });
  }

  /** Hop the first pup in line into the nest at nestDir (surface h). Resolves when it lands. */
  hopIn(q, nestDir, nestH) {
    q.state = 'hopin';
    q.nestDir = nestDir.clone();
    q.nestH = nestH;
    this._renumber();
    return new Promise((resolve) => {
      this._arc(q, (out) => { out.copy(nestDir); return nestH; }, {
        dur: 0.45, height: 1.6,
        onEnd: () => { q.state = 'nest'; q.up.copy(nestDir); q.h = nestH; q.sqv -= 7; resolve(q); },
      });
    });
  }

  /** Put a pup straight into the nest (debug / skip). */
  placeInNest(q, nestDir, nestH) {
    q.state = 'nest'; q.arc = null; q.nestDir = nestDir.clone(); q.nestH = nestH;
    q.up.copy(nestDir); q.h = nestH;
    this._renumber();
  }

  /** Everyone in the nest bounces together (k = 0 to stop). */
  party(on = true) { this.partyT = on ? 0.001 : 0; }

  /** Forget the breadcrumb trail (after Pip teleports). */
  resetTrail() { this.crumbs.length = 0; }

  _renumber() { this.followers.forEach((f, j) => { f.k = j + 1; }); }

  _arc(q, toFn, { dur = 0.45, height = 1.2, onEnd = null } = {}) {
    q.arc = { from: q.up.clone(), fromH: q.h, t: 0, dur, toFn, height, onEnd };
  }

  // ------------------------------------------------------------------ breadcrumb trail
  _record() {
    const b = this.p.body, c = this.crumbs, last = c[c.length - 1];
    if (last) {
      const d = Math.hypot(angDist(last.up, b.up) * this.W.R, last.h - b.h);
      if (d < CRUMB) return;
    }
    c.push({ up: b.up.clone(), h: b.h });
    if (c.length > MAX_CRUMBS) c.shift();
  }

  /** Point `dist` m back along the trail from Pip -> out (unit dir); returns h. */
  _sample(dist, out) {
    const b = this.p.body, c = this.crumbs, R = this.W.R;
    let pu = b.up, ph = b.h, acc = 0;
    for (let i = c.length - 1; i >= 0; i--) {
      const cr = c[i];
      const seg = Math.hypot(angDist(pu, cr.up) * R, ph - cr.h);
      if (acc + seg >= dist && seg > 1e-5) {
        const f = (dist - acc) / seg;
        slerpDir(pu, cr.up, f, out);
        return ph + (cr.h - ph) * f;
      }
      acc += seg; pu = cr.up; ph = cr.h;
    }
    out.copy(pu);
    return ph;
  }

  _slot(k, out) { return this._sample(SPACING * k, out); }

  // ------------------------------------------------------------------ per frame
  update(dt, time) {
    this._record();
    const W = this.W, R = W.R;
    if (this.partyT > 0) this.partyT += dt;
    for (const q of this.pups) {
      q.moving = 0;
      if (q.arc) this._updateArc(q, dt);
      else if (q.state === 'wander') this._wander(q, dt);
      else if (q.state === 'follow') this._follow(q, dt);
      else if (q.state === 'nest') this._nest(q, dt, time);
      // squash spring, spin, walk bounce
      q.sqv += (-q.sq * 220 - q.sqv * 8) * dt;
      q.sq += q.sqv * dt;
      if (q.spin > 0) q.spin = Math.max(0, q.spin - dt * 2.2);
      if (q.moving > 0.3 && !q.arc) {
        const prev = Math.abs(Math.sin(q.ph));
        q.ph += dt * (8 + q.moving * 1.5);
        const now = Math.abs(Math.sin(q.ph));
        if (now < prev && now < 0.12 && prev >= 0.12) q.sqv -= 3; // tiny splat each step
        q.bob = now * 0.14;
      } else q.bob *= Math.exp(-12 * dt);
    }
    this._writeAll(time);
  }

  _updateArc(q, dt) {
    const A = q.arc;
    A.t += dt;
    const u = clamp(A.t / A.dur, 0, 1);
    const toH = A.toFn(_up);
    slerpDir(A.from, _up, ease(u), q.up);
    q.h = A.fromH + (toH - A.fromH) * ease(u) + Math.sin(u * Math.PI) * A.height;
    const dir = towards(A.from, _up, _v);
    if (angDist(A.from, _up) > 1e-3) { q.fwd.copy(dir); projectTangent(q.fwd, q.up); }
    q.sq = u < 0.5 ? 0.15 : q.sq;
    if (u >= 1) { q.arc = null; q.sqv -= 6; A.onEnd?.(); }
  }

  _canStand(d, ground) {
    for (const s of this.W.solids) {
      if (s.hill) continue;
      const dist = angDist(d, s.dir) * this.W.R;
      if (dist < s.rad + 0.3 && topAt(s, Math.min(dist, s.rad)) > ground + STEP) return false;
    }
    return Math.abs(this.W.groundAt(d, ground + 0.2).top - ground) < 0.35;
  }

  _wander(q, dt) {
    const W = this.W;
    if (!q.target) {
      q.wait -= dt;
      // look at Pip when he's close by
      const pd = angDist(q.up, this.p.body.up) * W.R;
      if (pd < 5) { q.fwd.lerp(towards(q.up, this.p.body.up, _v), 1 - Math.exp(-4 * dt)); projectTangent(q.fwd, q.up); }
      if (q.wait <= 0) {
        for (let i = 0; i < 8; i++) {
          const d = W.along(q.home, rand(0, 360), rand(0.2, 1) * q.radius);
          if (this._canStand(d, q.ground)) { q.target = d; break; }
        }
        q.wait = rand(0.8, 2.6);
        q.wt = 0;
      }
    } else {
      const dist = angDist(q.up, q.target) * W.R;
      q.wt += dt;
      if (dist < 0.1 || q.wt > 10) { q.target = null; return; }
      const dir = towards(q.up, q.target, _v);
      q.fwd.lerp(dir, 1 - Math.exp(-6 * dt)); projectTangent(q.fwd, q.up);
      W.walk(q.up, dir, Math.min(dist, WANDER_SPEED * dt), q.up);
      projectTangent(q.fwd, q.up);
      q.moving = WANDER_SPEED;
    }
    q.ground = W.groundAt(q.up, q.ground + 0.2).top;
    q.h = q.ground;
  }

  _follow(q, dt) {
    const W = this.W, R = W.R;
    const th = this._slot(q.k, _up);
    const far = Math.hypot(angDist(q.up, _up) * R, q.h - th);
    if (far > CATCH_UP) {
      // hop-teleport: sparkle out, sparkle in with a hop
      this.p.particles.burst(this.worldPos(q, 0.35, _v2), { count: 10, color: [0xffffff, PALETTE.pink], speed: 3, size: 0.3, life: 0.45 });
      q.up.copy(_up); q.h = th;
      this.p.particles.burst(this.worldPos(q, 0.35, _v2), { count: 14, color: [0xffffff, PALETTE.pink, PALETTE.star], speed: 3.5, size: 0.35, life: 0.5 });
      this.p.game.audio.tone({ freq: 700, slideTo: 1400, dur: 0.12, type: 'sine', vol: 0.08 });
      this._arc(q, (out) => this._slot(q.k, out), { dur: 0.35, height: 0.9, onEnd: () => { q.state = 'follow'; } });
      return;
    }
    const a = 1 - Math.exp(-14 * dt);
    const before = q.up.clone();
    slerpDir(q.up, _up, a, q.up);
    q.h += (th - q.h) * a;
    const moved = angDist(before, q.up) * R;
    q.moving = moved / Math.max(dt, 1e-4);
    if (moved > 0.002) { q.fwd.lerp(towards(before, q.up, _v), 1 - Math.exp(-10 * dt)); }
    else q.fwd.lerp(towards(q.up, this.p.body.up, _v), 1 - Math.exp(-3 * dt));
    projectTangent(q.fwd, q.up);
    q.ground = W.groundAt(q.up, q.h + 0.05).top;
    if (q.h < q.ground) q.h = q.ground;
  }

  _nest(q, dt, time) {
    q.up.copy(q.nestDir);
    q.ground = q.nestH;
    if (this.partyT > 0) {
      // everyone bounces together, with a little wave around the ring
      const ph = (this.partyT * 2.6 + q.i * 0.12) % 1;
      q.h = q.nestH + Math.sin(ph * Math.PI) * 0.9;
      if (ph < 0.05) q.sq = -0.15;
      q.fwd.lerp(towards(q.up, this.p.body.up, _v), 1 - Math.exp(-3 * dt));
    } else {
      const ph = (time * 0.9 + q.i * 0.37) % 2.2;
      q.h = q.nestH + (ph < 0.45 ? Math.sin((ph / 0.45) * Math.PI) * 0.35 : 0);
      q.fwd.lerp(towards(q.up, this.p.body.up, _v), 1 - Math.exp(-2 * dt));
    }
    projectTangent(q.fwd, q.up);
  }

  // ------------------------------------------------------------------ drawing
  _writeAll(time) {
    const R = this.W.R;
    for (const q of this.pups) {
      const sy = 1 + q.sq + Math.sin(time * 4 + q.ph) * 0.03;
      const sxz = 1 / Math.sqrt(Math.max(0.3, sy));
      frameQuat(q.up, q.fwd, _q);
      if (q.spin > 0) _q.multiply(_q2.setFromAxisAngle(_Y, (1 - q.spin) * Math.PI * 2));
      _v.copy(q.up).multiplyScalar(R + q.h + q.bob);
      _m.compose(_v, _q, _s.set(sxz, sy, sxz));
      this.bodies.setMatrixAt(q.i, _m);
      this.faces.setMatrixAt(q.i, _m);
      // shadow on the ground under the pup
      const air = Math.max(0, q.h + q.bob - q.ground);
      const k = Math.max(0.35, 1 - air * 0.35);
      _v.copy(q.up).multiplyScalar(R + q.ground + 0.03);
      _m.compose(_v, _q, _s.set(k, 1, k));
      this.shadows.setMatrixAt(q.i, _m);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.faces.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}
