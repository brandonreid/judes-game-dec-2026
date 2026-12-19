// Rescued galaxy friends living on Pip's planet (post-game). Each friend stands on the sphere like
// Zib does (a unit "up" + tangent "fwd" + height), wanders near their home spot, faces Pip when
// near, hops now and then and says their at-home line when Pip walks up.
//
// Home spots (docs/GALAXY_DESIGN.md §4-8): pond -> Bloop (+ 5 Puffpups in a conga line),
// mushroom -> Peeka (peeks around the tall mushroom's stem), arch -> Tootle (a quiet 4-note tune,
// the arch crystals glow along), swing -> Flurry (3 m from the swing, spins happily).
//
// Code only against the friend model API: makeFriend() -> { group, update(dt,{walking,speed}), hop(), wave() }.
import * as THREE from 'three';
import { friendById } from '../shared/friends/index.js';
import { toon, clamp, damp, rand } from '../../engine/fx.js';
import { R, walk, towards, angDist, projectTangent, frameQuat, tangentOf } from './sphere.js';
import { colored, Baker } from './bake.js';

const NOTES = [523.25, 659.25, 783.99, 1046.5];           // Jingle Rock pads: C5 E5 G5 C6
const NOTE_COLORS = [0xff5a5f, 0xffd23f, 0x7cfc6b, 0x5ce1e6];
const TUNE = [0, 2, 1, 3];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const hex = (c) => '#' + new THREE.Color(c).getHexString();

/** Model height in its own frame (for hats / camera framing). */
export function localHeight(obj) {
  const p = obj.position.clone(), q = obj.quaternion.clone(), parent = obj.parent;
  parent?.remove(obj);
  obj.position.set(0, 0, 0); obj.quaternion.identity();
  obj.updateMatrixWorld(true);
  _box.setFromObject(obj);
  obj.position.copy(p); obj.quaternion.copy(q);
  parent?.add(obj);
  return Number.isFinite(_box.max.y) ? Math.max(0.4, _box.max.y) : 0.9;
}

function basisAt(dir) {
  const t0 = tangentOf(dir, new THREE.Vector3());
  const t1 = new THREE.Vector3().crossVectors(dir, t0).normalize();
  return { t0, t1 };
}
/** Point on a small circle of `meters` radius around `center` at angle th. */
function ringPoint(center, basis, th, meters, out = new THREE.Vector3()) {
  _v2.copy(basis.t0).multiplyScalar(Math.cos(th)).addScaledVector(basis.t1, Math.sin(th));
  return walk(center, _v2, meters, out);
}
function angleOn(center, basis, dir) {
  const t = towards(center, dir, _v2);
  return Math.atan2(t.dot(basis.t1), t.dot(basis.t0));
}
function wrapPi(a) { return ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }

export class HomeFriends {
  /**
   * @param ch      the planet chapter (scene, world, _collide, _groundAt, body, game, say...)
   * @param makers  { id: { make, mod } }  (mod = the friend's module, for optional extras)
   */
  constructor(ch, makers) {
    this.ch = ch;
    this.list = [];
    this.byId = {};
    this.lineReady = true;
    const W = ch.world;
    for (const [id, { make, mod }] of Object.entries(makers)) {
      const info = friendById(id);
      if (!info || !make) continue;
      let f;
      try { f = make({ scale: 1 }); } catch (e) { console.warn('friend model failed', id, e); continue; }
      const holder = new THREE.Group();
      const spinner = new THREE.Group();
      holder.add(spinner);
      spinner.add(f.group);
      const height = localHeight(f.group);
      ch.scene.add(holder);
      const e = {
        id, info, f, holder, spinner, height,
        who: `<span style="color:${hex(info.color)}">${info.name}</span>`,
        b: { up: new THREE.Vector3(), fwd: new THREE.Vector3(), h: 0, vh: 0, grounded: true },
        anchor: null, target: null, idleT: rand(0.5, 2), hopT: rand(3, 8), lineCD: 0, spinT: 0, walking: false, speed: 0,
        hold: false, faceDir: null, party: null, homing: false, stuckT: 0, lastD: 0, mod: mod || {},
      };
      f.setShiver?.(false); // Flurry is toasty now
      this._setupHome(e, info.homeSpot, W);
      this.list.push(e);
      this.byId[id] = e;
    }
    if (this.byId.bloop) this._makePups(this.byId.bloop.mod);
    this.toot = this.byId.tootle ? { t: 4, i: -1, noteT: 0 } : null;
  }

