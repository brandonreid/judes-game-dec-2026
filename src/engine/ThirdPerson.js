// Third-person platformer controller + follow camera, shared by the on-foot chapters.
//
// World collision = a list of axis-aligned boxes ("colliders"). That is cheap, robust,
// and fits a game built from boxes. A collider is:
//   { box: THREE.Box3,               // required, world-space
//     delta?: THREE.Vector3,          // moving platforms: set to this frame's movement; riders are carried
//     bounce?: number,                // trampoline: launch velocity when landed on
//     onLand?: (ctrl) => void,        // called once when the player lands on it
//     onTouch?: (ctrl) => void,       // called every frame the player overlaps/touches it
//     solid?: false,                  // trigger only (no blocking), still fires onTouch
//     enabled?: false }               // skipped entirely
// helper: boxCollider(mesh) builds one from a mesh's world bounding box.
//
//   const ctrl = new CharacterController({ position: new Vector3(0,0,0), colliders });
//   const cam  = new FollowCamera(camera, input, { distance: 6 });
//   update(dt) {
//     const ev = ctrl.update(dt, input, cam.yaw);   // ev = { jumped, doubleJumped, landed, landSpeed }
//     cam.update(dt, ctrl.position, ctrl);
//     hero.group.position.copy(ctrl.position); hero.group.rotation.y = ctrl.facing;
//     hero.update(dt, { speed: ctrl.horizontalSpeed, grounded: ctrl.grounded, vy: ctrl.velocity.y });
//     hero.setShadow(ctrl.groundBelow());
//   }
import * as THREE from 'three';
import { clamp, damp, dampAngle } from './fx.js';

export function boxCollider(mesh, extra = {}) {
  mesh.updateWorldMatrix(true, false);
  return { box: new THREE.Box3().setFromObject(mesh), mesh, ...extra };
}

const _pBox = new THREE.Box3();
const EPS = 1e-4;
/** Strict overlap: boxes that merely touch (standing on a floor, flush against a wall) don't count. */
function overlaps(a, b) {
  return a.min.x < b.max.x - EPS && a.max.x > b.min.x + EPS &&
         a.min.y < b.max.y - EPS && a.max.y > b.min.y + EPS &&
         a.min.z < b.max.z - EPS && a.max.z > b.min.z + EPS;
}
const _v = new THREE.Vector3();
const _hit = new THREE.Vector3();

export class CharacterController {
  constructor({
    position = new THREE.Vector3(),
    colliders = [],
    radius = 0.32,
    height = 0.95,
    walkSpeed = 6.5,
    accel = 55,
    decel = 45,
    airAccel = 28,
    gravity = -32,
    jumpVelocity = 11.5,
    maxJumps = 2,            // 2 = double jump
    doubleJumpVelocity = 10.5,
    coyoteTime = 0.12,
    jumpBuffer = 0.14,
    maxFall = -38,
    stepHeight = 0.32,
    jumpCutMultiplier = 0.5, // releasing Space early = shorter jump
    glideFallSpeed = 0,      // >0 enables glide: hold Space while falling caps fall speed (Ch2: 2.5)
    stableInputFrame = true, // keep the held direction steady while the camera auto-swings
  } = {}) {
    this.stableInputFrame = stableInputFrame;
    this._frameDir = null;
    this._frameYaw = 0;
    Object.assign(this, { radius, height, walkSpeed, accel, decel, airAccel, gravity, jumpVelocity, maxJumps,
      doubleJumpVelocity, coyoteTime, jumpBuffer, maxFall, stepHeight, jumpCutMultiplier, glideFallSpeed });
    this.gliding = false;
    this.position = position.clone();
    this.velocity = new THREE.Vector3();
    this.colliders = colliders;
    this.grounded = false;
    this.ground = null;          // collider currently stood on
    this.facing = 0;             // yaw, radians (hero local +Z forward)
    this.speedMultiplier = 1;    // e.g. 0.5 while sneaking
    this.controlsEnabled = true; // false = no input (cutscenes); physics still runs
    this.frozen = false;         // true = no physics either
    this._coyote = 0;
    this._buffer = 0;
    this._jumpsUsed = 0;
    this._jumpHeld = false;
    this.horizontalSpeed = 0;
  }

  teleport(p, facing = null) {
    this.position.copy(p);
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.ground = null;
    if (facing !== null) this.facing = facing;
  }

  /** World-space AABB of the player at its current position. */
  getBox(target = _pBox) {
    const r = this.radius;
    target.min.set(this.position.x - r, this.position.y, this.position.z - r);
    target.max.set(this.position.x + r, this.position.y + this.height, this.position.z + r);
    return target;
  }

