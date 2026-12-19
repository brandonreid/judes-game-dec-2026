// SphereWorld (a Sphere with collision "solids") + SphereBody (anything that walks on it).
// Same rules as Chapter 4 (ch4-planet.js / ch4/world.js), with the radius as a parameter.
//
// A solid is a vertical cylinder standing on the planet, in the local frame of its `dir`:
//   world.addSolid({ dir, rad, bottom = -1, top = 99, dome = 0, bounce = 0, camHeight })
//     rad     footprint radius (surface meters)
//     bottom  underside height. Raise it for canopies/caps you can walk UNDER (Pip bonks his head)
//     top     standing height. 99 = a wall you can't get on top of (trees, houses, posts)
//     dome    rounded top: the rim is `dome` meters lower than the center (mushroom caps)
//     bounce  launch speed when landed on (bounce pad; 18 is a big Chapter 4 boing)
//     camHeight  visual height used to pull the camera in (default: top, or 4 for walls)
//   world.addHill(dir, rad, H)     smooth walkable bump (cosine profile, H tall in the middle)
//
// Queries:
//   world.groundAt(up, h)          -> { top, solid } highest surface you can stand on from height h
//                                    (returns a SHARED object; copy what you need)
//   world.hillHeight(dir)          walkable ground height from hills only (for placing props)
//   world.blocked(dir, margin)     inside any non-hill solid's footprint?
//   world.freeSpotNear(dir, dist)  a nearby spot that isn't inside a solid
//   world.collide(body, prevH, height, rad)   push a body out of walls / bonk on undersides
//
// SphereBody: { up, fwd, h, vh, speed, grounded, ground, jumped }
//   body.move(meters, world)   walk forward (negative = back) along fwd
//   body.turn(radians)         turn left (+) / right (-) around up
//   body.physics(dt, world, prevH, opts) gravity + collisions + landing. Returns null or
//     { type: 'land', impact } | { type: 'bounce', solid }
import * as THREE from 'three';
import { Sphere, angDist, towards, tangentOf, projectTangent } from './math.js';

export const STEP = 0.5;   // you can step up onto things this tall without jumping
export const GRAVITY = 20;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ground = { top: 0, solid: null };

function hillTop(d, s) { return d >= s.rad ? 0 : s.H * (Math.cos((d / s.rad) * Math.PI) + 1) / 2; }

/** Height of a solid's top surface at surface-distance d from its center. */
export function topAt(s, d) {
  if (s.hill) return hillTop(d, s);
  if (!s.dome) return s.top;
  const k = Math.min(1, d / s.rad);
  return s.top - s.dome + s.dome * Math.sqrt(Math.max(0, 1 - k * k));
}

export class SphereWorld extends Sphere {
  constructor(radius) {
    super(radius);
    this.solids = [];
  }

  addSolid({ dir, rad = 1, bottom = -1, top = 99, dome = 0, bounce = 0, camHeight, name = '', ...rest }) {
    const s = { name, dir: dir.clone().normalize(), rad, bottom, top, dome, bounce, hill: false, ...rest };
    s.camHeight = camHeight ?? (top < 20 ? top : 4);
    this.solids.push(s);
    return s;
  }

  addHill(dir, rad = 5, H = 1.5, name = 'hill') {
    const s = { name, dir: dir.clone().normalize(), rad, H, hill: true, top: H, bottom: -1 };
    this.solids.push(s);
    return s;
  }

  removeSolid(s) { const i = this.solids.indexOf(s); if (i >= 0) this.solids.splice(i, 1); }

  topAt(s, d) { return topAt(s, d); }

  /** Highest walkable top under `up` that you can stand on from height h. Shared result object! */
  groundAt(up, h) {
    let top = 0, solid = null;
    const R = this.R;
    for (const s of this.solids) {
      const d = angDist(up, s.dir) * R;
      if (d >= s.rad) continue;
      const t = topAt(s, d);
      if ((s.hill || t <= h + STEP) && t > top) { top = t; solid = s; }
    }
    _ground.top = top; _ground.solid = solid;
    return _ground;
  }

  /** Walkable ground height from hills only (use it to sit props on hills). */
  hillHeight(dir) {
    let h = 0;
    for (const s of this.solids) if (s.hill) h = Math.max(h, hillTop(angDist(dir, s.dir) * this.R, s));
    return h;
  }

  /** Is dir inside any (non-hill) solid's footprint, plus margin? */
  blocked(dir, margin = 0) {
    for (const s of this.solids) {
      if (s.hill) continue;
      if (angDist(dir, s.dir) * this.R < s.rad + margin) return true;
    }
    return false;
  }

