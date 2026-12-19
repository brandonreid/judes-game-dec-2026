// SurfaceNPC: an alien (or critter) that walks on the planet with the same physics as Pip:
// gravity, solids, hills, bounce pads. Works with ANY model shaped like
//   { group: THREE.Group, update?(dt, { walking, speed }), hop?(), wave?() }
// (a bare THREE.Group works too). Model origin = feet, facing +Z.
//
//   const npc = planet.addNPC(makeFriend(), { dir, heading: 180 });   // MiniPlanet registers + updates it
//   npc.idle()                         // stand still (default)
//   npc.wander(homeDir, 3)             // stroll around a home spot within 3 m, pausing now and then
//   npc.follow(player.body)            // trail behind + beside Pip like Zib (poofs back if stuck/far)
//   await npc.goTo(dir, { speed: 3 })  // walk to a spot; resolves on arrival (never after dispose)
//   npc.hop(6) / npc.wave()            // physical hop (+ model hop) / model wave
//   npc.faceTarget = player.body       // (set by MiniPlanet) turn to face Pip when he's within faceRadius
//   npc.teleport(dir, fwd) / npc.poof(dir)  // instant move (poof adds sparkles)
//   npc.body                           // SphereBody (up, fwd, h, grounded, ...)
//   npc.worldPos(lift, out)
import * as THREE from 'three';
import { PALETTE, clamp, rand, disposeTree } from '../../../engine/fx.js';
import { SphereBody } from './world.js';
import { frameQuat, projectTangent, towards, angDist } from './math.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _x = new THREE.Vector3(1, 0, 0);

export class SurfaceNPC {
  constructor(chapter, model, {
    dir, fwd = null, heading = null, height = 0.9, radius = 0.3, speed = 3.2,
    shadow = true, shadowSize = 0.32, faceRadius = 4, bounceSpeed = 13, color = PALETTE.alien,
  } = {}) {
    this.ch = chapter;
    this.world = chapter.world;
    this.model = model.isObject3D ? { group: model } : model;
    this.group = this.model.group;
    let f = fwd;
    if (!f && heading !== null) f = this.world.along(dir, heading, 1).sub(dir);
    this.body = new SphereBody(dir, f);
    this.height = height; this.radius = radius; this.speed = speed;
    this.bounceSpeed = bounceSpeed;
    this.faceTarget = null;
    this.faceRadius = faceRadius;
    this.color = color;          // sparkle color for poofs
    this.mode = 'idle';
    this.curSpeed = 0;
    this._hopT = 0;
    this._stuckT = 0;
    chapter.scene.add(this.group);
    this.shadow = null;
    if (shadow) {
      this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
      this.shadow.renderOrder = 1;
      this.shadow.userData.shadowSize = shadowSize;
      chapter.scene.add(this.shadow);
    }
    this.body.h = this.world.groundAt(this.body.up, 0).top;
    this._pose(0, 0);
  }

  // ------------------------------------------------------------- behaviours
  idle() { this.mode = 'idle'; this._goal = null; return this; }

  /** Scripted: stop moving AND stop physics; you set body.up / body.h yourself (carried, floating...). */
  hold() { this.mode = 'held'; this._goal = null; return this; }

  wander(home = this.body.up, radius = 3, { speed = this.speed * 0.45, pause = [1, 3.5] } = {}) {
    this.mode = 'wander';
    this._wander = { home: home.clone(), radius, speed, pause, wait: rand(0.3, pause[1]), target: null };
    return this;
  }

  follow(leader, { behind = 0.5, side = 1.6, maxDist = 18, stuckTime = 3, speed = 7.8 } = {}) {
    this.mode = 'follow';
    this._follow = { leader, behind, side, maxDist, stuckTime, speed };
    this._stuckT = 0;
    return this;
  }

  goTo(dir, { speed = this.speed, stopAt = 0.3 } = {}) {
    this.mode = 'goto';
    return new Promise((resolve) => {
      this._goal = { dir: dir.clone().normalize(), speed, stopAt, resolve };
    });
  }

  hop(v = 6) {
    if (this.body.grounded) { this.body.vh = v; this.body.grounded = false; }
    else this.model.hop?.();
  }

  wave() { this.model.wave?.(); }

  teleport(dir, fwd = null) {
    const b = this.body;
    b.up.copy(dir).normalize();
    if (fwd) b.fwd.copy(fwd);
    projectTangent(b.fwd, b.up);
    b.h = this.world.groundAt(b.up, 0).top; b.vh = 0; b.grounded = true;
    this.world.collide(b, b.h, this.height, this.radius);
    this._stuckT = 0;
  }

  /** Teleport with a sparkle puff at both ends (drops in from a little height). */
  poof(dir, fwd = null) {
    this.ch.particles.burst(this.worldPos(0.5, _v), { count: 12, color: this.color, speed: 3, size: 0.35, life: 0.5 });
    this.teleport(dir, fwd);
    this.body.h += 1.2; this.body.vh = 2; this.body.grounded = false;
    this.ch.particles.burst(this.worldPos(0.5, _v), { count: 12, color: this.color, speed: 3, size: 0.35, life: 0.5 });
    this.ch.game.audio.sfx('blip', { pitch: 1.5 });
  }

