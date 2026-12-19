// Chapter 3 — UFO Chase. An auto-forward flying runner.
//
// Axis convention: Pip stays at z = 0 facing −Z. Everything spawns far down −Z and flows toward +Z
// at the current speed, then gets recycled from fixed pools (no per-frame allocation in the hot loop).
// Pip steers inside a box (x ±8, y ±5). The Gap meter (100 → 0) decides where the UFO hovers ahead.
import * as THREE from 'three';
import { Chapter } from '../engine/Chapter.js';
import { PALETTE, toon, glowMat, makeGlow, makeStarfield, makeSkyDome, clamp, lerp, damp } from '../engine/fx.js';
import { makeUFO } from './shared/Zib.js';
import {
  asteroidGeometry, junkGeometries, bandTexture, starMapTexture,
  makePlanet, makeZoomie, makeComet, makeMoon, makeStarMap, Streaks, HOOP_R,
} from './ch3/models.js';

// ---- tuning (see docs/GAME_DESIGN.md, Chapter 3)
const SHIELD_TIME = 2.5; // seconds of Star Shield from catching a shooting star
const FWD = 40, BOOST = 64, BOOST_TIME = 3;
const STEER = 12, BOX_X = 8, BOX_Y = 5, EDGE = 1.6;
const ROLL_TIME = 0.5, ROLL_CD = 1.5;
const PIP_R = 0.42;
const SPAWN_Z = -280, KILL_Z = 14;
const P2_AT = 35, P3_AT = 80, SAFETY_AT = 180;
const GAP_CLEAN = 0.6, GAP_RING = 8, GAP_DUST = 0.5, GAP_HIT = 6, GAP_SAFETY = 3;
const DUST_TOTAL = 40;
const FOV = 70, FOV_BOOST = 85;
const FOG = 0x151a50;

// Seeded RNG so the spawn timeline is the same every run.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ease = (k) => k * k * (3 - 2 * k);

// temporaries (hot loop)
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

const CSS = `
.ch3-chase{display:flex;flex-direction:column;align-items:center;gap:2px}
.ch3-chase .lbl{font-size:18px;letter-spacing:3px;color:#7cfc6b;text-transform:uppercase}
.ch3-track{position:relative;width:400px;height:22px;border-radius:12px;background:rgba(0,0,0,.45);border:2px solid rgba(255,255,255,.4);margin:0 18px}
.ch3-fill{position:absolute;left:0;top:0;bottom:0;border-radius:10px;background:linear-gradient(90deg,#ffd23f,#7cfc6b)}
.ch3-pip,.ch3-ufo{position:absolute;top:50%;transform:translate(-50%,-52%);font-size:34px;line-height:1}
.ch3-pip{color:#ffd23f;text-shadow:0 0 10px #ffd23f,0 2px 0 #c47a00}
.ch3-ufo{left:100%;font-size:30px}
.ch3-track.close .ch3-ufo{animation:ch3wob .25s infinite alternate}
@keyframes ch3wob{from{transform:translate(-50%,-52%) rotate(-12deg)}to{transform:translate(-50%,-52%) rotate(12deg)}}
.ch3-roll{transition:opacity .2s, filter .2s}
.ch3-roll.cool{opacity:.35;filter:grayscale(1)}
.ch3-speed{position:absolute;inset:-15%;pointer-events:none;opacity:0;
  background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,255,255,0) 0deg 4deg,rgba(255,220,250,.55) 4deg 4.5deg,rgba(255,255,255,0) 4.5deg 7deg,rgba(255,255,255,.35) 7deg 7.3deg,rgba(255,255,255,0) 7.3deg 11deg);
  -webkit-mask-image:radial-gradient(ellipse at center,transparent 40%,#000 78%);mask-image:radial-gradient(ellipse at center,transparent 40%,#000 78%)}
.ch3-flash{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(255,255,255,.35) 0%,rgba(255,79,216,.25) 45%,rgba(255,79,216,.75) 100%)}
.ch3-hurt{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(255,90,95,0) 50%,rgba(255,90,95,.6) 100%)}
`;

export default class UfoChaseChapter extends Chapter {
  async init() {
    const s = this.scene;
    this.rng = mulberry32(31337);
    this.camera.fov = FOV;
    this.camera.far = 1400;
    this.camera.updateProjectionMatrix();

    // ---- sky
    s.background = new THREE.Color(PALETTE.night);
    s.fog = new THREE.Fog(FOG, 125, 335);
    s.add(makeSkyDome(PALETTE.night, 0x24205e, 520));
    this.stars = makeStarfield(2200, 470, { size: 1.8 });
    this.stars.material.fog = false;
    s.add(this.stars);
    this._textures = [];
    this._geos = [];
    this.bandTex = bandTexture();
    this._textures.push(this.bandTex);
    this._buildBackdrop();

    // ---- lights (hemi + key + Pip's own point light = 3)
    s.add(new THREE.HemisphereLight(0xc8d0ff, 0x4b2a7b, 1.5));
    const key = new THREE.DirectionalLight(0xfff0dd, 1.6);
    key.position.set(6, 10, 8);
    s.add(key);

    // ---- Pip
    this.pip = this.makePip({ size: 0.95, shadow: false, lightDistance: 10 });
    this.holder = new THREE.Group();
    this.pip.group.position.y = -0.5 * 0.95;
    this.holder.add(this.pip.group);
    // Star Shield: catch a shooting star -> a couple of seconds of smashing through everything
    this.shieldGlow = makeGlow(0x8ff7ff, 4.2, 0);
    this.holder.add(this.shieldGlow);
    this.holder.rotation.order = 'YXZ';
    this.holder.visible = false;
    s.add(this.holder);
    this.pip.setMood('determined');

    // ---- UFO (Zib inside)
    this.ufo = makeUFO();
    s.add(this.ufo.group);
    this.ufoBeacon = makeGlow(PALETTE.alien, 22, 0.35);
    this.ufo.group.add(this.ufoBeacon);

    // ---- pools
    this._buildAsteroids();
    this._buildPlanets();
    this._buildZoomies();
    this._buildComets();
    this._buildJunk();
    this._buildDust();
    this._buildChunks();
    this.streaks = new Streaks(280, 330);
    s.add(this.streaks.lines);

    // ---- intro / outro props
    this.moon = makeMoon();
    this.moon.group.position.set(0, 14, 175);
    s.add(this.moon.group);
    this.mapTex = starMapTexture();
    this._textures.push(this.mapTex);
    this.map = makeStarMap(this.mapTex);
    this.map.group.visible = false;
    s.add(this.map.group, this.map.beam);

    // ---- DOM overlays (below the HUD)
    const root = this.game.ui.root;
    this.styleEl = document.createElement('style');
    this.styleEl.textContent = CSS;
    document.head.appendChild(this.styleEl);
    this.speedEl = document.createElement('div'); this.speedEl.className = 'ch3-speed';
    this.flashEl = document.createElement('div'); this.flashEl.className = 'ch3-flash';
    this.hurtEl = document.createElement('div'); this.hurtEl.className = 'ch3-hurt';
    root.prepend(this.speedEl, this.flashEl, this.hurtEl);

    // ---- state
    this.state = 'pre';     // pre | intro | play | outro
    this.px = 0; this.py = 0; this.vx = 0; this.vy = 0;
    this.speed = 0;
    this.boostT = 0; this.boostAmt = 0; this.fovKick = 0;
    this.rollT = 0; this.rollCd = 0;
    this.hitT = 0; this.invuln = 0; this.shield = 0;
    this.flash = 0; this.hurt = 0;
    this.gap = 100; this.gapVis = 100;
    this.runT = 0; this.phase = 1; this.phaseT = 0;
    this.introT = 0;
    this.dustSpawned = 0;
    this.zoomChain = 0; this.lastZoomT = -99;
    this.timers = { ast: 1.2, ring: 4.5, planet: 1.5, comet: 3, junk: 1.5, dust: 2.5 };
    this.said = {};
    this.planetPattern = 0;
    this.junkType = 0;
    this.hatch = 0; this.hatchTarget = 0;
    this.camPos = new THREE.Vector3(0, 1.4, -7);
    this.camLook = new THREE.Vector3(0, 12, 175);
    this.ufoPos = new THREE.Vector3(0, 6, -140);
    this.outro = null;
    this.hintUsed = false;

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this._placeUfo(0);
  }

