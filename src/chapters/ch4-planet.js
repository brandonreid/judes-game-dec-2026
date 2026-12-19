// Chapter 4: Home Sweet Planet. Cozy free-roam on a real tiny sphere (radius 25 m), 5 Glow Seeds
// that wake the planet up, 3 secrets (crown, telescope, swing) and the game's ending.
//
// Pip on the sphere = a unit "up" vector + a tangent "fwd" + a height above the surface.
// Walking rotates up/fwd around (up x fwd); turning rotates fwd around up. No lat/long, no poles.
import * as THREE from 'three';
import { Chapter } from '../engine/Chapter.js';
import { Stardust } from '../engine/Stardust.js';
import { PALETTE, toon, glowMat, makeGlow, makeStarfield, glowTexture, damp, clamp, lerp, rand } from '../engine/fx.js';
import { makeZib } from './shared/Zib.js';
import { R, dirLL, along, walk, towards, angDist, projectTangent, frameQuat, slerpDir, tangentOf } from './ch4/sphere.js';
import { buildWorld, topAt, LAYOUT } from './ch4/world.js';
import { Flowers } from './ch4/flowers.js';
import { makeDawnSky, makeMoon } from './ch4/sky.js';
import { makePicklesWindow } from './ch4/pickles.js';
import { bakeGroup, part } from './ch4/bake.js';
import { HomeLife } from './ch4/home.js';
import { FRIENDS } from './shared/friends/index.js';

const WALK = 6, BACK = 4.5, TURN = (150 * Math.PI) / 180, JUMP = 8, DOUBLE_JUMP = 7.5, GRAV = 20, STEP = 0.5;
const PIP_R = 0.35, PIP_H = 0.9;
const T_LAND = 4.1, T_INTRO = 4.7;
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const ZIB = (text) => ({ who: '<span style="color:#7CFC6B">Zib</span>', text });
const PIP = (text) => ({ who: 'Pip', text });
const SECRETS = ['crown', 'telescope', 'swing'];
const PICKLES_AT = new THREE.Vector3(0, 0, -430);
const MOON_AT = new THREE.Vector3(-150, 150, -250);

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

class Body {
  constructor(up, fwd) {
    this.up = up.clone().normalize();
    this.fwd = projectTangent(fwd.clone(), this.up);
    this.h = 0; this.vh = 0; this.speed = 0; this.grounded = true; this.ground = 0;
  }
}

