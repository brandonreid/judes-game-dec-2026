// Chapter 2: Night Parkour to the Moon. A third-person 3D platformer.
// Backyard -> rooftops -> cloud steps -> sleepy star bridge -> super bounce onto the Moon's chin.
// Level data lives in ch2/level.js (one PLATFORMS array), visuals in ch2/build.js, the Moon in ch2/Moon.js.
import * as THREE from 'three';
import { Chapter } from '../engine/Chapter.js';
import { CharacterController, FollowCamera } from '../engine/ThirdPerson.js';
import { Stardust } from '../engine/Stardust.js';
import { PALETTE, toon, glowMat, makeGlow, makeSkyDome, makeStarfield, damp, dampAngle, clamp, rand } from '../engine/fx.js';
import { PLATFORMS, CHECKPOINTS, STARDUST, HINTS, SUPER_TARGET, MOON, boxOf } from './ch2/level.js';
import { Batch, GEO, buildStatic, buildScenery, checkpointStatic } from './ch2/build.js';
import { Moon } from './ch2/Moon.js';

const MOON_WHO = '<span style="color:#F4EBC1">Moon</span>';
const PIP_WHO = 'Pip';
const ONE_WAY = new Set(['cloud', 'bounce', 'move', 'puff', 'super', 'sstar', 'bar', 'branch', 'nest', 'line', 'ledge']);
const CLOUDY = new Set(['cloud', 'bounce', 'move', 'puff', 'super']);
const TOP_Y = SUPER_TARGET[1];
const BAR_SEGS = [-3.6, -1.8, 0, 1.8, 3.6];

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

export default class ParkourChapter extends Chapter {
  async init() {
    this.usesPointerLock = true;
    const s = this.scene;
    this.camera.fov = 62;
    this.camera.far = 1400;
    this.camera.updateProjectionMatrix();

    // ---- sky, fog, light
    s.background = new THREE.Color(PALETTE.night);
    s.fog = new THREE.Fog(0x3a2672, 70, 320);
    this.sky = makeSkyDome(PALETTE.night, PALETTE.twilight, 600);
    this.stars = makeStarfield(2200, 560, { size: 1.9, minY: -0.1 });
    this.stars.material.fog = false;
    s.add(this.sky, this.stars);
    s.add(new THREE.HemisphereLight(0xb8c4ff, 0x2a2a6e, 1.35));
    const key = new THREE.DirectionalLight(0xeae6ff, 1.15);
    key.position.set(-30, 60, -40);
    s.add(key);

    // ---- moon
    this.moon = new Moon({ center: MOON.center, radius: MOON.radius });
    s.add(this.moon.group);

    // ---- static world (2 draw calls)
    const batch = new Batch();
    buildStatic(batch, PLATFORMS);
    buildScenery(batch);
    this.cpObjs = CHECKPOINTS.map((cp) => ({ cp, bulbAt: checkpointStatic(batch, cp) }));
    batch.build(s);

    // ---- colliders + dynamic platforms
    this.colliders = [];
    this.oneWay = [];
    this.movers = [];
    this.puffs = [];
    this.squishers = [];
    this.bars = [];
    this.sleepy = [];
    this._makeMaterials();
    for (const e of PLATFORMS) this._addPlatform(e);
    this._buildSleepyStars();
    this._buildCheckpoints();
    this._buildHints();

    // ---- Pip
    this.pip = this.makePip({ size: 0.8, lightDistance: 9 });
    s.add(this.pip.group);
    this.cpIndex = 0;
    const cp0 = CHECKPOINTS[0];
    this.ctrl = new CharacterController({
      position: new THREE.Vector3(...cp0.spawn), colliders: this.colliders,
      radius: 0.3, height: 0.8, walkSpeed: 7, accel: 70, decel: 60, airAccel: 40,
      gravity: -22, jumpVelocity: 9, doubleJumpVelocity: 8, maxJumps: 2,
      coyoteTime: 0.12, jumpBuffer: 0.12, maxFall: -30, glideFallSpeed: 2.5, jumpCutMultiplier: 0.6,
    });
    this.ctrl.facing = cp0.facing;
    this.ctrl.controlsEnabled = false;
    this.cam = new FollowCamera(this.camera, this.game.input, {
      distance: 7, minDistance: 3.5, maxDistance: 11, pitch: 0.2, minPitch: -0.17, maxPitch: 1.05,
      lookHeight: 0.9, autoAlign: 1.4, lag: 10,
    });
    this.cam.snap(this.ctrl.position, cp0.facing);
    this.camTilt = 0.1;

    // ---- stardust (30)
    this.dust = new Stardust(this, [], { max: 40 });
    const V = (a) => new THREE.Vector3(...a);
    for (const d of STARDUST) {
      if (Array.isArray(d)) this.dust.add(V(d));
      else if (d.arc) this.dust.arc(V(d.arc[0]), V(d.arc[1]), d.n, d.h);
      else if (d.line) this.dust.line(V(d.line[0]), V(d.line[1]), d.n);
    }

    // state
    this.respawning = false;
    this.outroOn = false;
    this.superFlight = false;
    this._stepT = 0;
    this._wasGliding = false;
    this._talkId = 0;
    this._keysHintT = 0;
    this._usedDouble = false;
    this._usedGlide = false;
    this._zzzT = 0;
    this.woken = 0;
    this._pipCenter = new THREE.Vector3();
  }