  // =================================================================== build
  _buildBackdrop() {
    const s = this.scene;
    // a huge far-away ringed gas giant + nebula puffs (never fogged)
    const giant = makePlanet(this.bandTex);
    giant.mat.color.set(PALETTE.planetViolet);
    giant.mat.emissive.set(PALETTE.twilight);
    giant.mat.emissiveIntensity = 0.5;
    giant.mat.fog = false;
    giant.ringMat.fog = false;
    giant.ringMat.color.set(0xd9c6ff);
    giant.glow.material.fog = false;
    giant.glow.material.color.set(PALETTE.planetViolet);
    giant.glow.material.opacity = 0.35;
    giant.ring.rotation.set(1.25, 0.2, 0.35);
    giant.group.scale.setScalar(46);
    giant.group.position.set(-250, 120, -380);
    s.add(giant.group);
    this.giant = giant;
    this._textures.push(giant.ringTex);
    const neb = [[PALETTE.boost, 260, 140, -60, -420, 0.16], [PALETTE.planetTeal, 300, 180, 40, -440, 0.12], [PALETTE.twilight, 340, -120, -90, -430, 0.3]];
    for (const [col, size, x, y, z, op] of neb) {
      const g = makeGlow(col, size, op);
      g.material.fog = false;
      g.position.set(x, y, z);
      s.add(g);
    }
  }

  _buildAsteroids() {
    const geo = asteroidGeometry();
    const mat = toon(0xffffff, { emissive: 0x1d1640, emissiveIntensity: 1 });
    const N = 40;
    this.astMesh = new THREE.InstancedMesh(geo, mat, N);
    this.astMesh.frustumCulled = false;
    this.astMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const cols = [0x9a8fbf, 0xb39c8a, 0x8fa3c4, 0xa894b8];
    this.asteroids = [];
    for (let i = 0; i < N; i++) {
      this.astMesh.setMatrixAt(i, _zero);
      this.astMesh.setColorAt(i, _c.set(cols[i % cols.length]));
      this.asteroids.push({ on: false, x: 0, y: 0, z: 0, pz: 0, r: 1, rot: new THREE.Euler(), spin: new THREE.Vector3(), sc: new THREE.Vector3(), hit: false, passed: false, dodged: false });
    }
    this.scene.add(this.astMesh);
  }

  _buildPlanets() {
    this.planets = [];
    for (let i = 0; i < 4; i++) {
      const p = makePlanet(this.bandTex);
      p.group.visible = false;
      this._textures.push(p.ringTex);
      this.scene.add(p.group);
      Object.assign(p, { on: false, x: 0, y: 0, z: 0, pz: 0, r: 8, hit: false, passed: false, spinY: 0.1 });
      this.planets.push(p);
    }
  }

  _buildZoomies() {
    this.zoomies = [];
    for (let i = 0; i < 3; i++) {
      const z = makeZoomie();
      z.group.visible = false;
      this.scene.add(z.group);
      Object.assign(z, { on: false, x: 0, y: 0, z: 0, pz: 0, used: false, usedT: 0, first: false });
      this.zoomies.push(z);
    }
  }

  _buildComets() {
    this.comets = [];
    for (let i = 0; i < 3; i++) {
      const c = makeComet();
      c.group.visible = false;
      this.scene.add(c.group);
      Object.assign(c, { on: false, x: 0, y: 0, z: 0, pz: 0, vx: 0, r: 1.1, hit: false, passed: false, dodged: false });
      this.comets.push(c);
    }
  }

  _buildJunk() {
    this.junkTypes = junkGeometries();
    for (const t of this.junkTypes) this._geos.push(t.geo);
    this.junk = [];
    for (let i = 0; i < 7; i++) {
      const mat2 = toon(0xffffff, { vertexColors: true, emissive: 0x000000 });
      const mesh = new THREE.Mesh(this.junkTypes[0].geo, mat2);
      mesh.visible = false;
      const warn = makeGlow(0xff5a5f, 4, 0);
      mesh.add(warn);
      this.scene.add(mesh);
      this.junk.push({ mesh, mat: mat2, warn, on: false, type: 0, x: 0, y: 0, z: 0, pz: 0, sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, t: 0, T: 2.4, vz: 40, r: 1.15, hit: false, passed: false, dodged: false, spin: new THREE.Vector3() });
    }
  }

