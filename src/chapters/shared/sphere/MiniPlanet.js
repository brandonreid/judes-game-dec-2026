// MiniPlanet: base class for the post-game quest planets. A planet file subclasses it, describes
// itself in `static planet = {...}`, builds props/friend/quest in `build()`, and calls
// `this.questComplete()` when the quest is done. See ./index.js for the full guide and
// src/chapters/planets/_example.js for a complete, idiomatic planet.
//
// What you get for free: sky + stars + lights, a vertex-colored ground sphere (with hills), Pip with
// Chapter 4 controls (walk/turn/jump/coyote/buffer), the chase camera, particles, Stardust, the
// arrival intro (Pip flies down in a Star Bubble), the Star Map (hold Shift -> sparkles to
// `objective()`), "Press E" prompts, captions, a quest counter in the HUD, pickups, NPCs, the
// celebration + fly-off to the galaxy map, ?debug keys (P = finish quest, T = teleport near the
// objective) and dispose().
//
// Hooks to override (all optional except build):
//   build()            add solids / props / friend / pickups. Runs inside init(), before baking.
//   onArrive()         Pip has landed and the player has control (greet them here).
//   onUpdate(dt)       every frame, after Pip/NPCs/camera moved.
//   objective()        world point for the Star Map trail (Vector3) or null for no trail.
//   debugComplete()    ?debug P key. Default: questComplete(planet.friendId).
//
// Modes (this.mode): 'intro' -> 'play' <-> 'cutscene' -> 'outro'.
//   this.control is true only in 'play' after the title card (use it to gate your own input).
//   Set this.mode = 'cutscene' to freeze the player (physics still runs); set it back to 'play' after.
import * as THREE from 'three';
import { Chapter } from '../../../engine/Chapter.js';
import { Stardust } from '../../../engine/Stardust.js';
import { PALETTE, toon, makeStarfield, makeGlow, clamp, rand, pick } from '../../../engine/fx.js';
import { friendById } from '../friends/index.js';
import { dirLL, frameQuat, towards, angDist, projectTangent } from './math.js';
import { SphereWorld } from './world.js';
import { SpherePlayer } from './player.js';
import { ChaseCam } from './camera.js';
import { SurfaceNPC } from './npc.js';
import { StarMapTrail } from './starmap.js';
import { Baker, bakeGroup } from './bake.js';
import {
  buildGroundGeometry, makePlanetSky, makeStarBubble, coneTreeParts, puffTreeParts, rockParts,
  crystalParts, lanternParts, mushroomParts, gemParts,
} from './props.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

/** Caption speaker helper: const BLOOP = speaker('Bloop', '#FF8FB1'); this.say([BLOOP('Hi!')]) */
export function speaker(name, color = null) {
  const who = color ? `<span style="color:${color}">${name}</span>` : name;
  return (text, hold) => (hold ? { who, text, hold } : { who, text });
}
export const PIP = speaker('Pip'); // the UI colors Pip gold by itself

const DEFAULTS = {
  name: 'Tiny Planet',     // HUD pill
  friendId: null,          // 'bloop' | 'peeka' | 'tootle' | 'flurry' (see shared/friends/index.js)
  friendName: null,        // defaults to the FRIENDS table name
  friendColor: null,       // caption color, defaults to the FRIENDS table color
  radius: 14,
  ground: { colors: [0x5fc46a, 0x369a62, 0xa6e08c], variation: 0.6, noiseScale: 1, tufts: 90, tuftColors: undefined },
  sky: { top: 0x0b1033, horizon: 0x4b2a7b, bottom: 0x1b1f5e },
  stars: 1800,
  light: { sky: 0xc8d0ff, ground: 0x5a4a8a, hemi: 1.15, sun: 0xfff0dd, sunIntensity: 1.35 },
  spawn: { lat: 20, lon: 0, heading: 180 },
  keysHint: '↑/↓ walk · ←/→ turn · SPACE jump · hold SHIFT Star Map · E talk',
};

function mergeConfig(c = {}) {
  const out = { ...DEFAULTS, ...c };
  for (const k of ['ground', 'sky', 'light', 'spawn']) out[k] = { ...DEFAULTS[k], ...(c[k] || {}) };
  return out;
}