  _inputFrameYaw(ax, ay, cameraYaw, input) {
    if (!this.stableInputFrame) return cameraYaw;
    if (!ax && !ay) { this._frameDir = null; this._frameYaw = cameraYaw; return cameraYaw; }
    const dir = Math.atan2(ax, ay);
    const looking = input && (input.mouse.dx || input.mouse.dy || input.isDown('KeyQ') || (input.isDown('KeyE') && !input.pad?.held.has('KeyE')));
    let changed = this._frameDir === null || this._frameDir === undefined;
    if (!changed) {
      let d = Math.abs(dir - this._frameDir) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      changed = d > 0.5; // ~30°: a new direction (analog sticks can wiggle a little within it)
    }
    if (changed || looking) { this._frameDir = dir; this._frameYaw = cameraYaw; }
    return this._frameYaw;
  }

  /** Height of the highest solid surface directly below the player (or null). Use for Pip's blob shadow. */
  groundBelow(maxDist = 60) {
    const r = this.radius * 0.5;
    let best = null;
    for (const c of this.colliders) {
      if (c.enabled === false || c.solid === false) continue;
      const b = c.box;
      if (this.position.x + r < b.min.x || this.position.x - r > b.max.x) continue;
      if (this.position.z + r < b.min.z || this.position.z - r > b.max.z) continue;
      const top = b.max.y;
      if (top <= this.position.y + 0.01 && this.position.y - top <= maxDist && (best === null || top > best)) best = top;
    }
    return best;
  }

  /** Programmatic launch (springs, wind, moon blow...). */
  launch(vel) {
    this.velocity.copy(vel);
    this.grounded = false;
    this.ground = null;
    this._coyote = 0;
    this._jumpsUsed = 1;
  }

  update(dt, input, cameraYaw = 0) {
    const ev = { jumped: false, doubleJumped: false, landed: false, landSpeed: 0 };
    if (this.frozen) return ev;

    // --- carried by moving platform
    if (this.grounded && this.ground?.delta) this.position.add(this.ground.delta);

    // --- input -> wish direction (camera-relative)
    let ax = 0, ay = 0;
    if (this.controlsEnabled && input) ({ x: ax, y: ay } = input.axis());
    // Stable input frame: while the same direction is held, keep using the camera yaw from when it
    // was pressed. That way a camera that swings behind the player doesn't make "left" keep turning
    // (no running in circles). Re-captured when the direction changes, input stops, or the player
    // looks around manually (mouse / right stick / Q,E).
    const inputYaw = this._inputFrameYaw(ax, ay, cameraYaw, input);
    const fx = -Math.sin(inputYaw), fz = -Math.cos(inputYaw);
    const rx = Math.cos(inputYaw), rz = -Math.sin(inputYaw);
    const wx = rx * ax + fx * ay, wz = rz * ax + fz * ay;
    const wishLen = Math.hypot(wx, wz);
    const maxSpeed = this.walkSpeed * this.speedMultiplier;

    const a = this.grounded ? (wishLen > 0.01 ? this.accel : this.decel) : this.airAccel;
    const targetVx = wx * maxSpeed, targetVz = wz * maxSpeed;
    // move velocity toward target at rate a
    const dvx = targetVx - this.velocity.x, dvz = targetVz - this.velocity.z;
    const dvl = Math.hypot(dvx, dvz);
    const maxDv = a * dt;
    if (!this.grounded && wishLen < 0.01) {
      // keep momentum in the air when no input
    } else if (dvl <= maxDv) {
      this.velocity.x = targetVx; this.velocity.z = targetVz;
    } else {
      this.velocity.x += (dvx / dvl) * maxDv; this.velocity.z += (dvz / dvl) * maxDv;
    }
    if (wishLen > 0.01) this.facing = dampAngle(this.facing, Math.atan2(wx, wz), 14, dt);

    // --- jumping
    this._coyote = this.grounded ? this.coyoteTime : this._coyote - dt;
    this._buffer -= dt;
    if (this.controlsEnabled && input?.pressed('Jump')) this._buffer = this.jumpBuffer;
    const jumpHeld = this.controlsEnabled && input?.isDown('Jump');

    if (this._buffer > 0) {
      if (this._coyote > 0) {
        this.velocity.y = this.jumpVelocity;
        this._coyote = 0; this._buffer = 0; this._jumpsUsed = 1;
        this.grounded = false; this.ground = null;
        this._jumpHeld = true;
        ev.jumped = true;
      } else if (this._jumpsUsed < this.maxJumps) {
        this.velocity.y = this.doubleJumpVelocity;
        this._buffer = 0; this._jumpsUsed = Math.max(2, this._jumpsUsed + 1);
        this._jumpHeld = true;
        ev.doubleJumped = true;
      }
    }
    // variable jump height
    if (this._jumpHeld && !jumpHeld && this.velocity.y > 0) {
      this.velocity.y *= this.jumpCutMultiplier;
      this._jumpHeld = false;
    }
    if (this.velocity.y <= 0) this._jumpHeld = false;

    // --- gravity (+ glide)
    this.velocity.y = Math.max(this.maxFall, this.velocity.y + this.gravity * dt);
    this.gliding = false;
    if (this.glideFallSpeed > 0 && !this.grounded && jumpHeld && this.velocity.y < -this.glideFallSpeed) {
      this.velocity.y = -this.glideFallSpeed;
      this.gliding = true;
    }

    // --- integrate per axis with collision
    const wasGrounded = this.grounded;
    const fallSpeed = -this.velocity.y;
    this.grounded = false;
    const prevGround = this.ground;
    this.ground = null;

    this._moveAxis('x', this.velocity.x * dt, wasGrounded);
    this._moveAxis('z', this.velocity.z * dt, wasGrounded);
    this._moveAxis('y', this.velocity.y * dt, wasGrounded);

    // ground probe: stay grounded on tiny gaps / when walking down steps
    if (!this.grounded && wasGrounded && this.velocity.y <= 0) {
      const g = this._probeGround(this.stepHeight + 0.05);
      if (g) { this.position.y = g.box.max.y; this.velocity.y = 0; this.grounded = true; this.ground = g.col; }
    }

    if (this.grounded) {
      this._jumpsUsed = 0;
      if (!wasGrounded) {
        ev.landed = true; ev.landSpeed = fallSpeed;
        if (this.ground?.onLand) this.ground.onLand(this);
      }
      if (this.ground?.bounce) {
        this.velocity.y = this.ground.bounce;
        this.grounded = false;
        this._jumpsUsed = 1;
        ev.bounced = true;
      }
    }
    if (prevGround !== this.ground && !this.grounded) { /* left ground */ }

    // triggers
    this.getBox(_pBox).expandByScalar(0.02);
    for (const c of this.colliders) {
      if (c.enabled === false || !c.onTouch) continue;
      if (_pBox.intersectsBox(c.box)) c.onTouch(this);
    }

    this.horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    return ev;
  }

