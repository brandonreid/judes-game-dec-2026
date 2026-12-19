// SpherePlayer: Pip walking on a tiny planet. Same feel and tuning as Chapter 4.
//
//   const player = new SpherePlayer(chapter, pip, world, { up: spawnDir, fwd: spawnFwd });
//   player.update(dt, control)   // input (when control is true) + physics + footsteps/sparkles
//   player.updateVisual(dt)      // orient StarHero on the sphere, animate it, put the blob shadow on the ground
//   player.teleport(dir, fwd)
//   player.body                  // SphereBody: up, fwd, h, vh, speed, grounded, ground, jumped
//   player.center(out)           // world position of Pip's middle (use for pickups / distances)
//   player.onJump / onLand(impact) / onBounce(solid)   // optional extra hooks (sounds & squash are built in)
//
// Controls: ↑/↓ (or W/S, or left stick) walk, ←/→ turn, mouse / right stick X turns too,
// Space jumps (with coyote time + a jump buffer). Mouse Y / right stick Y is read by the ChaseCam.
import * as THREE from 'three';
import { PALETTE, damp, rand } from '../../../engine/fx.js';
import { SphereBody, GRAVITY } from './world.js';
import { frameQuat, projectTangent } from './math.js';

export const TUNING = {
  walk: 6, back: 4.5, turn: (150 * Math.PI) / 180, jump: 8, doubleJump: 7.5, gravity: GRAVITY,
  coyote: 0.1, buffer: 0.13, mouseTurn: 0.0026,
  height: 0.9, radius: 0.35,
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class SpherePlayer {
  constructor(chapter, pip, world, { up, fwd = null, tuning = {} } = {}) {
    this.ch = chapter;
    this.pip = pip;
    this.world = world;
    this.T = { ...TUNING, ...tuning };
    this.body = new SphereBody(up, fwd);
    this.jumpBuf = 0;
    this.coyote = 0;
    this.stepT = 0;
    this.usedKeys = false;
    this.glow = 0.92;       // StarHero glow (Shift brightens it)
    this.onJump = null; this.onLand = null; this.onBounce = null;
  }

  center(out = new THREE.Vector3()) { return this.body.worldPos(this.world, 0.5, out); }

  update(dt, control) {
    const inp = this.ch.game.input, b = this.body, T = this.T;
    b.jumped = false;
    const ax = control ? inp.axis() : { x: 0, y: 0 };
    let turn = -ax.x * T.turn * dt;
    if (control && inp.mouse.dx) turn -= inp.mouse.dx * T.mouseTurn;
    b.turn(turn);
    if (ax.x || ax.y) this.usedKeys = true;

    const target = ax.y > 0 ? ax.y * T.walk : ax.y * T.back;
    b.speed = damp(b.speed, target, b.grounded ? 12 : 5, dt);
    const prevH = b.h;
    if (Math.abs(b.speed) > 0.001) b.move(b.speed * dt, this.world);

    // jump (with a little buffer + coyote time)
    if (control && inp.pressed('Jump')) this.jumpBuf = T.buffer;
    this.jumpBuf -= dt;
    this.coyote = b.grounded ? T.coyote : this.coyote - dt;
    if (this.jumpBuf > 0 && this.coyote > 0) this.jump(T.jump);
    else this.airJump(control);

    const ev = b.physics(dt, this.world, prevH, { gravity: T.gravity, height: T.height, rad: T.radius });
    if (ev?.type === 'land') this._land(ev.impact);
    else if (ev?.type === 'bounce') this._bounce(ev.solid);

    // footsteps + star sparkles
    const moving = Math.abs(b.speed) > 1;
    if (b.grounded && moving) {
      this.stepT -= dt;
      if (this.stepT <= 0) { this.stepT = 0.3; this.ch.game.audio.sfx('step', { pitch: rand(0.9, 1.2) }); }
    }
    if (moving && Math.random() < dt * 18) {
      b.worldPos(this.world, 0.5, _v).addScaledVector(b.fwd, -0.3);
      this.ch.particles.emit(_v, { vel: _v2.copy(b.up).multiplyScalar(0.6), size: 0.22, life: 0.5, color: PALETTE.starGlow });
    }
  }

  /** Start a jump now (also used for scripted hops). */
  jump(v = this.T.jump) {
    const b = this.body;
    b.vh = v; b.grounded = false; b.jumped = true;
    this.coyote = 0; this.jumpBuf = 0;
    this.ch.game.audio.sfx('jump');
    this.pip.squash(-0.25);
    this.onJump?.();
  }

  /**
   * Double jump: one extra jump in the air (like the rooftops in Chapter 2). Call right after the
   * ground-jump check; it only fires on a fresh press while airborne.
   */
  airJump(control) {
    const b = this.body;
    if (b.grounded) { this.airJumps = 1; return; }
    if (!control || !(this.airJumps > 0) || !this.ch.game.input.pressed('Jump') || this.coyote > 0) return;
    this.airJumps = 0;
    b.vh = Math.max(b.vh, this.T.doubleJump); b.jumped = true; this.jumpBuf = 0;
    this.ch.game.audio.sfx('doubleJump');
    this.pip.spin();
    this.pip.squash(-0.2);
    b.worldPos(this.world, 0.2, _v);
    this.ch.particles.burst(_v, { count: 14, color: [PALETTE.star, PALETTE.starGlow, 0xffffff], speed: 3, size: 0.3, life: 0.45, drag: 0.6 });
    this.onJump?.();
  }

  /** Physics only, no input (cutscenes): Pip slows down and settles on the ground. */
  idle(dt) {
    const b = this.body;
    b.jumped = false;
    b.speed = damp(b.speed, 0, 10, dt);
    const prevH = b.h;
    const ev = b.physics(dt, this.world, prevH, { gravity: this.T.gravity, height: this.T.height, rad: this.T.radius });
    if (ev?.type === 'land') this._land(ev.impact);
    else if (ev?.type === 'bounce') this._bounce(ev.solid);
  }

  _land(impact) {
    const b = this.body;
    if (impact > 4) {
      this.ch.game.audio.sfx('land');
      this.pip.squash(Math.min(0.4, impact * 0.03));
      b.worldPos(this.world, 0.1, _v);
      for (let i = 0; i < 8; i++) {
        _v2.copy(b.fwd).applyAxisAngle(b.up, (i / 8) * Math.PI * 2).multiplyScalar(2.2).addScaledVector(b.up, 0.6);
        this.ch.particles.emit(_v, { vel: _v2, size: 0.3, life: 0.4, color: 0xffffff, drag: 0.05 });
      }
    }
    this.onLand?.(impact);
  }

  _bounce(solid) {
    const a = this.ch.game.audio;
    a.tone({ freq: 170, slideTo: 520, dur: 0.25, type: 'sine', vol: 0.32 });
    a.tone({ freq: 340, slideTo: 1040, dur: 0.2, type: 'triangle', vol: 0.07, delay: 0.03 });
    this.pip.squash(-0.45);
    this.pip.spin();
    this.world.point(solid.dir, this.body.h, _v);
    this.ch.particles.burst(_v, { count: 14, color: [PALETTE.bounce, 0xffffff], speed: 4, size: 0.35, life: 0.5 });
    this.ch.game.shake(0.08, 0.15);
    this.onBounce?.(solid);
  }

  /** Put Pip on a spot (drops from a little height). */
  teleport(dir, fwd = null) {
    const b = this.body;
    b.up.copy(dir).normalize();
    if (fwd) b.fwd.copy(fwd);
    projectTangent(b.fwd, b.up);
    b.h = this.world.groundAt(b.up, 0).top + 0.3; b.vh = 0; b.grounded = false; b.speed = 0;
    this.world.collide(b, b.h, this.T.height, this.T.radius);
  }

  /** Orient + animate StarHero and lay its blob shadow on whatever is below. */
  updateVisual(dt, { glow = this.glow } = {}) {
    const b = this.body, pip = this.pip;
    b.worldPos(this.world, 0, pip.group.position);
    frameQuat(b.up, b.fwd, pip.group.quaternion);
    pip.update(dt, { speed: Math.abs(b.speed), grounded: b.grounded, vy: b.vh });
    pip.setGlow(glow);
    if (pip.shadow) {
      const hgt = Math.max(0, b.h - b.ground);
      pip.shadow.visible = hgt < 25;
      pip.shadow.position.y = -hgt + 0.04;
      const k = Math.max(0.35, 1 - hgt * 0.06);
      pip.shadow.scale.setScalar(k);
      pip.shadow.material.opacity = 0.45 * k;
    }
  }
}
