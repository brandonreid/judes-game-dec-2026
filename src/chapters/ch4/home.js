// Post-game "Galaxy Friends" life on Pip's planet (docs/GALAXY_DESIGN.md §1 and §8):
//   - the house door glows open once the story is finished; walk in (or E) -> the cozy room
//   - the room (built far below the planet, see house.js) with the fireplace blast-off to the galaxy
//   - coming home: Pip drops down the chimney into the fireplace (entry 'chimney-return')
//   - rescued friends living on the planet, the population sign welcome, the Wish Tree party
//
// The chapter keeps running its own planet code; this controller owns Pip and/or the camera while
// Pip is inside or a cutscene runs (see ownsPip / ownsCamera).
import * as THREE from 'three';
import { FRIENDS, friendById, loadFriendModel } from '../shared/friends/index.js';
import { CharacterController } from '../../engine/ThirdPerson.js';
import { PALETTE, clamp, damp, lerp, rand } from '../../engine/fx.js';
import { R, walk, towards, angDist, projectTangent, frameQuat, slerpDir, placeOn, tangentOf } from './sphere.js';
import { buildInterior, makeOpenDoor, makePartyHat, makeArchGlow, ROOM, ROOM_O } from './house.js';
import { HomeFriends, localHeight } from './friends.js';

const PIP = (text) => ({ who: 'Pip', text });
const ZIB = (text) => ({ who: '<span style="color:#7CFC6B">Zib</span>', text });
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const ROOM_BG = new THREE.Color(0x140e2c);
const HAT_COLORS = [[0xff5a5f, 0xffd23f], [0x5ce1e6, 0xff8fb1], [0x9b5de5, 0x7cfc6b], [0xff8c42, 0x5ce1e6], [0xffd23f, 0x9b5de5], [0xff8fb1, 0xffffff]];

// The friend modules themselves, for their optional extras (makePuffpup, playTootleTune...).
const FRIEND_MODULES = {
  bloop: () => import('../shared/friends/bloop.js'),
  peeka: () => import('../shared/friends/peeka.js'),
  tootle: () => import('../shared/friends/tootle.js'),
  flurry: () => import('../shared/friends/flurry.js'),
};

/** -> { id: { make, mod } } (friends whose model fails to load are skipped, not fatal). */
async function loadFriendMakers(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => {
    try {
      const make = await loadFriendModel(id);
      const mod = FRIEND_MODULES[id] ? await FRIEND_MODULES[id]().catch(() => ({})) : {};
      out[id] = { make, mod };
    } catch (e) { console.warn('could not load friend', id, e); }
  }));
  return out;
}

export class HomeLife {
  constructor(ch) {
    this.ch = ch;
    this.game = ch.game;
    this.save = ch.game.save;
    this.entry = ch.params?.entry || null;
    // Any non-story entry (from the galaxy etc.) on a finished save = the planet's finished, friendly state.
    this.homeMode = !!this.entry && !!this.save.finished;
    this.doorOpen = !!this.save.finished;
    this.inside = false;
    this.cutPip = false;
    this.camManual = false;
    this.camTw = null;
    this.camHold = null;
    this.anims = [];
    this.busy = false;
    this.doorArmed = true;
    this.fireArmed = false;
    this.skippable = false;
    this.skipping = false;
    this.pipState = { speed: 0, grounded: true, vy: 0 };
    this.stepT = 0;
    this.doorFxT = 0;
    this.fwT = 0;
    this.visited = false;
    this.friends = null;
    this.hats = [];
  }

  get ownsPip() { return this.inside || this.cutPip; }
  get ownsCamera() { return this.inside || this.camManual || !!this.camTw || !!this.camHold; }

  // ================================================================ build
  async init() {
    const ch = this.ch, W = ch.world, s = this.save;
    const F = this.frame = W.houseFrame;
    this.houseUp = W.houseDir.clone();
    this.houseFwd = W.houseFwd.clone();
    this.doorFront = F.localToWorld(new THREE.Vector3(0, 0, 3.75)).normalize();
    this.chimneyTop = F.localToWorld(new THREE.Vector3(-1.3, 3.85, -0.9));
    this.exitDir = W.spawnDir.clone();
    this.exitFwd = W.spawnFwd.clone();

    this.doorMesh = makeOpenDoor(ch, F);
    this.doorMesh.visible = this.doorOpen;
    ch.scene.add(this.doorMesh);

    const photos = ['zib', ...FRIENDS.map((f) => (s.friends.includes(f.id) ? f.id : null))];
    this.room = buildInterior(ch, photos);
    this.newPhotos = FRIENDS.map((f, i) => (s.friends.includes(f.id) && !s.friendsWelcomed.includes(f.id) ? i + 1 : -1)).filter((i) => i > 0);
    this.ctrl = new CharacterController({
      position: this.room.W(ROOM.enter.x, 0, ROOM.enter.z), colliders: this.room.colliders,
      walkSpeed: 4.6, jumpVelocity: 8.6, gravity: -26, maxJumps: 1, radius: 0.3, height: 0.9,
    });
    this.room.bed.onLand = () => this._boing();

    if (this.homeMode && s.friends.length) {
      const makers = await loadFriendMakers(s.friends);
      if (!ch.alive) return;
      this.friends = new HomeFriends(ch, makers);
      if (this.friends.byId.tootle) {
        const t = placeOn(new THREE.Object3D(), W.archDir, W.archHeading, -0.05);
        this.friends.archGlow = makeArchGlow(t);
        ch.scene.add(this.friends.archGlow);
      }
    }
  }

