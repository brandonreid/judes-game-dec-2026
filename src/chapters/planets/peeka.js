// Peekaboo Grove: Peeka's planet (docs/GALAXY_DESIGN.md §5).
// A twilight mushroom forest. Peeka plays hide-and-seek with Pip: 4 rounds, each hiding spot farther
// away than the last. Peeka giggles every 4 s (panned toward Peeka, louder when closer), the glowing
// eyes blink brighter within 6 m, and walking within 1.8 m finds Peeka. Then the screen dims for a
// "1... 2... 3!" count while Peeka runs off to the next spot. The Star Map trail fades out 5 m short.
// Replays (Peeka already lives with Pip) use a second set of 4 spots, just for fun.
import * as THREE from 'three';
import { MiniPlanet, PIP, dirLL, towards, angDist } from '../shared/sphere/index.js';
import { makeGlow, glowTexture, rand, clamp } from '../../engine/fx.js';
import { makeFriend } from '../shared/friends/peeka.js';
import { COL, bigMushroomParts, miniShroomParts, fernParts, hollowLogParts, bushParts, stumpParts, burrowParts } from './peeka/props.js';
import { CountOverlay } from './peeka/overlay.js';

const ROUNDS = 4;
const FIND_R = 1.8;       // m: walking this close finds Peeka
const NEAR_R = 6;         // m: eyes blink brighter
const GIGGLE_EVERY = 4;   // s
const EYE_Y = 0.36;       // Peeka's eye height (model units)

// Hiding spots in play order (each farther from the last). lat/lon only for layout.
// kind: bush | log | stump | burrow (a hole under a big mushroom's cap)
const SPOTS_FIRST = [
  { kind: 'bush', at: [-14, 42] },
  { kind: 'log', at: [-48, 105], heading: 30 },
  { kind: 'stump', at: [22, 150] },
  { kind: 'burrow', at: [-10, -110], shroom: 200 },
];
const SPOTS_REPLAY = [
  { kind: 'burrow', at: [0, -40], shroom: 40 },
  { kind: 'bush', at: [-42, -85] },
  { kind: 'log', at: [-2, -170], heading: 100 },
  { kind: 'log', at: [40, 65], heading: -20 },
];