  // ------------------------------------------------------------------ setup
  _setupHome(e, spot, W) {
    if (spot === 'pond') {
      e.kind = 'pond';
      e.center = W.pond.dir.clone();
      e.basis = basisAt(e.center);
      e.ringR = W.pond.rad + 1.0;
      e.th = 0.6;
      e.anchor = ringPoint(e.center, e.basis, e.th, e.ringR);
    } else if (spot === 'mushroom') {
      e.kind = 'peek';
      e.center = W.tall.clone();
      e.basis = basisAt(e.center);
      e.ringR = 1.4;
      e.th = 0; e.thTarget = 0; e.peekT = rand(2, 4); e.peekSide = 1; e.state = 'hide';
      e.anchor = ringPoint(e.center, e.basis, e.th, e.ringR);
    } else if (spot === 'arch') {
      e.kind = 'wander';
      e.anchor = W.archDir.clone();
      e.axes = [W.archX.clone(), new THREE.Vector3().crossVectors(W.archDir, W.archX).normalize()];
      e.range = [1.3, 1.1];
    } else if (spot === 'swing') {
      e.kind = 'wander';
      e.anchor = walk(W.swing.dir, W.swing.x, 3.2);
      e.axes = [W.swing.x.clone(), new THREE.Vector3().crossVectors(W.swing.dir, W.swing.x).normalize()];
      e.range = [0.9, 1.2];
      e.center = W.swing.dir.clone();
      e.frameOut = true;
      e.spinNext = rand(3, 6);
    } else {
      e.kind = 'wander';
      e.anchor = walk(W.houseDir, W.houseFwd, 8);
      e.axes = [tangentOf(e.anchor, new THREE.Vector3()), null];
      e.axes[1] = new THREE.Vector3().crossVectors(e.anchor, e.axes[0]).normalize();
      e.range = [1.5, 1.5];
    }
    e.b.up.copy(e.anchor);
    e.b.fwd.copy(towards(e.anchor, W.spawnDir, _v));
    projectTangent(e.b.fwd, e.b.up);
    e.b.h = this.ch._groundAt(e.b.up, 0).top;
  }

  _makePups(mod) {
    this._initCrumbs();
    // Best: the real Puffpup geometry, instanced (2 draw calls for all 5).
    if (mod.puffpupGeometries && mod.puffpupMaterials) {
      try {
        const geo = mod.puffpupGeometries(), mats = mod.puffpupMaterials();
        this.pupMeshes = [new THREE.InstancedMesh(geo.body, mats.body, 5), new THREE.InstancedMesh(geo.face, mats.face, 5)];
        for (const m of this.pupMeshes) { m.frustumCulled = false; this.ch.scene.add(m); }
        return;
      } catch (e) { console.warn('puffpup geometry failed', e); this.pupMeshes = null; }
    }
    // Next: the Puffpup model if it is cheap (<= 3 meshes each); else our own InstancedMesh.
    const makePuffpup = mod.makePuffpup;
    if (makePuffpup) {
      try {
        const list = [];
        for (let k = 0; k < 5; k++) list.push(makePuffpup());
        let meshes = 0;
        list[0].group.traverse((o) => { if (o.isMesh) meshes++; });
        if (meshes <= 3) {
          this.pupModels = list;
          for (const p of list) this.ch.scene.add(p.group);
        } else for (const p of list) p.group.traverse((o) => { o.geometry?.dispose(); });
      } catch (e) { console.warn('makePuffpup failed', e); this.pupModels = null; }
    }
    if (this.pupModels) return;
    // one InstancedMesh: fuzzy white ball + 2 eyes + a tuft baked with vertex colors
    const parts = [];
    const body = new THREE.SphereGeometry(0.22, 12, 9);
    parts.push(colored(body, 0xfff4fa, new THREE.Matrix4().makeTranslation(0, 0.22, 0)));
    const eye = new THREE.SphereGeometry(0.045, 6, 5);
    for (const s of [-1, 1]) parts.push(colored(eye, 0x0b1033, new THREE.Matrix4().makeTranslation(s * 0.08, 0.27, 0.19)));
    const tuft = new THREE.SphereGeometry(0.07, 6, 5);
    parts.push(colored(tuft, 0xffd6ea, new THREE.Matrix4().makeTranslation(0, 0.45, 0)));
    body.dispose(); eye.dispose(); tuft.dispose();
    const geo = Baker.merge(parts);
    this.pupMeshes = [new THREE.InstancedMesh(geo, toon(0xffffff, { vertexColors: true }), 5)];
    this.pupMeshes[0].frustumCulled = false;
    this.ch.scene.add(this.pupMeshes[0]);
  }

