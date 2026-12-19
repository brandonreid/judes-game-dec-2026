// Tiny-planet math. Everything lives on a sphere of radius R centered at the origin.
// A spot on the planet is a unit "up" vector (no lat/long in the gameplay code, so no pole problems).
import * as THREE from 'three';

export const R = 25;
const D2R = Math.PI / 180;
const _m = new THREE.Matrix4();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Unit direction from latitude/longitude in degrees (only used to lay out the level). */
export function dirLL(lat, lon) {
  const la = lat * D2R, lo = lon * D2R;
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

/** Some tangent at `up` (points toward world +Y, or +X near the poles). */
export function tangentOf(up, out = new THREE.Vector3()) {
  const ref = Math.abs(up.y) < 0.95 ? _a.set(0, 1, 0) : _a.set(1, 0, 0);
  return out.copy(ref).addScaledVector(up, -ref.dot(up)).normalize();
}

/** Make `fwd` a unit tangent at `up` (removes its normal part). */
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

/** Walk from `dir` along tangent `t` by `meters` (on the surface). Returns a new unit vector. */
export function walk(dir, t, meters, out = new THREE.Vector3()) {
  const th = meters / R;
  return out.copy(dir).multiplyScalar(Math.cos(th)).addScaledVector(t, Math.sin(th)).normalize();
}

/** Heading tangent: tangentOf(dir) turned by `deg` around dir. */
export function headingTangent(dir, deg, out = new THREE.Vector3()) {
  tangentOf(dir, out);
  _q.setFromAxisAngle(dir, deg * D2R);
  return out.applyQuaternion(_q);
}

/** Walk from `dir` in compass heading `deg` for `meters`. */
export function along(dir, deg, meters) {
  return walk(dir, headingTangent(dir, deg), meters);
}

/** Place an object standing on the planet at dir, turned by heading deg, raised by lift. */
export function placeOn(obj, dir, deg = 0, lift = 0) {
  obj.position.copy(dir).multiplyScalar(R + lift);
  frameQuat(dir, headingTangent(dir, deg, new THREE.Vector3()), obj.quaternion);
  return obj;
}

/** Unit tangent at `from` pointing along the great circle toward `to`. */
export function towards(from, to, out = new THREE.Vector3()) {
  out.copy(to).addScaledVector(from, -to.dot(from));
  if (out.lengthSq() < 1e-10) return tangentOf(from, out);
  return out.normalize();
}

/** Spherical lerp of unit vectors. */
export function slerpDir(a, b, t, out = new THREE.Vector3()) {
  const th = angDist(a, b);
  if (th < 1e-5) return out.copy(a);
  if (Math.PI - th < 1e-3) return walk(a, tangentOf(a, _b), t * Math.PI * R, out);
  const s = Math.sin(th);
  return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s);
}