  _buildDust() {
    const N = 48;
    this.dustMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.34, 0), glowMat(PALETTE.stardust, 1.4), N);
    this.dustMesh.frustumCulled = false;
    this.dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dust = [];
    for (let i = 0; i < N; i++) {
      this.dustMesh.setMatrixAt(i, _zero);
      this.dust.push({ on: false, x: 0, y: 0, z: 0, pz: 0, ph: i * 1.7 });
    }
    this.scene.add(this.dustMesh);
  }

  _buildChunks() {
    const N = 64;
    this.chunkMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.5, 0), toon(0xffffff, { emissive: 0x221a44, emissiveIntensity: 1 }), N);
    this.chunkMesh.frustumCulled = false;
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunks = [];
    for (let i = 0; i < N; i++) {
      this.chunkMesh.setMatrixAt(i, _zero);
      this.chunkMesh.setColorAt(i, _c.set(0xffffff));
      this.chunks.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: new THREE.Euler(), spin: new THREE.Vector3(), s: 1 });
    }
    this.chunkCursor = 0;
    this.scene.add(this.chunkMesh);
  }

  // =================================================================== lifecycle
  start() {
    this.state = 'intro';
    this.introT = 0;
    this.holder.visible = true;
    this.game.audio.sfx('wind', { vol: 1.4 });
    this.game.audio.sfx('whoosh', { pitch: 0.6 });
    this.say([{ who: 'Pip', text: 'WHOOOAAA!', hold: 1.6 }]);
  }

  respawn() {
    // "Back to Checkpoint": there is no death here, just recenter and give a moment of safety.
    this.px = 0; this.py = 0; this.vx = 0; this.vy = 0;
    this.invuln = Math.max(this.invuln, 1.5);
  }

  dispose() {
    this.styleEl?.remove();
    this.speedEl?.remove();
    this.flashEl?.remove();
    this.hurtEl?.remove();
    for (const g of this._geos) g.dispose();
    for (const t of this._textures) t.dispose();
    this.scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
    super.dispose();
  }

  // =================================================================== frame
  update(dt) {
    const g = this.game;
    if (g.debug && this.state === 'play') this._debugKeys();

    if (this.state === 'pre') this._updatePre(dt);
    else if (this.state === 'intro') this._updateIntro(dt);
    else if (this.state === 'play') this._updatePlay(dt);
    else if (this.state === 'outro') this._updateOutro(dt);

    // speed + world flow (all states)
    this._updateWorld(dt);
    this._updateFx(dt);
  }

  _debugKeys() {
    const inp = this.game.input;
    if (inp.pressed('KeyP')) { this.gap = 0; this.gapVis = 0; this._startOutro(); }
    if (inp.pressed('Digit1')) this._jumpToPhase(1);
    if (inp.pressed('Digit2')) this._jumpToPhase(2);
    if (inp.pressed('Digit3')) this._jumpToPhase(3);
    if (inp.pressed('Digit9')) {
      if (this.phase < 3) this._jumpToPhase(3);
      this.phaseT = 20;
      this.gap = 5;
    }
  }

  _jumpToPhase(n) {
    this.runT = [0, 0, P2_AT, P3_AT][n];
    this.phase = n; this.phaseT = 0;
    this._phaseCaption(n);
  }

  // ------------------------------------------------------------------ pre-start (title card): look back at the Moon
  _updatePre(dt) {
    const t = this.time;
    const puff = 1 + Math.sin(t * 3) * 0.04;
    this.moon.group.scale.set(puff, puff, 1);
    this.camera.position.set(Math.sin(t * 0.4) * 0.5, 1.4, -7);
    this.camera.lookAt(this.camLook);
    // wind streams from the Moon toward us
    if (Math.random() < dt * 40) {
      _p.set((Math.random() - 0.5) * 30, 6 + (Math.random() - 0.5) * 20, 140);
      _v.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, -70);
      this.particles.emit(_p, { vel: _v, color: 0xdfe8ff, size: 1.2, life: 2.2 });
    }
  }

  // ------------------------------------------------------------------ intro: tumble in, recover, GO!
  _updateIntro(dt) {
    this.introT += dt;
    const t = this.introT;
    const T1 = 1.3, T2 = 2.7;
    const pip = this.holder;
    if (t < T1) {
      const k = t / T1;
      this.px = Math.sin(k * Math.PI) * 2.5;
      this.py = lerp(5, 0, ease(k));
      this.pz = lerp(60, 0, 1 - (1 - k) * (1 - k));
      pip.rotation.x += dt * 11;
      pip.rotation.z += dt * 8;
      pip.rotation.y += dt * 4;
      this.camPos.set(0, 1.4, -7);
      this.camLook.set(this.px, this.py, this.pz);
      if (Math.random() < dt * 40) this._sparkle(1, PALETTE.starGlow, 0.35);
    } else {
      const k = clamp((t - T1) / (T2 - T1), 0, 1);
      this.pz = 0;
      this.px = damp(this.px, 0, 4, dt);
      this.py = damp(this.py, 0, 4, dt);
      // recover: settle the tumble to "upright, facing −Z"
      pip.rotation.x = damp(pip.rotation.x % (Math.PI * 2), 0, 6, dt);
      pip.rotation.z = damp(pip.rotation.z % (Math.PI * 2), 0, 6, dt);
      pip.rotation.y = damp(pip.rotation.y, Math.PI, 6, dt);
      if (!this._recovered && k > 0.25) {
        this._recovered = true;
        this.pip.squash(0.35);
        this.pip.setMood('determined');
        this.game.audio.sfx('doubleJump');
        this.particles.burst(_p.set(this.px, this.py, 0), { count: 18, color: [PALETTE.star, PALETTE.starGlow], speed: 5, size: 0.4, life: 0.6 });
      }
      // camera swings around Pip to the chase spot
      const a = ease(k) * Math.PI;
      const r = lerp(6.5, 4.2, ease(k));
      this.camPos.set(Math.sin(a) * 6, 1.5 + Math.sin(a) * 1.5, -Math.cos(a) * r);
      const kk = ease(k) * ease(k);
      this.camLook.set(lerp(this.px, this.px * 0.55, kk), lerp(this.py, this.py * 0.55 + 0.25, kk), lerp(0, -12, kk));
      this.speed = lerp(0, FWD, ease(k));
      if (k >= 1) this._go();
    }
    this.holder.position.set(this.px, this.py, this.pz || 0);
    this.pip.update(dt, { grounded: false });
    this.camera.position.lerp(this.camPos, 1 - Math.exp(-10 * dt));
    this.camera.lookAt(this.camLook);
  }

  _go() {
    this.state = 'play';
    this.pz = 0;
    this.speed = FWD;
    this.game.ui.toast('GO!', 1.0);
    this.game.audio.sfx('boost');
    this.game.shake(0.15, 0.2);
    this.fovKick = 6;
    this._buildHud();
    this.wait(1.2).then(() => {
      if (this.state === 'play') this.say([{ who: 'Zib', text: 'Nyeh nyeh! Can\'t catch me!' }, { who: 'Pip', text: 'Give back my Star Map!' }], { auto: true });
    });
  }

  _buildHud() {
    const hud = this.game.ui.hud;
    hud.set('tl', '<span class="pill">Chapter 3 · UFO Chase</span>');
    hud.set('tc', `<div class="ch3-chase"><div class="lbl">Catch Zib!</div><div class="ch3-track"><div class="ch3-fill"></div><span class="ch3-pip">★</span><span class="ch3-ufo">🛸</span></div></div>`);
    const el = hud.slots.tc;
    this.hudFill = el.querySelector('.ch3-fill');
    this.hudPip = el.querySelector('.ch3-pip');
    this.hudTrack = el.querySelector('.ch3-track');
    hud.set('bl', '<span class="pill keys">Arrow keys = steer &nbsp;·&nbsp; SPACE = barrel roll</span>');
    hud.set('br', '<span class="pill ch3-roll">🌀 Roll</span>');
    this.hudRoll = hud.slots.br.querySelector('.ch3-roll');
    this._hudLastPct = -1;
    this._hintT = 10;
  }

  _updateHud(dt) {
    if (!this.hudFill) return;
    const pct = Math.round((1 - this.gapVis / 100) * 1000) / 10;
    if (pct !== this._hudLastPct) {
      this._hudLastPct = pct;
      this.hudFill.style.width = `${pct}%`;
      this.hudPip.style.left = `${pct}%`;
      this.hudTrack.classList.toggle('close', this.gap < 25);
    }
    this.hudRoll.classList.toggle('cool', this.rollCd > 0);
    if (this._hintT > 0) {
      this._hintT -= dt;
      if (this._hintT <= 0 || (this.hintUsed && this._hintT > 3)) { this._hintT = 0; this.game.ui.hud.set('bl', ''); }
    }
  }

  // ------------------------------------------------------------------ play
  _updatePlay(dt) {
    const g = this.game, inp = g.input;
    this.runT += dt;
    this.phaseT += dt;

    // ---- steering (soft edges)
    const ax = inp.axis();
    if (ax.x || ax.y) this.hintUsed = true;
    const wob = this.hitT > 0 ? 0.6 : 1;
    this.vx = damp(this.vx, ax.x * STEER * wob, 9, dt);
    this.vy = damp(this.vy, ax.y * STEER * wob, 9, dt);
    if (this.vx > 0) this.vx *= clamp((BOX_X - this.px) / EDGE, 0, 1);
    if (this.vx < 0) this.vx *= clamp((BOX_X + this.px) / EDGE, 0, 1);
    if (this.vy > 0) this.vy *= clamp((BOX_Y - this.py) / EDGE, 0, 1);
    if (this.vy < 0) this.vy *= clamp((BOX_Y + this.py) / EDGE, 0, 1);
    this.px = clamp(this.px + this.vx * dt, -BOX_X, BOX_X);
    this.py = clamp(this.py + this.vy * dt, -BOX_Y, BOX_Y);

    // ---- barrel roll
    this.rollT = Math.max(0, this.rollT - dt);
    this.rollCd = Math.max(0, this.rollCd - dt);
    if (inp.pressed('Jump') && this.rollCd <= 0) {
      this.rollT = ROLL_TIME; this.rollCd = ROLL_CD;
      this.pip.spin();
      g.audio.sfx('whoosh', { pitch: 1.4 });
      g.audio.sfx('doubleJump', { vol: 0.6 });
      this.hintUsed = true;
    }
    if (this.rollT > 0) this._sparkle(2, PALETTE.star, 0.26);

    this.invuln = Math.max(0, this.invuln - dt);
    this._updateShield(dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.boostT = Math.max(0, this.boostT - dt);

    // ---- phases
    this._updatePhase();

    // ---- gap
    let floor = this.phase === 1 ? 62 : this.phase === 2 ? 28 : (this.phaseT < 14 ? 6 : 0);
    let d = -GAP_CLEAN * dt;
    if (this.runT >= SAFETY_AT) {
      d -= GAP_SAFETY * dt;
      floor = 0;
      if (!this.said.gas) { this.said.gas = true; this.say([{ who: 'Zib', text: 'Uh oh... sputter... out of gas!' }], { auto: true }); }
      if (Math.random() < dt * 12) {
        _p.copy(this.ufoPos).add(_v.set((Math.random() - 0.5) * 3, -0.5, 2.5));
        this.particles.emit(_p, { vel: _v.set((Math.random() - 0.5) * 3, Math.random() * 2, this.speed * 0.8), color: 0x8892a6, size: 2.2, life: 1.2 });
      }
    }
    this.gapFloor = floor;
    this._addGap(d);
    if (this.gap < 30 && !this.said.close && this.phase === 3) { this.said.close = true; this.say([{ who: 'Zib', text: 'Eek! You\'re getting close!' }], { auto: true }); }

    // ---- spawning (fixed seeded timeline)
    this._spawn(dt);

    // ---- Pip
    this._poseFlyingPip(dt);

    if (this.gap <= 0) this._startOutro();
  }

  /** Positive d widens the gap (max 100). Negative d closes it, but never below the phase floor. */
  _addGap(d) {
    if (d > 0) { this.gap = Math.min(100, this.gap + d); return; }
    const floor = this.gapFloor ?? 0;
    if (this.gap <= floor) return;
    this.gap = Math.max(floor, this.gap + d);
  }

  _updatePhase() {
    if (this.phase === 1 && (this.runT >= P2_AT || this.gap <= 65)) {
      this.phase = 2; this.phaseT = 0; this._phaseCaption(2);
      this.timers.planet = 0.5; this.timers.comet = 2.5;
    } else if (this.phase === 2 && (this.runT >= P3_AT || (this.gap <= 30 && this.phaseT >= 25))) {
      this.phase = 3; this.phaseT = 0; this._phaseCaption(3);
      this.timers.junk = 1.0;
    }
  }

  _phaseCaption(n) {
    if (n === 2) this.say([{ who: 'Pip', text: 'Whoa, giant planets! Swerve around them!' }], { auto: true });
    if (n === 3) {
      this.say([{ who: 'Zib', text: 'Take THIS! Space junk attack!' }], { auto: true });
      this.game.ui.toast('JUNK STORM!', 1.4);
      this.game.audio.sfx('spotted');
    }
  }

  _poseFlyingPip(dt) {
    const h = this.holder;
    const bank = (this.vx / STEER) * 0.52;
    const t = this.time;
    const wob = this.hitT > 0 ? Math.sin(t * 28) * 0.45 * this.hitT : 0;
    h.rotation.y = damp(h.rotation.y, Math.PI - (this.vx / STEER) * 0.35, 10, dt);
    h.rotation.x = damp(h.rotation.x, -(this.vy / STEER) * 0.3 + wob * 0.5, 10, dt);
    h.rotation.z = damp(h.rotation.z, bank + wob, 10, dt);
    const bob = Math.sin(t * 3.1) * 0.06;
    h.position.set(this.px, this.py + bob, 0);
    this.pip.update(dt, { grounded: false });
    this.pip.glow.material.opacity *= 0.55; // softer halo so Pip doesn't hide the view ahead

    // trail
    const n = this.boostT > 0 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      _p.set(this.px + (Math.random() - 0.5) * 0.4, this.py + (Math.random() - 0.5) * 0.4, 0.3);
      _v.set((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 5 + this.speed * 0.08);
      const col = this.boostT > 0 && Math.random() < 0.6 ? PALETTE.boost : (Math.random() < 0.5 ? PALETTE.star : PALETTE.starGlow);
      this.particles.emit(_p, { vel: _v, color: col, size: this.boostT > 0 ? 0.24 : 0.16, life: 0.42 });
    }

    // camera: behind + above, lagging the steering a bit, rolling with the bank
    this.camPos.set(this.px * 0.85, this.py * 0.95 + 1.5, 4.2);
    this.camera.position.x = damp(this.camera.position.x, this.camPos.x, 5, dt);
    this.camera.position.y = damp(this.camera.position.y, this.camPos.y, 7, dt);
    this.camera.position.z = damp(this.camera.position.z, this.camPos.z, 8, dt);
    this.camLook.set(this.px * 0.7, this.py * 0.95 + 0.25, -12);
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(-bank * 0.18);
  }

  _sparkle(n, color, size) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      _p.set(this.px + Math.cos(a) * 0.7, this.py + Math.sin(a) * 0.7, this.pz || 0);
      _v.set(Math.cos(a) * 2.5, Math.sin(a) * 2.5, 4 + this.speed * 0.06);
      this.particles.emit(_p, { vel: _v, color: Math.random() < 0.5 ? color : 0xffffff, size, life: 0.45 });
    }
  }

  // ------------------------------------------------------------------ spawning
  _r(a, b) { return a + this.rng() * (b - a); }

  _spawn(dt) {
    const T = this.timers, ph = this.phase;
    for (const k in T) T[k] -= dt;
    if (T.ast <= 0) {
      T.ast += ph === 1 ? 0.85 : ph === 2 ? 1.0 : 0.45;
      this._spawnAsteroid(SPAWN_Z, ph === 1 ? 0.15 : ph === 2 ? 0.22 : 0.3);
    }
    if (T.ring <= 0) {
      T.ring += ph === 3 ? this._r(6.5, 7.5) : this._r(8, 10);
      this._spawnZoomie();
    }
    if (T.dust <= 0) {
      T.dust += this._r(6, 8);
      this._spawnDustArc();
    }
    if (ph >= 2 && T.planet <= 0) {
      T.planet += ph === 2 ? 3.1 : 6.5;
      this._spawnPlanetPattern();
    }
    if (ph >= 2 && T.comet <= 0) {
      T.comet += ph === 2 ? 5.5 : 8;
      this._spawnComet();
    }
    if (ph === 3 && T.junk <= 0) {
      T.junk += 1.45;
      this._spawnJunk();
    }
  }

  /** True if (x, y) at depth z doesn't crowd a ring corridor or a planet. */
  _spotFree(x, y, z, r) {
    for (const ring of this.zoomies) {
      if (!ring.on || ring.used) continue;
      if (Math.abs(ring.z - z) < 40 && Math.hypot(x - ring.x, y - ring.y) < r + HOOP_R + 2.5) return false;
    }
    for (const p of this.planets) {
      if (!p.on) continue;
      if (Math.abs(p.z - z) < p.r + 12 && Math.hypot(x - p.x, y - p.y) < p.r + r + 2) return false;
    }
    return true;
  }

  _spawnAsteroid(z, aimChance) {
    const a = this.asteroids.find((o) => !o.on);
    if (!a) return;
    const r = this._r(1, this.phase === 3 ? 2.2 : 2.5);
    let x = 0, y = 0, ok = false;
    for (let tries = 0; tries < 6 && !ok; tries++) {
      if (this.rng() < aimChance) { x = this.px + this._r(-1.5, 1.5); y = this.py + this._r(-1.2, 1.2); }
      else { x = this._r(-BOX_X - 2, BOX_X + 2); y = this._r(-BOX_Y - 1.5, BOX_Y + 1.5); }
      ok = this._spotFree(x, y, z, r);
    }
    if (!ok) return;
    Object.assign(a, { on: true, x, y, z, pz: z, r, hit: false, passed: false, dodged: false });
    a.rot.set(this.rng() * 6, this.rng() * 6, this.rng() * 6);
    a.spin.set(this._r(-1.5, 1.5), this._r(-1.5, 1.5), this._r(-1, 1));
    a.sc.set(r * this._r(0.85, 1.15), r * this._r(0.8, 1.05), r * this._r(0.85, 1.15));
  }

  _spawnZoomie() {
    const z = this.zoomies.find((o) => !o.on);
    if (!z) return;
    const zz = SPAWN_Z - 30;
    let x = 0, y = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = this._r(-5, 5); y = this._r(-3, 3);
      if (this._spotFree(x, y, zz, 0)) break;
    }
    if (!this.said.firstRing) { x = this.px * 0.5; y = this.py * 0.5; }
    Object.assign(z, { on: true, x, y, z: zz, pz: zz, used: false, usedT: 0 });
    z.group.visible = true;
    z.hoop.scale.setScalar(1);
    z.fill.scale.setScalar(1);
    z.fillMat.opacity = 0.16;
    // clear any asteroid already queued in the corridor
    for (const a of this.asteroids) {
      if (a.on && a.z < -150 && Math.abs(a.z - zz) < 40 && Math.hypot(a.x - x, a.y - y) < a.r + HOOP_R + 2.5) { a.on = false; }
    }
    // stardust arc that leads into the ring
    this._spawnDustArc(x, y, zz + 70);
    if (!this.said.firstRing) {
      this.said.firstRing = true;
      this.wait(2.5).then(() => {
        if (this.state === 'play') this.say([{ who: 'Pip', text: 'A Zoomie Dwarf Planet! Fly through the ring!' }], { auto: true });
      });
    }
  }

  _spawnDustArc(tx = null, ty = null, z0 = SPAWN_Z) {
    if (this.dustSpawned >= DUST_TOTAL) return;
    const n = 5;
    let sx, sy, ex, ey;
    if (tx !== null) {
      ex = tx; ey = ty;
      sx = clamp(tx + this._r(-6, 6), -BOX_X + 1, BOX_X - 1); sy = clamp(ty + this._r(-3, 3), -BOX_Y + 1, BOX_Y - 1);
    } else {
      sx = this._r(-6, 6); sy = this._r(-3.5, 3.5);
      ex = clamp(sx + this._r(-7, 7), -BOX_X + 0.8, BOX_X - 0.8); ey = clamp(sy + this._r(-4, 4), -BOX_Y + 0.8, BOX_Y - 0.8);
      if (!this._spotFree((sx + ex) / 2, (sy + ey) / 2, z0 - 15, 1)) return;
    }
    const bulge = this._r(-2, 2);
    for (let i = 0; i < n && this.dustSpawned < DUST_TOTAL; i++) {
      const d = this.dust.find((o) => !o.on);
      if (!d) return;
      const k = i / (n - 1);
      d.on = true;
      d.x = lerp(sx, ex, k) + Math.sin(k * Math.PI) * bulge;
      d.y = lerp(sy, ey, k) + Math.sin(k * Math.PI) * Math.abs(bulge) * 0.5;
      d.z = z0 - i * 7; d.pz = d.z;
      this.dustSpawned++;
    }
  }

  _spawnPlanetPattern() {
    const pats = ['L', 'R', 'gate', 'T', 'R', 'B', 'L', 'gate'];
    const pat = pats[this.planetPattern++ % pats.length];
    const z = SPAWN_Z - 50;
    if (pat === 'L') this._spawnPlanet(-1, 0, z);
    else if (pat === 'R') this._spawnPlanet(1, 0, z);
    else if (pat === 'T') this._spawnPlanet(0, 1, z);
    else if (pat === 'B') this._spawnPlanet(0, -1, z);
    else { this._spawnPlanet(-1, 0, z, 3.4); this._spawnPlanet(1, 0, z - 6, 3.4); }
  }

  _spawnPlanet(sx, sy, z, intrusion = null) {
    const p = this.planets.find((o) => !o.on);
    if (!p) return;
    const r = this._r(6, 12);
    const intr = intrusion ?? this._r(3.5, 5.5);
    const cols = [PALETTE.planetOrange, PALETTE.planetTeal, PALETTE.planetViolet];
    const col = cols[Math.floor(this.rng() * 3)];
    let x, y;
    if (sx) { x = sx * (BOX_X + r - intr); y = this._r(-2.5, 2.5); }
    else { y = sy * (BOX_Y + r - intr * 0.8); x = this._r(-3, 3); }
    Object.assign(p, { on: true, x, y, z, pz: z, r, hit: false, passed: false, spinY: this._r(0.1, 0.3) });
    p.group.visible = true;
    p.group.scale.setScalar(r);
    p.group.position.set(x, y, z);
    p.mat.color.set(col);
    p.mat.emissive.set(col).multiplyScalar(0.22);
    p.glow.material.color.set(col);
    p.ringMat.color.set(col).lerp(_c.set(0xffffff), 0.55);
    const rs = this._r(1, 1.35);
    p.ring.scale.set(rs, rs, 1);
    // keep rings mostly outside the flight box: tilt their plane along the box edge
    if (sx) p.ring.rotation.set(this._r(-0.35, 0.35), Math.PI / 2 - sx * 0.38, this._r(-0.2, 0.2));
    else p.ring.rotation.set(Math.PI / 2 - sy * 0.3, 0, this._r(-0.3, 0.3));
    p.body.rotation.set(0, 0, this._r(-0.4, 0.4));
  }

  _spawnComet() {
    const c = this.comets.find((o) => !o.on);
    if (!c) return;
    const side = this.rng() < 0.5 ? -1 : 1;
    const z = SPAWN_Z;
    // cross the centre ~0.75 of the way in
    const travel = (-z * 0.82) / this.speed;
    const x0 = side * 26;
    Object.assign(c, { on: true, x: x0, y: this._r(-3.5, 3.5), z, pz: z, vx: -x0 / travel, hit: false, passed: false, dodged: false });
    c.caught = false;
    c.group.visible = true;
    if (!this.said.comet && this.state === 'play') { this.said.comet = true; this.say([{ who: 'Pip', text: 'A shooting star! I bet I can catch it!' }], { auto: true }); }
    c.tailPivot.rotation.set(0, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  _spawnJunk() {
    const j = this.junk.find((o) => !o.on);
    if (!j) return;
    j.type = this.junkType++ % this.junkTypes.length;
    j.mesh.geometry = this.junkTypes[j.type].geo;
    const aimed = this.rng() < 0.5;
    j.tx = aimed ? clamp(this.px + this._r(-1.5, 1.5), -BOX_X, BOX_X) : this._r(-BOX_X, BOX_X);
    j.ty = aimed ? clamp(this.py + this._r(-1.2, 1.2), -BOX_Y, BOX_Y) : this._r(-BOX_Y, BOX_Y);
    j.sx = this.ufoPos.x; j.sy = this.ufoPos.y - 1; j.sz = this.ufoPos.z;
    j.T = 2.4;
    j.t = 0;
    j.vz = -j.sz / j.T;
    Object.assign(j, { on: true, x: j.sx, y: j.sy, z: j.sz, pz: j.sz, hit: false, passed: false, dodged: false });
    j.spin.set(this._r(-4, 4), this._r(-4, 4), this._r(-3, 3));
    j.mesh.visible = true;
    j.mesh.scale.setScalar(0.2);
    this.game.audio.tone({ freq: 1400, slideTo: 500, dur: 0.5, type: 'sine', vol: 0.08 });
  }

  // ------------------------------------------------------------------ world flow, collisions
  _updateWorld(dt) {
    const g = this.game;
    if (this.state === 'play') {
      const target = (this.boostT > 0 ? BOOST : FWD) * (this.hitT > 0 ? 1 - this.hitT * 0.25 : 1);
      this.speed = damp(this.speed, target, this.boostT > 0 ? 6 : 2.5, dt);
    }
    const play = this.state === 'play';
    // during the outro, leftover obstacles keep whizzing past so the scene clears
    const dz = (this.state === 'outro' ? Math.max(this.speed, FWD) : this.speed) * dt;
    const t = this.time;

    if (this.moon.group.visible) {
      this.moon.group.position.z += dz * 0.5;
      if (this.state === 'play' && this.moon.group.position.z > 600) this.moon.group.visible = false;
    }

    // ---- asteroids
    for (let i = 0; i < this.asteroids.length; i++) {
      const a = this.asteroids[i];
      if (!a.on) { this.astMesh.setMatrixAt(i, _zero); continue; }
      a.pz = a.z; a.z += dz;
      a.rot.x += a.spin.x * dt; a.rot.y += a.spin.y * dt; a.rot.z += a.spin.z * dt;
      if (play) this._contact(a, a.r * 0.92, 'rock');
      if (a.z > KILL_Z || a.hit) { a.on = false; this.astMesh.setMatrixAt(i, _zero); continue; }
      _m.compose(_p.set(a.x, a.y, a.z), _q.setFromEuler(a.rot), a.sc);
      this.astMesh.setMatrixAt(i, _m);
    }
    this.astMesh.instanceMatrix.needsUpdate = true;

    // ---- planets
    for (const p of this.planets) {
      if (!p.on) continue;
      p.pz = p.z; p.z += dz;
      p.group.position.z = p.z;
      p.body.rotation.y += p.spinY * dt;
      if (play) this._planetContact(p);
      if (p.z - p.r * 3 > KILL_Z) { p.on = false; p.group.visible = false; }
    }

    // ---- zoomie rings
    for (const z of this.zoomies) {
      if (!z.on) continue;
      z.pz = z.z; z.z += dz;
      z.group.position.set(z.x, z.y, z.z);
      z.hoop.rotation.z += dt * 1.6;
      z.orbit.rotation.z -= dt * 1.1;
      if (z.used) {
        z.usedT += dt;
        const sc = 1 + z.usedT * 4;
        z.hoop.scale.setScalar(sc);
        z.fill.scale.setScalar(sc);
        z.fillMat.opacity = Math.max(0, 0.6 - z.usedT * 1.5);
      } else {
        z.fillMat.opacity = 0.14 + Math.sin(t * 8) * 0.06;
        z.glow.material.opacity = 0.3 + Math.sin(t * 5) * 0.08;
        if (play && z.pz < 0 && z.z >= 0) {
          if (Math.hypot(this.px - z.x, this.py - z.y) < HOOP_R + 0.25) this._zoom(z);
        }
      }
      if (z.z > KILL_Z + 10 || z.usedT > 0.5) { z.on = false; z.group.visible = false; }
    }

    // ---- comets
    for (const c of this.comets) {
      if (!c.on) continue;
      c.pz = c.z; c.z += dz; c.x += c.vx * dt;
      c.group.position.set(c.x, c.y, c.z);
      c.head.rotation.x += dt * 2; c.head.rotation.y += dt * 3;
      if (play) this._contact(c, c.r + 0.9, 'comet'); // generous: catching one should feel easy
      if (Math.random() < dt * 30) {
        _p.set(c.x, c.y, c.z);
        _v.set(-c.vx * 0.3 + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
        this.particles.emit(_p, { vel: _v, color: Math.random() < 0.5 ? PALETTE.stardust : 0xffffff, size: 0.9, life: 0.8 });
      }
      if (c.z > KILL_Z || c.hit || Math.abs(c.x) > 40) { c.on = false; c.group.visible = false; }
    }

    // ---- junk (thrown from the UFO, flashing as it falls)
    for (const j of this.junk) {
      if (!j.on) continue;
      j.t += dt;
      j.pz = j.z;
      const k = Math.min(1, j.t / j.T);
      if (k < 1) {
        j.z = lerp(j.sz, 0, k);
        const e = 1 - (1 - k) * (1 - k);
        j.x = lerp(j.sx, j.tx, e);
        j.y = lerp(j.sy, j.ty, e) + Math.sin(k * Math.PI) * 2.5;
      } else {
        j.z += Math.max(j.vz, this.speed) * dt;
      }
      j.mesh.position.set(j.x, j.y, j.z);
      j.mesh.rotation.x += j.spin.x * dt; j.mesh.rotation.y += j.spin.y * dt; j.mesh.rotation.z += j.spin.z * dt;
      j.mesh.scale.setScalar(Math.min(1, 0.2 + j.t * 2.5));
      const blink = Math.floor(t * 8) % 2 === 0;
      j.mat.emissive.setHex(blink ? 0x992022 : 0x000000);
      j.warn.material.opacity = blink ? 0.55 : 0.15;
      if (play) this._contact(j, j.r, 'junk');
      if (j.z > KILL_Z || j.hit) { j.on = false; j.mesh.visible = false; }
    }

    // ---- stardust
    for (let i = 0; i < this.dust.length; i++) {
      const d = this.dust[i];
      if (!d.on) { this.dustMesh.setMatrixAt(i, _zero); continue; }
      d.pz = d.z; d.z += dz;
      if (play || this.state === 'intro') {
        const zmin = Math.min(d.pz, d.z), zmax = Math.max(d.pz, d.z);
        const cz = zmin > 0 ? zmin : zmax < 0 ? zmax : 0;
        const dx = d.x - this.px, dy = d.y - this.py;
        if (dx * dx + dy * dy + cz * cz < 1.4 * 1.4) {
          d.on = false;
          this.dustMesh.setMatrixAt(i, _zero);
          g.collectStardust(_p.set(this.px, this.py, 0));
          this._addGap(-GAP_DUST);
          continue;
        }
      }
      if (d.z > KILL_Z) { d.on = false; this.dustMesh.setMatrixAt(i, _zero); continue; }
      _e.set(0.4, t * 3 + d.ph, 0);
      _s.setScalar(1 + Math.sin(t * 6 + d.ph) * 0.18);
      _m.compose(_p.set(d.x, d.y, d.z), _q.setFromEuler(_e), _s);
      this.dustMesh.setMatrixAt(i, _m);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;

    // ---- shatter chunks
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { this.chunkMesh.setMatrixAt(i, _zero); continue; }
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += (c.vz + this.speed * 0.6) * dt;
      c.rot.x += c.spin.x * dt; c.rot.y += c.spin.y * dt;
      _s.setScalar(c.s * Math.min(1, c.life * 2));
      _m.compose(_p.set(c.x, c.y, c.z), _q.setFromEuler(c.rot), _s);
      this.chunkMesh.setMatrixAt(i, _m);
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;

    this.streaks.update(dt, this.speed, this.boostAmt);
    this.stars.rotation.z += dt * 0.004 * this.speed / FWD;
    if (this.state !== 'outro') this._placeUfo(dt);
  }

  /** Swept sphere test against Pip (sphere at (px, py, 0)). Handles hit / roll-dodge / near-miss. */
  _contact(o, r, kind) {
    if (o.hit || (kind === 'comet' && o.caught)) return;
    const R = r + PIP_R;
    const zmin = Math.min(o.pz, o.z), zmax = Math.max(o.pz, o.z);
    const cz = zmin > 0 ? zmin : zmax < 0 ? zmax : 0;
    const dx = o.x - this.px, dy = o.y - this.py;
    const d2 = dx * dx + dy * dy;
    if (d2 + cz * cz < R * R) {
      if (kind === 'comet') { this._catchStar(o); return; }
      if (this.shield > 0) { this._smash(o, kind); return; }
      if (this.rollT > 0) {
        if (!o.dodged) {
          o.dodged = true;
          this.game.ui.toast('NICE DODGE!', 0.9);
          this.game.audio.sfx('sparkle');
          this._sparkle(14, PALETTE.star, 0.5);
        }
      } else if (this.invuln <= 0) {
        this._hit(o, kind);
      }
      return;
    }
    if (!o.passed && o.pz < 0 && o.z >= 0) {
      o.passed = true;
      if (d2 < (R + 2.6) * (R + 2.6) && !o.dodged) this.game.audio.sfx('whoosh', { vol: 0.55, pitch: 1.2 });
    }
  }

  _planetContact(p) {
    const R = p.r + PIP_R;
    const zmin = Math.min(p.pz, p.z), zmax = Math.max(p.pz, p.z);
    const cz = zmin > 0 ? zmin : zmax < 0 ? zmax : 0;
    if (Math.abs(cz) >= R) return;
    let dx = this.px - p.x, dy = this.py - p.y;
    const d = Math.hypot(dx, dy);
    const need = Math.sqrt(R * R - cz * cz);
    if (d >= need) {
      if (!p.passed && p.pz < 0 && p.z >= 0) { p.passed = true; if (d < need + 3) this.game.audio.sfx('whoosh', { pitch: 0.7 }); }
      return;
    }
    // inside: push Pip out sideways (planets can't be rolled through)
    if (d < 1e-3) { dx = -Math.sign(p.x) || 1; dy = 0; } else { dx /= d; dy /= d; }
    this.px = clamp(p.x + dx * need, -BOX_X, BOX_X);
    this.py = clamp(p.y + dy * need, -BOX_Y, BOX_Y);
    this.vx += dx * 6; this.vy += dy * 6;
    if (!p.hit && this.invuln <= 0 && this.shield <= 0 && this.rollT <= 0) {
      p.hit = true;
      this._hit(null, 'planet');
      _p.set(this.px - dx * 0.6, this.py - dy * 0.6, 0);
      this.particles.burst(_p, { count: 20, color: [p.mat.color.getHex(), 0xffffff], speed: 6, size: 0.6, life: 0.6 });
    }
  }

  /** Caught a shooting star: Star Shield for a couple of seconds. */
  _catchStar(c) {
    const g = this.game;
    c.caught = true; c.on = false; c.group.visible = false;
    this.shield = SHIELD_TIME;
    g.audio.sfx('boost');
    g.audio.sfx('sparkle', { pitch: 1.3 });
    g.input.rumble(0.3, 0.6, 180);
    g.ui.toast('STAR SHIELD!', 1.2);
    this.pip.spin();
    this.pip.setMood('happy');
    _p.set(this.px, this.py, 0);
    this.particles.burst(_p, { count: 36, color: [0x8ff7ff, PALETTE.star, 0xffffff], speed: 9, size: 0.7, life: 0.7, drag: 0.5 });
    this._sparkle(20, 0x8ff7ff, 0.6);
    if (!this.said.shield) { this.said.shield = true; this.say([{ who: 'Pip', text: 'Star Shield! Nothing can stop me!' }], { auto: true }); }
  }

  /** Shielded Pip plows straight through an obstacle. */
  _smash(o, kind) {
    const g = this.game;
    o.hit = true;
    const col = kind === 'junk' ? this.junkTypes[o.type].chunk : 0x9a8fbf;
    this._shatter(o.x, o.y, Math.min(o.z, -1.5), col, kind === 'rock' ? o.r : 1.2);
    g.audio.sfx('thud', { pitch: 1.4, vol: 0.6 });
    g.audio.sfx('sparkle');
    g.shake(0.12, 0.15);
    g.ui.toast('SMASH!', 0.6);
    this._sparkle(10, 0x8ff7ff, 0.5);
  }

  _updateShield(dt) {
    this.shield = Math.max(0, this.shield - dt);
    const on = this.shield > 0;
    // blink during the last moment so it's clear it's about to run out
    const ending = on && this.shield < 0.7 && Math.sin(this.time * 40) < 0;
    const target = on && !ending ? 0.85 : 0;
    const m = this.shieldGlow.material;
    m.opacity = damp(m.opacity, target, 14, dt);
    m.color.setHSL(0.5 + Math.sin(this.time * 6) * 0.08, 1, 0.72);
    this.shieldGlow.position.copy(this.pip.group.position);
    this.shieldGlow.scale.setScalar(4.2 + Math.sin(this.time * 12) * 0.25);
    if (on && Math.random() < dt * 25) this._sparkle(1, 0x8ff7ff, 0.35);
    if (this._shieldWasOn && !on && this.state === 'play') this.pip.setMood('determined');
    this._shieldWasOn = on;
  }

  _hit(o, kind) {
    const g = this.game;
    this._addGap(GAP_HIT);
    this.hitT = 1; this.invuln = 1.0;
    this.hurt = 1;
    g.shake(0.32, 0.28);
    g.hitStop(0.06);
    g.audio.sfx('hit');
    g.audio.sfx('thud');
    this.pip.flash();
    this.pip.squash(0.4);
    this.pip.setMood('worried');
    this.wait(1.1).then(() => { if (this.state === 'play') this.pip.setMood('determined'); });
    g.ui.toast(kind === 'planet' ? 'BONK! +6' : 'CRUNCH! +6', 0.8);
    if (o) {
      o.hit = true;
      const col = kind === 'junk' ? this.junkTypes[o.type].chunk : kind === 'comet' ? 0xbff6ff : 0x9a8fbf;
      this._shatter(o.x, o.y, Math.min(o.z, -1.5), col, kind === 'rock' ? o.r : 1.2);
      // nudge Pip away from the impact
      const dx = this.px - o.x, dy = this.py - o.y, d = Math.hypot(dx, dy) || 1;
      this.vx += (dx / d) * 9; this.vy += (dy / d) * 9;
    }
    if (!this.said.firstHit) {
      this.said.firstHit = true;
      this.say([{ who: 'Pip', text: 'Oof! Try SPACE to barrel roll!' }], { auto: true });
    }
  }

  _shatter(x, y, z, color, r) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const c = this.chunks[this.chunkCursor];
      const idx = this.chunkCursor;
      this.chunkCursor = (this.chunkCursor + 1) % this.chunks.length;
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI;
      const sp = 6 + Math.random() * 8;
      c.x = x + Math.cos(a) * r * 0.5; c.y = y + Math.sin(b) * r * 0.5; c.z = z;
      c.vx = Math.cos(a) * Math.cos(b) * sp; c.vy = Math.sin(b) * sp + 2; c.vz = Math.sin(a) * Math.cos(b) * sp * 0.5 - 6;
      c.rot.set(Math.random() * 6, Math.random() * 6, 0);
      c.spin.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 0);
      c.s = r * (0.35 + Math.random() * 0.4);
      c.life = 0.9 + Math.random() * 0.4;
      this.chunkMesh.setColorAt(idx, _c.set(color));
    }
    this.chunkMesh.instanceColor.needsUpdate = true;
    _p.set(x, y, z);
    this.particles.burst(_p, { count: 22, color: [color, 0xffffff, PALETTE.star], speed: 9, size: 0.55, life: 0.55 });
  }

  _zoom(z) {
    const g = this.game;
    z.used = true; z.usedT = 0;
    const now = this.runT;
    this.zoomChain = now - this.lastZoomT < 12 ? this.zoomChain + 1 : 0;
    this.lastZoomT = now;
    this.boostT = BOOST_TIME;
    this.fovKick = 9;
    this.flash = 1;
    this._addGap(-GAP_RING);
    g.audio.sfx('boost');
    g.audio.sfx('sparkle', { pitch: 1.2 });
    g.audio.sfx('whoosh', { pitch: 0.8 });
    g.shake(0.18, 0.25);
    this.pip.flash();
    this.pip.squash(-0.45);
    this.pip.setMood('happy');
    this.wait(BOOST_TIME).then(() => { if (this.state === 'play') this.pip.setMood('determined'); });
    const msgs = ['ZOOM!', 'ZOOOM!', 'ZOOOOOM!!', 'SUPER ZOOM!!'];
    g.ui.toast(msgs[Math.min(this.zoomChain, msgs.length - 1)], 1.1);
    _p.set(z.x, z.y, 0);
    this.particles.burst(_p, { count: 40, color: [PALETTE.boost, 0xffffff, PALETTE.star], speed: 12, size: 0.6, life: 0.7 });
    g.setBloom({ strength: 1.15 });
  }

  // ------------------------------------------------------------------ UFO placement
  _placeUfo(dt) {
    this.gapVis = damp(this.gapVis, this.gap, 3, dt);
    const gv = this.gapVis, t = this.time;
    const wild = this.phase === 3 ? 1.5 : 1;
    this.ufoPos.set(
      Math.sin(t * 0.45) * 5 * wild,
      lerp(3.2, 8, gv / 100) + Math.sin(t * 0.8) * 1.3,
      -(20 + 1.2 * gv),
    );
    const u = this.ufo;
    u.group.position.copy(this.ufoPos);
    u.group.scale.setScalar(lerp(1.0, 1.9, gv / 100));
    u.group.rotation.z = -Math.cos(t * 0.45) * 0.25;
    u.update(dt);
    this.ufoBeacon.material.opacity = 0.25 + (gv / 100) * 0.25 + Math.sin(t * 6) * 0.05;
    // exhaust sparkles
    if (dt > 0 && Math.random() < dt * 25) {
      _p.copy(this.ufoPos).add(_v.set((Math.random() - 0.5) * 3, -0.6, 2));
      _v.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, this.speed * 0.9);
      this.particles.emit(_p, { vel: _v, color: Math.random() < 0.6 ? PALETTE.alien : 0xffffff, size: 1.0, life: 0.9 });
    }
  }

  // ------------------------------------------------------------------ juice (FOV, overlays, bloom)
  _updateFx(dt) {
    const boosting = this.boostT > 0;
    this.boostAmt = damp(this.boostAmt, boosting ? 1 : 0, boosting ? 8 : 3, dt);
    this.fovKick = damp(this.fovKick, 0, 3, dt);
    const fov = lerp(FOV, FOV_BOOST, this.boostAmt) + this.fovKick;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    this.flashEl.style.opacity = this.flash.toFixed(3);
    this.hurtEl.style.opacity = this.hurt.toFixed(3);
    const so = this.boostAmt * 0.85;
    this.speedEl.style.opacity = so.toFixed(3);
    if (so > 0.01) this.speedEl.style.transform = `rotate(${(Math.random() * 7).toFixed(2)}deg) scale(${(1 + Math.random() * 0.05).toFixed(3)})`;
    if (!boosting && this.game.bloomStrength > 0.8) this.game.setBloom({ strength: Math.max(0.8, this.game.bloomStrength - dt * 0.5) });
    this._updateHud(dt);
  }

  // =================================================================== outro
  _startOutro() {
    if (this.state === 'outro') return;
    this.state = 'outro';
    this.gap = 0;
    this.outroT = 0;
    this.boostT = 0;
    this.rollT = 0;
    const g = this.game;
    g.ui.stopTalking();
    g.ui.toast('GOTCHA!', 1.5);
    g.audio.sfx('checkpoint');
    g.ui.hud.set('bl', ''); g.ui.hud.set('br', ''); g.ui.hud.set('tc', '');
    this.hudFill = null;
    this.pip.setMood('happy');
    g.setBloom({ strength: 0.6 });
    this.outroFrom = this.ufoPos.clone();
    this.ufoSpot = new THREE.Vector3(0, 5.4, -7);
    this.pipSpot = new THREE.Vector3(0, 0.8, -7);
    this.pipYaw = Math.PI;
    this.camSpot = new THREE.Vector3(4.6, 3.6, 1.5);
    this.lookSpot = new THREE.Vector3(0, 3, -7);
    this.outroLook = this.camLook.clone();
    this._runOutro();
  }

  async _runOutro() {
    const g = this.game, ufo = this.ufo, zib = ufo.zib;
    await this.wait(1.4);
    // Pip catches the tow beam and floats up beside the hatch
    ufo.setBeam(true);
    g.audio.sfx('whoosh', { pitch: 0.5 });
    g.audio.tone({ freq: 300, slideTo: 900, dur: 1.0, type: 'triangle', vol: 0.1 });
    await this.wait(0.7);
    this.pipSpot.set(1.7, 6.9, -5.3);
    this.pipYaw = -0.15;
    this.camSpot.set(2.4, 7.6, -1.8);
    this.lookSpot.set(0.7, 6.7, -6.4);
    await this.wait(1.5);
    ufo.setBeam(false);
    this.hatchTarget = 1;
    g.audio.sfx('hide', { pitch: 0.7 });
    await this.wait(0.7);
    zib.setSad(true);
    await this.say([
      { who: 'Zib', text: 'Sniff... I\'m sorry. I\'m lost.' },
      { who: 'Zib', text: 'I just wanted to find a home.' },
      { who: 'Pip', text: 'You can come live on MY planet!' },
    ]);
    zib.setSad(false);
    zib.hop();
    g.audio.sfx('doubleJump');
    this.pip.spin();
    await this.say([{ who: 'Zib', text: 'Really?! Yay! Here, your Star Map!' }]);
    // the map floats back to Pip
    this.mapT = 0;
    this.map.group.visible = true;
    g.audio.sfx('sparkle');
    await this.wait(1.6);
    this.map.beam.visible = true;
    this.beamOn = 0;
    g.audio.sfx('fanfare');
    zib.wave();
    this.camSpot.set(5, 8.5, 2.5);
    this.lookSpot.set(-2, 7, -14);
    await this.say([{ who: 'Pip', text: 'It\'s pointing home! Follow me, Zib!' }]);
    this.flyOff = 0;
    g.audio.sfx('boost');
    await this.wait(2.4);
    this.complete();
  }

  _updateOutro(dt) {
    this.outroT += dt;
    const T = this.time;
    // the world slows to a stop
    this.speed = damp(this.speed, 0, 2.2, dt);
    const flying = this.flyOff !== undefined;
    if (flying) {
      this.flyOff += dt;
      const f = this.flyOff * this.flyOff * 6;
      this.ufoSpot.set(-f * 0.25, 5.4 + f * 0.2, -7 - f);
    }

    // UFO glides in to hover; Zib turns to Pip
    const k = ease(clamp(this.outroT / 1.6, 0, 1));
    if (flying) this.ufoPos.copy(this.ufoSpot);
    else this.ufoPos.lerpVectors(this.outroFrom, this.ufoSpot, k);
    const u = this.ufo;
    u.group.position.copy(this.ufoPos);
    u.group.scale.setScalar(damp(u.group.scale.x, 1, 3, dt));
    u.group.rotation.z = damp(u.group.rotation.z, 0, 3, dt);
    this.hatch = damp(this.hatch, this.hatchTarget, 3, dt);
    u.openHatch(this.hatch);
    u.zib.group.position.y = 0.25 + this.hatch * 0.55; // Zib peeks out of the open hatch
    u.zib.group.rotation.y = damp(u.zib.group.rotation.y, this.hatch * 0.6, 3, dt);
    u.update(dt);

    // Pip: into the beam, up beside the hatch, then off together
    if (flying) this.pipSpot.copy(this.ufoPos).add(_s.set(1.9, 1.3, 1.6));
    const rate = flying ? 14 : 3;
    this.px = damp(this.px, this.pipSpot.x, rate, dt);
    this.py = damp(this.py, this.pipSpot.y + (flying ? 0 : Math.sin(T * 2) * 0.1), rate, dt);
    this.pz = damp(this.pz || 0, this.pipSpot.z, rate, dt);
    const h = this.holder;
    h.position.set(this.px, this.py, this.pz);
    h.rotation.x = damp(h.rotation.x, 0, 4, dt);
    h.rotation.z = damp(h.rotation.z, 0, 4, dt);
    h.rotation.y = damp(h.rotation.y, flying ? Math.PI : this.pipYaw, 3, dt);
    this.pip.update(dt, { grounded: false });
    if (flying) this._sparkle(2, PALETTE.star, 0.3);

    // the Star Map floats from Zib to Pip, then shines the way home
    if (this.mapT !== undefined) {
      this.mapT += dt;
      const mk = ease(clamp(this.mapT / 1.4, 0, 1));
      const from = _s.copy(this.ufoPos).add(_v.set(0, 1.6, 0));
      const to = _v.set(this.px + 0.1, this.py + 1.05, this.pz + 0.5);
      this.map.group.position.lerpVectors(from, to, mk);
      this.map.group.position.y += Math.sin(mk * Math.PI) * 1.0;
      this.map.group.rotation.y = this.mapT * 2.2;
      this.map.group.scale.setScalar(lerp(0.4, 0.75, mk));
      if (Math.random() < dt * 30) this._sparkleAt(this.map.group.position, PALETTE.star);
    }
    if (this.beamOn !== undefined) {
      this.beamOn = Math.min(1, this.beamOn + dt * 1.2);
      this.map.beamMat.opacity = 0.22 * this.beamOn;
      this.map.beam.position.copy(this.map.group.position);
      this.map.beam.quaternion.setFromUnitVectors(_s.set(0, 1, 0), _v.set(-0.25, 0.2, -1).normalize());
    }

    // cinematic camera
    const look = _v.copy(this.lookSpot);
    if (flying) look.lerp(this.ufoPos, Math.min(1, this.flyOff * 0.8));
    this.camera.position.lerp(this.camSpot, 1 - Math.exp(-2.2 * dt));
    this.outroLook.lerp(look, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(this.outroLook);
  }

  _sparkleAt(pos, color) {
    _v.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    this.particles.emit(pos, { vel: _v, color: Math.random() < 0.5 ? color : 0xffffff, size: 0.3, life: 0.7 });
  }
}