  // ------------------------------------------------------------------ building
  _makeMaterials() {
    this.mats = {
      bounce: toon(PALETTE.bounce, { emissive: PALETTE.bounce, emissiveIntensity: 0.28 }),
      move: toon(0x9fd0ff, { emissive: 0x5a8ad8, emissiveIntensity: 0.3 }),
      puff: toon(0xe6e3ff, { emissive: 0x8f8ad8, emissiveIntensity: 0.25 }),
      super: toon(0xff6fc4, { emissive: PALETTE.boost, emissiveIntensity: 0.55 }),
      tramp: toon(PALETTE.bounce, { emissive: PALETTE.bounce, emissiveIntensity: 0.2 }),
      bar: toon(PALETTE.planetViolet, { emissive: PALETTE.twilight, emissiveIntensity: 0.6 }),
      barGlow: glowMat(PALETTE.starGlow, 1.6),
      bulbDim: toon(0x5a5f8f, { emissive: 0x20234a }),
      bulbLit: glowMat(PALETTE.lamp, 1.7),
    };
  }

  _collider(e, box = null) {
    const bx = boxOf(e);
    const col = { box: box || new THREE.Box3(new THREE.Vector3(...bx.min), new THREE.Vector3(...bx.max)), def: e, type: e.type };
    if (e.bounce) col.bounce = e.bounce;
    if (ONE_WAY.has(e.type)) { col.oneWay = true; this.oneWay.push(col); }
    this.colliders.push(col);
    return col;
  }

  _cloudMesh(e, mat, extraScale = 1) {
    const [x, top, z] = e.p, [w, h, d] = e.s;
    const m = new THREE.Mesh(GEO.cloud, mat);
    m.position.set(x, top + 0.08, z);
    m.scale.set(w * extraScale, Math.max(1.2, h * 1.3), d * extraScale);
    this.scene.add(m);
    return m;
  }

  _addPlatform(e) {
    const g = this.game;
    switch (e.type) {
      case 'bar': return this._addBar(e);
      case 'sstar': { const col = this._collider(e); col.starIndex = this.sleepy.length; this.sleepy.push({ e, col, awake: false, wob: Math.random() * 6 }); col.onLand = () => this._wakeStar(col.starIndex); return; }
      default: break;
    }
    const col = this._collider(e);
    switch (e.type) {
      case 'street':
        col.onLand = () => { this._hitStreet = true; };
        break;
      case 'bounce': {
        const m = this._cloudMesh(e, this.mats.bounce);
        col.squish = this._squisher(m);
        break;
      }
      case 'tramp': {
        const [x, top, z] = e.p;
        const m = new THREE.Mesh(GEO.cyl, this.mats.tramp);
        m.position.set(x, top - 0.08, z);
        m.scale.set(e.s[0] * 0.92, 0.12, e.s[0] * 0.92);
        this.scene.add(m);
        col.squish = this._squisher(m);
        break;
      }
      case 'move': {
        const m = this._cloudMesh(e, this.mats.move);
        col.delta = new THREE.Vector3();
        this.movers.push({ col, mesh: m, base: new THREE.Vector3(...e.p), travel: new THREE.Vector3(...e.travel), off: new THREE.Vector3(), phase: 0 });
        break;
      }
      case 'puff': {
        const m = this._cloudMesh(e, this.mats.puff);
        const p = { col, mesh: m, state: 'idle', t: 0, base: m.position.clone(), scale: m.scale.clone(), k: 1 };
        col.onLand = () => { if (p.state === 'idle') { p.state = 'shake'; p.t = 1.0; g.audio.sfx('hide', { pitch: 1.4, vol: 0.7 }); } };
        this.puffs.push(p);
        break;
      }
      case 'super': {
        const m = this._cloudMesh(e, this.mats.super, 1.05);
        col.squish = this._squisher(m);
        col.onLand = () => this._superLaunch();
        const glow = makeGlow(PALETTE.boost, 9, 0.45);
        glow.position.set(e.p[0], e.p[1] + 0.3, e.p[2]);
        this.scene.add(glow);
        this.superGlow = glow;
        this.superCloud = e;
        break;
      }
      case 'ledge':
        col.onLand = () => this._outro();
        break;
      default: break;
    }
  }

  _squisher(mesh) {
    const s = { mesh, base: mesh.scale.clone(), t: 1 };
    this.squishers.push(s);
    return s;
  }