  _initCrumbs() {
    // breadcrumb trail behind Bloop (pre-filled along the pond ring)
    const e = this.byId.bloop;
    this.crumbs = [];
    for (let i = 40; i >= 0; i--) this.crumbs.push(ringPoint(e.center, e.basis, e.th - (i * 0.15) / e.ringR, e.ringR));
    this.pupH = [0, 0, 0, 0, 0];
  }

  get(id) { return this.byId[id]; }

  /** A camera spot ~4 m from a friend that isn't inside a prop. Returns { pos, look, up, side }. */
  framing(e, dist = 4.2, lift = 1.9) {
    const up = e.b.up;
    let side;
    if (e.kind === 'pond') side = towards(up, e.center, new THREE.Vector3());
    else if (e.kind === 'peek' || e.frameOut) side = projectTangent(towards(e.center, up, new THREE.Vector3()), up);
    else {
      side = e.axes[1].clone().addScaledVector(up, -e.axes[1].dot(up)).normalize();
      if (side.dot(towards(up, this.ch.body.up, _v)) < 0) side.negate();
    }
    const base = _v.copy(up).multiplyScalar(R + e.b.h);
    return {
      pos: base.clone().addScaledVector(up, lift).addScaledVector(side, dist),
      look: base.clone().addScaledVector(up, Math.min(1.2, e.height * 0.6)),
      up: up.clone(), side,
    };
  }

  // ------------------------------------------------------------------ per frame
  update(dt, camera, allowLines) {
    const ch = this.ch, pipUp = ch.body.up;
    for (const e of this.list) {
      const dPip = angDist(e.b.up, pipUp) * R;
      e.lineCD -= dt;
      if (e.party || e.hold) this._updateHeld(e, dt);
      else if (e.homing) this._updateHoming(e, dt);
      else if (e.kind === 'pond') this._updatePond(e, dt, dPip);
      else if (e.kind === 'peek') this._updatePeek(e, dt, dPip);
      else this._updateWander(e, dt, dPip);

      // face Pip when close (unless told to look somewhere)
      if (e.faceDir) e.b.fwd.lerp(e.faceDir, 1 - Math.exp(-6 * dt));
      else if (dPip < 5 && !e.party) e.b.fwd.lerp(towards(e.b.up, pipUp, _v), 1 - Math.exp(-6 * dt));
      projectTangent(e.b.fwd, e.b.up);

      // random hops while idle
      e.hopT -= dt;
      if (e.hopT <= 0 && !e.walking) { e.f.hop?.(); e.hopT = rand(4, 9); }
      // Flurry: happy spins
      if (e.spinNext !== undefined) {
        e.spinNext -= dt;
        if (e.spinNext <= 0 && !e.hold) {
          e.spinNext = rand(4, 7);
          if (e.f.spin) e.f.spin(); else e.spinT = 0.8;
          if (Math.random() < 0.5) e.f.hop?.();
        }
      }
      if (e.spinT > 0) {
        e.spinT = Math.max(0, e.spinT - dt);
        const k = 1 - e.spinT / 0.8;
        e.spinner.rotation.y = (k * k * (3 - 2 * k)) * Math.PI * 2;
      } else e.spinner.rotation.y = 0;

      // pose
      e.holder.position.copy(e.b.up).multiplyScalar(R + e.b.h);
      frameQuat(e.b.up, e.b.fwd, e.holder.quaternion);
      e.f.update?.(dt, { walking: e.walking, speed: e.speed });
      // hidden when the planet is in the way (cheap occlusion: saves draw calls)
      _v.copy(e.b.up).multiplyScalar(R + e.b.h + 0.6);
      e.holder.visible = !occluded(camera.position, _v);

      // at-home line when Pip walks up
      if (allowLines && dPip < 2.5 && e.lineCD <= 0 && !ch.game.ui.isTalking) {
        e.lineCD = 10;
        e.f.wave?.();
        e.f.hop?.();
        ch.say([{ who: e.who, text: e.info.homeLine }]);
      }
    }
    if (this.crumbs) this._updatePups(dt);
    if (this.toot) this._updateToot(dt, camera);
  }