  _moveAxis(axis, amount, wasGrounded) {
    if (amount === 0) return;
    this.position[axis] += amount;
    const box = this.getBox(_pBox);
    for (const c of this.colliders) {
      if (c.enabled === false || c.solid === false) continue;
      const b = c.box;
      if (!overlaps(box, b)) continue;
      if (axis === 'y') {
        if (amount < 0) {
          this.position.y = b.max.y; this.velocity.y = 0; this.grounded = true; this.ground = c;
        } else {
          this.position.y = b.min.y - this.height; this.velocity.y = 0;
        }
      } else {
        // step up onto low obstacles (stairs, curbs)
        const stepUp = b.max.y - this.position.y;
        if (wasGrounded && stepUp > 0 && stepUp <= this.stepHeight && this._fitsAt(b.max.y + 0.001)) {
          this.position.y = b.max.y + 0.001;
        } else if (amount > 0) {
          this.position[axis] = b.min[axis] - this.radius - 0.0001; this.velocity[axis] = 0;
        } else {
          this.position[axis] = b.max[axis] + this.radius + 0.0001; this.velocity[axis] = 0;
        }
      }
      this.getBox(box);
    }
  }

  _fitsAt(y) {
    const oy = this.position.y;
    this.position.y = y;
    const box = this.getBox(new THREE.Box3());
    this.position.y = oy;
    for (const c of this.colliders) {
      if (c.enabled === false || c.solid === false) continue;
      if (overlaps(box, c.box)) return false;
    }
    return true;
  }

  _probeGround(dist) {
    const r = this.radius * 0.9;
    let best = null;
    for (const c of this.colliders) {
      if (c.enabled === false || c.solid === false) continue;
      const b = c.box;
      if (this.position.x + r < b.min.x || this.position.x - r > b.max.x) continue;
      if (this.position.z + r < b.min.z || this.position.z - r > b.max.z) continue;
      const gap = this.position.y - b.max.y;
      if (gap >= -0.001 && gap <= dist && (!best || b.max.y > best.box.max.y)) best = { box: b, col: c };
    }
    return best;
  }
}