const FOUND_LINES = [
  'Eep! You found me!',
  'Eep! Again?! Hee hee!',
  "Eep! You're really good at this!",
  'Eep! You found me!',
];

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export default class PeekaPlanet extends MiniPlanet {
  static planet = {
    name: 'Peekaboo Grove',
    friendId: 'peeka',
    radius: 13,
    ground: { colors: [0x4b3878, COL.ground, 0x7a64b8], variation: 0.7, tufts: 120, tuftColors: [0x2f9a96, 0x5a46a0, 0x3fb3a0, 0x7a5cc0], tuftHeight: 0.3 },
    sky: { top: 0x0d0a2c, horizon: 0x4f2676, bottom: 0x1a0f3a },
    stars: 2200,
    light: { sky: 0xd2c4ff, ground: 0x6a58a0, hemi: 1.45, sun: 0xc8d4ff, sunIntensity: 1.15 },
    spawn: { lat: 20, lon: 0, heading: 180 },
    keysHint: '↑/↓ walk · ←/→ turn · SPACE jump · hold SHIFT Star Map',
  };

  // ================================================================ build
  build() {
    const W = this.world;
    this.replay = this.game.save.friends?.includes('peeka');
    this.trail.stopShort = 5;

    // ---- hiding spots (both sets get their props; the active set is chosen by replay)
    const allSpots = [...SPOTS_FIRST, ...SPOTS_REPLAY].map((s) => ({ ...s, dir: dirLL(s.at[0], s.at[1]) }));
    for (const s of allSpots) this._buildSpot(s);
    this.spots = (this.replay ? allSpots.slice(4) : allSpots.slice(0, 4));

    // ---- the rest of the forest: 6 more big mushrooms (8 total), 1 more log, 1 more bush
    const shrooms = [[-32, -8, COL.capPink], [44, 12, COL.capTeal], [60, -60, COL.capPink], [12, 95, COL.capTeal], [-62, 160, COL.capPink], [70, 140, COL.capTeal]];
    shrooms.forEach(([la, lo, c], i) => this._bigMushroom(dirLL(la, lo), { cap: c, capR: 1.9 + (i % 3) * 0.3, stemH: 2.6 + (i % 2) * 1.2 }));
    this._log(dirLL(-72, -30), 70);
    this._bush(dirLL(32, -150), 1.1);

    // bounce mushrooms: a high look-around spot is great for hide-and-seek
    this.addBouncePad(dirLL(32, -28), { color: COL.capPink, speed: 16 });
    this.addBouncePad(dirLL(-28, 172), { color: COL.capTeal, speed: 16 });

    // ---- little things (all baked): glowing mini mushrooms + rocks, kept off the hiding spots
    const clear = (d, m) => !W.blocked(d, m) && allSpots.every((s) => W.dist(d, s.dir) > 2.2) && W.dist(d, this.spawn.dir) > 2;
    for (let i = 0, n = 0; i < 600 && n < 46; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (!clear(d, 0.6)) continue;
      this.bake(miniShroomParts({ n: 2 + (n % 3), size: 1.1 + Math.random() * 1.0 }), d, rand(0, 360));
      n++;
    }
    for (let i = 0, n = 0; i < 400 && n < 22; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (!clear(d, 0.8)) continue;
      this.bake(fernParts({ size: 0.9 + Math.random() * 0.7 }), d, rand(0, 360));
      n++;
    }
    for (let i = 0, n = 0; i < 200 && n < 9; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (!clear(d, 1)) continue;
      this.addRock(d, { size: 0.25 + Math.random() * 0.35, color: [0x5a4a86, 0x4a3d72, 0x6b5a9a][n % 3] });
      n++;
    }

    // ---- stardust: rings on the bounce pads' arcs and along a few paths
    for (let i = 0; i < 4; i++) this.dust.add(W.point(dirLL(32, -28), 2.5 + i * 1.2));
    for (let i = 0; i < 4; i++) this.dust.add(W.point(dirLL(-28, 172), 2.5 + i * 1.2));
    for (let i = 0; i < 6; i++) this.dust.add(W.point(W.along(dirLL(22, 150), i * 60, 2.4), 0.7));

    // ---- fireflies (one Points object)
    this._buildFireflies(150);

    // ---- Peeka: 6 m ahead of Pip, shy
    const home = this.spawn.dir, fwd = this.spawn.fwd;
    const pHome = W.walk(home, fwd, 6);
    this.peeka = makeFriend();
    this.friend = this.addNPC(this.peeka, { dir: pHome, fwd: towards(pHome, home), color: COL.peeka, height: 0.8, faceRadius: 9, speed: 4.5 });
    this.peeka.setHappy(false);
    this.peeka.coverEyes(true);

    // the soft glow that shows where Peeka's eyes are in the dark (one sprite)
    this.eyeGlow = makeGlow(0xbfeaff, 1.1, 0);
    this.scene.add(this.eyeGlow);

    // quest state
    this.round = 0;          // index of the spot Peeka hides at now
    this.found = 0;
    this.hiding = null;      // the spot Peeka is hiding at (null = not hiding)
    this.seekT = 0;
    this.giggleT = 0;
    this.coverT = 0;
    this._seq = 0;           // bumps to cancel a running async sequence
    this._hinted = false;
    this._nearHinted = false;
    this.overlay = new CountOverlay(this.game.ui.root);
  }

  // ---- props + hiding spot placement
  _bigMushroom(dir, opts = {}) {
    const { capR = 2.1, capH = 1.15, stemH = 3, stemR = 0.45 } = opts;
    this.bake(bigMushroomParts({ ...opts, capR, capH, stemH, stemR }), dir, rand(0, 360));
    const top = stemH + capH;
    this.addSolid({ name: 'mushroomStem', dir, rad: stemR + 0.12, top, dome: capH });
    this.addSolid({ name: 'mushroomCap', dir, rad: capR, bottom: stemH - 0.3, top, dome: capH });
  }

  _log(dir, heading) {
    const { g, top } = hollowLogParts();
    this.bake(g, dir, heading);
    for (const m of [-1.05, 0, 1.05]) this.addSolid({ name: 'log', dir: this.world.along(dir, heading, m), rad: 0.6, top, camHeight: top });
    return top;
  }

  _bush(dir, size = 1) {
    const { g, top } = bushParts({ size });
    this.bake(g, dir, rand(0, 360));
    this.addSolid({ name: 'bush', dir, rad: 0.85 * size, top, dome: 0.4, camHeight: top });
    return top;
  }

  _buildSpot(s) {
    const W = this.world;
    if (s.kind === 'bush') s.top = this._bush(s.dir, 1.15);
    else if (s.kind === 'log') s.top = this._log(s.dir, s.heading ?? 0);
    else if (s.kind === 'stump') {
      const { g, top } = stumpParts();
      this.bake(g, s.dir, rand(0, 360));
      this.addSolid({ name: 'stump', dir: s.dir, rad: 1.3, top, camHeight: top });
      s.top = top;
    } else if (s.kind === 'burrow') {
      // the burrow sits under the edge of a big mushroom cap
      this.bake(burrowParts().g, s.dir, 0);
      this._bigMushroom(W.along(s.dir, s.shroom ?? 0, 1.35), { cap: s.shroom > 100 ? COL.capPink : COL.capTeal, capR: 2.3, stemH: 2.7 });
      s.top = 0;
    }
    // Peeka's height when hiding: eyes just over the top of whatever hides the body
    s.h = s.top + 0.07 - EYE_Y;
    s.world = W.point(s.dir, s.top + 0.1);
  }

  _buildFireflies(N) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ size: 0.42, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.flies = new THREE.Points(geo, mat);
    this.flies.frustumCulled = false;
    this.scene.add(this.flies);
    const base = new THREE.Color(COL.firefly), alt = new THREE.Color(0xc8ffb0);
    this.flyData = [];
    for (let i = 0; i < N; i++) {
      const d = new THREE.Vector3().randomDirection();
      const t1 = new THREE.Vector3().randomDirection().cross(d).normalize();
      const t2 = new THREE.Vector3().crossVectors(d, t1);
      this.flyData.push({ d, t1, t2, h: rand(0.4, 3.2), ph: rand(0, 20), sp: rand(0.3, 0.8), c: i % 4 ? base : alt, blink: rand(1.5, 3.5) });
    }
  }

  // ================================================================ story
  async onArrive() {
    const id = ++this._seq;
    const P = this.peeka, F = this.FRIEND;
    await this.wait(0.4);
    if (id !== this._seq) return;
    P.coverEyes(false);
    P.giggle();
    this._giggleSound(0.7, 0);
    if (this.replay) {
      P.setHappy(true);
      this.friend.hop();
      await this.say([F('Pip! You came back! Hee hee!'), F('Hide-and-seek again? Close your eyes!')]);
    } else {
      await this.say([F('Oh! Um... hi. Do you... like hide-and-seek?')]);
      if (id !== this._seq) return;
      P.setHappy(true);
      this.friend.hop();
      await this.say([PIP('I love hide-and-seek!'), F('Close your eyes! No peeking!')]);
    }
    if (id !== this._seq) return;
    this.setCounter(0, ROUNDS, { label: 'Found', color: '#6EC6FF' });
    this._startRound(0);
  }

  /** Dim the screen, count 1-2-3 while Peeka runs off, then Peeka hides at spot i. */
  async _startRound(i) {
    const id = ++this._seq;
    const W = this.world, npc = this.friend, b = npc.body;
    this.mode = 'cutscene';
    this.round = i;
    this.hiding = null;
    this.cam.release(0.6);
    // Peeka scampers away from Pip (you can still see it through the dim)
    npc.shadow.visible = true;
    const away = towards(b.up, this.body.up, new THREE.Vector3()).negate();
    let run = W.walk(b.up, away, 4);
    if (W.blocked(run, 0.4)) run = W.freeSpotNear(b.up, 3);
    npc.goTo(run, { speed: 5.5 });
    this.peeka.setEyeGlow(0);
    this.peeka.coverEyes(false);
    this.overlay.show(i === 0 ? 'Pip is counting... no peeking!' : 'Count to three!');
    const a = this.game.audio;
    for (let n = 1; n <= 3; n++) {
      await this.wait(n === 1 ? 0.45 : 0.7);
      if (id !== this._seq) return;
      this.overlay.number(n === 3 ? '3!' : `${n}...`);
      a.tone({ freq: [523, 659, 784][n - 1], dur: 0.16, type: 'triangle', vol: 0.18 });
      a.tone({ freq: [1046, 1318, 1568][n - 1], dur: 0.1, type: 'sine', vol: 0.05, delay: 0.02 });
      if (n === 2) this._giggleSound(0.5, 0);
    }
    await this.wait(0.55);
    if (id !== this._seq) return;
    this._hideAt(this.spots[i]);
    a.sfx('sparkle', { pitch: 1.3 });
    this.overlay.hide();
    this.mode = 'play';
    this.seekT = 0;
    this.giggleT = 1.2;
    this._hinted = false;
    if (i === 0) {
      this.say([PIP('Ready or not, here I come!')]);
      this.game.ui.toast(this.replay ? 'Find Peeka 4 times!' : 'Listen for giggles! Look for glowing eyes!', 3.2);
    } else {
      this.say([PIP(['Where did Peeka go?', 'Hmm... I hear giggling!', 'Peeka went far this time!'][i - 1])]);
    }
  }

  _hideAt(spot) {
    const npc = this.friend, b = npc.body;
    npc.hold();
    b.up.copy(spot.dir);
    towards(b.up, this.body.up, b.fwd);
    b.h = spot.h; b.vh = 0; b.grounded = false; b.ground = spot.top;
    npc.shadow.visible = false;
    this.peeka.coverEyes(true);
    this.peeka.setHappy(true);
    this.coverT = 1.2;
    this.hiding = spot;
  }

  // ---- per frame
  onUpdate(dt) {
    this._updateFireflies(dt);
    const P = this.peeka, npc = this.friend;
    const S = this.hiding;
    if (!S) {
      this.eyeGlow.material.opacity = 0;
      P.setEyeGlow(0);
      return;
    }
    // Peeka watches Pip from the hiding spot
    npc.body.faceToward(this.body.up, 3, dt);
    const d = angDist(this.body.up, S.dir) * this.R;
    const near = d < NEAR_R;
    const t = this.time;

    // eyes: steady glow far away, bright blinking up close; hands play peekaboo when far
    this.coverT -= dt;
    if (near) {
      P.coverEyes(false);
      P.setEyeGlow(2.2 + Math.sin(t * 12) * 1.2);
    } else {
      if (this.coverT <= 0) {
        const covering = P.covered;
        P.coverEyes(!covering);
        this.coverT = covering ? rand(2.2, 3.2) : rand(0.6, 1.0);
      }
      P.setEyeGlow(1.2 + Math.sin(t * 3) * 0.2);
    }
    npc.worldPos(EYE_Y + 0.02, this.eyeGlow.position).addScaledVector(npc.body.fwd, 0.25);
    const late = clamp((this.seekT - 45) / 30, 0, 1); // a stuck kid gets a bigger glow
    const glowK = near ? 0.75 + Math.sin(t * 12) * 0.2 : (P.covered ? 0.15 : 0.45) + late * 0.3;
    this.eyeGlow.material.opacity = glowK;
    this.eyeGlow.scale.setScalar(near ? 1.4 : 1.1 + late * 1.2);

    if (this.mode !== 'play') return;
    this.seekT += dt;

    // giggle hints
    this.giggleT -= dt;
    if (this.giggleT <= 0) {
      this.giggleT = this.seekT > 60 ? GIGGLE_EVERY * 0.6 : GIGGLE_EVERY;
      this._giggleAt(S, d);
    }

    // gentle help for a kid who's been looking a while (no fail state, ever)
    if (!this._hinted && this.seekT > 35) {
      this._hinted = true;
      this.game.ui.toast('Tip: hold SHIFT for the Star Map!', 3);
    }
    if (near && !this._nearHinted && this.round === 0) {
      this._nearHinted = true;
      this.game.ui.toast('So close! Look for glowing eyes!', 2.2);
    }

    // found!
    if (d < FIND_R) this._found();
  }

  _updateFireflies(dt) {
    const pos = this.flies.geometry.attributes.position, col = this.flies.geometry.attributes.color;
    const t = this.time, R = this.R;
    for (let i = 0; i < this.flyData.length; i++) {
      const f = this.flyData[i];
      const a = t * f.sp + f.ph;
      _v.copy(f.d).addScaledVector(f.t1, Math.sin(a) * 0.05).addScaledVector(f.t2, Math.cos(a * 0.8) * 0.05).normalize()
        .multiplyScalar(R + f.h + Math.sin(a * 1.7) * 0.35);
      pos.setXYZ(i, _v.x, _v.y, _v.z);
      const k = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * (6.28 / f.blink) + f.ph)), 3);
      col.setXYZ(i, f.c.r * k * 1.3, f.c.g * k * 1.3, f.c.b * k * 1.1);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // ---- sounds
  /** Panned toward Peeka relative to where Pip faces, louder when closer (1 - d/25). */
  _giggleAt(S, d) {
    const b = this.body;
    const toP = towards(b.up, S.dir, _v);
    const right = _v2.crossVectors(b.fwd, b.up).normalize();
    const pan = clamp(toP.dot(right) * 1.1, -1, 1);
    const vol = Math.max(0.12, 1 - d / 25);
    this._giggleSound(vol, pan);
    this.peeka.giggle();
    // a few sparkles at the hiding spot (only visible if you're looking that way)
    this.particles.burst(this.world.point(S.dir, S.top + 0.45, _v3), { count: 6, color: [COL.firefly, COL.peeka], speed: 1.2, size: 0.28, life: 0.7 });
  }

  /** "Hee-hee-hee!": a few quick pitched chirps that bounce up and down. */
  _giggleSound(vol = 1, pan = 0) {
    const a = this.game.audio;
    const base = rand(820, 950);
    const steps = [1.0, 0.9, 1.07, 0.94, 1.14];
    const n = 4 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const f = base * steps[i], dl = i * 0.09;
      a.tone({ freq: f * 1.2, slideTo: f * 0.84, dur: 0.075, type: 'triangle', vol: 0.16 * vol, delay: dl, pan, attack: 0.008 });
      a.tone({ freq: f * 2.4, slideTo: f * 1.7, dur: 0.05, type: 'sine', vol: 0.04 * vol, delay: dl + 0.005, pan });
      a.noise({ dur: 0.045, vol: 0.025 * vol, filterFreq: 5200, type: 'highpass', delay: dl, pan });
    }
  }

  _eepSound() {
    const a = this.game.audio;
    a.tone({ freq: 880, slideTo: 1900, dur: 0.12, type: 'sine', vol: 0.22 });
    a.tone({ freq: 1500, slideTo: 2500, dur: 0.1, type: 'triangle', vol: 0.08, delay: 0.1 });
    a.noise({ dur: 0.12, vol: 0.15, filterFreq: 900, filterTo: 3000, q: 2 });
  }

  // ---- found!
  async _found() {
    const id = ++this._seq;
    const S = this.hiding, npc = this.friend, b = npc.body, P = this.peeka;
    this.hiding = null;
    this.mode = 'cutscene';
    this.found++;
    // Peeka pops up out of the hiding spot
    npc.idle();
    b.h = S.h; b.vh = 7.5; b.grounded = false;
    npc.shadow.visible = true;
    towards(b.up, this.body.up, b.fwd);
    P.coverEyes(false);
    P.setEyeGlow(0.3);
    P.setHappy(true);
    this.eyeGlow.material.opacity = 0;
    this._eepSound();
    this.game.shake(0.08, 0.15);
    this.pip.spin(); this.pip.flash();
    this.particles.burst(this.world.point(S.dir, S.top + 0.6, _v), { count: 34, color: [COL.peeka, COL.firefly, COL.capPink, 0xffffff], speed: 5, size: 0.42, life: 0.9, drag: 0.3 });
    towards(this.body.up, S.dir, this.body.fwd);
    this.cam.focus(() => npc.worldPos(0.5, _v3), { dur: 0.7, dist: 4.5, height: 1.6, side: 1.2 });
    this.setCounter(this.found, ROUNDS, { label: 'Found', color: '#6EC6FF' });
    this.chime(this.found);
    if (this.found >= ROUNDS) return this._finish();
    await this.wait(0.35);
    if (id !== this._seq) return;
    P.giggle();
    await this.say([this.FRIEND(FOUND_LINES[this.found - 1])]);
    if (id !== this._seq) return;
    this._startRound(this.found);
  }

  async _finish() {
    const id = ++this._seq;
    const P = this.peeka, F = this.FRIEND;
    this.hiding = null;
    this.overlay.hide();
    this.eyeGlow.material.opacity = 0;
    this.friend.shadow.visible = true;
    P.coverEyes(false);
    P.setHappy(true);
    P.setEyeGlow(0.3);
    await this.wait(0.45);
    if (id !== this._seq) return;
    // happy spin + a little fanfare of giggles
    P.spin();
    this._giggleSound(0.9, 0);
    this.game.audio.sfx('win', { pitch: 1.25, vol: 0.7 });
    await this.say([F('Eep! You found me!')]);
    P.spin();
    this.cam.release(0.4);
    this.questComplete('peeka', {
      lines: this.replay
        ? [F('Hee hee! That was SO fun!'), F('See you at home, Pip!')]
        : [F("You're the best finder EVER."), F('Can I come home with you?'), PIP('Yes! You can hide in my mushroom grove!')],
    });
  }

  // Star Map: where Peeka is hiding (the trail fades out 5 m short, so it's still a search)
  objective() {
    if (this.hiding) return this.hiding.world;
    return null;
  }

  // ?debug P: finish everything
  debugComplete() {
    if (this.questDone) return;
    ++this._seq;
    this.found = ROUNDS;
    this.setCounter(ROUNDS, ROUNDS, { label: 'Found', color: '#6EC6FF' });
    const npc = this.friend;
    if (this.hiding) { const S = this.hiding; npc.idle(); npc.body.h = Math.max(0, S.top); npc.body.vh = 4; npc.body.grounded = false; }
    this.game.ui.stopTalking();
    this.questComplete('peeka', { lines: [this.FRIEND("You're the best finder EVER.")] });
    this.hiding = null;
    this.overlay.hide();
  }

  dispose() {
    this.overlay?.dispose();
    super.dispose();
  }
}
