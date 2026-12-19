// Tiny-planet math (radius is a parameter, not a global).
//
// A spot on a planet is a UNIT "up" vector (dir) from the planet center (the origin). There is no
// lat/long in gameplay code, so nothing breaks at the poles. Headings are tangent vectors at a dir.
//
// Radius-free helpers (plain functions):
//   dirLL(lat, lon)                 unit dir from degrees (handy for laying out a level only)
//   tangentOf(up, out)              some tangent at up (toward world +Y, or +X near the poles)
//   projectTangent(fwd, up)         make fwd a unit tangent at up (in place)
//   frameQuat(up, fwd, out)         quaternion with local +Y = up, local +Z = fwd
//   headingTangent(dir, deg, out)   tangentOf(dir) turned by deg around dir ("compass heading")
//   towards(from, to, out)          unit tangent at `from` along the great circle toward `to`
//   angDist(a, b)                   angle (radians) between unit dirs
//   slerpDir(a, b, t, out)          spherical lerp of unit dirs
//
// Radius-aware helpers live on a Sphere (a SphereWorld is a Sphere, so `planet.world.walk(...)` works):
//   const S = new Sphere(14);
//   S.walk(dir, tangent, meters, out)     surface walk
//   S.along(dir, headingDeg, meters, out) walk in a compass heading
//   S.dist(a, b)                          surface meters between dirs
//   S.point(dir, lift, out)               world position lift meters above the surface
//   S.dirOf(worldPos, out) / S.liftOf(worldPos)
//   S.placeOn(obj, dir, headingDegOrFwd, lift)  stand an Object3D on the planet
import * as THREE from 'three';

export const D2R = Math.PI / 180;
const _m = new THREE.Matrix4();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Unit direction from latitude/longitude in degrees (only for laying out a level). */
export function dirLL(lat, lon) {
  const la = lat * D2R, lo = lon * D2R;
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

/** Some tangent at `up` (points toward world +Y, or +X near the poles). */
export function tangentOf(up, out = new THREE.Vector3()) {
  const ref = Math.abs(up.y) < 0.95 ? _a.set(0, 1, 0) : _a.set(1, 0, 0);
  return out.copy(ref).addScaledVector(up, -ref.dot(up)).normalize();
}

/** Make `fwd` a unit tangent at `up` (removes its normal part, in place). */
export function projectTangent(fwd, up) {
  fwd.addScaledVector(up, -fwd.dot(up));
  if (fwd.lengthSq() < 1e-8) tangentOf(up, fwd);
  return fwd.normalize();
}

/** Quaternion whose local +Y = up and local +Z = fwd. */
export function frameQuat(up, fwd, out = new THREE.Quaternion()) {
  const f = projectTangent(_b.copy(fwd), up);
  const right = _a.crossVectors(up, f).normalize();
  _m.makeBasis(right, up, f);
  return out.setFromRotationMatrix(_m);
}

export function angDist(a, b) { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))); }

/** Heading tangent: tangentOf(dir) turned by `deg` around dir. */
export function headingTangent(dir, deg, out = new THREE.Vector3()) {
  tangentOf(dir, out);
  _q.setFromAxisAngle(dir, deg * D2R);
  return out.applyQuaternion(_q);
}

/** Unit tangent at `from` pointing along the great circle toward `to`. */
export function towards(from, to, out = new THREE.Vector3()) {
  out.copy(to).addScaledVector(from, -to.dot(from));
  if (out.lengthSq() < 1e-10) return tangentOf(from, out);
  return out.normalize();
}

/** Spherical lerp of unit vectors (safe for equal and opposite dirs). */
export function slerpDir(a, b, t, out = new THREE.Vector3()) {
  const th = angDist(a, b);
  if (th < 1e-5) return out.copy(a);
  if (Math.PI - th < 1e-3) {
    // opposite points: any great circle works
    const tg = tangentOf(a, _b), ang = t * Math.PI;
    return out.copy(a).multiplyScalar(Math.cos(ang)).addScaledVector(tg, Math.sin(ang)).normalize();
  }
  const s = Math.sin(th);
  return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s);
}

/** Radius-aware sphere helpers. */
export class Sphere {
  constructor(radius = 14) { this.R = radius; }

  /** Walk from `dir` along tangent `t` by `meters` on the surface. Returns a unit vector. `out` may be `dir`. */
  walk(dir, t, meters, out = new THREE.Vector3()) {
    const th = meters / this.R;
    const c = Math.cos(th), s = Math.sin(th);
    return out.set(dir.x * c + t.x * s, dir.y * c + t.y * s, dir.z * c + t.z * s).normalize();
  }

  /** Walk from `dir` in compass heading `deg` for `meters`. */
  along(dir, deg, meters, out = new THREE.Vector3()) {
    return this.walk(dir, headingTangent(dir, deg, _b), meters, out);
  }

  /** Surface distance in meters between two unit dirs. */
  dist(a, b) { return angDist(a, b) * this.R; }

  /** World position `lift` meters above the surface at dir. */
  point(dir, lift = 0, out = new THREE.Vector3()) { return out.copy(dir).multiplyScalar(this.R + lift); }

  /** Unit dir of a world position. */
  dirOf(p, out = new THREE.Vector3()) { return out.copy(p).normalize(); }

  /** Height of a world position above the (round) surface. */
  liftOf(p) { return p.length() - this.R; }

  /** Spherical lerp (radius-free; here for convenience). */
  slerp(a, b, t, out) { return slerpDir(a, b, t, out); }

  /** A random unit dir. */
  randomDir(out = new THREE.Vector3()) { return out.randomDirection(); }

  /**
   * Stand an Object3D on the planet: origin at dir (raised by lift), local +Y = up.
   * `facing` is a compass heading in degrees, or a tangent Vector3 for local +Z.
   */
  placeOn(obj, dir, facing = 0, lift = 0) {
    obj.position.copy(dir).multiplyScalar(this.R + lift);
    const f = typeof facing === 'number' ? headingTangent(dir, facing, _a.clone()) : facing;
    frameQuat(dir, f, obj.quaternion);
    return obj;
  }
}