  /** Called at the end of the chapter's init: put the planet into the right state for this entry. */
  setupEntry() {
    if (!this.homeMode) return;
    const ch = this.ch, s = this.save;
    ch._skipToFinished();
    const welcomed = s.friendsWelcomed.filter((id) => s.friends.includes(id)).length;
    ch.world.sign.setPopulation(2 + welcomed);
    ch._teleport(this.exitDir, this.exitFwd);
    this.doorArmed = false;
    if (s.partyDone) this._putHats(false);
    if (this.entry === 'chimney-return') {
      ch.mode = 'cut';
      this.cutPip = true;
      this.camHold = this._chimneyPose(this.chimneyTop.clone().addScaledVector(this.houseUp, 7));
      ch.pip.group.visible = false;
      this._updateCam(0);
    } else {
      ch._chasePose(0, true);
      ch._applyPose(ch.camPose);
    }
  }

  start() {
    if (!this.homeMode) return;
    if (this.entry === 'chimney-return') this._returnCut();
    else this.ch.wait(0.6).then(() => this.checkWelcome());
  }

  dispose() {
    for (const t of this.room?.textures || []) t.dispose();
  }

  // ================================================================ per frame
  update(dt) {
    const ch = this.ch, inp = this.game.input;
    if (this.skippable && !this.skipping && ch.started && inp.pressed('Action')) this.skipping = true;
    this._updateAnims(dt);
    if (this.inside) this._updateRoom(dt);
    else {
      if (this.friends) this.friends.update(dt, ch.camera, ch.started && ch.mode === 'play');
      this._updateDoor(dt);
      if (this.partyFx) this._updatePartyFx(dt);
    }
    if (this.ownsPip) ch.pip.update(dt, this.pipState);
    this._updateCam(dt);
  }

  /** Pause-aware tween: fn(k 0..1, dt) every frame for `dur` seconds. Skipping finishes it at once. */
  anim(dur, fn) {
    return new Promise((res) => { if (this.ch.alive) this.anims.push({ t: 0, dur, fn, res }); });
  }