  _move(e, target, speed, dt) {
    const b = e.b;
    const dist = angDist(b.up, target) * R;
    if (dist < 0.08) { e.walking = false; e.speed = 0; return true; }
    const dirT = towards(b.up, target, _v);
    const step = Math.min(dist, speed * dt);
    walk(b.up, dirT, step, b.up);
    b.fwd.lerp(dirT, 1 - Math.exp(-8 * dt));
    projectTangent(b.fwd, b.up);
    this.ch._collide(b, b.h, 0.9, 0.3);
    b.h = damp(b.h, this.ch._groundAt(b.up, b.h).top, 12, dt);
    e.walking = true; e.speed = speed;
    return dist < 0.15;
  }

  _updateHeld(e, dt) {
    if (e.party) this._move(e, e.party, 3.2, dt);
    else { e.walking = false; e.speed = 0; }
  }

  _updateHoming(e, dt) {
    const d = angDist(e.b.up, e.anchor) * R;
    this._move(e, e.anchor, 2.6, dt);
    if (d > e.lastD - 0.01) e.stuckT += dt; else e.stuckT = 0;
    e.lastD = d;
    if (d < 0.5 || e.stuckT > 2) {
      if (d >= 0.5) { // poof home
        this.ch.particles.burst(_v.copy(e.b.up).multiplyScalar(R + 0.6), { count: 12, color: [e.info.color, 0xffffff], speed: 3, size: 0.35, life: 0.5 });
        e.b.up.copy(e.anchor); e.b.h = this.ch._groundAt(e.b.up, 0).top;
      }
      e.homing = false; e.stuckT = 0;
      if (e.kind === 'pond') e.th = angleOn(e.center, e.basis, e.b.up);
    }
  }

  _updatePond(e, dt, dPip) {
    if (dPip < 4.5) { e.walking = false; e.speed = 0; return; }
    e.th += (1.5 / e.ringR) * dt;
    const target = ringPoint(e.center, e.basis, e.th, e.ringR, _v.clone());
    this._move(e, target, 1.9, dt);
    e.bounceT = (e.bounceT || 0) - dt;
    if (e.bounceT <= 0) { e.f.hop?.(); e.bounceT = 0.85; }
  }

