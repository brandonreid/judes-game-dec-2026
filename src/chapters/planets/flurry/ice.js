// IcePlayer: the kit's SpherePlayer plus ice sliding. Off the ice it IS the kit player (super.update),
// so snow feels exactly like every other planet. On a rink Pip keeps a velocity vector:
//   ↑ pushes along where Pip faces (4 m/s²), ↓ brakes / pushes back, no key = glide (slows 1.5 m/s²),
//   top speed 8 m/s. ←/→ turn Pip instantly; the slide bends toward the new facing only while
//   pushing (a gentle "grip"), so it takes a moment to follow. Bumping a prop bounces you off it.
//   Jumping from the ice keeps the momentum until you land.
import * as THREE from 'three';
import { SpherePlayer, angDist, projectTangent } from '../../shared/sphere/index.js';
import { rand } from '../../../engine/fx.js';

export const ICE = { accel: 4, decel: 1.5, max: 8, back: 3.2, grip: 1.4, bounce: 0.35 };

const _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _pre = new THREE.Vector3(), _n = new THREE.Vector3();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _d = new THREE.Vector3();

export class IcePlayer extends SpherePlayer {
  /** rinks: [{ dir, rad, hole = 0 }] (hole = snowy island radius in the middle) */
  constructor(chapter, pip, world, { rinks = [], ...opts } = {}) {
    super(chapter, pip, world, opts);
    this.rinks = rinks;
    this.vel = new THREE.Vector3();
    this.sliding = false;
    this.thrusting = false;
    this._wheeCool = 0;
    this._scrapeT = 0;
    this.onEnterIce = null;  // (rink) => {}
    this.onLeaveIce = null;  // (speed) => {}
    this.onWhee = null;      // () => {}
  }

  rinkAt(up) {
    for (const r of this.rinks) {
      const d = angDist(up, r.dir) * this.world.R;
      if (d < r.rad - 0.05 && d > (r.hole || 0)) return r;
    }
    return null;
  }

  get slideSpeed() { return this.sliding ? this.vel.length() : 0; }

  update(dt, control) {
    const b = this.body;
    this._wheeCool -= dt;
    const rink = b.h < 0.3 ? this.rinkAt(b.up) : null;
    const airSlide = this.sliding && !b.grounded;
    if (!rink && !airSlide) {
      if (this.sliding) this._leave();
      super.update(dt, control);
      return;
    }
    if (!this.sliding) this._enter(rink);
    this._slide(dt, control);
  }

  idle(dt) {
    this.vel.multiplyScalar(Math.exp(-8 * dt));
    if (this.sliding) { this.sliding = false; this.body.speed = 0; }
    super.idle(dt);
  }

  teleport(dir, fwd = null) {
    this.vel.set(0, 0, 0);
    this.sliding = false;
    super.teleport(dir, fwd);
  }

  _enter(rink) {
    const b = this.body;
    this.sliding = true;
    this.vel.copy(b.fwd).multiplyScalar(b.speed);
    this.onEnterIce?.(rink);
  }

  _leave() {
    const b = this.body;
    this.sliding = false;
    const sp = this.vel.length();
    // hand the slide back to normal walking (the kit damps it to walking speed right away)
    b.speed = THREE.MathUtils.clamp(this.vel.dot(b.fwd), -this.T.back, ICE.max);
    if (sp > 3 && b.grounded) {
      b.worldPos(this.world, 0.15, _v);
      this.ch.particles.burst(_v, { count: 10, color: [0xffffff, 0xdff2ff], speed: 2.5, size: 0.35, life: 0.45, drag: 0.1 });
      this.ch.game.audio.noise({ dur: 0.18, vol: 0.1, filterFreq: 700, type: 'lowpass' });
    }
    this.vel.set(0, 0, 0);
    this.onLeaveIce?.(sp);
  }