export class MiniPlanet extends Chapter {
  /** Override in your subclass. Any key you leave out uses DEFAULTS above. */
  static planet = {};

  // ================================================================ hooks (override these)
  build() {}
  onArrive() {}
  onUpdate(dt) {}
  objective() { return null; }
  debugComplete() { this.questComplete(this.cfg.friendId); }

  // ================================================================ lifecycle
  async init() {
    this.pauseMenuExtras = [{ act: 'galaxy', label: 'Back to Star Map', run: () => this.game.loadScene('galaxy', { from: this.sceneId }) }];
    const cfg = this.cfg = mergeConfig(this.constructor.planet);
    const meta = cfg.friendId ? friendById(cfg.friendId) : null;
    this.friendName = cfg.friendName || meta?.name || 'Friend';
    const fc = cfg.friendColor ?? meta?.color ?? PALETTE.alien;
    this.FRIEND = speaker(this.friendName, typeof fc === 'number' ? `#${new THREE.Color(fc).getHexString()}` : fc);

    this.usesPointerLock = true;
    this.camera.fov = 62;
    this.camera.far = 1500;
    this.camera.updateProjectionMatrix();
    const s = this.scene;
    const W = this.world = new SphereWorld(cfg.radius);
    this.R = W.R;

    this.mats = {
      lit: toon(0xffffff, { vertexColors: true }),
      ground: toon(0xffffff, { vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      glowLive: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };

    // sky, stars, lights (both lights follow Pip around the planet)
    this.sky = makePlanetSky(cfg.sky);
    this.stars = makeStarfield(cfg.stars, 560, { size: 1.8 });
    s.add(this.sky, this.stars);
    const L = cfg.light;
    this.hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemi);
    this.sun = new THREE.DirectionalLight(L.sun, L.sunIntensity);
    this.sunTarget = new THREE.Object3D();
    this.sun.target = this.sunTarget;
    s.add(this.hemi, this.sun, this.sunTarget);

    // registries
    this._baker = new Baker();
    this._baked = false;
    this.pads = [];
    this.pickups = [];
    this.npcs = [];
    this.prompts = [];
    this.dust = new Stardust(this, []);

    // Pip
    const sp = cfg.spawn;
    this.spawn = { dir: dirLL(sp.lat, sp.lon), fwd: null };
    this.spawn.fwd = W.along(this.spawn.dir, sp.heading, 1).sub(this.spawn.dir);
    projectTangent(this.spawn.fwd, this.spawn.dir);
    this.pip = this.makePip();
    s.add(this.pip.group);
    this.player = new SpherePlayer(this, this.pip, W, { up: this.spawn.dir, fwd: this.spawn.fwd });
    this.body = this.player.body;
    this.cam = new ChaseCam(this.camera, W, this.body);
    this.trail = new StarMapTrail(s, W);

    // state
    this.mode = 'intro';
    this.questDone = false;
    this.keysHintT = 0;
    this._talkCool = 0;
    this._arrived = false;
    this._fw = { on: false, t: 0, center: new THREE.Vector3() };

    await this.build();
    this._finishBuild();
    this._introSetup();
    this._updateIntro(0);
  }

  _finishBuild() {
    const cfg = this.cfg, s = this.scene;
    // ground (after build, so hills shape it and tufts avoid props)
    const parts = buildGroundGeometry(this.world, cfg.ground);
    this.ground = new THREE.Mesh(Baker.merge(parts), this.mats.ground);
    s.add(this.ground);
    // all static props -> 2 meshes
    const B = this._baker;
    const lit = Baker.merge(B.solid), glow = Baker.merge(B.glow);
    if (lit) { this.staticMesh = new THREE.Mesh(lit, this.mats.lit); this.staticMesh.frustumCulled = false; s.add(this.staticMesh); }
    if (glow) { this.glowMesh = new THREE.Mesh(glow, this.mats.glow); this.glowMesh.frustumCulled = false; s.add(this.glowMesh); }
    B.disposeSources();
    this._baked = true;
    // put Pip on the spawn spot
    this.body.up.copy(this.spawn.dir);
    this.body.fwd.copy(this.spawn.fwd);
    projectTangent(this.body.fwd, this.body.up);
  }

  start() {
    this.game.ui.hud.set('tl', `<span class="pill">${this.cfg.name}</span>`);
    this._maybeArrive();
  }

  respawn() {
    if (this.mode !== 'play') return;
    this.player.teleport(this.spawn.dir, this.spawn.fwd);
    this.cam.snap();
  }

  dispose() {
    for (const n of this.npcs) n.dispose();
    this.npcs.length = 0;
    this.prompts.length = 0;
    super.dispose();
  }

  get control() { return this.started && this.mode === 'play'; }

  // ================================================================ building helpers (use in build())
  /** Move Pip's start spot. heading = compass degrees or a tangent Vector3. */
  setSpawn(dir, heading = 0) {
    this.spawn.dir = dir.clone().normalize();
    this.spawn.fwd = typeof heading === 'number' ? this.world.along(this.spawn.dir, heading, 1).sub(this.spawn.dir) : heading.clone();
    projectTangent(this.spawn.fwd, this.spawn.dir);
    this.body.up.copy(this.spawn.dir); this.body.fwd.copy(this.spawn.fwd);
  }

  /** Collision solid (see world.js for the fields). */
  addSolid(opts) { return this.world.addSolid(opts); }

  /** Smooth walkable bump. The ground mesh rises over it automatically. */
  addHill(dir, rad = 5, H = 1.5) { return this.world.addHill(dir, rad, H); }

  /**
   * Bake a group of part()s as static scenery at dir (2 draw calls total for ALL baked props).
   * lift defaults to the hill height there. Call during build(); later calls fall back to a live mesh.
   */
  bake(group, dir, facing = 0, lift = null) {
    this.world.placeOn(group, dir, facing, lift ?? this.world.hillHeight(dir) - 0.05);
    if (this._baked) {
      console.warn('MiniPlanet.bake() after build(): adding a live mesh instead');
      const live = bakeGroup(group, this.mats.lit, this.mats.glowLive);
      live.position.copy(group.position); live.quaternion.copy(group.quaternion); live.scale.copy(group.scale);
      this.scene.add(live);
      return live;
    }
    this._baker.addTree(group);
    return group;
  }

  /** kind 'cone' (pine, ~5 m) or 'puff' (lollipop tree). Other opts go to the part-builder. */
  addTree(dir, { kind = 'cone', scale = 1, solid = true, ...opts } = {}) {
    const g = kind === 'puff' ? puffTreeParts(opts) : coneTreeParts(opts);
    g.scale.setScalar(scale);
    this.bake(g, dir, rand(0, 360));
    if (solid) this.addSolid({ name: 'tree', dir, rad: (kind === 'puff' ? 0.45 : 1.0) * scale, camHeight: (kind === 'puff' ? 3.5 : 5.5) * scale });
    return g;
  }

  addRock(dir, { size = 0.4, color = null, solid = size > 0.45 } = {}) {
    this.bake(rockParts(size, color), dir, rand(0, 360), this.world.hillHeight(dir) - size * 0.2);
    if (solid) this.addSolid({ name: 'rock', dir, rad: size * 1.1, top: size * 0.75, camHeight: size });
  }

  addCrystal(dir, opts = {}) {
    this.bake(crystalParts(opts), dir, rand(0, 360));
    this.addSolid({ name: 'crystal', dir, rad: 0.6, camHeight: opts.height ?? 1.6 });
  }

  addLantern(dir, opts = {}) {
    this.bake(lanternParts(opts), dir, 0);
    this.addSolid({ name: 'lantern', dir, rad: 0.25, camHeight: 1.8 });
  }

  /** A big mushroom you can stand on (and walk under if the stem is tall). */
  addMushroom(dir, { capR = 2.4, capH = 1.4, stemH = 4, stemR = 0.7, cap = PALETTE.planetTeal, dots = PALETTE.stardust, dotGlow = 1.5 } = {}) {
    const { g } = mushroomParts({ capR, capH, stemH, stemR, cap, dots, dotGlow });
    this.bake(g, dir, 0);
    const top = stemH + capH;
    this.addSolid({ name: 'mushroomStem', dir, rad: stemR + 0.1, top, dome: capH });
    return this.addSolid({ name: 'mushroomCap', dir, rad: capR, bottom: stemH - 0.3, top, dome: capH });
  }

  /** Squishy bounce pad (a pink mushroom). speed = launch speed (18 = big boing, ~8 m high). */
  addBouncePad(dir, { speed = 18, capR = 1.35, color = PALETTE.bounce, dots = 0xffffff } = {}) {
    const capH = 0.6, stemH = 0.6;
    const { g, cap } = mushroomParts({ capR, capH, stemH, stemR: 0.4, cap: color, dots });
    const capLive = bakeGroup(cap, this.mats.lit, this.mats.glowLive);
    capLive.position.copy(cap.position);
    g.remove(cap);
    this.bake(g, dir, rand(0, 360));
    const root = new THREE.Group();
    this.world.placeOn(root, dir, 0, this.world.hillHeight(dir) - 0.05);
    root.add(capLive);
    this.scene.add(root);
    const solid = this.addSolid({ name: 'bouncePad', dir, rad: capR, top: stemH + capH, dome: capH, bounce: speed });
    const pad = { dir: dir.clone(), solid, cap: capLive, sq: 0, sqv: 0, squish(k = 1) { this.sqv = -9 * k; } };
    solid.pad = pad;
    this.pads.push(pad);
    return pad;
  }

  /** An alien/critter walking on the planet (see npc.js). It faces Pip when he comes near. */
  addNPC(model, opts = {}) {
    const npc = new SurfaceNPC(this, model, opts);
    npc.faceTarget = this.body;
    this.npcs.push(npc);
    return npc;
  }

  /**
   * A glowing collectible that bobs, spins and shines a light beam. Touching it collects it:
   * burst + chime + Pip spin, then onCollect(pickup). tag lets you keep separate groups.
   *   const p = this.addPickup(dir, { color: 0xffd23f, onCollect: () => this.got++ })
   * model: optional Group of part()s (default gemParts(color)).
   */
  addPickup(dir, { lift = 0.9, color = PALETTE.star, model = null, radius = 1.3, beam = true, tag = 'pickup', onCollect = null } = {}) {
    const root = new THREE.Group();
    this.world.placeOn(root, dir, 0, this.world.hillHeight(dir));
    const g = new THREE.Group();
    g.position.y = lift;
    const body = bakeGroup(model || gemParts(color), this.mats.lit, this.mats.glowLive);
    const glow = makeGlow(color, 2.4, 0.7);
    g.add(body, glow);
    root.add(g);
    let beamMesh = null;
    if (beam) {
      const H = 18;
      const geo = new THREE.CylinderGeometry(0.1, 0.18, H, 8, 4, true);
      geo.translate(0, H / 2, 0);
      const c = new THREE.Color(color), pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) { const f = Math.pow(1 - pos.getY(k) / H, 1.6); col[k * 3] = c.r * f; col[k * 3 + 1] = c.g * f; col[k * 3 + 2] = c.b * f; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      beamMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      root.add(beamMesh);
    }
    this.scene.add(root);
    const p = {
      dir: dir.clone().normalize(), lift, tag, root, g, body, glow, beam: beamMesh, taken: false, radius, onCollect, phase: rand(0, 6),
      world: this.world.point(dir, this.world.hillHeight(dir) + lift),
      collect: (quiet = false) => this._collectPickup(p, quiet),
    };
    this.pickups.push(p);
    return p;
  }

  /** Pickups not taken yet (optionally of one tag). */
  pickupsLeft(tag = null) { return this.pickups.filter((p) => !p.taken && (!tag || p.tag === tag)); }

  /** World position of the nearest pickup not taken yet (great for objective()). */
  nearestPickup(tag = null) {
    let best = null, bd = Infinity;
    for (const p of this.pickupsLeft(tag)) { const d = angDist(this.body.up, p.dir); if (d < bd) { bd = d; best = p; } }
    return best ? best.world : null;
  }

  /**
   * "Press E" prompt. Shown when Pip is within `radius` m (on the surface) and `when()` is true.
   *   at: a world point / unit dir (Vector3), a SurfaceNPC or SphereBody, or a function returning a Vector3.
   *   this.addPrompt({ at: friend, text: 'Press E to talk', onPress: () => this.talk() })
   */
  addPrompt({ at, text = 'Press E', radius = 2, when = null, onPress }) {
    const p = { at, text, radius, when, onPress };
    this.prompts.push(p);
    return p;
  }
  removePrompt(p) { const i = this.prompts.indexOf(p); if (i >= 0) this.prompts.splice(i, 1); }

  /** Quest counter in the top-center HUD: label + n/total + dots. */
  setCounter(n, total, { label = '', color = '#FFD23F', icon = '●' } = {}) {
    let dots = '';
    for (let i = 0; i < total; i++) dots += `<span style="color:${i < n ? color : 'rgba(255,255,255,0.35)'}">${icon}</span>`;
    this.game.ui.hud.set('tc', `<span class="pill">${label} ${n}/${total} <span style="letter-spacing:3px;font-size:18px">${dots}</span></span>`);
  }
  clearCounter() { this.game.ui.hud.set('tc', ''); }

  /** Rising arpeggio for progress (n = 1, 2, 3...). */
  chime(n = 1) {
    const a = this.game.audio;
    const base = [60, 62, 64, 65, 67, 69, 71][(n - 1) % 7] + 12;
    [0, 4, 7, 12].forEach((st, i) => a.tone({ freq: NOTE(base + st), dur: 0.45, type: 'triangle', vol: 0.13, delay: i * 0.07 }));
    a.tone({ freq: NOTE(base + 24), dur: 1.0, type: 'sine', vol: 0.07, delay: 0.3, release: 0.4 });
    a.sfx('sparkle');
  }

  /** Fireworks around a world point (default: above Pip) until turned off. */
  fireworks(on = true, around = null) {
    this._fw.on = on;
    this._fw.t = 0.2;
    this._fw.center.copy(around || this.player.center(_v)).normalize();
  }

  // ================================================================ quest complete
  /**
   * The shared reward flow:
   *   freeze -> friend comes close, hops x3 + waves, fanfare + confetti + fireworks -> your `lines`
   *   -> rescueFriend(id) (skip with rescue: false) -> friend floats up in a Star Bubble and Pip flies
   *   off with them -> game.loadScene('galaxy', { from: sceneId, rescued: id, isNew }).
   * opts: { npc = this.friend, lines = [], rescue = true }
   */
  async questComplete(friendId = this.cfg.friendId, { npc = this.friend, lines = [], rescue = true } = {}) {
    if (this.questDone) return;
    this.questDone = true;
    const g = this.game, b = this.body, W = this.world;
    this.mode = 'cutscene';
    g.ui.stopTalking();
    g.ui.hud.set('bc', '');
    // bring the friend over if they're far away
    if (npc) {
      npc.idle();
      if (npc.distTo(b) > 7) {
        const d = W.walk(b.up, b.fwd, 2.6);
        npc.poof(W.blocked(d, 0.4) ? W.freeSpotNear(b.up, 2.6) : d);
      }
      towards(b.up, npc.body.up, b.fwd); // Pip turns to the friend
    }
    const mid = () => {
      if (!npc) return this.player.center(_v3);
      return _v3.copy(npc.body.up).add(b.up).normalize().multiplyScalar(W.R + Math.max(b.h, npc.body.h) + 0.5);
    };
    this.cam.focus(mid, { dur: 1.1, dist: 5, height: 2.2, side: 3.5 });
    g.audio.sfx('fanfare');
    g.shake(0.12, 0.2);
    this.pip.spin(); this.pip.flash();
    const at = npc ? npc.worldPos(0.6, new THREE.Vector3()) : this.player.center();
    this.particles.burst(at, { count: 60, color: [PALETTE.pink, PALETTE.star, PALETTE.stardust, 0xffffff, PALETTE.homeGrass], speed: 7, size: 0.5, life: 1.3, drag: 0.25 });
    this.fireworks(true, mid());
    for (let i = 0; i < 3 && npc; i++) { await this.wait(0.15); npc.hop(6); await this.wait(0.45); }
    npc?.wave();
    await this.wait(0.4);
    if (lines?.length) await this.say(lines);
    let isNew = false;
    if (rescue && friendId) isNew = g.rescueFriend(friendId);
    g.ui.toast(isNew ? `${this.friendName} is moving to Pip's planet! Population: ${g.population}` : `${this.friendName} says thank you!`, 2.8);
    g.audio.sfx('checkpoint');
    await this.wait(1.2);
    // the friend floats up in a Star Bubble and Pip flies off with them
    this.mode = 'outro';
    this._outro = { t: 0, v: 0, npc, bubble: null };
    if (npc) {
      npc.hold();
      const bub = makeStarBubble(0.75);
      this.scene.add(bub.group);
      this._outro.bubble = bub;
      g.audio.sfx('sparkle', { pitch: 0.8 });
    }
    this.cam.focus(mid, { dur: 1.0, dist: 6, height: 0.8, side: 3.5, look: 1.2 });
    g.audio.sfx('whoosh');
    await this.wait(2.6);
    this.fireworks(false);
    g.loadScene('galaxy', { from: this.sceneId, rescued: friendId, isNew });
  }

  _updateOutro(dt) {
    const O = this._outro, b = this.body;
    O.t += dt;
    if (O.t > 0.5) O.v = Math.min(24, O.v + 15 * dt);
    b.h += O.v * dt; b.vh = O.v; b.grounded = false; b.speed = 0;
    if (Math.random() < dt * 0.9) this.pip.spin();
    if (Math.random() < dt * 40) this.particles.emit(this.player.center(_v), { size: 0.5, life: 0.7, color: Math.random() < 0.5 ? PALETTE.starGlow : PALETTE.star });
    const n = O.npc;
    if (n) {
      n.body.h += (Math.min(1.5, 0.4 + O.t) + O.v) * dt; // the bubble floats off first, then they zoom together
      O.bubble.update(dt);
      n.worldPos(0.45, O.bubble.group.position);
    }
  }

  // ================================================================ per frame
  update(dt) {
    if (this.game.debug && this.started) this._debugKeys();
    const ctl = this.control;
    if (this.mode === 'intro') this._updateIntro(dt);
    else if (this.mode === 'play') this.player.update(dt, ctl);
    else if (this.mode === 'cutscene') this.player.idle(dt);
    else if (this.mode === 'outro') this._updateOutro(dt);

    const shift = ctl && this.game.input.isDown('Shift');
    if (this.mode !== 'intro') this.player.updateVisual(dt, { glow: shift ? 1 : 0.92 });
    for (const n of this.npcs) n.update(dt);
    for (const p of this.pads) {
      p.sqv += (-p.sq * 260 - p.sqv * 9) * dt;
      p.sq += p.sqv * dt;
      p.cap.scale.set(1 - p.sq * 0.6, 1 + p.sq, 1 - p.sq * 0.6);
    }
    this._updatePickups(dt);
    if (this.mode !== 'intro') this.cam.update(dt, ctl ? this.game.input : null);
    this.sky.setUp(this.camera.up);

    const target = ctl ? this.objective() : null;
    if (shift) this.player.usedKeys = true;
    this.trail.update(dt, shift, this.body, target);
    this.dust.update(dt, this.mode === 'play' ? this.player.center(_v) : null);

    // lights follow Pip so every side of the planet is lit
    const b = this.body;
    this.world.point(b.up, 0, _v);
    this.sunTarget.position.copy(_v);
    this.sun.position.copy(_v).addScaledVector(b.up, 20).addScaledVector(b.fwd, -6).add(_v2.crossVectors(b.up, b.fwd).multiplyScalar(7));
    this.hemi.position.copy(b.up);

    this._updatePrompts(dt);
    this._updateFireworks(dt);
    this.onUpdate(dt);
  }

  _updatePickups(dt) {
    const t = this.time;
    const pc = this.mode === 'play' ? this.player.center(_v2) : null;
    for (const p of this.pickups) {
      if (p.taken) continue;
      p.g.position.y = p.lift + Math.sin(t * 2.2 + p.phase) * 0.15;
      p.body.rotation.y = t * 1.6;
      p.glow.material.opacity = 0.55 + Math.sin(t * 4 + p.phase) * 0.15;
      if (p.beam) p.beam.material.opacity = 0.45 * smooth((angDist(this.body.up, p.dir) * this.R - 2) / 7);
      if (pc && pc.distanceTo(p.world) < p.radius) this._collectPickup(p);
    }
  }

  _collectPickup(p, quiet = false) {
    if (p.taken) return;
    p.taken = true;
    p.root.visible = false;
    if (!quiet) {
      this.particles.burst(p.world, { count: 40, color: [PALETTE.star, PALETTE.pink, 0xffffff, PALETTE.stardust], speed: 6, size: 0.45, life: 1.0, drag: 0.25 });
      this.chime(this.pickups.filter((x) => x.taken && x.tag === p.tag).length);
      this.pip.spin(); this.pip.flash();
      this.game.hitStop(0.05);
      this.game.shake(0.1, 0.18);
    }
    p.onCollect?.(p);
  }

  // ================================================================ prompts
  _promptDir(at) {
    if (typeof at === 'function') at = at();
    if (!at) return null;
    if (at.body?.up) return at.body.up;
    if (at.up && at.fwd) return at.up;
    return _v3.copy(at).normalize();
  }

  _updatePrompts(dt) {
    const ui = this.game.ui, hud = ui.hud;
    if (ui.isTalking) this._talkCool = 0.35; else this._talkCool -= dt;
    let best = null, bd = Infinity;
    if (this.control && this._talkCool <= 0) {
      for (const p of this.prompts) {
        if (p.when && !p.when()) continue;
        const d = this._promptDir(p.at);
        if (!d) continue;
        const dist = angDist(this.body.up, d) * this.R;
        if (dist < p.radius && dist < bd) { bd = dist; best = p; }
      }
    }
    if (best && this.game.input.pressed('Action')) { this.game.audio.sfx('blip', { pitch: 1.4 }); best.onPress?.(); }
    if (best) { hud.set('bc', `<span class="pill">${best.text}</span>`); return; }
    if (this.keysHintT > 0 && this.mode === 'play') {
      this.keysHintT -= dt * (this.player.usedKeys ? 2 : 1);
      hud.set('bc', this.keysHintT > 0 ? `<span class="pill keys">${this.cfg.keysHint}</span>` : '');
      return;
    }
    hud.set('bc', '');
  }

  // ================================================================ intro: Pip flies down in a Star Bubble
  _introSetup() {
    const up = this.spawn.dir, fwd = this.spawn.fwd, back = fwd.clone().negate(), R = this.R, k = R / 25;
    const side = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const camDir = up.clone().multiplyScalar(0.62).addScaledVector(back, 0.62).addScaledVector(side, 0.3).normalize();
    const ground = this.world.groundAt(up, 0).top;
    this.intro = {
      t: 0, land: 3.3, end: 4.1, landed: false,
      cam0: camDir.clone().multiplyScalar(78 * k + 10),
      look0: up.clone().multiplyScalar(R * 0.25),
      pts: [
        camDir.clone().multiplyScalar(95 * k).addScaledVector(side, -18 * k).addScaledVector(up, 20 * k),
        up.clone().multiplyScalar(R + 26 * k).addScaledVector(back, 26 * k).addScaledVector(side, -14 * k),
        up.clone().multiplyScalar(R + ground + 5).addScaledVector(back, 3).addScaledVector(side, -2),
        up.clone().multiplyScalar(R + ground),
      ],
      bubble: makeStarBubble(0.85),
    };
    this.scene.add(this.intro.bubble.group);
    this.body.h = ground;
  }

  _bezier(p, t, out) {
    const u = 1 - t;
    return out.set(0, 0, 0)
      .addScaledVector(p[0], u * u * u).addScaledVector(p[1], 3 * u * u * t)
      .addScaledVector(p[2], 3 * u * t * t).addScaledVector(p[3], t * t * t);
  }

  _updateIntro(dt) {
    const I = this.intro, pip = this.pip, b = this.body;
    I.t += dt;
    const u = clamp(I.t / I.land, 0, 1);
    this._bezier(I.pts, 1 - Math.pow(1 - u, 2.2), pip.group.position);
    frameQuat(b.up, b.fwd, pip.group.quaternion);
    pip.update(dt, { speed: 0, grounded: u >= 1, vy: u < 1 ? -10 : 0 });
    if (pip.shadow) { pip.shadow.visible = u >= 1; pip.shadow.position.y = 0.04; pip.shadow.scale.setScalar(1); }
    if (!I.landed) {
      I.bubble.update(dt);
      I.bubble.group.position.copy(pip.group.position).addScaledVector(b.up, 0.5);
      if (u < 1 && Math.random() < dt * 40) this.particles.emit(_v.copy(pip.group.position).addScaledVector(b.up, 0.5), { size: 0.5, life: 0.7, color: Math.random() < 0.5 ? PALETTE.starGlow : PALETTE.star });
    }
    if (u >= 1 && !I.landed) {
      I.landed = true;
      I.bubble.pop();
      this.game.audio.sfx('land');
      this.game.audio.sfx('sparkle', { pitch: 1.2 });
      pip.squash(0.4);
      this.particles.burst(this.player.center(_v), { count: 26, color: [0xffffff, PALETTE.starGlow, 0xbfe9ff], speed: 4, size: 0.4, life: 0.6 });
    }
    // camera: wide shot of the planet, then settle behind Pip
    const P = this.cam.chasePose(dt, true);
    const k = smooth((I.t - 1.6) / (I.end - 1.6));
    _v.lerpVectors(I.cam0, P.pos, k);
    _v2.lerpVectors(I.look0, P.look, k);
    this.camera.position.copy(_v);
    this.camera.up.copy(b.up);
    this.camera.lookAt(_v2);
    if (I.t >= I.end) {
      b.h = this.world.groundAt(b.up, 0).top; b.vh = 0; b.grounded = true;
      this.scene.remove(I.bubble.group);
      I.bubble.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      this.mode = 'play';
      this.cam.snap();
      this._maybeArrive();
    }
  }

  _maybeArrive() {
    if (this._arrived || !this.started || this.mode !== 'play') return;
    this._arrived = true;
    this.keysHintT = 10;
    this.onArrive();
  }

  // ================================================================ fireworks
  _updateFireworks(dt) {
    const F = this._fw;
    if (!F.on) return;
    F.t -= dt;
    if (F.t > 0) return;
    F.t = rand(0.22, 0.45);
    const d = _v.randomDirection();
    if (d.dot(F.center) < 0.55) d.addScaledVector(F.center, 1.6).normalize();
    const p = d.multiplyScalar(this.R + rand(5, 11));
    const cols = [[PALETTE.pink, 0xffffff], [PALETTE.star, PALETTE.planetOrange], [PALETTE.stardust, 0xffffff], [PALETTE.planetViolet, PALETTE.pink], [PALETTE.homeGrass, PALETTE.star]];
    this.particles.burst(p, { count: 50, color: pick(cols), speed: rand(6, 9), size: 2.2, life: 1.5, drag: 0.3 });
    const a = this.game.audio;
    a.noise({ dur: 0.35, vol: 0.12, filterFreq: 1800, filterTo: 250, type: 'lowpass' });
    a.tone({ freq: rand(900, 1500), dur: 0.12, type: 'sine', vol: 0.04, delay: 0.08 });
  }

  // ================================================================ debug (?debug)
  _debugKeys() {
    const inp = this.game.input;
    if (this.mode !== 'play') return;
    if (inp.pressed('KeyP')) { this.game.ui.toast('DEBUG: quest complete', 1); this.debugComplete(); return; }
    if (inp.pressed('KeyT')) {
      const o = this.objective();
      if (!o) { this.game.ui.toast('DEBUG: no objective', 1); return; }
      const d = o.clone().normalize();
      const spot = this.world.freeSpotNear(d, 3);
      this.player.teleport(spot, towards(spot, d));
      this.cam.snap();
    }
  }
}
