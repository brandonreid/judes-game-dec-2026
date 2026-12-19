// ChaseCam: Chapter 4's chase camera, in Pip's local frame. The camera's "up" is a smoothed copy
// of Pip's up vector (never world Y), so walking over the poles never flips it. It shortens its boom
// when a tall prop is behind Pip and never dips under a floor-like prop (mushroom caps, canopies).
//
//   const cam = new ChaseCam(chapter.camera, world, player.body);
//   cam.update(dt, input)         // every frame; pass game.input to let mouse Y / right stick tilt it (or null)
//   cam.snap()                    // jump straight to the chase pose (after a teleport)
//   cam.focus(point, { dur: 1.2, dist: 6, height: 2.5 })   // cutscene: look at a world point and HOLD
//        point may be a Vector3 or a function returning one (tracked every frame, e.g. a flying friend)
//   cam.release(1.2)              // smoothly glide back to the chase camera
//   cam.setPose({ pos, up, look })// fully manual for one frame (intros). Call each frame instead of update().
//   cam.chasePose(dt, snap)       // the live chase pose (without applying it)
import * as THREE from 'three';
import { damp, clamp } from '../../../engine/fx.js';
import { projectTangent } from './math.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const pose = () => ({ pos: new THREE.Vector3(), up: new THREE.Vector3(), look: new THREE.Vector3() });

export class ChaseCam {
  constructor(camera, world, body, { dist = 6.3, height = 3 } = {}) {
    this.camera = camera;
    this.world = world;
    this.body = body;
    this.baseDist = dist;
    this.baseHeight = height;
    this.pitch = 0;          // mouse-Y tilt (-1.6 .. 4.5)
    this.up = body.up.clone();
    this.fwd = body.fwd.clone();
    this.h = body.h;
    this.dist = dist;
    this.fwdOverride = null; // optional tangent to look along instead of Pip's fwd
    this.P = pose();
    this._tween = null;
    this._out = pose();
  }

  get busy() { return !!this._tween; }

  snap() { this.chasePose(0, true); this._apply(this.P); }

  chasePose(dt, snap = false) {
    const b = this.body, W = this.world, R = W.R;
    const kU = snap ? 1 : 1 - Math.exp(-5 * dt);
    const kF = snap ? 1 : 1 - Math.exp(-3.2 * dt);
    this.up.lerp(b.up, kU).normalize();
    const wantF = this.fwdOverride || b.fwd;
    // exactly opposite (instant 180° turn): nudge sideways so the lerp swings around instead of sticking
    if (this.fwd.dot(wantF) < -0.97) this.fwd.add(_v.crossVectors(this.up, wantF).multiplyScalar(0.3));
    this.fwd.lerp(wantF, kF);
    projectTangent(this.fwd, this.up);
    this.h = snap ? b.h : damp(this.h, b.h, b.h > this.h ? 3 : 6, dt);
    const height = this.baseHeight + this.pitch;
    // shorten the boom if a wall-like prop is behind Pip
    let want = this.baseDist;
    const base = _v.copy(this.up).multiplyScalar(R + this.h);
    for (let i = 0; i < 4; i++) {
      _v2.copy(base).addScaledVector(this.up, height).addScaledVector(this.fwd, -want);
      if (!W.camBlocked(_v2)) break;
      want -= 1.3;
    }
    this.dist = snap ? want : damp(this.dist, want, want < this.dist ? 10 : 2, dt);
    const P = this.P;
    P.pos.copy(base).addScaledVector(this.up, height).addScaledVector(this.fwd, -this.dist);
    // never go under a floor-like prop
    const cd = _v2.copy(P.pos).normalize();
    const alt = P.pos.length() - R;
    const gt = W.groundAt(cd, alt).top;
    if (alt < gt + 0.8) P.pos.addScaledVector(cd, gt + 0.8 - alt);
    P.up.copy(this.up);
    P.look.copy(base).addScaledVector(this.up, 1.1 - this.pitch * 0.25).addScaledVector(this.fwd, 2.5);
    return P;
  }

  update(dt, input = null) {
    if (input?.mouse.dy) this.pitch = clamp(this.pitch + input.mouse.dy * 0.012, -1.6, 4.5);
    const P = this.chasePose(dt);
    const T = this._tween;
    if (!T) { this._apply(P); return; }
    T.t += dt;
    const k = smooth(T.t / T.dur);
    const to = T.to ? this._focusPose(T) : P;
    const out = this._out;
    out.pos.lerpVectors(T.from.pos, to.pos, k);
    out.up.lerpVectors(T.from.up, to.up, k).normalize();
    out.look.lerpVectors(T.from.look, to.look, k);
    this._apply(out);
    if (T.t >= T.dur && !T.hold) this._tween = null;
  }

  /** Look at a world point (or a function returning one) and hold until release(). */
  focus(point, { dur = 1.2, dist = 6, height = 2.5, side = 0, look = 0.6 } = {}) {
    const p0 = typeof point === 'function' ? point() : point;
    const up = p0.clone().normalize();
    // come from the side the camera is already on, so it doesn't swing around the planet
    const toCam = _v.copy(this.camera.position).sub(p0);
    projectTangent(toCam, up);
    const sideV = _v2.crossVectors(up, toCam).normalize();
    const pos = p0.clone().addScaledVector(up, height).addScaledVector(toCam, dist).addScaledVector(sideV, side);
    this._tween = { from: this.currentPose(), t: 0, dur, hold: true, to: { pos, up, look: new THREE.Vector3() }, point, lookLift: look };
    return this;
  }

  /** Glide back to the chase camera. */
  release(dur = 1.2) {
    this._tween = { from: this.currentPose(), t: 0, dur, hold: false, to: null };
  }

  _focusPose(T) {
    const p = typeof T.point === 'function' ? T.point() : T.point;
    T.to.look.copy(p).addScaledVector(T.to.up, T.lookLift);
    return T.to;
  }

  /** Manual pose for this frame (cancels focus). */
  setPose(P) { this._tween = null; this._apply(P); }

  currentPose() {
    const p = pose();
    p.pos.copy(this.camera.position);
    p.up.copy(this.camera.up);
    this.camera.getWorldDirection(p.look);
    p.look.multiplyScalar(10).add(p.pos);
    return p;
  }

  _apply(P) {
    this.camera.position.copy(P.pos);
    this.camera.up.copy(P.up);
    this.camera.lookAt(P.look);
  }
}