  _updatePeek(e, dt, dPip) {
    const pipUp = this.ch.body.up;
    const pipTh = angleOn(e.center, e.basis, pipUp);
    const hideTh = pipTh + Math.PI;
    e.peekT -= dt;
    if (dPip > 18) {
      e.thTarget += dt * 0.25; // lazy stroll around the stem
      e.state = 'hide';
    } else if (dPip < 3.2 && e.state !== 'found') {
      e.state = 'found'; e.peekT = 4;
      e.f.hop?.();
    } else if (e.peekT <= 0) {
      if (e.state === 'hide') {
        e.state = 'peek'; e.peekT = 1.3; e.peekSide = Math.random() < 0.5 ? -1 : 1;
        if (dPip < 16) this._giggle(e, dPip);
      } else { e.state = 'hide'; e.peekT = rand(2.2, 3.8); }
    }
    if (dPip <= 18) {
      e.thTarget = e.state === 'hide' ? hideTh : e.state === 'peek' ? hideTh + e.peekSide * 1.05 : hideTh + e.peekSide * 1.7;
    }
    const d = wrapPi(e.thTarget - e.th);
    const maxStep = (3.0 / e.ringR) * dt;
    const step = clamp(d * (1 - Math.exp(-5 * dt)), -maxStep, maxStep);
    e.th += step;
    ringPoint(e.center, e.basis, e.th, e.ringR, e.b.up);
    e.b.h = this.ch._groundAt(e.b.up, 0).top;
    // model extras (if present): cover eyes while hiding, lean out to peek
    const peekAmt = e.state === 'hide' ? 0 : 1;
    e.peekK = damp(e.peekK ?? 0, peekAmt, 6, dt);
    e.f.peek?.(e.peekK);
    if (e.covered !== (e.state === 'hide' && dPip < 18)) { e.covered = e.state === 'hide' && dPip < 18; e.f.coverEyes?.(e.covered); }
    e.walking = Math.abs(step) > 0.002; e.speed = Math.abs(step) * e.ringR / Math.max(dt, 1e-4);
    if (dPip > 5) e.b.fwd.lerp(towards(e.b.up, pipUp, _v), 1 - Math.exp(-4 * dt));
  }

  _giggle(e, d) {
    const a = this.ch.game.audio, vol = 0.06 * clamp(1 - d / 16, 0, 1);
    if (vol < 0.004) return;
    const pan = this._pan(e);
    a.tone({ freq: 1180, slideTo: 1500, dur: 0.07, type: 'sine', vol, pan });
    a.tone({ freq: 1320, slideTo: 1700, dur: 0.07, type: 'sine', vol, delay: 0.11, pan });
    a.tone({ freq: 1250, slideTo: 1600, dur: 0.08, type: 'sine', vol: vol * 0.8, delay: 0.22, pan });
  }

  _updateWander(e, dt, dPip) {
    if (dPip < 4) { e.walking = false; e.speed = 0; e.target = null; e.idleT = Math.max(e.idleT, 1); return; }
    if (e.target) {
      if (this._move(e, e.target, 1.1, dt)) { e.target = null; e.idleT = rand(1.8, 4); }
      e.tT = (e.tT || 0) + dt;
      if (e.tT > 6) { e.target = null; e.idleT = rand(1, 2); }
      return;
    }
    e.walking = false; e.speed = 0;
    e.idleT -= dt;
    if (e.idleT <= 0) {
      const t = walk(e.anchor, e.axes[0], rand(-e.range[0], e.range[0]), new THREE.Vector3());
      walk(t, projectTangent(e.axes[1].clone(), t), rand(-e.range[1], e.range[1]), t);
      e.target = t; e.tT = 0;
    }
  }