  worldPos(lift = 0, out = new THREE.Vector3()) { return this.body.worldPos(this.world, lift, out); }

  /** Surface distance (m) to a dir or a body. */
  distTo(x) { return angDist(this.body.up, x.up || x) * this.world.R; }

  // ------------------------------------------------------------- per frame
  update(dt) {
    const b = this.body, W = this.world;
    b.jumped = false;
    if (this.mode === 'held') { this._pose(dt, 0); return; }
    let sp = 0, dirT = null;

    if (this.mode === 'follow') {
      const F = this._follow, L = F.leader;
      // target spot: a bit behind and beside the leader
      W.walk(L.up, L.fwd, -F.behind, _v);
      _v2.crossVectors(L.up, L.fwd).normalize();
      W.walk(_v, projectTangent(_v2, _v), F.side, _v);
      const dist = angDist(b.up, _v) * W.R;
      this._stuckT = dist > 5 ? this._stuckT + dt : 0;
      if (dist > F.maxDist || this._stuckT > F.stuckTime) {
        this.poof(W.walk(L.up, L.fwd, -1.8, _v3), L.fwd);
        return this._pose(dt, 0);
      }
      sp = clamp((dist - 0.3) * 3.2, 0, F.speed);
      if (sp > 0.05) { dirT = towards(b.up, _v, _v3); W.walk(b.up, dirT, Math.min(dist, sp * dt), b.up); }
      if (L.jumped && b.grounded) this._hopT = 0.12;
    } else if (this.mode === 'wander') {
      const Wd = this._wander;
      if (!Wd.target) {
        Wd.wait -= dt;
        if (Wd.wait <= 0) {
          for (let i = 0; i < 8; i++) {
            const d = W.along(Wd.home, rand(0, 360), rand(0.3, 1) * Wd.radius);
            if (!W.blocked(d, this.radius + 0.2)) { Wd.target = d; break; }
          }
          Wd.wait = rand(Wd.pause[0], Wd.pause[1]);
          Wd.t = 0;
        }
      } else {
        const dist = angDist(b.up, Wd.target) * W.R;
        Wd.t += dt;
        if (dist < 0.25 || Wd.t > 8) Wd.target = null;
        else { sp = Wd.speed; dirT = towards(b.up, Wd.target, _v3); W.walk(b.up, dirT, Math.min(dist, sp * dt), b.up); }
      }
    } else if (this.mode === 'goto' && this._goal) {
      const G = this._goal;
      const dist = angDist(b.up, G.dir) * W.R;
      if (dist <= G.stopAt) { this._goal = null; this.mode = 'idle'; G.resolve(); }
      else { sp = Math.min(G.speed, dist * 4 + 0.5); dirT = towards(b.up, G.dir, _v3); W.walk(b.up, dirT, Math.min(dist, sp * dt), b.up); }
    }

    if (dirT) { b.fwd.lerp(dirT, 1 - Math.exp(-8 * dt)); projectTangent(b.fwd, b.up); }
    else if (this.mode === 'follow') b.faceToward(this._follow.leader.up, 4, dt);
    else if (this.faceTarget && angDist(b.up, this.faceTarget.up) * W.R < this.faceRadius) b.faceToward(this.faceTarget.up, 5, dt);
    else projectTangent(b.fwd, b.up);

    if (this._hopT > 0) { this._hopT -= dt; if (this._hopT <= 0) this.hop(6.5); }
    const prevH = b.h;
    b.physics(dt, W, prevH, { height: this.height, rad: this.radius, bounceSpeed: this.bounceSpeed });
    this._pose(dt, sp);
  }

  _pose(dt, sp) {
    const b = this.body, W = this.world;
    this.curSpeed = sp;
    b.worldPos(W, 0, this.group.position);
    frameQuat(b.up, b.fwd, this.group.quaternion);
    if (dt) this.model.update?.(dt, { walking: sp > 0.5 && b.grounded, speed: sp });
    if (this.shadow) {
      const hgt = Math.max(0, b.h - b.ground);
      this.shadow.position.copy(b.up).multiplyScalar(W.R + b.ground + 0.04);
      this.shadow.quaternion.copy(this.group.quaternion).multiply(_q.setFromAxisAngle(_x, -Math.PI / 2));
      this.shadow.scale.setScalar(this.shadow.userData.shadowSize * Math.max(0.4, 1 - hgt * 0.08));
    }
  }

  /** Remove from the scene and free its GPU stuff (MiniPlanet does this for addNPC() ones). */
  dispose() {
    this.group.parent?.remove(this.group);
    disposeTree(this.group);
    if (this.shadow) { this.shadow.parent?.remove(this.shadow); disposeTree(this.shadow); }
    if (this._goal) this._goal = null; // pending goTo never resolves (like chapter.wait after dispose)
  }
}