  _addBar(e) {
    const [x, top, z] = e.p, [len, h, wid] = e.s;
    const grp = new THREE.Group();
    grp.position.set(x, top, z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, h, wid), this.mats.bar);
    body.position.y = -h / 2;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len - 0.6, 0.06, 0.35), this.mats.barGlow);
    strip.position.y = 0.01;
    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.8, 0), this.mats.bar);
    hub.scale.set(1, 1.6, 1);
    hub.position.y = -h - 1.2;
    grp.add(body, strip, hub);
    this.scene.add(grp);
    const bar = { e, grp, angle: 0, spin: e.spin, segs: [] };
    for (const off of BAR_SEGS) {
      const col = this._collider({ ...e, type: 'bar', p: [x + off, top, z], s: [2, h, 2] });
      col.delta = new THREE.Vector3();
      bar.segs.push({ off, col });
    }
    this.bars.push(bar);
  }

  _buildSleepyStars() {
    const n = this.sleepy.length;
    // chubby 5-point star lying flat, top at y = 0
    const shape = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
      const r = i % 2 === 0 ? 1.7 : 1.0, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI);
    geo.translate(0, -0.47, 0);
    geo.computeVertexNormals();
    this.starSleepMesh = new THREE.InstancedMesh(geo, toon(0x7b78c0, { emissive: 0x2a2860, emissiveIntensity: 1 }), n);
    this.starAwakeMesh = new THREE.InstancedMesh(geo, toon(0xb8f4ff, { emissive: 0x3aa8d8, emissiveIntensity: 0.85 }), n);
    const faceGeo = new THREE.PlaneGeometry(1.5, 1.5);
    faceGeo.rotateX(-Math.PI / 2);
    faceGeo.rotateY(Math.PI);
    this.faceTex = [faceTexture(false), faceTexture(true)];
    this.faceSleepMesh = new THREE.InstancedMesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.faceTex[0], transparent: true, depthWrite: false }), n);
    this.faceAwakeMesh = new THREE.InstancedMesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.faceTex[1], transparent: true, depthWrite: false }), n);
    this.instanced = [this.starSleepMesh, this.starAwakeMesh, this.faceSleepMesh, this.faceAwakeMesh];
    for (const m of this.instanced) { m.frustumCulled = false; this.scene.add(m); }
    this.sleepy.forEach((st) => { st.yaw = rand(-0.25, 0.25); });
    this._updateStars(0);
  }

  _updateStars(dt) {
    const t = this.time;
    this.sleepy.forEach((st, i) => {
      const [x, top, z] = st.e.p;
      st.pop = Math.max(0, (st.pop || 0) - dt * 3);
      const breathe = st.awake ? 1 + st.pop * 0.35 : 1 + Math.sin(t * 1.6 + st.wob) * 0.04;
      _q.setFromAxisAngle(_yAxis, st.yaw + (st.awake ? Math.sin(t * 2 + i) * 0.08 : 0));
      const s = 1.0 * breathe;
      _v.set(x, top, z);
      _m4.compose(_v, _q, _v2.set(s, s, s));
      const zero = _m4.clone().scale(_v2.set(0, 0, 0));
      this.starSleepMesh.setMatrixAt(i, st.awake ? zero : _m4);
      this.starAwakeMesh.setMatrixAt(i, st.awake ? _m4 : zero);
      _v.y += 0.03;
      _m4.compose(_v, _q, _v2.set(s, s, s));
      this.faceSleepMesh.setMatrixAt(i, st.awake ? zero : _m4);
      this.faceAwakeMesh.setMatrixAt(i, st.awake ? _m4 : zero);
    });
    for (const m of this.instanced) m.instanceMatrix.needsUpdate = true;
  }

  _wakeStar(i) {
    const st = this.sleepy[i];
    if (!st || st.awake) return;
    st.awake = true;
    st.pop = 1;
    this.woken++;
    const g = this.game;
    g.audio.sfx('sparkle', { pitch: 1 + this.woken * 0.07 });
    _v.set(st.e.p[0], st.e.p[1] + 0.4, st.e.p[2]);
    this.particles.burst(_v, { count: 18, color: [0xb8f4ff, PALETTE.starGlow, PALETTE.stardust], speed: 4, size: 0.45, life: 0.7, up: 2 });
  }

  _buildCheckpoints() {
    this.cpState = this.cpObjs.map(({ cp, bulbAt }, i) => {
      const bulb = new THREE.Mesh(GEO.sphere, i === 0 ? this.mats.bulbLit : this.mats.bulbDim);
      bulb.position.set(...bulbAt);
      bulb.scale.setScalar(cp.kind === 'lantern' ? 0.5 : 0.42);
      const glow = makeGlow(cp.kind === 'antenna' ? 0xff6f8f : PALETTE.lamp, 4.5, 0.5);
      glow.position.copy(bulb.position);
      glow.visible = i === 0;
      this.scene.add(bulb, glow);
      // pennant for flags
      let flag = null;
      if (cp.kind === 'flag') {
        flag = new THREE.Mesh(GEO.cone, this.mats.bulbDim);
        flag.rotation.z = -Math.PI / 2;
        flag.scale.set(0.5, 0.8, 0.12);
        flag.position.set(bulbAt[0] + 0.45, bulbAt[1] - 0.35, bulbAt[2]);
        this.scene.add(flag);
      }
      // trigger around the spawn spot
      const [sx, sy, sz] = cp.spawn;
      const col = { box: new THREE.Box3(new THREE.Vector3(sx - 2.2, sy - 0.5, sz - 2.2), new THREE.Vector3(sx + 2.2, sy + 3, sz + 2.2)), solid: false };
      col.onTouch = () => this._activate(i);
      this.colliders.push(col);
      return { cp, bulb, glow, flag, lit: i === 0 };
    });
  }

  _buildHints() {
    this.hintsShown = new Set();
    HINTS.forEach((h, i) => {
      const [x, y, z] = h.p, [w, hh, d] = h.s;
      const col = { box: new THREE.Box3(new THREE.Vector3(x - w / 2, y - hh / 2, z - d / 2), new THREE.Vector3(x + w / 2, y + hh / 2, z + d / 2)), solid: false };
      col.onTouch = () => {
        if (this.hintsShown.has(i) || this.outroOn) return;
        this.hintsShown.add(i);
        this.game.ui.caption(h.text, 3);
      };
      this.colliders.push(col);
    });
  }

  // ------------------------------------------------------------------ flow
  start() {
    this.ctrl.controlsEnabled = true;
    const hud = this.game.ui.hud;
    hud.set('tl', '<span class="pill">🌙 Night Parkour</span>');
    hud.set('bc', '<span class="keys">Arrow keys move (camera follows you) · SPACE jump · SPACE again = double jump · hold SPACE = glide</span>');
    hud.set('bl', `<div style="position:relative;width:46px;height:230px">
      <div style="position:absolute;left:20px;top:26px;bottom:24px;width:7px;border-radius:4px;background:rgba(255,255,255,0.22)"></div>
      <div data-ch2="fill" style="position:absolute;left:20px;bottom:24px;width:7px;border-radius:4px;height:0;background:linear-gradient(#fff6c8,#ffd23f)"></div>
      <div style="position:absolute;top:-4px;left:6px;font-size:30px">🌙</div>
      <div style="position:absolute;bottom:-2px;left:8px;font-size:24px">🏠</div>
      <div data-ch2="mark" style="position:absolute;left:9px;bottom:24px;font-size:26px;transform:translateY(50%);filter:drop-shadow(0 0 6px #ffd23f)">⭐</div>
    </div>`);
    const slot = this.game.ui.hud.slots.bl;
    this._hudFill = slot.querySelector('[data-ch2="fill"]');
    this._hudMark = slot.querySelector('[data-ch2="mark"]');
    this._hudLast = -1;
    this.moonSay(['Psst! Little star! Up here!', 'Climb all the way up to me!']);
  }

  /** Moon talks (mouth flaps while the caption shows). */
  async moonSay(lines) {
    if (!Array.isArray(lines)) lines = [lines];
    const id = ++this._talkId;
    this.moon.talking = true;
    await this.say(lines.map((text) => ({ who: MOON_WHO, text })), { hold: 2.2 });
    if (id === this._talkId) this.moon.talking = false;
  }

  _activate(i) {
    if (i <= this.cpIndex || this.outroOn) return;
    for (let k = this.cpIndex + 1; k <= i; k++) this._light(k);
    this.cpIndex = i;
    const cp = CHECKPOINTS[i];
    const g = this.game;
    g.audio.sfx('checkpoint');
    g.ui.toast(cp.major ? 'Checkpoint!' : 'Saved!');
    this.pip.spin();
    this.particles.burst(this.cpState[i].bulb.position, { count: 24, color: [PALETTE.lamp, PALETTE.starGlow, PALETTE.stardust], speed: 5, size: 0.5, life: 0.9 });
    if (cp.moon) this.moonSay(cp.moon);
  }

  _light(k) {
    const s = this.cpState[k];
    if (s.lit) return;
    s.lit = true;
    s.bulb.material = this.mats.bulbLit;
    if (s.flag) s.flag.material = this.mats.bulbLit;
    s.glow.visible = true;
    s.pop = 1;
  }

  respawn() {
    if (this.outroOn) return;
    const cp = CHECKPOINTS[this.cpIndex];
    const p = new THREE.Vector3(...cp.spawn);
    this.ctrl.frozen = false;
    this.ctrl.controlsEnabled = true;
    this.ctrl.teleport(p, cp.facing);
    this.cam.snap(p, cp.facing);
    this.pip.group.visible = true;
    this.pip.group.rotation.set(0, cp.facing, 0);
    this.pip.squash(-0.35);
    this.pip.flash();
    this.superFlight = false;
    this.respawning = false;
    this._hitStreet = false;
    this.particles.burst(_v.copy(p).setY(p.y + 0.5), { count: 16, color: [PALETTE.starGlow, PALETTE.stardust], speed: 3, size: 0.4, life: 0.6 });
    this.game.audio.sfx('blip', { pitch: 1.5 });
  }

  _fall() {
    if (this.respawning || this.outroOn) return;
    this.respawning = true;
    const g = this.game;
    g.audio.sfx('hit', { vol: 0.6 });
    g.audio.sfx('whoosh', { pitch: 0.7, vol: 0.6 });
    this.particles.burst(_v.copy(this.ctrl.position).setY(this.ctrl.position.y + 0.4), { count: 22, color: [0xffffff, PALETTE.cloud], speed: 4, size: 0.7, life: 0.6 });
    this.pip.group.visible = false;
    this.ctrl.frozen = true;
    this.wait(0.35).then(() => { if (this.respawning) this.respawn(); });
  }

  _superLaunch() {
    const ctrl = this.ctrl, g = this.game;
    const P = ctrl.position;
    const [tx, ty, tz] = SUPER_TARGET;
    const vy = Math.max(22, Math.sqrt(2 * 22 * (ty + 2.5 - P.y)));
    const t = (vy + Math.sqrt(vy * vy - 44 * (ty - P.y))) / 22;
    ctrl.launch(new THREE.Vector3((tx - P.x) / t, vy, (tz - P.z) / t));
    ctrl.controlsEnabled = false;
    ctrl.facing = Math.atan2(tx - P.x, tz - P.z);
    this.superFlight = true;
    g.audio.sfx('boost', { pitch: 1.2 });
    g.audio.sfx('whoosh');
    g.shake(0.18, 0.25);
    this.pip.squash(-0.5);
    this.pip.spin();
    const sq = ctrl.colliders.find((c) => c.def === this.superCloud)?.squish;
    if (sq) sq.t = 0;
    this.particles.burst(_v.copy(P).setY(P.y + 0.3), { count: 30, color: [PALETTE.boost, PALETTE.bounce, 0xffffff], speed: 7, size: 0.6, life: 0.8 });
    g.ui.caption('<span class="who">Pip</span>Wheeeee!', 1.6);
  }

  // ------------------------------------------------------------------ outro
  async _outro() {
    if (this.outroOn) return;
    this.outroOn = true;
    this.superFlight = false;
    const g = this.game, ctrl = this.ctrl;
    ctrl.controlsEnabled = false;
    ctrl.velocity.set(0, 0, 0);
    ctrl.frozen = true;
    ctrl.facing = 0;
    g.ui.hud.set('bc', '');
    g.ui.stopTalking();
    g.audio.sfx('fanfare');
    g.ui.toast('You made it!', 1.6);
    this.pip.spin();
    this.pip.squash(0.4);
    this.particles.burst(_v.copy(ctrl.position).setY(ctrl.position.y + 0.5), { count: 40, color: [PALETTE.star, PALETTE.starGlow, PALETTE.stardust, PALETTE.bounce], speed: 6, size: 0.6, life: 1.1 });
    this.cam.enabled = false;
    this.cut = { t: 0, from: this.camera.position.clone(), fromLook: this._pipCenter.clone() };

    await this.wait(1.2);
    this.moon.mood = 'smile';
    await this.moonSay(['A UFO took your map?', 'I saw it zoom that way!']);
    this.moonLook = new THREE.Vector3(80, 130, 120); // eyes glance off toward where the UFO went
    await this.wait(0.6);
    this.moonLook = null;
    await this.moonSay('Hold on tight...');
    // big breath: cheeks puff
    this.moon.mood = 'pucker';
    this.moon.puff = 1;
    g.audio.tone({ freq: 180, slideTo: 520, dur: 0.9, type: 'sine', vol: 0.16 });
    g.audio.noise({ dur: 0.9, vol: 0.08, filterFreq: 300, filterTo: 1200, q: 2 });
    await this.wait(1.1);
    // BLOW!
    this.moon.puff = 0.15;
    this.blowT = 0;
    g.audio.sfx('wind', { vol: 1.4 });
    g.audio.sfx('whoosh', { pitch: 0.6, vol: 1.2 });
    g.shake(0.3, 0.3);
    g.hitStop(0.05);
    this.pipFly = { vel: new THREE.Vector3(13, 15, -15), spin: 0 };
    this.pip.setMood('happy');
    g.ui.caption('<span class="who">Pip</span>Whoaaaa!', 2);
    await this.wait(2.6);
    this.complete();
  }

  _updateOutro(dt) {
    const cam = this.camera, pip = this.pip;
    // cinematic camera
    if (this.cut) {
      this.cut.t += dt;
      const k = 1 - Math.exp(-this.cut.t * 1.4);
      const shot = _v.set(14, 86, 151);
      cam.position.lerpVectors(this.cut.from, shot, k);
      const look = _v2.set(0, 91, 186);
      if (this.pipFly) {
        // follow Pip as it tumbles off into the stars
        // keep both the Moon and the tumbling Pip in frame, with a little FOV kick
        this.cut.look = this.cut.look || look.clone();
        this.cut.look.lerp(_v.lerpVectors(look, pip.group.position, 0.72), 1 - Math.exp(-dt * 4));
        cam.lookAt(this.cut.look);
        cam.fov = damp(cam.fov, 70, 3, dt);
        cam.updateProjectionMatrix();
      } else {
        cam.lookAt(this.cut.fromLook.lerp(look, k));
      }
    }
    if (this.pipFly) {
      const f = this.pipFly;
      this.blowT += dt;
      pip.group.position.addScaledVector(f.vel, dt);
      f.vel.multiplyScalar(Math.pow(0.85, dt));
      pip.group.rotation.x += dt * 9;
      pip.group.rotation.z += dt * 5;
      if ((f.spin -= dt) < 0) { pip.spin(); f.spin = 0.35; }
      this.particles.emit(pip.group.position, { color: Math.random() < 0.5 ? PALETTE.starGlow : PALETTE.stardust, size: 0.5, life: 0.9, vel: _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)) });
      // wind cone out of the Moon's mouth
      if (this.blowT < 1.8) {
        const mouth = this.moon.mouthWorld(_v2);
        for (let i = 0; i < 6; i++) {
          const dir = new THREE.Vector3(rand(-0.3, 0.3) + 0.35, rand(-0.5, 0.1), -1).normalize();
          this.particles.emit(mouth, { vel: dir.multiplyScalar(rand(22, 34)), color: Math.random() < 0.6 ? 0xffffff : PALETTE.cloud, size: rand(0.8, 1.6), life: rand(0.8, 1.3), drag: 0.6 });
        }
      }
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game, input = g.input, ctrl = this.ctrl, pip = this.pip;
    if (g.debug && this.started) this._debugKeys(input);

    this._updateMovers(dt);
    this._updatePuffs(dt);
    // one-way platforms: solid only when Pip is above them (no head bonks, no edge snags)
    const feet = ctrl.position.y;
    for (const c of this.oneWay) c.enabled = c.alive !== false && feet >= c.box.max.y - 0.3;

    if (!this.outroOn) {
      const ev = ctrl.update(dt, input, this.cam.yaw);
      this._juice(dt, ev);
      if (!this.respawning && (this._hitStreet || ctrl.position.y < CHECKPOINTS[this.cpIndex].spawn[1] - 12)) this._fall();
      this._hitStreet = false;
      // super flight: hand control back if something went wrong (we're falling well below the ledge)
      if (this.superFlight && ctrl.grounded) { this.superFlight = false; ctrl.controlsEnabled = true; }

      // camera (swing behind Pip during the super-bounce flight so you see the Moon coming)
      if (this.superFlight) this.cam.yaw = dampAngle(this.cam.yaw, ctrl.facing + Math.PI, 5, dt);
      this.cam.update(dt, ctrl.position, ctrl);
      this.camTilt = damp(this.camTilt, this._moonTilt(), 3, dt);
      this.camera.rotateX(this.camTilt);

      pip.group.position.copy(ctrl.position);
      pip.group.rotation.y = ctrl.facing;
      pip.group.rotation.z = ctrl.gliding ? Math.sin(this.time * 9) * 0.25 : damp(pip.group.rotation.z, 0, 10, dt);
      pip.update(dt, { speed: ctrl.horizontalSpeed, grounded: ctrl.grounded, vy: ctrl.velocity.y });
      pip.setShadow(ctrl.groundBelow());
    } else {
      this._updateOutro(dt);
      pip.update(dt, { speed: 0, grounded: !this.pipFly, vy: 0 });
      if (this.pipFly) pip.setShadow(null);
    }
    this._pipCenter.copy(pip.group.position).y += 0.4;

    // sky follows the camera
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);

    this.moon.update(dt, this.moonLook || this._pipCenter);
    this._updateStars(dt);
    this._updateSquish(dt);
    this._updateCheckpointFx(dt);
    if (this.superGlow) this.superGlow.material.opacity = 0.35 + Math.sin(this.time * 4) * 0.12;
    if (!this.outroOn) this.dust.update(dt, this._pipCenter, 0.95);
    else this.dust.update(dt, null);
    this._updateHud(dt);
  }

  /** How far to tilt the camera up so the Moon stays in the top of the frame (Pip drops lower on screen). */
  _moonTilt() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    _v.set(...MOON.center).sub(cam.position);
    const elev = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
    const yawToMoon = Math.atan2(_v.x, _v.z);
    cam.getWorldDirection(_v2);
    const lookPitch = Math.asin(clamp(_v2.y, -1, 1));
    const camYaw = Math.atan2(_v2.x, _v2.z);
    const facing = clamp(Math.cos(yawToMoon - camYaw) * 1.6 - 0.4, 0, 1);
    const halfFov = THREE.MathUtils.degToRad(cam.fov / 2);
    // capped so Pip stays above the caption box
    const want = clamp(elev - halfFov * 0.78 - lookPitch, 0.04, 0.24);
    return 0.04 + (want - 0.04) * facing;
  }

  _juice(dt, ev) {
    const g = this.game, ctrl = this.ctrl, pip = this.pip, P = ctrl.position;
    if (ev.jumped) {
      g.audio.sfx('jump');
      pip.squash(-0.28);
      this.particles.burst(_v.copy(P).setY(P.y + 0.1), { count: 6, color: 0xffffff, speed: 1.5, size: 0.25, life: 0.3 });
    }
    if (ev.doubleJumped) {
      g.audio.sfx('doubleJump');
      pip.spin();
      pip.squash(-0.2);
      this.particles.burst(_v.copy(P).setY(P.y + 0.4), { count: 16, color: [PALETTE.starGlow, PALETTE.star, PALETTE.stardust], speed: 3.5, size: 0.4, life: 0.6 });
      this._usedDouble = true;
    }
    if (ev.bounced) {
      const c = ctrl.ground;
      const big = (c?.bounce || 14) >= 16;
      g.audio.sfx('boost', { pitch: big ? 1.15 : 1.3, vol: 0.8 });
      g.audio.sfx('doubleJump', { pitch: 0.7, vol: 0.6 });
      pip.squash(-0.45);
      g.shake(0.06, 0.12);
      if (c?.squish) c.squish.t = 0;
      this.particles.burst(_v.copy(P).setY(P.y + 0.15), { count: 18, color: [PALETTE.bounce, 0xffffff, PALETTE.boost], speed: 5, size: 0.5, life: 0.6 });
    } else if (ev.landed && ev.landSpeed > 2.5) {
      const cloudy = CLOUDY.has(ctrl.ground?.type);
      g.audio.sfx('land', { pitch: cloudy ? 1.6 : 1, vol: Math.min(1, ev.landSpeed / 10) });
      pip.squash(Math.min(0.45, ev.landSpeed * 0.035));
      this.particles.burst(_v.copy(P).setY(P.y + 0.1), { count: cloudy ? 12 : 8, color: cloudy ? [PALETTE.cloud, 0xffffff] : 0xd8d2f0, speed: 2.2, size: cloudy ? 0.55 : 0.3, life: 0.45, up: 0.5 });
      if (ev.landSpeed > 14) g.shake(0.08, 0.12);
    }
    // footsteps + sparkle trail
    if (ctrl.grounded && ctrl.horizontalSpeed > 2) {
      this._stepT -= dt;
      if (this._stepT <= 0) { this._stepT = 0.26; g.audio.sfx('step', { pitch: CLOUDY.has(ctrl.ground?.type) ? 1.8 : 1 }); }
    }
    if ((ctrl.horizontalSpeed > 2 || !ctrl.grounded) && Math.random() < dt * 22) {
      this.particles.emit(_v.copy(P).setY(P.y + 0.4), { size: 0.22, life: 0.5, color: PALETTE.starGlow });
    }
    // glide
    if (ctrl.gliding) {
      if (!this._wasGliding) { g.audio.sfx('whoosh', { pitch: 1.4, vol: 0.5 }); this._usedGlide = true; }
      if (Math.random() < dt * 30) this.particles.emit(_v.copy(P).setY(P.y + 0.4), { size: 0.35, life: 0.7, color: Math.random() < 0.5 ? PALETTE.stardust : PALETTE.starGlow, vel: _v2.set(rand(-1, 1), 1.2, rand(-1, 1)) });
    }
    this._wasGliding = ctrl.gliding;
  }

  _updateMovers(dt) {
    for (const m of this.movers) {
      m.phase += dt * 0.667; // max speed = |travel| * 0.667 / 2 = 2 m/s
      const k = 0.5 - 0.5 * Math.cos(m.phase);
      _v.copy(m.travel).multiplyScalar(k);
      m.col.delta.subVectors(_v, m.off);
      m.off.copy(_v);
      m.col.box.translate(m.col.delta);
      m.mesh.position.add(m.col.delta);
    }
    for (const b of this.bars) {
      b.angle += b.spin * dt;
      b.grp.rotation.y = -b.angle;
      const [cx, , cz] = b.e.p;
      const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
      for (const s of b.segs) {
        const box = s.col.box;
        const nx = cx + ca * s.off, nz = cz + sa * s.off;
        const ox = (box.min.x + box.max.x) / 2, oz = (box.min.z + box.max.z) / 2;
        s.col.delta.set(nx - ox, 0, nz - oz);
        box.translate(s.col.delta);
      }
    }
  }

  _updatePuffs(dt) {
    const g = this.game;
    for (const p of this.puffs) {
      const m = p.mesh;
      if (p.state === 'shake') {
        p.t -= dt;
        m.position.set(p.base.x + Math.sin(this.time * 50) * 0.12, p.base.y + Math.sin(this.time * 37) * 0.05, p.base.z + Math.cos(this.time * 43) * 0.12);
        if (p.t <= 0) {
          p.state = 'gone'; p.t = 3; p.col.alive = false;
          m.position.copy(p.base);
          g.audio.sfx('whoosh', { pitch: 1.8, vol: 0.5 });
          this.particles.burst(_v.copy(p.base).setY(p.base.y - 0.3), { count: 20, color: [0xffffff, PALETTE.cloud], speed: 3, size: 0.9, life: 0.7 });
        }
      } else if (p.state === 'gone') {
        p.t -= dt;
        p.k = damp(p.k, 0, 14, dt);
        if (p.t <= 0 && !this.ctrl.getBox().intersectsBox(p.col.box)) { p.state = 'idle'; p.col.alive = true; p.k = 0.01; }
      } else {
        p.k = damp(p.k, 1, 7, dt);
        const wob = 1 + Math.sin(this.time * 3 + p.base.x) * 0.03;
        m.position.y = p.base.y + Math.sin(this.time * 1.7 + p.base.z) * 0.06;
        m.scale.set(p.scale.x * p.k * wob, p.scale.y * p.k, p.scale.z * p.k / wob);
        continue;
      }
      m.scale.set(p.scale.x * p.k, p.scale.y * p.k, p.scale.z * p.k);
      m.visible = p.k > 0.02;
    }
  }

  _updateSquish(dt) {
    for (const s of this.squishers) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + dt * 2.2);
      const k = Math.sin(s.t * Math.PI * 3) * (1 - s.t) * 0.45;
      s.mesh.scale.set(s.base.x * (1 + k * 0.4), s.base.y * (1 - k), s.base.z * (1 + k * 0.4));
    }
  }

  _updateCheckpointFx(dt) {
    for (const s of this.cpState) {
      if (!s.lit) continue;
      s.pop = Math.max(0, (s.pop || 0) - dt * 2);
      s.glow.scale.setScalar(4.5 + Math.sin(this.time * 3) * 0.4 + s.pop * 5);
    }
    // sleepy "z"s drifting up off the stars that are still asleep
    this._zzzT -= dt;
    if (this._zzzT <= 0) {
      this._zzzT = 0.35;
      const asleep = this.sleepy.filter((st) => !st.awake);
      if (asleep.length) {
        const st = asleep[Math.floor(Math.random() * asleep.length)];
        this.particles.emit(_v.set(st.e.p[0], st.e.p[1] + 0.3, st.e.p[2]), { vel: _v2.set(rand(-0.3, 0.3), 1.0, rand(-0.3, 0.3)), color: PALETTE.cloud, size: 0.35, life: 1.6 });
      }
    }
  }

  _updateHud(dt) {
    if (!this._hudMark) return;
    const prog = clamp(this.ctrl.position.y / TOP_Y, 0, 1);
    const q = Math.round(prog * 200);
    if (q !== this._hudLast) {
      this._hudLast = q;
      this._hudMark.style.bottom = `calc(24px + ${(prog * 180).toFixed(1)}px)`;
      this._hudFill.style.height = `${(prog * 180).toFixed(1)}px`;
    }
    this._keysHintT += dt;
    if (this._keysHintT > 14 || (this._usedDouble && this._usedGlide && this._keysHintT > 6)) {
      if (!this._keysHidden) { this._keysHidden = true; this.game.ui.hud.set('bc', ''); }
    }
  }

  _debugKeys(input) {
    if (input.pressed('KeyP')) {
      this.cpIndex = CHECKPOINTS.length - 1;
      for (let k = 0; k <= this.cpIndex; k++) this._light(k);
      this.ctrl.teleport(new THREE.Vector3(...SUPER_TARGET), 0);
      this.pip.group.position.copy(this.ctrl.position);
      this.cam.snap(this.ctrl.position, 0);
      this._pipCenter.copy(this.ctrl.position).y += 0.4;
      this._outro();
      return;
    }
    for (let n = 1; n <= 5; n++) {
      if (!input.pressed(`Digit${n}`)) continue;
      const idx = CHECKPOINTS.findIndex((c) => c.warp === n);
      if (idx < 0) continue;
      for (let k = 0; k <= idx; k++) this._light(k);
      this.cpIndex = idx;
      this.respawn();
    }
  }

  dispose() {
    for (const m of this.instanced || []) m.dispose();
    for (const t of this.faceTex || []) t.dispose();
    this.moon?.dispose();
    super.dispose();
  }
}

// ------------------------------------------------------------------ sleepy star faces
function faceTexture(awake) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  g.strokeStyle = '#1b1740';
  g.fillStyle = '#1b1740';
  g.lineWidth = 7;
  if (awake) {
    for (const x of [42, 86]) {
      g.beginPath(); g.ellipse(x, 58, 9, 13, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + 3, 52, 4, 0, Math.PI * 2); g.fill(); g.fillStyle = '#1b1740';
    }
    g.beginPath(); g.arc(64, 74, 14, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.fillStyle = 'rgba(255,120,160,0.75)';
    for (const x of [26, 102]) { g.beginPath(); g.ellipse(x, 78, 9, 6, 0, 0, Math.PI * 2); g.fill(); }
  } else {
    for (const x of [42, 86]) { g.beginPath(); g.arc(x, 56, 10, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); }
    g.beginPath(); g.ellipse(64, 84, 5, 6, 0, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