// ---------------------------------------------------------------------------
// FollowCamera: orbit camera behind the player. Mouse (pointer lock) or drag to look.
// Gently swings behind the player while they run and the mouse is idle.
//   cam.occluders = [meshes]  -> camera pulls in instead of going through walls
export class FollowCamera {
  constructor(camera, input, {
    distance = 6.5, minDistance = 2.5, maxDistance = 10,
    pitch = 0.38, minPitch = -0.15, maxPitch = 1.25,
    lookHeight = 0.9, sensitivity = 0.0028, autoAlign = 1.4,
    lag = 10, occluders = [], collideWithWorld = true,
  } = {}) {
    this.collideWithWorld = collideWithWorld; // uses the controller's collider boxes (see update(dt, pos, ctrl))
    Object.assign(this, { camera, input, distance, minDistance, maxDistance, pitch, minPitch, maxPitch,
      lookHeight, sensitivity, autoAlign, lag, occluders });
    this.yaw = 0;
    this.defaultPitch = pitch;
    this._swingDir = 0;
    this.target = new THREE.Vector3();
    this._idle = 10;
    this._ray = new THREE.Raycaster();
    this._curDist = distance;
    this.enabled = true; // false = leave camera alone (cutscenes)
  }

  /** Snap behind a facing (radians) immediately. */
  snap(pos, facing = this.yaw) {
    this.yaw = facing + Math.PI;
    this.target.copy(pos).y += this.lookHeight;
    this._place(1);
  }

  update(dt, pos, ctrl = null) {
    if (!this.enabled) return;
    const m = this.input.mouse;
    if (m.dx || m.dy) {
      this.yaw -= m.dx * this.sensitivity;
      this.pitch = clamp(this.pitch + m.dy * this.sensitivity, this.minPitch, this.maxPitch);
      this._idle = 0;
    } else this._idle += dt;
    if (m.wheel) this.distance = clamp(this.distance + m.wheel * 0.6, this.minDistance, this.maxDistance);
    // Q/E rotate as a no-mouse fallback
    if (this.input.isDown('KeyQ')) { this.yaw += dt * 2.2; this._idle = 0; }
    if (this.input.isDown('KeyE') && !this.input.pad?.held.has('KeyE')) { this.yaw -= dt * 2.2; this._idle = 0; }

    // Auto-swing: when the player is moving and not looking around by hand, the camera glides
    // around to sit behind them (keyboard-only players never need the mouse). Faster when running
    // at full speed; a full turn-around takes about a second.
    if (ctrl && this.autoAlign > 0 && this._idle > 0.6 && ctrl.horizontalSpeed > 0.8) {
      const k = Math.min(1, ctrl.horizontalSpeed / Math.max(1, ctrl.walkSpeed * ctrl.speedMultiplier));
      const target = ctrl.facing + Math.PI;
      // when turning all the way around, keep swinging the same way instead of dithering
      let d = ((target - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      if (Math.abs(d) > 2.6 && this._swingDir) d = this._swingDir * Math.abs(d);
      this._swingDir = Math.sign(d) || this._swingDir || 1;
      this.yaw += d * (1 - Math.exp(-this.autoAlign * 1.5 * k * dt));
      // ease back to the default height too
      this.pitch = damp(this.pitch, this.defaultPitch, 0.8 * k, dt);
    } else if (ctrl && ctrl.horizontalSpeed <= 0.8) {
      this._swingDir = 0;
    }

    _v.copy(pos); _v.y += this.lookHeight;
    this.target.x = damp(this.target.x, _v.x, this.lag, dt);
    this.target.z = damp(this.target.z, _v.z, this.lag, dt);
    this.target.y = damp(this.target.y, _v.y, this.lag * 0.6, dt);
    this._colliders = ctrl && this.collideWithWorld ? ctrl.colliders : null;
    this._place(dt);
  }

  _place(dt) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);
    let dist = this.distance;
    if (this.occluders.length) {
      this._ray.set(this.target, dir);
      this._ray.far = this.distance;
      const hit = this._ray.intersectObjects(this.occluders, false)[0];
      if (hit) dist = Math.max(0.8, hit.distance - 0.3);
    }
    // don't back into walls/houses: ray vs the level's solid collision boxes (cheap AABB tests)
    if (this._colliders) {
      const ray = this._ray.ray;
      ray.origin.copy(this.target); ray.direction.copy(dir);
      for (const c of this._colliders) {
        if (c.enabled === false || c.solid === false || c.box.containsPoint(this.target)) continue;
        if (ray.intersectBox(c.box, _hit)) {
          const d = _hit.distanceTo(this.target);
          if (d < dist) dist = Math.max(0.8, d - 0.35);
        }
      }
    }
    // pull in fast, ease out slowly
    this._curDist = dist < this._curDist ? dist : damp(this._curDist, dist, 4, dt);
    this.camera.position.copy(this.target).addScaledVector(dir, this._curDist);
    this.camera.lookAt(this.target);
  }
}