  _slide(dt, control) {
    const inp = this.ch.game.input, b = this.body, T = this.T, W = this.world;
    b.jumped = false;
    const ax = control ? inp.axis() : { x: 0, y: 0 };
    let turn = -ax.x * T.turn * dt;
    if (control && inp.mouse.dx) turn -= inp.mouse.dx * T.mouseTurn;
    b.turn(turn);
    if (ax.x || ax.y) this.usedKeys = true;

    // thrust / glide (only with your feet on the ice)
    this.thrusting = b.grounded && ax.y !== 0;
    if (b.grounded) {
      if (ax.y > 0) {
        this.vel.addScaledVector(b.fwd, ICE.accel * ax.y * dt);
        const sp = this.vel.length();
        if (sp > 0.3) { // gentle grip: the slide bends toward where Pip faces
          _d.copy(this.vel).divideScalar(sp).lerp(b.fwd, 1 - Math.exp(-ICE.grip * ax.y * dt)).normalize();
          this.vel.copy(_d).multiplyScalar(sp);
        }
      } else if (ax.y < 0) {
        this.vel.addScaledVector(b.fwd, ICE.back * ax.y * dt);
      } else {
        const sp = this.vel.length();
        if (sp > 0) this.vel.multiplyScalar(Math.max(0, sp - ICE.decel * dt) / sp);
      }
      const sp = this.vel.length();
      if (sp > ICE.max) this.vel.multiplyScalar(ICE.max / sp);
    }

    // move along the velocity (rotate up, fwd and vel together: exact on the sphere)
    const prevH = b.h;
    const sp = this.vel.length();
    if (sp > 1e-4) {
      _ax.crossVectors(b.up, this.vel).normalize();
      _q.setFromAxisAngle(_ax, (sp * dt) / (W.R + b.h));
      b.up.applyQuaternion(_q).normalize();
      b.fwd.applyQuaternion(_q);
      this.vel.applyQuaternion(_q);
      projectTangent(b.fwd, b.up);
      const l = this.vel.length();
      projectTangent(this.vel, b.up).multiplyScalar(l);
    }

    // jump (same buffer + coyote as the kit)
    if (control && inp.pressed('Jump')) this.jumpBuf = T.buffer;
    this.jumpBuf -= dt;
    this.coyote = b.grounded ? T.coyote : this.coyote - dt;
    if (this.jumpBuf > 0 && this.coyote > 0) this.jump(T.jump);
    else this.airJump(control);

    // physics + bounce off anything we slid into
    _pre.copy(b.up);
    const ev = b.physics(dt, W, prevH, { gravity: T.gravity, height: T.height, rad: T.radius });
    _n.subVectors(b.up, _pre);
    if (_n.lengthSq() > 1e-12) {
      projectTangent(_n, b.up);
      const vn = this.vel.dot(_n);
      if (vn < 0) {
        this.vel.addScaledVector(_n, -(1 + ICE.bounce) * vn);
        if (vn < -2) {
          this.ch.game.audio.sfx('thud', { pitch: 1.4, vol: 0.6 });
          this.pip.squash(0.25);
          this.ch.game.shake(0.06, 0.12);
        }
      }
    }
    if (ev?.type === 'land') this._land(ev.impact);
    else if (ev?.type === 'bounce') this._bounce(ev.solid);

    // Pip's look: a little skate-waddle while pushing, a still glide otherwise
    b.speed = this.thrusting ? 2.2 : 0;
    this._fx(dt, this.vel.length());
  }

  _fx(dt, sp) {
    const b = this.body, ch = this.ch, a = ch.game.audio;
    if (!b.grounded) return;
    // ice spray from the feet
    if (sp > 1.2 && Math.random() < dt * (10 + sp * 5)) {
      b.worldPos(this.world, 0.08, _v).addScaledVector(b.up, 0);
      _v2.copy(this.vel).multiplyScalar(-0.25).addScaledVector(b.up, rand(0.8, 1.8));
      _v2.addScaledVector(_d.crossVectors(b.up, this.vel).normalize(), rand(-1.2, 1.2));
      ch.particles.emit(_v, { vel: _v2, size: rand(0.12, 0.24), life: rand(0.3, 0.55), color: Math.random() < 0.6 ? 0xffffff : 0xbfe6ff, drag: 0.2 });
    }
    // skate scrape (soft hiss that rises with speed)
    this._scrapeT -= dt;
    if (sp > 1.5 && this._scrapeT <= 0) {
      this._scrapeT = 0.16;
      a.noise({ dur: 0.18, vol: 0.012 + Math.min(1, sp / 8) * 0.03, filterFreq: 2600 + sp * 250, type: 'highpass' });
    }
    // wheee!
    if (sp > 5.5 && this._wheeCool <= 0) {
      this._wheeCool = 3.2;
      a.tone({ freq: 520, slideTo: 1180, dur: 0.32, type: 'triangle', vol: 0.12 });
      a.tone({ freq: 1180, slideTo: 760, dur: 0.45, type: 'triangle', vol: 0.1, delay: 0.3 });
      a.tone({ freq: 1560, slideTo: 2300, dur: 0.25, type: 'sine', vol: 0.04, delay: 0.05 });
      this.pip.squash(-0.15);
      this.onWhee?.();
    }
  }
}