  _updatePups(dt) {
    const e = this.byId.bloop, cr = this.crumbs;
    const last = cr[cr.length - 1];
    if (angDist(last, e.b.up) * R > 0.12) { cr.push(e.b.up.clone()); if (cr.length > 60) cr.shift(); }
    const t = this.ch.time;
    const vis = e.holder.visible;
    if (this.pupMeshes) for (const m of this.pupMeshes) m.visible = vis;
    if (this.pupModels) for (const p of this.pupModels) p.group.visible = vis;
    if (!vis) return;
    // walk back along the trail: pup k sits (k+1) * 0.78 m behind Bloop
    let idx = cr.length - 1, acc = angDist(e.b.up, cr[idx]) * R, prev = e.b.up;
    for (let k = 0; k < 5; k++) {
      const want = (k + 1) * 0.78;
      while (acc < want && idx > 0) { acc += angDist(cr[idx], cr[idx - 1]) * R; idx--; }
      const p = cr[idx];
      const fwd = towards(p, prev, _v2);
      prev = p;
      const ground = this.ch._groundAt(p, 0).top;
      if (this.pupModels) {
        const m = this.pupModels[k];
        m.group.position.copy(p).multiplyScalar(R + ground);
        frameQuat(p, fwd, m.group.quaternion);
        m.update?.(dt, { walking: e.walking, speed: e.speed });
        if (e.walking && Math.random() < dt * 1.2) m.hop?.();
        continue;
      }
      const hop = Math.abs(Math.sin(t * 7.5 + k * 0.9)) * (e.walking ? 0.22 : 0.05);
      _v.copy(p).multiplyScalar(R + ground + hop);
      frameQuat(p, fwd, _q);
      const sq = e.walking ? 1 + Math.sin(t * 15 + k) * 0.06 : 1;
      _m.compose(_v, _q, _v2.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)).multiplyScalar(0.95));
      for (const pm of this.pupMeshes) pm.setMatrixAt(k, _m);
    }
    if (this.pupMeshes) for (const pm of this.pupMeshes) pm.instanceMatrix.needsUpdate = true;
  }

  _pan(e) {
    const cam = this.ch.camera;
    _v.copy(e.b.up).multiplyScalar(R + 0.8).sub(cam.position);
    const d = _v.length() || 1;
    _v2.setFromMatrixColumn(cam.matrixWorld, 0);
    return clamp((_v.dot(_v2) / d) * 0.8, -0.8, 0.8);
  }

  _updateToot(dt, camera) {
    const T = this.toot, e = this.byId.tootle;
    if (!this.archGlow) return;
    T.t -= dt;
    if (T.t <= 0 && T.i < 0) {
      T.i = 0; T.noteT = 0; T.t = rand(7.5, 9); e.f.hop?.();
      // Tootle's own signature tune if the model module has it (we still flash the crystals per beat)
      T.own = false;
      if (e.mod.playTootleTune && this.ch.mode !== 'cut') {
        const d = angDist(e.b.up, this.ch.body.up) * R;
        const vol = 0.09 * Math.pow(clamp(1 - d / 26, 0, 1), 1.5);
        if (vol > 0.003) { try { e.mod.playTootleTune(this.ch.game.audio, { vol, pan: this._pan(e) }); T.own = true; } catch { T.own = false; } }
      }
    }
    if (T.i >= 0) {
      T.noteT -= dt;
      if (T.noteT <= 0) {
        const tune = e.mod.TOOTLE_TUNE;
        const n = tune?.[T.i] ? Math.max(0, NOTES.findIndex((f) => Math.abs(f - tune[T.i].freq) < 2)) : TUNE[T.i];
        const d = angDist(e.b.up, this.ch.body.up) * R;
        const vol = 0.09 * Math.pow(clamp(1 - d / 26, 0, 1), 1.5);
        e.f.toot?.();
        if (!T.own && vol > 0.003 && this.ch.mode !== 'cut') {
          const a = this.ch.game.audio, pan = this._pan(e);
          a.tone({ freq: NOTES[n], dur: 0.26, type: 'triangle', vol, pan, release: 0.1 });
          a.tone({ freq: NOTES[n] / 2, dur: 0.22, type: 'square', vol: vol * 0.18, pan });
        }
        this.archGlow.material.color.set(NOTE_COLORS[n]).multiplyScalar(1.6);
        this.glowK = 1;
        T.i++;
        T.noteT = tune && tune[T.i] ? tune[T.i].at - tune[T.i - 1].at : 0.3;
        if (T.i >= (tune || TUNE).length) T.i = -1;
      }
    }
    this.glowK = Math.max(0, (this.glowK || 0) - dt * 3.2);
    this.archGlow.visible = this.glowK > 0.01;
    this.archGlow.material.opacity = 0.75 * this.glowK;
  }

  // ------------------------------------------------------------------ party
  sendHome() {
    for (const e of this.list) { e.party = null; e.hold = false; e.faceDir = null; e.homing = true; e.lastD = 1e9; e.stuckT = 0; }
  }
}

/** Is world point p hidden from the camera by the planet? */
export function occluded(cam, p) {
  _v2.copy(p).sub(cam);
  const L2 = _v2.lengthSq();
  const t = clamp(-cam.dot(_v2) / L2, 0, 1);
  if (t >= 0.97) return false;
  const cx = cam.x + _v2.x * t, cy = cam.y + _v2.y * t, cz = cam.z + _v2.z * t;
  return cx * cx + cy * cy + cz * cz < (R - 0.6) * (R - 0.6);
}