  /** A spot about `dist` m from `dir` that isn't inside a solid (tries a spiral). Returns a new dir. */
  freeSpotNear(dir, dist = 3, margin = 0.6) {
    for (let tries = 0; tries < 40; tries++) {
      const d = this.along(dir, tries * 45 + 10, dist + Math.floor(tries / 8) * 1.5);
      if (!this.blocked(d, margin)) return d;
    }
    return dir.clone();
  }

  /** Push a body out of the side of solids; bonk its head on undersides. */
  collide(b, prevH, height = 0.9, rad = 0.35) {
    const R = this.R;
    for (const s of this.solids) {
      if (s.hill) continue;
      const d = angDist(b.up, s.dir) * R;
      const reach = s.rad + rad;
      if (d >= reach) continue;
      const t = topAt(s, Math.min(d, s.rad));
      if (t <= b.h + STEP) continue;
      if (s.bottom >= b.h + height) continue;
      if (prevH + height <= s.bottom + 0.05 && d < s.rad) { b.h = s.bottom - height; b.vh = Math.min(0, b.vh); continue; }
      const away = d < 1e-4 ? tangentOf(s.dir, _v2) : towards(s.dir, b.up, _v2);
      this.walk(s.dir, away, reach + 0.002, b.up);
      projectTangent(b.fwd, b.up);
    }
  }

  /** Would a camera at world point p be inside a prop? (used to pull the chase camera in) */
  camBlocked(p) {
    const d = _v.copy(p).normalize();
    const alt = p.length() - this.R;
    for (const s of this.solids) {
      if (s.hill) continue;
      if (angDist(d, s.dir) * this.R < s.rad + 0.5 && alt < s.camHeight + 0.3 && alt > s.bottom - 0.3) return true;
    }
    return false;
  }
}

/** Anything that walks on the sphere: Pip, friends, critters. */
export class SphereBody {
  constructor(up, fwd = null) {
    this.up = up.clone().normalize();
    this.fwd = projectTangent(fwd ? fwd.clone() : tangentOf(this.up), this.up);
    this.h = 0;          // height above the round surface
    this.vh = 0;         // vertical speed (+ = away from the center)
    this.speed = 0;      // forward speed (m/s, negative = backing up)
    this.grounded = true;
    this.ground = 0;     // height of what's under us
    this.jumped = false; // true for the one frame a jump starts (followers copy it)
  }

  /** Walk `meters` along fwd (keeps fwd tangent). */
  move(meters, world) {
    if (!meters) return;
    _v.crossVectors(this.up, this.fwd).normalize();
    _q.setFromAxisAngle(_v, meters / (world.R + this.h));
    this.up.applyQuaternion(_q).normalize();
    this.fwd.applyQuaternion(_q);
    projectTangent(this.fwd, this.up);
  }

  turn(rad) { if (rad) this.fwd.applyAxisAngle(this.up, rad); }

  /** Smoothly turn fwd toward the great-circle direction of `dir` (rate = higher is snappier). */
  faceToward(dir, rate, dt) {
    if (angDist(this.up, dir) < 1e-4) return;
    this.fwd.lerp(towards(this.up, dir, _v), 1 - Math.exp(-rate * dt));
    projectTangent(this.fwd, this.up);
  }

  worldPos(world, lift = 0, out = new THREE.Vector3()) { return out.copy(this.up).multiplyScalar(world.R + this.h + lift); }

  /**
   * Gravity, collisions and landing (call after horizontal movement; prevH = h before this frame).
   * opts: { gravity, height, rad, bounceSpeed (override pad speed) }
   */
  physics(dt, world, prevH, { gravity = GRAVITY, height = 0.9, rad = 0.35, bounceSpeed = null } = {}) {
    if (!this.grounded) { this.vh -= gravity * dt; this.h += this.vh * dt; }
    world.collide(this, prevH, height, rad);
    const g = world.groundAt(this.up, this.h);
    let ev = null;
    if (!this.grounded) {
      if (this.h <= g.top && this.vh <= 0) {
        const impact = -this.vh;
        this.h = g.top;
        if (g.solid?.bounce) {
          this.vh = bounceSpeed ?? g.solid.bounce;
          this.grounded = false;
          g.solid.pad?.squish(bounceSpeed ? 0.6 : 1);
          ev = { type: 'bounce', solid: g.solid };
        } else {
          this.vh = 0; this.grounded = true;
          ev = { type: 'land', impact };
        }
      }
    } else if (g.top < this.h - 0.4) { this.grounded = false; this.vh = 0; }
    else this.h = g.top;
    this.ground = g.top;
    return ev;
  }
}