export default class PlanetChapter extends Chapter {
  async init() {
    this.usesPointerLock = true;
    const s = this.scene;
    this.camera.fov = 62;
    this.camera.far = 1500;
    this.camera.updateProjectionMatrix();

    // shared materials for baked props
    this.mats = {
      lit: toon(0xffffff, { vertexColors: true }),
      ground: toon(0xffffff, { vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      glowLive: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };
    this.mats.glow.color.setScalar(0.4);

    // sky, stars, moon
    this.sunDir = new THREE.Vector3(0.9, -0.15, 0.4).normalize();
    this.sky = makeDawnSky(this.sunDir);
    this.stars = makeStarfield(2200, 560, { size: 1.8 });
    s.add(this.sky, this.stars);
    this.moon = makeMoon(30);
    this.moon.group.position.copy(MOON_AT);
    this.moon.group.lookAt(0, 0, 0);
    s.add(this.moon.group);
    this.halo = makeGlow(0xffc0e0, 110, 0);
    this.halo.visible = false;
    s.add(this.halo);

    // lights (ambient + a "sun" that follows Pip so every side of the planet is lit)
    this.ambient = new THREE.AmbientLight(0x7078d0, 1.1);
    this.sun = new THREE.DirectionalLight(0xb8c4ff, 1.2);
    this.sunTarget = new THREE.Object3D();
    this.sun.target = this.sunTarget;
    s.add(this.ambient, this.sun, this.sunTarget);

    // the planet
    this.world = buildWorld(this);
    this.solids = this.world.solids;
    this.flowers = new Flowers(s, this.world.flowerDirs);

    // seeds
    this.seeds = this.world.seeds.map((sd, i) => this._makeSeed(sd, i));
    this.seedCount = 0;
    this._makeCrown();

    // Pip + Zib
    this.pip = this.makePip();
    s.add(this.pip.group);
    this.body = new Body(this.world.spawnDir, this.world.spawnFwd);
    this.zib = makeZib();
    this.zibBody = new Body(this.world.ufoDir, this.world.spawnFwd);
    this.zibFree = false;
    this.zib.group.position.set(0, 0.25, 0);
    this.world.ufo.root.add(this.zib.group);
    this.zibShadow = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.zibShadow.rotation.x = -Math.PI / 2;
    this.zibShadow.visible = false;
    this.zibShadow.renderOrder = 1;
    s.add(this.zibShadow);

    // stardust (30)
    this.dust = new Stardust(this, this._dustSpots());

    // Star Map trail (one Points object)
    this._makeMapTrail();
    this._makeMapScroll();
    this._makeSweepRing();
    this._makeRipples();

    // telescope secret
    this.pickles = makePicklesWindow();
    this.pickles.group.position.copy(PICKLES_AT);
    s.add(this.pickles.group);
    this._makeOverlays();

    // UFO parked pose (it flies in during the intro)
    const u = this.world.ufo.group;
    this.ufoPark = { pos: u.position.clone(), quat: u.quaternion.clone() };

    // state
    this.mode = 'intro';
    this.dawn = 0; this.dawnTarget = 0;
    this.camUp = this.body.up.clone();
    this.camFwd = this.body.fwd.clone();
    this.camH = 0; this.camDist = 6.5; this.camPitch = 0;
    this.camPose = { pos: new THREE.Vector3(), up: new THREE.Vector3(), look: new THREE.Vector3() };
    this.jumpBuf = 0; this.coyote = 0; this.stepT = 0; this.splashT = 0;
    this.revealed = false; this.revealStarted = false; this.landed = false;
    this.hintsOn = false; this.chatT = 30; this.zibStuckT = 0;
    this.keysHintT = 0; this.usedKeys = false;
    this.secretsFound = SECRETS.filter((x) => this.game.save.secrets.includes(x)).length;
    this.fireworks = false; this.fwT = 0;
    this.endingDone = false;
    this.camTween = null;
    this._introSetup();
    this._applyDawn(0);
    this._updateIntro(0);

    // post-game: open door, Pip's room, friends living here (ch4/home.js)
    this.zibTarget = null;
    this.home = new HomeLife(this);
    await this.home.init();
    if (!this.alive) return;
    this.home.setupEntry();
  }

  /** Non-story entry (e.g. back from the galaxy): the planet as it is after the ending. */
  _skipToFinished() {
    for (const s of this.seeds) {
      s.taken = true; s.beam.visible = false; s.beamMat.opacity = 0;
      s.g.position.y = 0.25; s.g.scale.setScalar(0.6); s.glow.material.opacity = 0.35;
    }
    this.seedCount = 5;
    for (const it of this.flowers.items) { it.target = 1; it.b = 1; it.v = 0; it.delay = 0; }
    this.flowers.update(0);
    this.dawn = this.dawnTarget = 1;
    this._applyDawn(1);
    this.mats.glow.color.setScalar(1.15);
    this.revealStarted = this.revealed = true;
    this.hintsOn = true; this.endingDone = true; this.landed = true;
    this.chatT = 25;
    const W = this.world;
    W.ufo.group.position.copy(this.ufoPark.pos);
    W.ufo.group.quaternion.copy(this.ufoPark.quat);
    W.ufo.setBeam(false);
    if (!this.zibFree) this._releaseZib(true);
    this.body.h = 0; this.body.grounded = true;
    this.mode = 'play';
    if (this.pip.shadow) this.pip.shadow.visible = true;
  }

  // ================================================================ building bits
  _makeSeed(sd, i) {
    const g = new THREE.Group();
    const parts = new THREE.Group();
    parts.add(part(new THREE.SphereGeometry(0.26, 14, 10), 0xfff1a0, { glow: 1.7, scale: [0.85, 1.1, 0.85] }));
    parts.add(part(new THREE.SphereGeometry(0.13, 8, 6), 0x9dff8a, { glow: 1.4, pos: [0.12, 0.33, 0], scale: [1.4, 0.4, 0.8], rot: [0, 0, 0.5] }));
    parts.add(part(new THREE.SphereGeometry(0.11, 8, 6), 0x9dff8a, { glow: 1.4, pos: [-0.1, 0.3, 0], scale: [1.4, 0.4, 0.8], rot: [0, 0, -0.6] }));
    const body = bakeGroup(parts, this.mats.lit, this.mats.glowLive);
    g.add(body);
    const glow = makeGlow(0xffe9a0, 2.6, 0.7);
    g.add(glow);
    // tall light beam so seeds can be spotted from far away (after the Star Map lights up)
    const beamGeo = new THREE.CylinderGeometry(0.12, 0.2, 26, 8, 4, true);
    beamGeo.translate(0, 13, 0);
    const pos = beamGeo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) { const f = Math.pow(1 - pos.getY(k) / 26, 1.6); col[k * 3] = f; col[k * 3 + 1] = f * 0.9; col[k * 3 + 2] = f * 0.55; }
    beamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.visible = false;
    const root = new THREE.Group();
    root.position.copy(sd.dir).multiplyScalar(R);
    frameQuat(sd.dir, tangentOf(sd.dir, _v), root.quaternion);
    root.add(g, beam);
    g.position.y = sd.lift;
    this.scene.add(root);
    return { ...sd, i, root, g, body, glow, beam, beamMat, taken: false, hinted: false, pop: 0, world: sd.dir.clone().multiplyScalar(R + sd.lift) };
  }

  _makeCrown() {
    const c = this.world.crown;
    const parts = new THREE.Group();
    const gold = 0xffc400;
    parts.add(part(new THREE.CylinderGeometry(0.15, 0.13, 0.1, 12, 1, true), gold));
    parts.add(part(new THREE.TorusGeometry(0.145, 0.018, 5, 16), 0xffe066, { rot: [Math.PI / 2, 0, 0], pos: [0, -0.05, 0] }));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.add(part(new THREE.ConeGeometry(0.035, 0.1, 5), gold, { pos: [Math.cos(a) * 0.14, 0.09, Math.sin(a) * 0.14] }));
      parts.add(part(new THREE.SphereGeometry(0.02, 6, 4), PALETTE.starGlow, { glow: 1.8, pos: [Math.cos(a) * 0.14, 0.145, Math.sin(a) * 0.14] }));
    }
    parts.add(part(new THREE.OctahedronGeometry(0.035), PALETTE.boost, { glow: 1.8, pos: [0, 0.02, 0.15] }));
    const mesh = bakeGroup(parts, this.mats.lit, this.mats.glowLive);
    // the band is open-ended: show its inside too
    mesh.children[0].material = toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide });
    mesh.scale.setScalar(4.5);
    const g = new THREE.Group();
    g.add(mesh, makeGlow(0xffe066, 4, 0.6));
    const root = new THREE.Group();
    root.position.copy(c.dir).multiplyScalar(R);
    frameQuat(c.dir, tangentOf(c.dir, _v), root.quaternion);
    g.position.y = c.lift;
    root.add(g);
    this.scene.add(root);
    this.crown = { ...c, root, g, mesh, taken: this.game.save.secrets.includes('crown'), hinted: false, world: c.dir.clone().multiplyScalar(R + c.lift) };
    root.visible = !this.crown.taken;
  }

  _dustSpots() {
    const W = this.world, L = LAYOUT, out = [];
    const at = (d, lift) => d.clone().multiplyScalar(R + lift);
    for (let i = 0; i < 6; i++) out.push(at(slerpDir(W.spawnDir, L.pond, 0.18 + i * 0.12), 0.8));
    for (let i = 0; i < 5; i++) out.push(at(dirLL(76, i * 72), 0.8));
    for (let i = 0; i < 5; i++) out.push(at(dirLL(-74, i * 72 + 20), 0.8));
    const b = this.world.bouncers[2];
    for (let i = 0; i < 3; i++) out.push(at(b.dir, 3.2 + i * 2.0));
    const toPond = towards(L.hill, L.pond);
    for (let i = 0; i < 4; i++) out.push(at(walk(L.hill, toPond, 4.2 + i * 2.2), 0.8 + Math.max(0, 1.2 - i * 0.5)));
    const archZ = towards(L.arch, L.pond);
    for (const k of [-5, -3, 3, 5]) out.push(at(walk(L.arch, archZ, k), 0.8));
    const toSpawn = towards(L.ufo, W.spawnDir);
    for (let i = 0; i < 3; i++) out.push(at(walk(walk(L.ufo, toSpawn, 4.2), tangentOf(L.ufo, _v), (i - 1) * 1.6), 0.8));
    // safety: keep dust out of walls
    return out.map((p) => {
      const d = p.clone().normalize();
      for (const s of this.solids) {
        if (s.hill || s.top < 20) continue;
        if (angDist(d, s.dir) * R < s.rad + 0.4) return walk(s.dir, towards(s.dir, d), s.rad + 0.8).multiplyScalar(p.length());
      }
      return p;
    });
  }

  _makeMapTrail() {
    const N = 36;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ size: 0.75, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.mapTrail = new THREE.Points(geo, mat);
    this.mapTrail.frustumCulled = false;
    this.mapTrail.visible = false;
    this.mapN = N;
    this.mapK = 0;
    this.scene.add(this.mapTrail);
  }

  _makeMapScroll() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 176;
    const x = c.getContext('2d');
    x.fillStyle = '#f4ebc1'; x.beginPath(); x.roundRect(4, 4, 248, 168, 22); x.fill();
    x.fillStyle = '#1b1f5e'; x.beginPath(); x.roundRect(16, 16, 224, 144, 14); x.fill();
    x.strokeStyle = '#5ce1e6'; x.setLineDash([6, 8]); x.lineWidth = 4;
    const pts = [[40, 120], [80, 60], [130, 100], [175, 45], [215, 110]];
    x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke();
    for (const [a, b] of pts) { x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(a, b, 9, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#7be07b'; x.beginPath(); x.arc(128, 140, 12, 0, Math.PI * 2); x.fill();
    this.mapTex = new THREE.CanvasTexture(c);
    this.mapTex.colorSpace = THREE.SRGBColorSpace;
    this.mapScroll = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mapTex, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
    this.mapScroll.visible = false;
    this.scene.add(this.mapScroll);
    this.scrollT = -1;
  }

  _makeSweepRing() {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 4, 96), new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.stardust).multiplyScalar(2), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    m.visible = false;
    this.sweep = m;
    this.sweepT = -1;
    this.scene.add(m);
  }

  _makeRipples() {
    this.ripples = [];
    const geo = new THREE.RingGeometry(0.75, 0.92, 28);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false;
      this.scene.add(m);
      this.ripples.push({ m, t: 1 });
    }
    this.rippleI = 0;
  }

  _makeOverlays() {
    const root = this.game.ui.root;
    const mk = (css) => { const d = document.createElement('div'); Object.assign(d.style, { position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'opacity 0.3s ease' }, css); root.insertBefore(d, root.firstChild); return d; };
    this.maskEl = mk({ background: 'radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 31vmin, rgba(20,16,60,0.9) 32vmin, #000 34vmin)' });
    this.blackEl = mk({ background: '#000' });
  }

  // ================================================================ lifecycle
  start() {
    this.game.ui.hud.set('tl', '<span class="pill">Home Sweet Planet</span>');
    if (!this.home.homeMode) this._updateSeedHud();
    this.home.start();
  }

  respawn() {
    if (this.home.inside && this.mode === 'house') { this.home.ctrl.teleport(this.home.room.W(-0.4, 0, 0.5)); return; }
    if (this.mode !== 'play') return;
    this._teleport(this.world.spawnDir, this.world.spawnFwd);
  }

  dispose() {
    this.maskEl?.remove();
    this.blackEl?.remove();
    this.mapTex?.dispose();
    this.world?.sign.tex.dispose();
    this.home?.dispose();
    super.dispose();
  }

  get control() { return this.started && this.mode === 'play'; }

  // ================================================================ per frame
  update(dt) {
    const g = this.game, H = this.home;
    if (g.debug && this.started) this._debugKeys();

    // the post-game bits (Pip's room, cutscenes, friends). While Pip is inside, the planet is hidden.
    H.update(dt);
    if (H.inside) return;

    if (this.mode === 'intro') this._updateIntro(dt);
    else if (this.mode === 'play') this._updatePlayer(dt);
    else if (this.mode === 'swing') this._updateSwing(dt);
    else if (!H.ownsPip) this._updateIdlePip(dt); // ending, telescope, cutscenes

    if (this.mode !== 'intro' && !H.ownsPip) this._updatePipVisual(dt);
    this._updateZib(dt);
    if (!H.ownsCamera) this._updateCamera(dt);

    if (!this.revealStarted && this.started && this.mode === 'play') this._reveal();

    // world animation
    const t = this.time;
    this.flowers.update(dt);
    this.world.ufo.update(dt);
    this.moon.update(dt, t);
    if (this.pickles.group.visible) this.pickles.update(dt);
    for (const b of this.world.bouncers) {
      b.sqv += (-b.sq * 260 - b.sqv * 9) * dt;
      b.sq += b.sqv * dt;
      b.cap.scale.set(1 - b.sq * 0.6, 1 + b.sq, 1 - b.sq * 0.6);
    }
    this._updateSeeds(dt);
    this._updateMap(dt);
    this._updateSweep(dt);
    this._updateRipples(dt);
    this._updateFireworks(dt);
    this.dawn = damp(this.dawn, this.dawnTarget, 1.5, dt);
    this._applyDawn(this.dawn);

    if (this.mode === 'play' || this.mode === 'ending') {
      _v.copy(this.body.up).multiplyScalar(R + this.body.h + 0.5);
      this.dust.update(dt, this.mode === 'play' ? _v : null);
    } else this.dust.update(dt, null);

    // sun follows the action (camera side during the ending pull-back)
    if (this.mode === 'ending') {
      this.sun.position.copy(this.camera.position).multiplyScalar(0.5).addScaledVector(MOON_AT, 0.5);
      this.sunTarget.position.set(0, 0, 0);
    } else {
      _v.copy(this.body.up).multiplyScalar(R);
      this.sunTarget.position.copy(_v);
      this.sun.position.copy(_v).addScaledVector(this.body.up, 20).addScaledVector(this.body.fwd, -6).add(_v2.crossVectors(this.body.up, this.body.fwd).multiplyScalar(7));
    }

    this._updatePrompts(dt);
    this._updateTalk(dt);
  }

  // ================================================================ physics on the sphere
  /** Highest walkable top under `up` that we can stand on from height h. */
  _groundAt(up, h) {
    let top = 0, solid = null;
    for (const s of this.solids) {
      const d = angDist(up, s.dir) * R;
      if (d >= s.rad) continue;
      const t = topAt(s, d);
      if ((s.hill || t <= h + STEP) && t > top) { top = t; solid = s; }
    }
    return { top, solid };
  }

  /** Push a body out of the side of solids; bonk its head on undersides. */
  _collide(b, prevH, height = PIP_H, rad = PIP_R) {
    for (const s of this.solids) {
      if (s.hill) continue;
      const d = angDist(b.up, s.dir) * R;
      const reach = s.rad + rad;
      if (d >= reach) continue;
      const t = topAt(s, Math.min(d, s.rad));
      if (t <= b.h + STEP) continue;
      if (s.bottom >= b.h + height) continue;
      if (prevH + height <= s.bottom + 0.05 && d < s.rad) { b.h = s.bottom - height; b.vh = Math.min(0, b.vh); continue; }
      const away = d < 1e-4 ? tangentOf(s.dir, _v3) : towards(s.dir, b.up, _v3);
      walk(s.dir, away, reach + 0.002, b.up);
      projectTangent(b.fwd, b.up);
    }
  }

  _updatePlayer(dt) {
    const inp = this.game.input, b = this.body, ctl = this.control;
    const ax = ctl ? inp.axis() : { x: 0, y: 0 };
    let turn = -ax.x * TURN * dt;
    if (ctl && inp.mouse.dx) turn -= inp.mouse.dx * 0.0026;
    if (ctl && inp.mouse.dy) this.camPitch = clamp(this.camPitch + inp.mouse.dy * 0.012, -1.6, 4.5);
    if (turn) b.fwd.applyAxisAngle(b.up, turn);
    if (ax.x || ax.y) this.usedKeys = true;

    const target = ax.y > 0 ? ax.y * WALK : ax.y * BACK;
    b.speed = damp(b.speed, target, b.grounded ? 12 : 5, dt);
    const prevH = b.h;
    if (Math.abs(b.speed) > 0.001) {
      _v.crossVectors(b.up, b.fwd).normalize();
      _q.setFromAxisAngle(_v, (b.speed * dt) / (R + b.h));
      b.up.applyQuaternion(_q).normalize();
      b.fwd.applyQuaternion(_q);
      projectTangent(b.fwd, b.up);
    }

    // jump (with a little buffer + coyote time)
    if (ctl && inp.pressed('Jump')) this.jumpBuf = 0.13;
    this.jumpBuf -= dt;
    this.coyote = b.grounded ? 0.1 : this.coyote - dt;
    if (this.jumpBuf > 0 && this.coyote > 0) {
      b.vh = JUMP; b.grounded = false; this.coyote = 0; this.jumpBuf = 0;
      this.game.audio.sfx('jump');
      this.pip.squash(-0.25);
      if (this.zibBody.grounded && this.zibFree) this.zibHopT = 0.12;
    } else if (b.grounded) this.airJumps = 1;
    else if (ctl && this.airJumps > 0 && this.coyote <= 0 && inp.pressed('Jump')) {
      // double jump, same as the rooftops in Chapter 2
      this.airJumps = 0; this.jumpBuf = 0;
      b.vh = Math.max(b.vh, DOUBLE_JUMP);
      this.game.audio.sfx('doubleJump');
      this.pip.spin();
      this.pip.squash(-0.2);
      this.particles.burst(this.pip.group.position, { count: 14, color: [PALETTE.star, 0xffffff], speed: 3, size: 0.3, life: 0.45, drag: 0.6 });
    }
    if (!b.grounded) { b.vh -= GRAV * dt; b.h += b.vh * dt; }
    this._collide(b, prevH);
    const g = this._groundAt(b.up, b.h);
    if (!b.grounded) {
      if (b.h <= g.top && b.vh <= 0) this._land(b, g);
    } else if (g.top < b.h - 0.4) { b.grounded = false; b.vh = 0; }
    else b.h = g.top;
    b.ground = g.top;

    // footsteps, sparkles, pond splashes
    const moving = Math.abs(b.speed) > 1;
    const inPond = angDist(b.up, this.world.pond.dir) * R < this.world.pond.rad && b.h < 0.2;
    if (b.grounded && moving) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.3;
        if (inPond) this._splash(0.6); else this.game.audio.sfx('step', { pitch: rand(0.9, 1.2) });
      }
    }
    if (moving && Math.random() < dt * 18) {
      _v.copy(b.up).multiplyScalar(R + b.h + 0.5).addScaledVector(b.fwd, -0.3);
      this.particles.emit(_v, { vel: _v2.copy(b.up).multiplyScalar(0.6), size: 0.22, life: 0.5, color: PALETTE.starGlow });
    }

    // seeds + crown
    _v.copy(b.up).multiplyScalar(R + b.h + 0.5);
    for (const s of this.seeds) if (!s.taken && _v.distanceTo(s.world) < 1.3) this._collectSeed(s);
    if (!this.crown.taken && _v.distanceTo(this.crown.world) < 2.4) this._collectCrown(); // generous: anywhere near the canopy middle

    // interactions
    if (ctl && inp.pressed('Action')) {
      const near = this._nearest();
      if (near === 'swing') this._doSwing();
      else if (near === 'telescope') this._doTelescope();
      else if (near === 'zib') this._pokeZib();
      else if (near === 'door') this.home.enterHouse();
    }
  }

  _land(b, g) {
    const impact = -b.vh;
    b.h = g.top;
    if (g.solid?.bounce) {
      b.vh = g.solid.bounce; b.grounded = false;
      const bo = g.solid.bouncer;
      bo.sqv = -9;
      this._boing();
      this.pip.squash(-0.45);
      this.pip.spin();
      _v.copy(bo.dir).multiplyScalar(R + g.top);
      this.particles.burst(_v, { count: 14, color: [PALETTE.bounce, 0xffffff], speed: 4, size: 0.35, life: 0.5 });
      this.game.shake(0.08, 0.15);
      return;
    }
    b.vh = 0; b.grounded = true;
    if (impact > 4) {
      this.game.audio.sfx('land');
      this.pip.squash(Math.min(0.4, impact * 0.03));
      _v.copy(b.up).multiplyScalar(R + b.h + 0.1);
      const inPond = angDist(b.up, this.world.pond.dir) * R < this.world.pond.rad && b.h < 0.2;
      if (inPond) this._splash(1.6);
      else for (let i = 0; i < 8; i++) {
        _v2.copy(b.fwd).applyAxisAngle(b.up, (i / 8) * Math.PI * 2).multiplyScalar(2.2).addScaledVector(b.up, 0.6);
        this.particles.emit(_v, { vel: _v2, size: 0.3, life: 0.4, color: 0xffffff, drag: 0.05 });
      }
    }
  }

  _updatePipVisual(dt) {
    const b = this.body, pip = this.pip;
    if (this.mode !== 'swing') {
      pip.group.position.copy(b.up).multiplyScalar(R + b.h);
      frameQuat(b.up, b.fwd, pip.group.quaternion);
    }
    const hgt = this.mode === 'swing' ? 1.0 : Math.max(0, b.h - b.ground);
    pip.update(dt, { speed: Math.abs(b.speed), grounded: b.grounded, vy: b.vh });
    pip.setGlow(this.game.input.isDown('Shift') && this.control ? 1 : 0.92);
    if (pip.shadow) {
      pip.shadow.visible = this.mode !== 'swing';
      pip.shadow.position.y = -hgt + 0.04;
      const k = Math.max(0.35, 1 - hgt * 0.06);
      pip.shadow.scale.setScalar(k);
      pip.shadow.material.opacity = 0.45 * k;
    }
  }

  _updateIdlePip(dt) {
    const b = this.body;
    b.speed = damp(b.speed, 0, 10, dt);
    if (!b.grounded) {
      b.vh -= GRAV * dt; b.h += b.vh * dt;
      const g = this._groundAt(b.up, b.h);
      if (b.h <= g.top && b.vh <= 0) { b.h = g.top; b.vh = 0; b.grounded = true; }
      b.ground = g.top;
    }
  }

  _teleport(dir, fwd = null) {
    const b = this.body;
    b.up.copy(dir).normalize();
    if (fwd) b.fwd.copy(fwd);
    projectTangent(b.fwd, b.up);
    b.h = this._groundAt(b.up, 0).top + 0.3; b.vh = 0; b.grounded = false; b.speed = 0;
    this._collide(b, b.h);
    this.camUp.copy(b.up); this.camFwd.copy(b.fwd); this.camH = b.h;
    this._poofZib(true);
  }

  // ================================================================ Zib
  _updateZib(dt) {
    const z = this.zibBody, b = this.body, zib = this.zib;
    if (!this.zibFree) { zib.update(dt); return; }
    // target spot: a bit behind and beside Pip (or a spot given by a cutscene)
    if (this.zibTarget) _v.copy(this.zibTarget);
    else {
      walk(b.up, b.fwd, -0.5, _v);
      _v2.crossVectors(b.up, b.fwd).normalize();
      walk(_v, projectTangent(_v2, _v), 1.6, _v);
    }
    const dist = angDist(z.up, _v) * R;
    if (this.mode === 'play' && dist > 5) this.zibStuckT += dt; else this.zibStuckT = 0;
    if ((dist > 18 || this.zibStuckT > 3) && this.mode === 'play') { this._poofZib(); return; }
    let sp = this.mode === 'swing' || this.mode === 'telescope' ? 0 : clamp((dist - 0.3) * 3.2, 0, 7.8);
    if (sp > 0.05) {
      const dirT = towards(z.up, _v, _v3);
      walk(z.up, dirT, Math.min(dist, sp * dt), z.up);
      z.fwd.lerp(dirT, 1 - Math.exp(-8 * dt));
    } else {
      z.fwd.lerp(towards(z.up, b.up, _v3), 1 - Math.exp(-4 * dt));
    }
    projectTangent(z.fwd, z.up);
    if (this.zibHopT > 0) { this.zibHopT -= dt; if (this.zibHopT <= 0 && z.grounded) { z.vh = 6.5; z.grounded = false; } }
    const prevH = z.h;
    if (!z.grounded) { z.vh -= GRAV * dt; z.h += z.vh * dt; }
    this._collide(z, prevH, 0.9, 0.3);
    const g = this._groundAt(z.up, z.h);
    if (!z.grounded && z.h <= g.top && z.vh <= 0) {
      if (g.solid?.bounce) { z.vh = 13; g.solid.bouncer.sqv = -6; }
      else { z.h = g.top; z.vh = 0; z.grounded = true; }
    } else if (z.grounded) {
      if (g.top < z.h - 0.4) { z.grounded = false; z.vh = 0; } else z.h = g.top;
    }
    zib.group.position.copy(z.up).multiplyScalar(R + z.h);
    frameQuat(z.up, z.fwd, zib.group.quaternion);
    zib.update(dt, { walking: sp > 0.5 && z.grounded, speed: sp });
    const hgt = Math.max(0, z.h - g.top);
    this.zibShadow.visible = true;
    this.zibShadow.position.copy(z.up).multiplyScalar(R + g.top + 0.04);
    this.zibShadow.quaternion.copy(zib.group.quaternion).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI / 2));
    this.zibShadow.scale.setScalar(Math.max(0.4, 1 - hgt * 0.08));
  }

  _poofZib(silent = false) {
    if (!this.zibFree) return;
    const z = this.zibBody, b = this.body;
    if (!silent) { _v.copy(z.up).multiplyScalar(R + z.h + 0.5); this.particles.burst(_v, { count: 12, color: PALETTE.alien, speed: 3, size: 0.35, life: 0.5 }); }
    walk(b.up, b.fwd, -1.8, z.up);
    z.h = this._groundAt(z.up, 0).top + 1.2; z.vh = 2; z.grounded = false;
    z.fwd.copy(b.fwd); projectTangent(z.fwd, z.up);
    this._collide(z, z.h, 0.9, 0.3);
    this.zibStuckT = 0;
    _v.copy(z.up).multiplyScalar(R + z.h + 0.5);
    this.particles.burst(_v, { count: 12, color: PALETTE.alien, speed: 3, size: 0.35, life: 0.5 });
    if (!silent) this.game.audio.sfx('blip', { pitch: 1.5 });
  }

  _pokeZib() {
    this.zib.wave();
    if (this.zibBody.grounded) { this.zibBody.vh = 6; this.zibBody.grounded = false; }
    this.game.audio.sfx('blip', { pitch: 1.8 });
    const lines = ['Hi Pip! I love your planet!', 'Beep boop! That means "thank you"!', 'Can we have a sleepover every night?', 'Your glow is so cozy!', 'Zib is happy! Zib is HOME!'];
    this.say([ZIB(lines[Math.floor(Math.random() * lines.length)])]);
  }

  _updateTalk(dt) {
    if (this.mode !== 'play' || !this.hintsOn || this.game.ui.isTalking) return;
    const b = this.body;
    for (const s of this.seeds) {
      if (s.taken || s.hinted) continue;
      if (angDist(b.up, s.dir) * R < 11) {
        s.hinted = true;
        this.zib.wave();
        const lines = [ZIB(s.hint)];
        if (s.name === 'mushroom') lines.push(PIP('The pink mushrooms look bouncy!'));
        this.say(lines);
        return;
      }
    }
    if (!this.crown.taken && !this.crown.hinted && angDist(b.up, this.crown.dir) * R < 9) {
      this.crown.hinted = true;
      this.zib.wave();
      this.say([ZIB('Whoa! Is that a CROWN on top of the tree?!')]);
      return;
    }
    this.chatT -= dt;
    if (this.chatT <= 0) {
      this.chatT = rand(30, 42);
      const left = this.seeds.filter((s) => !s.taken).length;
      const pool = ['Your planet is so cozy, Pip!', 'Is that a swing? Wheee!', 'I wonder what the telescope can see...'];
      if (left) pool.push('Hold SHIFT to follow the Star Map!', `${left} more Glow ${left === 1 ? 'Seed' : 'Seeds'} to find!`);
      this.say([ZIB(pool[Math.floor(Math.random() * pool.length)])]);
    }
  }

  // ================================================================ camera
  _chasePose(dt, snap = false, fwdOverride = null, distOverride = null) {
    const b = this.body;
    const kU = snap ? 1 : 1 - Math.exp(-5 * dt);
    const kF = snap ? 1 : 1 - Math.exp(-3.2 * dt);
    this.camUp.lerp(b.up, kU).normalize();
    this.camFwd.lerp(fwdOverride || b.fwd, kF);
    projectTangent(this.camFwd, this.camUp);
    this.camH = snap ? b.h : damp(this.camH, b.h, b.h > this.camH ? 3 : 6, dt);
    const height = 3 + this.camPitch;
    // shorten the boom if a wall-like prop is behind Pip
    let want = distOverride ?? 6.3;
    const base = _v.copy(this.camUp).multiplyScalar(R + this.camH);
    for (let i = 0; i < 4; i++) {
      _v2.copy(base).addScaledVector(this.camUp, height).addScaledVector(this.camFwd, -want);
      if (!this._camInside(_v2)) break;
      want -= 1.3;
    }
    this.camDist = snap ? want : damp(this.camDist, want, want < this.camDist ? 10 : 2, dt);
    const P = this.camPose;
    P.pos.copy(base).addScaledVector(this.camUp, height).addScaledVector(this.camFwd, -this.camDist);
    // never go under a floor-like prop (mushroom cap, canopy)
    const cd = _v2.copy(P.pos).normalize();
    const alt = P.pos.length() - R;
    const gt = this._groundAt(cd, alt).top;
    if (alt < gt + 0.8) P.pos.addScaledVector(cd, gt + 0.8 - alt);
    P.up.copy(this.camUp);
    P.look.copy(base).addScaledVector(this.camUp, 1.1 - this.camPitch * 0.25).addScaledVector(this.camFwd, 2.5);
    return P;
  }

  _camInside(p) {
    const d = _v3.copy(p).normalize();
    const alt = p.length() - R;
    for (const s of this.solids) {
      if (s.hill || s.top < 20) continue;
      if (angDist(d, s.dir) * R < s.rad + 0.5 && alt < (s.name === 'tree' ? 5.5 : s.name === 'house' ? 3.8 : 3.5)) return true;
    }
    return false;
  }

  _applyPose(P) {
    this.camera.position.copy(P.pos);
    this.camera.up.copy(P.up);
    this.camera.lookAt(P.look);
  }

  _updateCamera(dt) {
    if (this.mode === 'intro') return; // handled by the intro
    if (this.mode === 'telescope' && this.vigCam) {
      this.camera.position.copy(PICKLES_AT).add(_v.set(Math.sin(this.time * 0.5) * 0.15, 0.2, 7.8));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(_v.copy(PICKLES_AT).add(_v2.set(0, 0.1, 0)));
      return;
    }
    let fwdO = null;
    if (this.mode === 'swing') {
      fwdO = (this._swingFwd ||= new THREE.Vector3()).set(0, 0, 1).applyQuaternion(this.world.swing.obj.quaternion).multiplyScalar(0.75).addScaledVector(this.world.swing.x, 0.65);
    }
    const P = this._chasePose(dt, false, fwdO, this.mode === 'swing' ? 7.5 : null);
    if (this.camTween) {
      const T = this.camTween;
      T.t += dt;
      const k = smooth(T.t / T.dur);
      const to = T.to || P;
      const out = this._tmpPose || (this._tmpPose = { pos: new THREE.Vector3(), up: new THREE.Vector3(), look: new THREE.Vector3() });
      out.pos.lerpVectors(T.from.pos, to.pos, k);
      out.up.lerpVectors(T.from.up, to.up, k).normalize();
      out.look.lerpVectors(T.from.look, to.look, k);
      this._applyPose(out);
      if (T.t >= T.dur && !T.hold) this.camTween = null;
      return;
    }
    this._applyPose(P);
  }

  _currentPose() {
    const p = { pos: this.camera.position.clone(), up: this.camera.up.clone(), look: new THREE.Vector3() };
    this.camera.getWorldDirection(p.look);
    p.look.multiplyScalar(10).add(p.pos);
    return p;
  }

  // ================================================================ intro: fly down to the planet
  _introSetup() {
    const W = this.world;
    const up = W.spawnDir, fwd = W.spawnFwd, back = fwd.clone().negate();
    const side = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const camDir = up.clone().multiplyScalar(0.62).addScaledVector(back, 0.62).addScaledVector(side, 0.3).normalize();
    this.intro = {
      cam0: camDir.clone().multiplyScalar(78),
      look0: up.clone().multiplyScalar(6),
      pts: [
        camDir.clone().multiplyScalar(95).addScaledVector(side, -18).addScaledVector(up, 20),
        up.clone().multiplyScalar(R + 26).addScaledVector(back, 26).addScaledVector(side, -14),
        up.clone().multiplyScalar(R + 6).addScaledVector(back, 3).addScaledVector(side, -2),
        up.clone().multiplyScalar(R),
      ],
      ufoPts: null,
    };
    const park = this.ufoPark.pos;
    const pUp = park.clone().normalize();
    this.intro.ufoPts = [
      camDir.clone().multiplyScalar(110).addScaledVector(side, 14).addScaledVector(up, 30),
      pUp.clone().multiplyScalar(R + 30).addScaledVector(back, 30).addScaledVector(side, 10),
      pUp.clone().multiplyScalar(R + 8).addScaledVector(back, 2),
      park.clone(),
    ];
  }

  _bezier(p, t, out) {
    const u = 1 - t;
    out.set(0, 0, 0)
      .addScaledVector(p[0], u * u * u).addScaledVector(p[1], 3 * u * u * t)
      .addScaledVector(p[2], 3 * u * t * t).addScaledVector(p[3], t * t * t);
    return out;
  }

  _updateIntro(dt) {
    const t = this.time, I = this.intro, W = this.world, pip = this.pip;
    // Pip swoops down
    const u = clamp(t / T_LAND, 0, 1);
    const e = 1 - Math.pow(1 - u, 2.2);
    this._bezier(I.pts, e, pip.group.position);
    frameQuat(this.body.up, this.body.fwd, pip.group.quaternion);
    pip.update(dt, { speed: 0, grounded: u >= 1, vy: u < 1 ? -10 : 0 });
    if (pip.shadow) pip.shadow.visible = u >= 1;
    if (u < 1 && Math.random() < dt * 40) this.particles.emit(_v.copy(pip.group.position).addScaledVector(this.body.up, 0.5), { size: 0.5, life: 0.7, color: [PALETTE.starGlow, PALETTE.star][Math.random() < 0.5 ? 0 : 1] });
    if (u < 1 && t > 0.6 && Math.random() < dt * 0.9) pip.spin();
    if (u >= 1 && !this.landed) {
      this.landed = true;
      this.game.audio.sfx('land');
      pip.squash(0.4);
      _v.copy(this.body.up).multiplyScalar(R + 0.2);
      this.particles.burst(_v, { count: 18, color: [0xffffff, PALETTE.starGlow], speed: 3, size: 0.4, life: 0.6 });
    }
    // the UFO follows and parks
    const uu = clamp((t - 0.3) / (T_INTRO - 0.4), 0, 1);
    const ue = 1 - Math.pow(1 - uu, 2.5);
    const ufo = W.ufo.group;
    this._bezier(I.ufoPts, ue, ufo.position);
    ufo.quaternion.copy(this.ufoPark.quat);
    W.ufo.setBeam(uu > 0.85 && uu < 1);
    // camera: wide shot of the planet, then settle behind Pip
    const P = this._chasePose(dt, true);
    const k = smooth((t - 2.0) / (T_INTRO - 2.0));
    _v.lerpVectors(I.cam0, P.pos, k);
    _v2.lerpVectors(I.look0, P.look, k);
    this.camera.position.copy(_v);
    this.camera.up.copy(this.body.up);
    this.camera.lookAt(_v2);
    if (t >= T_INTRO) {
      ufo.position.copy(this.ufoPark.pos);
      W.ufo.setBeam(false);
      this._releaseZib();
      this.body.h = 0; this.body.grounded = true;
      this.mode = 'play';
    }
  }

  _releaseZib(quiet = false) {
    const zg = this.zib.group;
    zg.parent?.remove(zg);
    zg.position.set(0, 0, 0);
    this.scene.add(zg);
    const z = this.zibBody;
    z.up.copy(this.world.ufoDir);
    z.fwd.copy(towards(z.up, this.body.up, _v));
    z.h = 2.4; z.vh = 6; z.grounded = false;
    this.zibFree = true;
    // hop out to the side of the saucer
    walk(z.up, z.fwd, 3.2, z.up);
    projectTangent(z.fwd, z.up);
    if (!quiet) this.game.audio.sfx('doubleJump', { pitch: 1.3 });
  }

  async _reveal() {
    this.revealStarted = true;
    this.keysHintT = 12;
    this.game.ui.hud.set('bc', '<span class="pill keys">↑/↓ walk · ←/→ turn · SPACE jump · hold SHIFT Star Map · E use</span>');
    await this.wait(0.4);
    this.say([PIP('Home sweet home! But it is so dark...'), ZIB('Ooh! Your Star Map is glowing!')]);
    this.scrollT = 0;
    this.mapScroll.visible = true;
    await this.wait(2.6);
    // the map bursts and its light sweeps over the planet
    this.game.audio.sfx('checkpoint');
    this.game.audio.sfx('sparkle');
    _v.copy(this.mapScroll.position);
    this.particles.burst(_v, { count: 40, color: [PALETTE.stardust, PALETTE.star, 0xffffff], speed: 6, size: 0.5, life: 1.0, drag: 0.3 });
    this.mapScroll.visible = false;
    this.scrollT = -1;
    this.sweepT = 0;
    this.pip.flash();
    await this.wait(2.6);
    this.revealed = true;
    await this.say([PIP("Five Glow Seeds! Let's wake up my planet!")]);
    this.hintsOn = true;
  }

  _updateSweep(dt) {
    // map scroll floats above Pip during the reveal
    if (this.scrollT >= 0) {
      this.scrollT += dt;
      const k = Math.min(1, this.scrollT * 3);
      const s = (k < 1 ? k * 1.15 : 1 + Math.sin(this.scrollT * 3) * 0.03);
      this.mapScroll.scale.set(1.8 * s, 1.24 * s, 1);
      this.mapScroll.position.copy(this.body.up).multiplyScalar(R + this.body.h + 2.0 + Math.sin(this.scrollT * 2) * 0.1);
      if (Math.random() < dt * 20) this.particles.emit(this.mapScroll.position, { vel: _v.randomDirection().multiplyScalar(1.5), color: PALETTE.stardust, size: 0.3, life: 0.6 });
    }
    if (this.sweepT < 0) return;
    this.sweepT += dt / 2.4;
    const t = Math.min(1, this.sweepT);
    const th = t * Math.PI;
    const axis = this.body.up;
    this.sweep.visible = t < 1;
    this.sweep.position.copy(axis).multiplyScalar((R + 0.4) * Math.cos(th));
    this.sweep.quaternion.setFromUnitVectors(_v.set(0, 0, 1), axis);
    const r = Math.max(0.01, (R + 0.4) * Math.sin(th));
    this.sweep.scale.set(r, r, 1);
    this.sweep.material.opacity = 0.9 * (1 - t * 0.5);
    this.mats.glow.color.setScalar(0.4 + 0.6 * smooth(t * 1.3));
    for (const s of this.seeds) {
      const reached = angDist(axis, s.dir) <= th + 0.05;
      if (reached && !s.beam.visible && !s.taken) {
        s.beam.visible = true;
        s.pop = 1;
        this.particles.burst(s.world, { count: 16, color: [PALETTE.star, 0xffffff], speed: 4, size: 0.4, life: 0.8 });
      }
    }
    if (t >= 1) { this.sweepT = -1; this.sweep.visible = false; }
  }

  // ================================================================ seeds, crown, star map
  _updateSeeds(dt) {
    const t = this.time;
    for (const s of this.seeds) {
      if (s.pop > 0) s.pop = Math.max(0, s.pop - dt * 2);
      if (s.taken) {
        // planted: a tiny glowing sprout stays where the seed was
        s.g.position.y = damp(s.g.position.y, 0.25, 4, dt);
        s.g.scale.setScalar(damp(s.g.scale.x, 0.6, 4, dt));
        s.beamMat.opacity = damp(s.beamMat.opacity, 0, 3, dt);
        if (s.beamMat.opacity < 0.01) s.beam.visible = false;
        s.glow.material.opacity = 0.35;
        continue;
      }
      s.g.position.y = s.lift + Math.sin(t * 2.2 + s.i) * 0.15;
      s.body.rotation.y = t * 1.6;
      s.g.scale.setScalar(1 + s.pop * 0.8);
      s.glow.material.opacity = 0.55 + Math.sin(t * 4 + s.i) * 0.15;
      if (s.beam.visible) {
        const near = angDist(this.body.up, s.dir) * R;
        s.beamMat.opacity = damp(s.beamMat.opacity, 0.5 * smooth((near - 3) / 9), 3, dt);
      }
    }
    const c = this.crown;
    if (!c.taken) {
      c.g.position.y = c.lift + Math.sin(t * 1.8) * 0.25;
      c.mesh.rotation.y = t * 1.2;
    }
  }

  _collectSeed(s, quiet = false) {
    s.taken = true;
    this.seedCount++;
    const n = this.seedCount;
    this.dawnTarget = n / 5;
    this.flowers.bloomAround(s.dir, 10);
    if (!quiet) {
      this._seedChime(n);
      this.particles.burst(s.world, { count: 50, color: [PALETTE.star, PALETTE.pink, 0xffffff, PALETTE.homeGrass], speed: 7, size: 0.5, life: 1.2, drag: 0.25 });
      this.pip.spin(); this.pip.flash();
      this.game.hitStop(0.05);
      this.game.shake(0.12, 0.2);
      this.game.ui.toast(n < 5 ? `Glow Seed ${n}/5!` : 'All 5 Glow Seeds!', 1.6);
    }
    this._updateSeedHud();
    if (n >= 5) { this._startEnding(); return; }
    if (!quiet) {
      const lines = [
        [ZIB('Wow! The flowers woke up!')],
        [PIP('Look! The sky is turning pink!')],
        [ZIB("Three! You're super good at this!")],
        [PIP('Just one more seed!')],
      ];
      this.game.ui.stopTalking();
      this.say(lines[n - 1]);
    }
  }

  _seedChime(n) {
    const a = this.game.audio;
    const base = [60, 62, 64, 65, 67][n - 1] + 12;
    [0, 4, 7, 12].forEach((st, i) => a.tone({ freq: NOTE(base + st), dur: 0.45, type: 'triangle', vol: 0.13, delay: i * 0.07 }));
    a.tone({ freq: NOTE(base + 24), dur: 1.0, type: 'sine', vol: 0.07, delay: 0.3, release: 0.4 });
    a.sfx('sparkle');
  }

  _boing() {
    const a = this.game.audio;
    a.tone({ freq: 170, slideTo: 520, dur: 0.25, type: 'sine', vol: 0.32 });
    a.tone({ freq: 340, slideTo: 1040, dur: 0.2, type: 'triangle', vol: 0.07, delay: 0.03 });
  }

  _collectCrown() {
    const c = this.crown;
    c.taken = true;
    c.root.visible = false;
    this.game.unlockSecret('crown');
    this.pip.setCrown(true);
    this.pip.spin(); this.pip.flash();
    this.game.audio.sfx('fanfare');
    this.particles.burst(c.world, { count: 60, color: [0xffd23f, 0xffffff, PALETTE.boost], speed: 7, size: 0.5, life: 1.3, drag: 0.25 });
    this._secretToast('You found the CROWN!');
    this.game.ui.stopTalking();
    this.say([ZIB('Ooh, fancy! You look like a royal star!')]);
  }

  _secretToast(text) {
    this.secretsFound = SECRETS.filter((x) => this.game.save.secrets.includes(x)).length;
    this.game.ui.toast(`${text} Secret ${this.secretsFound}/3`, 2.2);
  }

  _updateSeedHud() {
    const n = this.seedCount;
    let dots = '';
    for (let i = 0; i < 5; i++) dots += `<span style="color:${i < n ? '#FFD23F' : 'rgba(255,255,255,0.35)'}">●</span>`;
    this.game.ui.hud.set('tc', `<span class="pill">Seeds ${n}/5 <span style="letter-spacing:3px;font-size:18px">${dots}</span></span>`);
  }

  _updateMap(dt) {
    const active = this.control && this.revealed && this.game.input.isDown('Shift');
    this.mapK = damp(this.mapK, active ? 1 : 0, active ? 10 : 6, dt);
    const left = this.seeds.filter((s) => !s.taken);
    if (this.mapK < 0.02 || !left.length) { this.mapTrail.visible = false; return; }
    if (active) this.usedKeys = true;
    const b = this.body;
    let best = null, bd = Infinity;
    for (const s of left) { const d = angDist(b.up, s.dir); if (d < bd) { bd = d; best = s; } }
    this.mapTrail.visible = true;
    const L = Math.max(0.5, bd * R);
    const span = Math.min(L, 16);
    const pos = this.mapTrail.geometry.attributes.position, col = this.mapTrail.geometry.attributes.color;
    const h0 = b.h + 0.6;
    for (let i = 0; i < this.mapN; i++) {
      const s = (this.time * 7 + (i / this.mapN) * span) % span;
      const f = s / L;
      slerpDir(b.up, best.dir, f, _v);
      const lift = lerp(h0, best.lift, Math.min(1, f)) + Math.sin(Math.min(1, f) * Math.PI) * Math.min(2.5, L * 0.12) + Math.sin(this.time * 6 + i) * 0.08;
      _v.multiplyScalar(R + lift);
      pos.setXYZ(i, _v.x, _v.y, _v.z);
      const fade = Math.sin((s / span) * Math.PI) * this.mapK;
      const warm = i % 3 === 0;
      col.setXYZ(i, (warm ? 1.4 : 0.5) * fade, (warm ? 1.2 : 1.3) * fade, (warm ? 0.5 : 1.4) * fade);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // ================================================================ water
  _splash(k = 1) {
    const b = this.body;
    _v.copy(b.up).multiplyScalar(R + 0.1);
    for (let i = 0; i < 8 * k; i++) {
      _v2.copy(b.fwd).applyAxisAngle(b.up, Math.random() * Math.PI * 2).multiplyScalar(rand(0.8, 2.2) * k).addScaledVector(b.up, rand(2, 4) * Math.min(1.4, k));
      this.particles.emit(_v, { vel: _v2, size: rand(0.15, 0.3), life: 0.5, color: Math.random() < 0.5 ? 0x9fd8ff : 0xffffff, drag: 0.08 });
    }
    const r = this.ripples[this.rippleI++ % this.ripples.length];
    r.t = 0; r.k = k;
    r.m.visible = true;
    r.m.position.copy(b.up).multiplyScalar(R + 0.09);
    r.m.quaternion.setFromUnitVectors(_v.set(0, 0, 1), b.up);
    const a = this.game.audio;
    a.noise({ dur: 0.14 * Math.min(1.5, k), vol: 0.1 * Math.min(1.5, k), filterFreq: 2200, filterTo: 900, type: 'bandpass', q: 1.5 });
    a.tone({ freq: rand(500, 700), slideTo: 1100, dur: 0.06, type: 'sine', vol: 0.05 });
  }

  _updateRipples(dt) {
    for (const r of this.ripples) {
      if (!r.m.visible) continue;
      r.t += dt / 0.9;
      if (r.t >= 1) { r.m.visible = false; continue; }
      const s = (0.3 + r.t * 1.4) * (r.k > 1 ? 1.25 : 1);
      r.m.scale.setScalar(s);
      r.m.material.opacity = 0.4 * (1 - r.t);
    }
  }

  // ================================================================ secrets: swing + telescope
  _nearest() {
    const b = this.body, W = this.world;
    if (angDist(b.up, W.swing.dir) * R < 2.4 && b.grounded) return 'swing';
    if (angDist(b.up, W.tele.dir) * R < 2.6 && b.grounded) return 'telescope';
    if (this.home.doorOpen && angDist(b.up, this.home.doorFront) * R < 2.4) return 'door';
    if (this.zibFree && angDist(b.up, this.zibBody.up) * R < 1.8) return 'zib';
    return null;
  }

  _updatePrompts(dt) {
    const hud = this.game.ui.hud;
    if (this.keysHintT > 0) {
      this.keysHintT -= dt * (this.usedKeys ? 2 : 1);
      if (this.keysHintT <= 0) hud.set('bc', '');
      return;
    }
    if (this.mode !== 'play') { hud.set('bc', ''); return; }
    const n = this._nearest();
    const txt = this.game.ui.isTalking ? '' : n === 'swing' ? 'Press E to swing!' : n === 'telescope' ? 'Press E to look in the telescope' : n === 'door' ? 'Press E to go inside!' : '';
    hud.set('bc', txt ? `<span class="pill">${txt}</span>` : '');
  }

  async _doSwing() {
    this.mode = 'swing';
    this.swingT = 0;
    const b = this.body;
    b.speed = 0; b.vh = 0; b.h = 0; b.grounded = true;
    const W = this.world;
    b.up.copy(W.swing.dir);
    _v.set(0, 0, 1).applyQuaternion(W.swing.obj.quaternion);
    b.fwd.copy(_v); projectTangent(b.fwd, b.up);
    this.game.audio.sfx('jump');
    this.say([PIP('Wheee!')], { hold: 2.5 });
    await this.wait(4.6);
    // hop off forward
    W.swing.pivot.rotation.x = 0;
    walk(W.swing.dir, b.fwd, 1.7, b.up);
    projectTangent(b.fwd, b.up);
    b.h = 1.2; b.vh = 4; b.grounded = false;
    this.pip.spin();
    this.mode = 'play';
    if (!this.game.save.secrets.includes('swing')) {
      this.game.unlockSecret('swing');
      this.game.audio.sfx('checkpoint');
      this._secretToast('Swing time!');
      this.say([ZIB('My turn next! Hee hee!')]);
    }
  }

  _updateSwing(dt) {
    this.swingT += dt;
    const t = this.swingT;
    const amp = 1.05 * smooth(t / 1.6) * (1 - smooth((t - 3.6) / 1.0));
    const a = Math.sin(t * 2.7) * amp;
    const prev = this.world.swing.pivot.rotation.x;
    const W = this.world;
    W.swing.pivot.rotation.x = -a;
    W.swing.obj.updateMatrixWorld(true);
    W.swing.pivot.localToWorld(this.pip.group.position.set(0, -2.62, 0));
    W.swing.pivot.getWorldQuaternion(this.pip.group.quaternion);
    if (Math.sign(prev) !== Math.sign(-a) && amp > 0.3) this.game.audio.sfx('whoosh', { vol: 0.5 });
    if (Math.abs(a) > 0.7 && Math.random() < dt * 30) {
      _v.copy(this.pip.group.position).add(_v2.copy(this.body.up).multiplyScalar(0.5));
      this.particles.emit(_v, { vel: _v2.randomDirection().multiplyScalar(1.5), color: [PALETTE.pink, PALETTE.star][Math.random() < 0.5 ? 0 : 1], size: 0.35, life: 0.6 });
    }
    this.body.ground = 0;
  }

  async _doTelescope() {
    this.mode = 'telescope';
    const b = this.body;
    b.speed = 0;
    this.game.audio.sfx('blip');
    this.game.ui.hud.set('bc', '');
    this.blackEl.style.opacity = '1';
    await this.wait(0.35);
    this.pickles.group.visible = true;
    this.vigCam = true;
    this.savedFov = this.camera.fov;
    this.camera.fov = 32;
    this.camera.updateProjectionMatrix();
    this.maskEl.style.opacity = '1';
    this.blackEl.style.opacity = '0';
    this.game.audio.sfx('sparkle', { pitch: 0.8 });
    await this.wait(0.5);
    await this.say([PIP('Mr. Pickles is still looking for shiny things!')], { hold: 3.2 });
    this.blackEl.style.opacity = '1';
    await this.wait(0.35);
    this.vigCam = false;
    this.pickles.group.visible = false;
    this.maskEl.style.opacity = '0';
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this._chasePose(0, true);
    this.blackEl.style.opacity = '0';
    this.mode = 'play';
    if (!this.game.save.secrets.includes('telescope')) {
      this.game.unlockSecret('telescope');
      this.game.audio.sfx('checkpoint');
      this._secretToast('Hello, Earth!');
    }
    this.say([ZIB("Hee hee! He'll never find us way up here!")]);
  }

  // ================================================================ ending
  async _startEnding() {
    if (this.endingDone || this.mode === 'ending') return;
    this.mode = 'ending';
    this.game.ui.hud.set('bc', '');
    this.mapTrail.visible = false;
    await this.wait(1.0);
    this.game.ui.stopTalking();
    this.flowers.bloomAll(this.body.up, 0.03);
    this.dawnTarget = 1.15;
    this.game.audio.sfx('fanfare');
    this.mats.glow.color.setScalar(1.25);
    // camera pulls way back to show the whole glowing planet, with the Moon in the distance
    const md = MOON_AT.clone().normalize();
    const side = new THREE.Vector3().crossVectors(md, new THREE.Vector3(0, 1, 0)).normalize();
    const camDir = md.clone().negate().applyAxisAngle(side, -0.45).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.5).normalize();
    const far = { pos: camDir.clone().multiplyScalar(80), up: new THREE.Vector3(0, 1, 0), look: md.clone().multiplyScalar(26) };
    this.camTween = { from: this._currentPose(), to: far, t: 0, dur: 4.0, hold: true };
    this.moon.group.lookAt(far.pos);
    this.halo.visible = true;
    this.fireworks = true;
    this.fwT = 0.6;
    await this.wait(3.6);
    this.moon.wink();
    this.game.audio.sfx('blip', { pitch: 1.4 });
    this.pip.spin();
    this.zib.wave();
    await this.wait(0.8);
    await this.say([PIP('Welcome home, Zib.'), ZIB('Home... I finally have a HOME!')]);
    this.world.sign.setPopulation(2);
    this.game.markFinished();
    await this.game.ui.titleCard("Pip's Way Home", 'THE END...?', 'A game by Jude<br><span style="font-size:0.85em;opacity:0.9">and Dad</span><br><span style="font-size:0.8em;opacity:0.95">✨ Psst... star friends out in space need your help! ✨</span>', 5.5);
    if (!this.alive) return;
    // back to Pip, and keep playing
    this.camTween = { from: this._currentPose(), to: null, t: 0, dur: 2.2 };
    this._chasePose(0, true);
    await this.wait(1.2);
    this.fireworks = false;
    this.halo.visible = false;
    this.game.ui.toast('New adventure: find your star friends!', 3);
    this.game.audio.sfx('checkpoint');
    await this.wait(1.0);
    this.endingDone = true;
    this.mode = 'play';
    this.zib.wave();
    this.home.openDoor();
    this.say([ZIB('Pip, look! Your front door is glowing!'), ZIB('Hop in the fireplace and fly to the stars!'), PIP('Lost star friends? Let\'s go find them!')]);
  }

  _updateFireworks(dt) {
    if (this.mode === 'ending') {
      // Pip and Zib celebrate
      if (Math.random() < dt * 0.8) this.pip.spin();
      if (this.zibBody.grounded && Math.random() < dt * 1.2) { this.zibBody.vh = 5; this.zibBody.grounded = false; }
      this.halo.material.opacity = damp(this.halo.material.opacity, 0.35, 1.5, dt);
    }
    if (!this.fireworks) return;
    this.fwT -= dt;
    if (this.fwT > 0) return;
    this.fwT = rand(0.22, 0.45);
    _v2.copy(this.camera.position).normalize();
    const d = _v.randomDirection();
    if (d.dot(_v2) < 0.25) d.addScaledVector(_v2, 1.2).normalize();
    const p = d.multiplyScalar(R + rand(7, 16));
    const cols = [[PALETTE.pink, 0xffffff], [PALETTE.star, PALETTE.planetOrange], [PALETTE.stardust, 0xffffff], [PALETTE.planetViolet, PALETTE.pink], [PALETTE.homeGrass, PALETTE.star]];
    this.particles.burst(p, { count: 60, color: cols[Math.floor(Math.random() * cols.length)], speed: rand(7, 10), size: 3.0, life: 1.6, drag: 0.3 });
    const a = this.game.audio;
    a.noise({ dur: 0.35, vol: 0.12, filterFreq: 1800, filterTo: 250, type: 'lowpass' });
    a.tone({ freq: rand(900, 1500), dur: 0.12, type: 'sine', vol: 0.04, delay: 0.08 });
  }

  // ================================================================ dawn
  _applyDawn(p) {
    const k = Math.min(1, p);
    this.sky.material.uniforms.uP.value = k;
    this.stars.material.opacity = 1 - 0.55 * k;
    this.ambient.color.setRGB(lerp(0.44, 1.0, k), lerp(0.47, 0.88, k), lerp(0.82, 0.94, k));
    this.ambient.intensity = 1.15 + 0.05 * k;
    this.sun.color.setRGB(lerp(0.72, 1.0, k), lerp(0.77, 0.86, k), lerp(1.0, 0.72, k));
    this.sun.intensity = 1.25 + 0.2 * k;
    this.mats.ground.color.setRGB(lerp(0.42, 0.92, k), lerp(0.5, 0.95, k), lerp(0.85, 0.9, k));
    // Brighter dawn = more surfaces over the bloom threshold; raise it so only real glows glow
    // (post-game players spend a long time in full dawn).
    this.game.setBloom({ threshold: 0.72 + 0.2 * k, strength: 0.8 - 0.2 * k });
  }

  // ================================================================ debug
  _debugKeys() {
    const inp = this.game.input, g = this.game;
    // post-game: F = rescue all 4 friends + come home down the chimney, H = to the house door, G = galaxy
    if (inp.pressed('KeyF')) {
      g.save.finished = true;
      for (const f of FRIENDS) g.rescueFriend(f.id);
      g.loadChapter(3, { entry: 'chimney-return', skipTitle: true });
      return;
    }
    if (inp.pressed('KeyH')) this.home.debugToDoor();
    if (inp.pressed('KeyG')) { g.save.galaxyNode = 'home'; g.writeSave(); g.loadScene('galaxy', { from: 'home' }); return; }
    if (inp.pressed('KeyP') && this.mode === 'play') {
      const left = this.seeds.filter((s) => !s.taken);
      left.forEach((s, i) => this._collectSeed(s, i < left.length - 1));
      if (left.length) { this._seedChime(5); this.game.ui.toast('All 5 Glow Seeds!', 1.6); }
    }
    for (let i = 1; i <= 6; i++) {
      if (!inp.pressed(`Digit${i}`) || this.mode !== 'play') continue;
      const target = i <= 5 ? this.seeds[i - 1].dir : this.world.wish;
      // find a free spot ~3-5 m away
      for (let tries = 0; tries < 24; tries++) {
        const d = along(target, tries * 45, 3.2 + Math.floor(tries / 8) * 1.5);
        let ok = true;
        for (const s of this.solids) if (!s.hill && angDist(d, s.dir) * R < s.rad + 0.6) ok = false;
        if (ok) { this._teleport(d, towards(d, target)); break; }
      }
    }
  }
}