  _updateAnims(dt) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = this.skipping ? 1 : Math.min(1, a.t / a.dur);
      if (!this.skipping) a.fn(k, dt);
      if (k >= 1) { this.anims.splice(i, 1); a.res(); }
    }
  }

  // ================================================================ camera helpers
  _pose(pos, look, up) { return { pos: pos.clone(), look: look.clone(), up: up.clone() }; }

  _currentPose() {
    const c = this.ch.camera;
    const look = new THREE.Vector3();
    c.getWorldDirection(look);
    return { pos: c.position.clone(), up: c.up.clone(), look: look.multiplyScalar(8).add(c.position) };
  }

  _apply(P) {
    const c = this.ch.camera;
    c.position.copy(P.pos);
    c.up.copy(P.up);
    c.lookAt(P.look);
  }

  /** Smooth camera move. Over the planet it arcs around the sphere instead of cutting through it. */
  camTo(to, dur, flat = false) {
    return new Promise((res) => {
      this.camHold = null;
      this.camTw = { from: this._currentPose(), to, t: 0, dur, flat, res };
    });
  }

  _updateCam(dt) {
    const T = this.camTw;
    if (T) {
      T.t += dt;
      const k = smooth(T.t / T.dur);
      const out = this._tw || (this._tw = { pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3() });
      if (T.flat) {
        out.pos.lerpVectors(T.from.pos, T.to.pos, k);
        out.look.lerpVectors(T.from.look, T.to.look, k);
      } else {
        for (const key of ['pos', 'look']) {
          const a = T.from[key], b = T.to[key];
          const ra = a.length(), rb = b.length();
          const da = _v.copy(a).normalize(), db = _v2.copy(b).normalize();
          const ang = angDist(da, db);
          slerpDir(da, db, k, out[key]);
          const bump = key === 'pos' ? Math.sin(Math.PI * k) * Math.min(14, ang * R * 0.3) : 0;
          out[key].multiplyScalar(lerp(ra, rb, k) + bump);
        }
      }
      out.up.lerpVectors(T.from.up, T.to.up, k).normalize();
      this._apply(out);
      if (T.t >= T.dur) { this.camTw = null; this.camHold = T.to; T.res(); }
      return;
    }
    if (this.camHold) this._apply(this.camHold);
  }

  /** Camera back behind Pip, then hand it back to the chapter. */
  async _camBack(dur) {
    const ch = this.ch;
    const P = ch._chasePose(0, true);
    await this.camTo(this._pose(P.pos, P.look, P.up), dur);
    this.camHold = null;
  }

  /** Side view of the house chimney (outside). */
  _chimneyPose(look) {
    const F = this.frame;
    const pos = F.localToWorld(new THREE.Vector3(-10.5, 2.6, 6.0));
    return { pos, look: look.clone(), up: this.houseUp.clone() };
  }

  _signPose() {
    const sg = this.ch.world.sign;
    const base = sg.dir.clone().multiplyScalar(R);
    return {
      pos: base.clone().addScaledVector(sg.dir, 2.2).addScaledVector(sg.facing, 4.8),
      look: base.clone().addScaledVector(sg.dir, 1.45),
      up: sg.dir.clone(),
    };
  }

  // ================================================================ planet <-> room
  _setPlanetVisible(on) {
    const ch = this.ch;
    if (!on) {
      const keep = new Set([this.room.group, ch.pip.group, ch.particles.points, ch.ambient, ch.sun, ch.sunTarget]);
      this._hidden = [];
      for (const o of ch.scene.children) if (!keep.has(o) && o.visible) { o.visible = false; this._hidden.push(o); }
    } else if (this._hidden) {
      for (const o of this._hidden) o.visible = true;
      this._hidden = null;
    }
  }

  _goInside(local, facing) {
    const ch = this.ch, cam = ch.camera, O = ROOM_O;
    this.inside = true;
    this._setPlanetVisible(false);
    this.room.group.visible = true;
    ch.scene.background = ROOM_BG;
    this._fov = this._fov || cam.fov;
    cam.fov = 50; cam.updateProjectionMatrix();
    ch.ambient.color.setRGB(1.0, 0.86, 0.8); ch.ambient.intensity = 1.0;
    ch.sun.color.setRGB(1.0, 0.92, 0.85); ch.sun.intensity = 1.15;
    ch.sun.position.set(O.x + 2.5, O.y + 10, O.z + 7);
    ch.sunTarget.position.copy(O);
    ch.pip.group.visible = true;
    ch.pip.group.scale.setScalar(1);
    this.ctrl.teleport(this.room.W(local.x, local.y, local.z), facing);
    this.ctrl.velocity.set(0, 0, 0);
    this._placePipInRoom();
    this._roomCam(0, true);
    ch.game.ui.hud.set('bc', '');
  }

  _goOutside() {
    const ch = this.ch, cam = ch.camera;
    this.inside = false;
    this.room.group.visible = false;
    this._setPlanetVisible(true);
    ch.scene.background = null;
    cam.fov = this._fov || 62; cam.updateProjectionMatrix();
    ch.pip.scaler.rotation.x = 0;
    ch.pip.group.rotation.set(0, 0, 0);
    ch.game.ui.hud.set('bc', '');
  }

  async enterHouse() {
    if (this.busy || this.inside || !this.doorOpen) return;
    const ch = this.ch, a = this.game.audio;
    this.busy = true;
    ch.mode = 'cut';
    ch.body.speed = 0;
    a.tone({ freq: 330, slideTo: 520, dur: 0.18, type: 'triangle', vol: 0.12 });
    a.sfx('sparkle', { vol: 0.6 });
    ch.blackEl.style.opacity = '1';
    await ch.wait(0.35);
    this._goInside(ROOM.enter, Math.PI / 2);
    ch.blackEl.style.opacity = '0';
    ch.mode = 'house';
    this.busy = false;
    if (!this.visited) {
      this.visited = true;
      this.game.ui.hud.set('bc', '<span class="pill keys">ARROWS walk · SPACE jump</span>');
      this._keysT = 6;
      await ch.wait(0.5);
      ch.say([PIP('My cozy house!'), PIP('The fireplace goes all the way up to the stars!')]);
    }
  }

  async exitHouse() {
    if (this.busy || !this.inside) return;
    const ch = this.ch;
    this.busy = true;
    ch.mode = 'cut';
    this.game.audio.tone({ freq: 520, slideTo: 330, dur: 0.18, type: 'triangle', vol: 0.12 });
    ch.blackEl.style.opacity = '1';
    await ch.wait(0.35);
    this._goOutside();
    ch._teleport(this.exitDir, this.exitFwd);
    ch._chasePose(0, true);
    ch._applyPose(ch.camPose);
    this.doorArmed = false;
    ch.blackEl.style.opacity = '0';
    ch.mode = 'play';
    this.busy = false;
    await ch.wait(0.7);
    this.checkWelcome();
  }

  // ================================================================ the room
  _placePipInRoom() {
    const pip = this.ch.pip, c = this.ctrl;
    pip.group.position.copy(c.position);
    // a flat star seen from this high camera: keep the face toward the camera (like Chapter 1)
    pip.group.rotation.set(0, Math.sin(c.facing) * 0.8, 0);
    pip.scaler.rotation.x = -0.3;
    pip.setShadow(c.groundBelow());
  }

  _roomCam(dt, snap = false) {
    const p = this.ctrl.position, O = ROOM_O, cam = this.ch.camera;
    const tx = clamp((p.x - O.x) * 0.3, -1.1, 1.1), tz = clamp((p.z - O.z) * 0.25, -0.8, 0.9);
    if (snap || !this._rc) this._rc = { x: tx, z: tz };
    else { this._rc.x = damp(this._rc.x, tx, 3, dt); this._rc.z = damp(this._rc.z, tz, 3, dt); }
    cam.position.set(O.x + this._rc.x, O.y + 8.6, O.z + this._rc.z + 8.2);
    cam.up.set(0, 1, 0);
    cam.lookAt(O.x + this._rc.x * 0.9, O.y + 0.2, O.z + this._rc.z - 0.7);
  }

  _updateRoom(dt) {
    const ch = this.ch, g = this.game, room = this.room, c = this.ctrl, O = ROOM_O, inp = g.input;
    room.update(dt);
    const playing = ch.started && ch.mode === 'house' && !this.busy;
    if (!this.cutPip) {
      c.controlsEnabled = playing;
      const ev = c.update(dt, inp, 0);
      if (ev.jumped) { g.audio.sfx('jump'); ch.pip.squash(-0.25); }
      if (ev.landed && !ev.bounced && ev.landSpeed > 4) { g.audio.sfx('land'); ch.pip.squash(Math.min(0.4, ev.landSpeed * 0.03)); }
      if (ev.bounced) {
        ch.pip.squash(-0.4);
        if (Math.random() < 0.4) ch.pip.spin();
        this.ch.particles.burst(_v.copy(c.position).setY(c.position.y + 0.2), { count: 8, color: [0xffffff, PALETTE.star], speed: 2.5, size: 0.25, life: 0.4 });
      }
      this._placePipInRoom();
      this.pipState.speed = c.horizontalSpeed; this.pipState.grounded = c.grounded; this.pipState.vy = c.velocity.y;
      if (c.grounded && c.horizontalSpeed > 1) {
        this.stepT -= dt;
        if (this.stepT <= 0) { this.stepT = 0.28; g.audio.sfx('step', { pitch: rand(1.0, 1.25), vol: 0.8 }); }
        if (Math.random() < dt * 12) ch.particles.emit(_v.set(c.position.x + rand(-0.1, 0.1), c.position.y + 0.35, c.position.z), { size: 0.16, life: 0.45, color: PALETTE.starGlow, vel: _v2.set(0, 0.4, 0) });
      }
    }
    // fire sparks + new photos twinkle
    if (Math.random() < dt * 7) ch.particles.emit(room.W(rand(-0.3, 0.3), 0.6, -3.5 + rand(-0.15, 0.15), _v), { vel: _v2.set(rand(-0.3, 0.3), rand(1.2, 2.2), rand(0, 0.3)), color: Math.random() < 0.6 ? 0xffc860 : PALETTE.stardust, size: 0.14, life: 1.0, drag: 0.5 });
    for (const i of this.newPhotos) {
      if (Math.random() < dt * 5) {
        room.frameWorld(i, _v).add(_v2.set(rand(-0.35, 0.35), rand(-0.42, 0.42), 0.1));
        ch.particles.emit(_v, { vel: _v2.set(0, 0.3, 0.2), color: Math.random() < 0.5 ? PALETTE.star : 0xffffff, size: 0.22, life: 0.7 });
      }
    }
    if (!this.camTw && !this.camHold && !this.camManual) this._roomCam(dt);
    if (this._keysT > 0) { this._keysT -= dt; if (this._keysT <= 0) g.ui.hud.set('bc', ''); }
    if (!playing) return;

    // triggers: the fireplace (blast off!) and the door (back outside)
    const lx = c.position.x - O.x, lz = c.position.z - O.z;
    if (lz > -2.3) this.fireArmed = true;
    if (this.fireArmed && Math.abs(lx) < 0.72 && lz < -2.9 && c.position.y - O.y < 0.6) { this._blast(); return; }
    const [dz0, dz1] = ROOM.doorZ;
    const atDoor = lx < -3.5 && lz > dz0 - 0.05 && lz < dz1 + 0.05;
    const nearDoor = lx < -2.4 && lz > dz0 - 0.9 && lz < dz1 + 0.9;
    const nearFire = Math.abs(lx) < 1.8 && lz < -1.4;
    if (atDoor || (nearDoor && inp.pressed('Action'))) { this.exitHouse(); return; }
    if (nearFire && inp.pressed('Action')) { this._blast(); return; }
    if (!(this._keysT > 0)) {
      const txt = g.ui.isTalking ? '' : nearFire ? 'Hop in the fireplace to blast off!' : nearDoor ? 'Walk out the door to go outside' : '';
      g.ui.hud.set('bc', txt ? `<span class="pill">${txt}</span>` : '');
    }
  }

  _boing() {
    const a = this.game.audio;
    a.tone({ freq: 200, slideTo: 560, dur: 0.22, type: 'sine', vol: 0.22 });
    a.tone({ freq: 400, slideTo: 1100, dur: 0.18, type: 'triangle', vol: 0.05, delay: 0.02 });
  }

  // ================================================================ blast off!
  async _blast() {
    if (this.busy) return;
    const ch = this.ch, g = this.game, a = g.audio, room = this.room, pip = ch.pip, O = ROOM_O;
    this.busy = true;
    ch.mode = 'cut';
    this.cutPip = true;
    g.ui.stopTalking();
    g.ui.hud.set('bc', '');
    this.skipping = false;
    this.skippable = !!this.save.houseBlastSeen;
    if (this.skippable) g.ui.hud.set('br', '<span class="pill">E = skip</span>');
    const hearth = room.W(ROOM.hearth.x, 0, ROOM.hearth.z + 0.3);
    const p0 = pip.group.position.clone();
    Object.assign(this.pipState, { speed: 0, grounded: true, vy: 0 });
    pip.setShadow(null);
    // walk into the fire, turn to the camera
    const close = { pos: room.W(0, 2.1, 1.4), look: room.W(0, 0.95, -3.3), up: new THREE.Vector3(0, 1, 0) };
    this.camTo(close, 0.7, true);
    const r0 = pip.group.rotation.y;
    await this.anim(0.35, (k) => {
      pip.group.position.lerpVectors(p0, hearth, smooth(k));
      pip.group.rotation.set(0, lerp(r0, 0, k), 0);
      pip.scaler.rotation.x = lerp(-0.3, -0.1, k);
    });
    // 3... 2... 1...
    const words = ['Ready?', '3...', '2...', '1...'];
    for (let i = 0; i < words.length && !this.skipping; i++) {
      g.ui.caption(`<span style="font-size:1.5em">${words[i]}</span>`, 0.7);
      a.tone({ freq: NOTE(67 + i * 3), dur: 0.16, type: 'square', vol: 0.07 });
      a.tone({ freq: NOTE(79 + i * 3), dur: 0.1, type: 'sine', vol: 0.05, delay: 0.02 });
      pip.squash(0.1 + i * 0.05);
      room.setBoost((i + 1) / 4);
      g.shake(0.02 + i * 0.015, 0.25);
      await this.anim(0.6, (k, dt) => {
        if (Math.random() < dt * (10 + i * 12)) ch.particles.emit(_v.copy(hearth).add(_v2.set(rand(-0.4, 0.4), 0.15, rand(-0.25, 0.25))), { vel: _v2.set(rand(-0.6, 0.6), rand(1.5, 3.5), rand(0, 0.6)), color: Math.random() < 0.5 ? PALETTE.star : PALETTE.stardust, size: 0.2, life: 0.6 });
        pip.group.position.x = hearth.x + Math.sin(ch.time * 60) * 0.012 * (i + 1);
      });
    }
    if (!this.skipping) {
      // BLAST!
      g.ui.caption('<span style="font-size:1.9em">BLAST!</span>', 1.1);
      a.sfx('boost'); a.sfx('whoosh');
      a.tone({ freq: 160, slideTo: 1200, dur: 0.7, type: 'sawtooth', vol: 0.06 });
      a.noise({ dur: 0.8, vol: 0.18, filterFreq: 400, filterTo: 3000, type: 'bandpass', q: 0.8 });
      g.shake(0.3, 0.3);
      ch.particles.burst(_v.copy(hearth).setY(hearth.y + 0.5), { count: 60, color: [PALETTE.star, PALETTE.stardust, 0xffffff, 0xff8c42], speed: 7, size: 0.4, life: 0.7, up: 2 });
      pip.squash(-0.8); pip.flash();
      // up the chimney: the camera looks up the dark brick tube while Pip rockets away
      for (const m of room.group.children) if (m !== room.tube) { m.userData.wasVisible = m.visible; m.visible = false; }
      room.tube.visible = true;
      this.camTw = null; this.camHold = null; this.camManual = true;
      const cam = ch.camera;
      cam.up.set(0, 0, 1);
      Object.assign(this.pipState, { grounded: false, vy: 25 });
      await this.anim(1.2, (k, dt) => {
        const y = 17 * Math.pow(k, 1.6);
        pip.group.position.set(hearth.x, hearth.y + y, hearth.z);
        pip.group.rotation.set(Math.PI / 2, 0, 0);
        pip.scaler.rotation.x = 0;
        cam.position.set(hearth.x, hearth.y + Math.max(-1.5, y - 3.4), hearth.z + 0.12);
        cam.lookAt(hearth.x, hearth.y + y + 6, hearth.z);
        if (Math.random() < dt * 60) ch.particles.emit(_v.copy(pip.group.position).add(_v2.set(rand(-0.2, 0.2), -0.2, rand(-0.2, 0.2))), { vel: _v2.set(rand(-0.4, 0.4), -3, rand(-0.4, 0.4)), color: Math.random() < 0.5 ? PALETTE.star : 0xffffff, size: 0.3, life: 0.5 });
        if (k > 0.2 && Math.random() < dt * 2) pip.spin();
      });
      for (const m of room.group.children) if (m !== room.tube) m.visible = m.userData.wasVisible ?? true;
      room.tube.visible = false;
      room.setBoost(0);
      cam.up.set(0, 1, 0);
      this.camManual = false;
    }
    if (!this.skipping) {
      // ...and out of the chimney on the planet, up into the sky
      this._goOutside();
      const C = this.chimneyTop, U = this.houseUp;
      pip.group.rotation.set(0, 0, 0);
      frameQuat(U, _v.crossVectors(U, this.houseFwd).normalize(), pip.group.quaternion);
      // Pip starts hidden down inside the chimney (a touch smaller so the star fits the flue)
      const IN = 1.35, scale0 = pip.scaler.scale.x;
      pip.scaler.scale.setScalar(scale0 * 0.85);
      pip.group.position.copy(C).addScaledVector(U, -IN);
      pip.setShadow(null);
      this.camHold = this._chimneyPose(_v.copy(C).addScaledVector(U, 1.0));
      // rumble: the chimney puffs smoke and sparks while Pip zooms up the inside
      await this.anim(0.45, (k, dt) => {
        if (Math.random() < dt * 40) ch.particles.emit(_v.copy(C).add(_v2.randomDirection().multiplyScalar(0.25)), { vel: _v2.copy(U).multiplyScalar(rand(1.5, 3)).add(_v.randomDirection().multiplyScalar(0.5)), color: Math.random() < 0.7 ? 0x8a84a0 : PALETTE.star, size: 0.5, life: 0.7 });
      });
      g.shake(0.18, 0.25);
      ch.particles.burst(C, { count: 30, color: [0x55506a, 0x8a84a0, 0x3a3548], speed: 3, size: 0.6, life: 0.9, drag: 0.4 });
      ch.particles.burst(C, { count: 30, color: [PALETTE.star, 0xffffff, PALETTE.stardust], speed: 6, size: 0.4, life: 0.8, drag: 0.4 });
      a.sfx('whoosh', { pitch: 1.3 });
      a.tone({ freq: 500, slideTo: 1600, dur: 0.6, type: 'sine', vol: 0.07 });
      let popped = false;
      await this.anim(1.6, (k, dt) => {
        // straight up the middle of the flue: POP out the top, a beat, then rocket away
        const P = 0.28;
        let y;
        if (k < P) { const u = k / P; y = -IN + (IN + 1.3) * (1 - (1 - u) * (1 - u) * (1 - u)); }
        else {
          if (!popped) { popped = true; pip.squash(-0.5); a.sfx('boost'); g.shake(0.12, 0.2); }
          const u = (k - P) / (1 - P); y = 1.3 + u * u * 34;
        }
        pip.group.position.copy(C).addScaledVector(U, y);
        pip.scaler.scale.setScalar(scale0 * (0.85 + 0.15 * Math.min(1, k / P)));
        this.camHold.look.copy(C).addScaledVector(U, 1.0 + Math.max(0, y) * 0.18);
        if (Math.random() < dt * 70) ch.particles.emit(pip.group.position, { vel: _v2.copy(U).multiplyScalar(-2).add(_v.randomDirection().multiplyScalar(0.8)), color: [PALETTE.star, PALETTE.stardust, PALETTE.pink][Math.floor(Math.random() * 3)], size: 0.45, life: 0.7 });
        if (Math.random() < dt * 1.5) pip.spin();
      });
      pip.scaler.scale.setScalar(scale0);
    }
    // off to the Star Map
    this.save.houseBlastSeen = true;
    this.save.galaxyNode = 'home';
    g.writeSave();
    ch.blackEl.style.opacity = '1';
    await ch.wait(0.35);
    g.loadScene('galaxy', { from: 'home' });
  }

  // ================================================================ coming home down the chimney
  async _returnCut() {
    const ch = this.ch, g = this.game, a = g.audio, pip = ch.pip, room = this.room;
    const C = this.chimneyTop, U = this.houseUp;
    this.busy = true;
    this.cutPip = true;
    ch.mode = 'cut';
    const top = C.clone().addScaledVector(U, 26);
    pip.group.visible = true;
    pip.group.rotation.set(0, 0, 0);
    frameQuat(U, this.houseFwd, pip.group.quaternion);
    pip.setShadow(null);
    Object.assign(this.pipState, { speed: 0, grounded: false, vy: -14 });
    a.tone({ freq: 1500, slideTo: 380, dur: 1.0, type: 'sine', vol: 0.07 });
    await this.anim(1.0, (k, dt) => {
      pip.group.position.lerpVectors(top, C, k * k);
      this.camHold.look.copy(C).addScaledVector(U, lerp(6, 1.0, smooth(k)));
      if (Math.random() < dt * 60) ch.particles.emit(_v.copy(pip.group.position).addScaledVector(U, 0.5), { vel: _v2.copy(U).multiplyScalar(1.5), color: Math.random() < 0.5 ? PALETTE.star : PALETTE.starGlow, size: 0.4, life: 0.5 });
      if (Math.random() < dt * 1.2) pip.spin();
    });
    pip.group.visible = false;
    ch.particles.burst(C, { count: 34, color: [0x55506a, 0x8a84a0, 0x3a3548, 0xb0a8c0], speed: 3.5, size: 0.7, life: 1.0, drag: 0.4 });
    a.noise({ dur: 0.3, vol: 0.2, filterFreq: 300, filterTo: 90, type: 'lowpass' });
    a.tone({ freq: 140, slideTo: 60, dur: 0.25, type: 'sine', vol: 0.2 });
    g.shake(0.08, 0.2);
    await ch.wait(0.6);
    ch.blackEl.style.opacity = '1';
    await ch.wait(0.32);
    // inside: Pip plops into the fireplace in a puff of ash (just like Chapter 1)
    this.camHold = null;
    this._goInside(ROOM.hopOut, 0);
    const hearth = room.W(ROOM.hearth.x, 0, ROOM.hearth.z), from = room.W(ROOM.hearth.x, 2.4, ROOM.hearth.z);
    pip.group.visible = true;
    pip.group.rotation.set(0, 0, 0);
    pip.scaler.rotation.x = -0.1;
    pip.group.position.copy(from);
    ch.blackEl.style.opacity = '0';
    await ch.wait(0.25);
    a.tone({ freq: 900, slideTo: 300, dur: 0.35, type: 'sine', vol: 0.06 });
    await this.anim(0.35, (k) => { pip.group.position.lerpVectors(from, hearth, k * k); });
    Object.assign(this.pipState, { grounded: true, vy: 0 });
    pip.setShadow(hearth.y);
    pip.squash(0.55);
    pip.setGlow(0.15);
    g.shake(0.12, 0.2);
    a.sfx('land');
    a.noise({ dur: 0.35, vol: 0.14, filterFreq: 900, filterTo: 300, type: 'lowpass' });
    ch.particles.burst(_v.copy(hearth).setY(hearth.y + 0.3), { count: 50, color: [0x77728a, 0x9a94a8, 0x5a5670, 0xd8d0e0], speed: 3.2, size: 0.55, life: 1.1, drag: 0.35, up: 1.2 });
    await ch.wait(0.45);
    // *cough cough*
    for (let i = 0; i < 2; i++) {
      a.noise({ dur: 0.09, vol: 0.12, filterFreq: 1400, filterTo: 600, type: 'bandpass', q: 1.2 });
      pip.squash(0.18);
      ch.particles.burst(_v.copy(hearth).setY(hearth.y + 0.7), { count: 8, color: [0x9a94a8, 0xd8d0e0], speed: 1.5, size: 0.35, life: 0.6, drag: 0.4 });
      await ch.wait(0.28);
    }
    // shake off the soot
    pip.spin(); pip.setGlow(1); pip.flash();
    a.sfx('sparkle');
    ch.particles.burst(_v.copy(hearth).setY(hearth.y + 0.5), { count: 24, color: [PALETTE.star, 0xffffff], speed: 3, size: 0.3, life: 0.6 });
    await ch.wait(0.35);
    // hop out onto the floor
    const out = room.W(ROOM.hopOut.x, 0, ROOM.hopOut.z);
    a.sfx('jump');
    Object.assign(this.pipState, { grounded: false, vy: 4 });
    await this.anim(0.45, (k) => {
      pip.group.position.lerpVectors(hearth, out, k);
      pip.group.position.y += Math.sin(Math.PI * k) * 0.8;
    });
    Object.assign(this.pipState, { grounded: true, vy: 0 });
    pip.squash(0.25);
    a.sfx('land');
    this.ctrl.teleport(out, 0);
    this.cutPip = false;
    this.fireArmed = false;
    ch.mode = 'house';
    this.busy = false;
    this.visited = true;
    const s = this.save;
    const pending = s.friends.filter((id) => !s.friendsWelcomed.includes(id)).map((id) => friendById(id)?.name).filter(Boolean);
    const lines = [PIP('*cough* Home sweet home!')];
    if (pending.length === 1) lines.push(PIP(`Let's go say hi to ${pending[0]}!`));
    else if (pending.length > 1) lines.push(PIP('My new friends are waiting outside!'));
    ch.say(lines);
  }

  // ================================================================ outside: door, welcome, party
  _updateDoor(dt) {
    const ch = this.ch;
    if (!this.doorOpen) return;
    this.doorFxT -= dt;
    if (this.doorFxT <= 0) {
      this.doorFxT = 0.14;
      const p = this.frame.localToWorld(_v.set(rand(-0.55, 0.55), rand(0.2, 1.9), 3.45));
      ch.particles.emit(p, { vel: _v2.copy(this.houseUp).multiplyScalar(0.5), color: Math.random() < 0.5 ? PALETTE.lamp : PALETTE.starGlow, size: 0.22, life: 0.9 });
    }
    if (ch.mode !== 'play' || !ch.started || this.busy) return;
    const d = angDist(ch.body.up, this.doorFront) * R;
    if (d > 2.2) this.doorArmed = true;
    if (this.doorArmed && d < 0.85 && ch.body.h < 0.6) this.enterHouse();
  }

  /** The story just ended in this session: the door opens. */
  async openDoor() {
    if (this.doorOpen) return;
    this.doorOpen = true;
    this.doorMesh.visible = true;
    const p = this.frame.localToWorld(new THREE.Vector3(0, 1.2, 3.5));
    this.ch.particles.burst(p, { count: 40, color: [PALETTE.lamp, PALETTE.star, 0xffffff], speed: 4, size: 0.4, life: 0.9, drag: 0.4 });
    // a gentle reminder if they haven't gone in yet
    await this.ch.wait(30);
    if (this.ch.mode === 'play' && !this.game.save.houseBlastSeen) this.ch.say([ZIB('Psst! Go in the glowing door, then hop in the fireplace!')]);
  }

  async checkWelcome() {
    if (!this.homeMode || this.busy || this.inside || !this.ch.alive) return;
    const s = this.save;
    const pending = s.friends.filter((id) => !s.friendsWelcomed.includes(id) && friendById(id));
    if (pending.length) await this._welcome(pending);
    if (this.friends && FRIENDS.every((f) => s.friends.includes(f.id)) && !s.partyDone && !this.busy) await this._party();
  }

  _flipSign(n) {
    const sign = this.ch.world.sign, board = sign.board;
    let flipped = false;
    return this.anim(0.7, (k) => {
      board.rotation.x = smooth(k) * Math.PI * 2;
      board.scale.setScalar(1 + Math.sin(Math.PI * k) * 0.15);
      if (!flipped && k >= 0.5) { flipped = true; sign.setPopulation(n); }
    });
  }

  _confetti(at, k = 1) {
    this.ch.particles.burst(at, { count: Math.round(70 * k), color: [PALETTE.pink, PALETTE.star, PALETTE.stardust, PALETTE.planetViolet, 0x7cfc6b, 0xffffff], speed: 6, size: 0.35, life: 1.5, drag: 0.35 });
  }

  _chime(step = 0) {
    const a = this.game.audio;
    const base = 72 + step * 2;
    [0, 4, 7, 12].forEach((st, i) => a.tone({ freq: NOTE(base + st), dur: 0.4, type: 'triangle', vol: 0.11, delay: i * 0.07 }));
  }

  async _welcome(ids) {
    const ch = this.ch, s = this.save, g = this.game, sign = ch.world.sign;
    this.busy = true;
    ch.mode = 'cut';
    ch.body.speed = 0;
    g.ui.stopTalking();
    g.ui.hud.set('bc', '');
    for (const id of ids) {
      const info = friendById(id), e = this.friends?.get(id);
      const n = 2 + s.friendsWelcomed.filter((x) => s.friends.includes(x)).length + 1;
      if (e) e.hold = true;
      await this.camTo(this._signPose(), 1.3);
      await ch.wait(0.2);
      this._flipSign(n);
      g.audio.sfx('fanfare');
      this._chime(n - 3);
      const at = sign.dir.clone().multiplyScalar(R + 1.9).addScaledVector(sign.facing, 0.4);
      this._confetti(at);
      ch.wait(0.35).then(() => this._confetti(at, 0.6));
      ch.say([`Population: ${n}! Welcome home, ${info.name}!`], { hold: 2.4 });
      await ch.wait(2.6);
      if (e) {
        const fr = this.friends.framing(e);
        e.faceDir = fr.side.clone();
        await this.camTo(fr, 1.8);
        e.f.wave?.(); e.f.hop?.();
        ch.particles.burst(_v.copy(e.b.up).multiplyScalar(R + e.b.h + e.height * 0.7), { count: 26, color: [info.color, 0xffffff, PALETTE.star], speed: 3.5, size: 0.35, life: 0.8 });
        g.audio.sfx('sparkle');
        await ch.say([{ who: e.who, text: info.homeLine }]);
        e.hold = false; e.faceDir = null; e.lineCD = 15;
      }
      if (!s.friendsWelcomed.includes(id)) s.friendsWelcomed.push(id);
      g.writeSave();
    }
    this.newPhotos = [];
    await this._camBack(1.5);
    ch.mode = 'play';
    this.busy = false;
  }

  _putHats(burst) {
    const ch = this.ch;
    const members = [];
    for (const e of this.friends?.list || []) members.push({ parent: e.spinner, y: e.height * 0.92, s: 1, at: () => _v.copy(e.b.up).multiplyScalar(R + e.b.h + e.height) });
    members.push({ parent: ch.zib.group, y: localHeight(ch.zib.group) * 0.6, s: 0.9, at: () => _v.copy(ch.zibBody.up).multiplyScalar(R + ch.zibBody.h + 1) });
    if (!ch.pip.crown.visible) members.push({ parent: ch.pip.body, y: 0.48, s: 0.75, at: () => _v.copy(ch.pip.group.position).addScaledVector(ch.body.up, 1.1) });
    return members.map((m, i) => {
      const [ca, cb] = HAT_COLORS[i % HAT_COLORS.length];
      const hat = makePartyHat(ch, ca, cb);
      hat.position.y = m.y;
      hat.rotation.z = (i % 2 ? -1 : 1) * 0.18;
      hat.scale.setScalar(m.s);
      m.hat = hat;
      if (!burst) m.parent.add(hat);
      this.hats.push(hat);
      return m;
    });
  }

  async _party() {
    const ch = this.ch, g = this.game, W = ch.world, F = this.friends, s = this.save;
    this.busy = true;
    ch.mode = 'cut';
    g.ui.stopTalking();
    g.ui.hud.set('bc', '');
    ch.blackEl.style.opacity = '1';
    await ch.wait(0.45);
    // everyone in an arc around the Wish Tree, facing the camera
    const C = W.wish;
    const camSide = towards(C, W.tall).negate();
    const camDir = walk(C, camSide, 12.5);
    const slots = [];
    for (let i = 0; i < 6; i++) {
      const t = camSide.clone().applyAxisAngle(C, THREE.MathUtils.degToRad(-72 + i * 28.8));
      slots.push(walk(C, t, 4.7));
    }
    const faceCam = (d) => towards(d, camDir);
    const order = [...F.list];
    const zibSlot = slots[order.length >= 4 ? 1 : 0], pipSlot = slots[order.length >= 4 ? 3 : 2];
    const others = slots.filter((x) => x !== zibSlot && x !== pipSlot);
    order.forEach((e, i) => {
      const d = others[i] || others[others.length - 1];
      e.party = d.clone(); e.b.up.copy(d); e.b.h = 0; e.faceDir = faceCam(d).clone();
      e.hold = false; e.homing = false;
    });
    const b = ch.body;
    b.up.copy(pipSlot); b.fwd.copy(faceCam(pipSlot)); b.h = 0; b.vh = 0; b.grounded = true; b.speed = 0;
    ch.zibTarget = zibSlot.clone();
    ch.zibBody.up.copy(zibSlot); ch.zibBody.h = 0; ch.zibBody.grounded = true;
    ch.zibBody.fwd.copy(faceCam(zibSlot));
    ch._updatePipVisual(0);
    this.camHold = { pos: camDir.clone().multiplyScalar(R + 3.4), look: C.clone().multiplyScalar(R + 2.2), up: camDir.clone() };
    this._updateCam(0);
    ch.world.sign.setPopulation(g.population);
    ch.blackEl.style.opacity = '0';
    await ch.wait(0.4);
    g.audio.sfx('fanfare');
    this.partyFx = true;
    this.fwT = 0.2;
    ch.say([PIP("Pip's planet is full of friends!")], { hold: 3.2 });
    // everyone hops in turn and gets a party hat
    const hats = this._putHats(true);
    const hopOrder = [...order.map((e) => ({ e })), { zib: true }, { pip: true }];
    for (let i = 0; i < hopOrder.length; i++) {
      await ch.wait(0.5);
      const m = hopOrder[i];
      let hatM;
      if (m.e) { m.e.f.hop?.(); m.e.f.wave?.(); hatM = hats.find((h) => h.parent === m.e.spinner); }
      else if (m.zib) { ch.zibBody.vh = 6; ch.zibBody.grounded = false; ch.zib.wave(); hatM = hats.find((h) => h.parent === ch.zib.group); }
      else { ch.pip.spin(); ch.pip.squash(-0.3); b.vh = 5; b.grounded = false; hatM = hats.find((h) => h.parent === ch.pip.body); }
      if (hatM) {
        hatM.parent.add(hatM.hat);
        ch.particles.burst(hatM.at(), { count: 16, color: [PALETTE.star, PALETTE.pink, 0xffffff], speed: 3, size: 0.3, life: 0.6 });
      }
      g.audio.tone({ freq: NOTE(72 + [0, 4, 7, 12, 16, 19][i % 6]), dur: 0.3, type: 'triangle', vol: 0.12 });
    }
    await ch.wait(0.6);
    g.ui.toast(`Population: ${g.population} ♥`, 2.4);
    this._chime(4);
    await ch.wait(3.2);
    this.partyFx = false;
    s.partyDone = true;
    g.writeSave();
    // turn Pip sideways so the chase camera doesn't end up inside the Wish Tree
    b.fwd.crossVectors(b.up, towards(b.up, C, _v)).normalize();
    await this._camBack(1.6);
    F.sendHome();
    ch.zibTarget = null;
    ch.mode = 'play';
    this.busy = false;
  }

  _updatePartyFx(dt) {
    this.fwT -= dt;
    if (this.fwT > 0) return;
    this.fwT = rand(0.25, 0.5);
    const C = this.ch.world.wish;
    const t = tangentOf(C, _v2).applyAxisAngle(C, rand(0, Math.PI * 2));
    const p = walk(C, t, rand(0, 8), _v).multiplyScalar(R + rand(10, 16));
    const cols = [[PALETTE.pink, 0xffffff], [PALETTE.star, PALETTE.planetOrange], [PALETTE.stardust, 0xffffff], [PALETTE.planetViolet, PALETTE.pink], [PALETTE.homeGrass, PALETTE.star]];
    this.ch.particles.burst(p, { count: 60, color: cols[Math.floor(Math.random() * cols.length)], speed: rand(6, 9), size: 2.2, life: 1.5, drag: 0.3 });
    const a = this.game.audio;
    a.noise({ dur: 0.35, vol: 0.1, filterFreq: 1800, filterTo: 250, type: 'lowpass' });
    a.tone({ freq: rand(900, 1500), dur: 0.12, type: 'sine', vol: 0.035, delay: 0.08 });
  }

  // ================================================================ debug
  debugToDoor() {
    const ch = this.ch;
    if (this.inside) { this.exitHouse(); return; }
    if (ch.mode !== 'play') return;
    ch._teleport(walk(this.ch.world.houseDir, this.houseFwd, 6), this.houseFwd.clone().negate());
  }
}
