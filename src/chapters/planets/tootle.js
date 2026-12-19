// Jingle Rock: Tootle's musical crystal planet (docs/GALAXY_DESIGN.md §6).
//
// Quest: musical "Simon says". Talk to Tootle (E). Tootle plays a tune on the 4 glowing stage pads
// (C5 red, E5 yellow, G5 green, C6 blue); Pip hops on the pads in the same order. 3 rounds of 3, 4
// and 5 notes, each one growing from the last. A wrong pad is a soft "bwomp" and Tootle replays the
// round; after 3 misses in a round the next correct pad twinkles. Then the whole song plays as a
// fanfare and Tootle moves to Pip's planet.
//
// Also on the planet: crystal pillars that chime when Pip bumps them, drum mushrooms (bounce + drum)
// and floating music notes. The pads are a free toy before / between rounds.
// Replays (Tootle already rescued): same game with a brand-new random song.
import * as THREE from 'three';
import { MiniPlanet, PIP, towards, angDist } from '../shared/sphere/index.js';
import { PALETTE, rand, damp } from '../../engine/fx.js';
import { makeFriend, tootVoice } from '../shared/friends/tootle.js';
import { PAD_NOTES, CHIME_NOTES, DRUM_NOTES, padNote, bwomp, drum, crystalChime } from './tootle/sounds.js';
import {
  STAGE_TOP, PAD_TOP, stageParts, podiumParts, padRimParts, makePad, makeCrystalPillars, makeFloatingNotes,
} from './tootle/props.js';

const PAD_COLORS = [0xff5a5f, 0xffd23f, 0x7cfc6b, 0x5ce1e6];   // red C5, yellow E5, green G5, blue C6
const SONG = [2, 1, 0, 1, 3];                                    // "sol mi do mi DO!" (pad indexes)
const ROUNDS = [3, 4, 5];
const STAGE_R = 5, PAD_R = 1, PAD_DIST = 3, PODIUM_TOP = 0.85;
const NOTE_ON = 0.6, NOTE_GAP = 0.2;
const _v = new THREE.Vector3();

export default class TootlePlanet extends MiniPlanet {
  static planet = {
    name: 'Jingle Rock',
    friendId: 'tootle',
    radius: 12,
    ground: { colors: [0x2b2d6b, 0x222459, 0x4a4fa6], variation: 0.7, tufts: 70, tuftColors: [0x8f7dff, 0x5ce1e6, 0xb79cff, 0xff8fd8], tuftHeight: 0.42 },
    sky: { top: 0x090a2a, horizon: 0x5a3a9e, bottom: 0x1b1f5e },
    light: { sky: 0xd8d4ff, ground: 0x4a3a8a, hemi: 1.2, sun: 0xfff0dd, sunIntensity: 1.3 },
    spawn: { lat: 20, lon: 0, heading: 180 },
  };

  // ================================================================ build
  build() {
    const W = this.world, R = this.R, home = this.spawn.dir, fwd = this.spawn.fwd;
    const replay = this.replay = this.game.save.friends?.includes('tootle');

    // ---- the stage: 6.5 m ahead of Pip, Tootle on a little drum in the middle
    const C = this.stageC = W.walk(home, fwd, 6.5);
    const back = towards(C, home);                     // stage tangent pointing at Pip's spawn
    this.bake(stageParts(R, STAGE_R), C, 0, -R);
    this.addSolid({ name: 'stage', dir: C, rad: STAGE_R, top: STAGE_TOP });
    this.bake(podiumParts(PODIUM_TOP), C, 0, 0);
    this.addSolid({ name: 'podium', dir: C, rad: 0.65, top: PODIUM_TOP });

    // ---- 4 pads in a diamond (near = red, right = yellow, far = green, left = blue)
    this.padList = PAD_COLORS.map((color, i) => {
      const tan = back.clone().applyAxisAngle(C, (i * Math.PI) / 2);
      const dir = W.walk(C, tan, PAD_DIST);
      this.bake(padRimParts(color, PAD_R), dir, 0, 0);
      const solid = this.addSolid({ name: 'pad', dir, rad: PAD_R, top: PAD_TOP });
      const p = makePad(color, PAD_R);
      W.placeOn(p.root, dir, back, 0);
      this.scene.add(p.root);
      return { ...p, i, dir, solid, freq: PAD_NOTES[i], point: W.point(dir, PAD_TOP + 0.2), armed: true, hold: 0, flash: 0, bad: 0, dip: 0 };
    });

    // ---- 6 crystal pillars around the stage (chime when bumped)
    const pillarCols = [0xb79cff, 0x5ce1e6, 0xff8fd8, 0x9b8cff, 0x7cf0e0, 0xffb3e6];
    this.pillarList = [40, 95, 150, 210, 265, 320].map((deg, i) => {
      const tan = back.clone().applyAxisAngle(C, (deg * Math.PI) / 180);
      const dir = W.walk(C, tan, 7.4);
      this.addRock(dir, { size: 0.65, color: 0x4b4680, solid: false });   // baked base
      this.addSolid({ name: 'pillar', dir, rad: 0.7, camHeight: 3.2 });
      const h = 2.6 + (i % 3) * 0.35;
      return {
        dir, color: pillarCols[i], note: CHIME_NOTES[i], armed: true, yaw: deg,
        top: W.point(dir, h),
        shards: [
          { h, w: 1.25 },
          { h: h * 0.55, w: 0.85, tilt: 0.42, yaw: 0.6, off: [0.18, 0.1] },
          { h: h * 0.4, w: 0.7, tilt: -0.5, yaw: 2.4, off: [-0.16, -0.12] },
        ],
      };
    });
    this.crystals = makeCrystalPillars(this.pillarList, (o, d, yaw, lift) => W.placeOn(o, d, yaw, lift));
    this.scene.add(this.crystals.mesh);

    // ---- 4 drum mushrooms (bounce + drum sound)
    const drumCols = [0x9b5de5, 0xff4fd8, 0x4ecdc4, 0xff8fb1];
    [55, 125, 235, 305].forEach((deg, i) => {
      const tan = back.clone().applyAxisAngle(C, (deg * Math.PI) / 180);
      const dir = W.walk(C, tan, 10.6);
      const pad = this.addBouncePad(dir, { speed: 15, color: drumCols[i], capR: 1.25 });
      pad.solid.drum = DRUM_NOTES[i];
      for (let k = 0; k < 3; k++) this.dust.add(W.point(dir, 3.2 + k * 1.7));
    });
    this.player.onBounce = (solid) => {
      if (!solid.drum) return;
      drum(this.game.audio, solid.drum);
      this.particles.burst(W.point(solid.dir, 1.4), { count: 10, color: [0xffffff, PALETTE.star], speed: 3.5, size: 0.35, life: 0.5 });
    };

    // ---- scenery: crystal clusters, rocks and a couple of hills on the rest of the planet
    this.addHill(W.walk(C, back, -15), 4.5, 1.2);
    this.addHill(W.walk(C, back.clone().applyAxisAngle(C, 1.9), 16), 4, 1.0);
    const cryCols = [[0x5ce1e6, 0x9b5de5], [0xff8fd8, 0xb79cff], [0x7cf0e0, 0x5ce1e6], [0xffd23f, 0xff8fd8]];
    for (let i = 0, n = 0; i < 200 && n < 12; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.dist(d, C) < 12.5 || W.dist(d, home) < 3 || W.blocked(d, 1.4)) continue;
      this.addCrystal(d, { colors: cryCols[n % 4], height: 1.3 + (n % 3) * 0.5 });
      n++;
    }
    for (let i = 0, n = 0; i < 120 && n < 7; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.dist(d, C) < 7 || W.dist(d, home) < 3 || W.blocked(d, 1)) continue;
      this.addRock(d, { size: 0.25 + Math.random() * 0.35, color: 0x3d3a78 });
      n++;
    }

    // ---- floating music notes: a ring over the stage + a few drifting around the planet
    const notes = [];
    for (let i = 0; i < 8; i++) {
      const tan = back.clone().applyAxisAngle(C, ((i + 0.5) / 8) * Math.PI * 2);
      notes.push({ dir: W.walk(C, tan, 5.8), lift: 4.8 + (i % 3) * 0.5, color: PAD_COLORS[i % 4], phase: i * 1.7, size: 1.1 + (i % 2) * 0.25 });
    }
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.dist(d, C) < 8) { i--; continue; }
      notes.push({ dir: d, lift: 2.6 + Math.random() * 1.8, color: PAD_COLORS[i % 4], phase: rand(0, 6), size: 1.2 });
    }
    this.notes = makeFloatingNotes(notes, R);
    this.scene.add(this.notes.mesh);

    // ---- stardust ring around the stage rim
    for (let i = 0; i < 10; i++) this.dust.add(W.point(W.walk(C, back.clone().applyAxisAngle(C, ((i + 0.5) / 10) * Math.PI * 2), 5.6), 0.9));

    // ---- Tootle on the podium
    this.tootle = makeFriend();
    this.friend = this.addNPC(this.tootle, { dir: C, fwd: back, color: PALETTE.planetOrange, faceRadius: 6, shadowSize: 0.4 });
    this.friend.body.h = PODIUM_TOP;
    this.friend.body.grounded = true;
    this.tootle.setSad(!replay);
    this.addPrompt({ at: this.friend, text: 'Press E to talk to Tootle', radius: 2.8, when: () => this.state === 'free', onPress: () => this.talk() });

    // ---- quest state
    this.state = 'free';       // free | intro | listen | turn | oops | yay | finale | done
    this.song = replay ? randomSong() : SONG.slice();
    this.round = 0;
    this.step = 0;
    this.misses = 0;
    this._tok = 0;
    this._faceDir = null;
    this._hintCool = 0;
  }

  // ================================================================ story
  onArrive() {
    this.friend.wave();
    if (this.replay) {
      this.say([this.FRIEND('Pip! You came back! Let\'s make music!')]);
    } else {
      this.say([
        this.FRIEND('Oh nooo! I forgot my song! My beautiful song!'),
        PIP("Don't worry, Tootle. I'll help you!"),
      ]);
    }
  }

  async talk() {
    if (this.state !== 'free') return;
    const tok = ++this._tok;
    this.state = 'intro';
    this.friend.wave();
    this.tootle.setSad(false);
    this.tootle.toot({ color: PAD_COLORS[2] });
    await this.say([
      this.replay ? this.FRIEND("Let's play a brand new song!") : this.FRIEND('Maybe the pads remember it...'),
      this.FRIEND('Listen, then hop on the pads in the same order!'),
    ]);
    if (tok !== this._tok || this.questDone) return;
    this.game.audio.music(null);          // the background loop would clash with the melody
    this.round = 0;
    this.misses = 0;
    this.setCounter(0, ROUNDS.length, { label: 'Song', icon: '♪' });
    this.playRound(tok);
  }

  /** Tootle plays the current round's notes, then it's Pip's turn. */
  async playRound(tok) {
    const len = ROUNDS[this.round];
    this.state = 'listen';
    this.mode = 'cutscene';
    this.friend.faceTarget = null;
    this.cam.focus(this.world.point(this.stageC, 0.5), { dur: 0.9, dist: 7.2, height: 7.5, look: 0 });
    this.game.ui.toast('Listen to Tootle!', 1.4);
    await this.wait(1.1);
    for (let i = 0; i < len; i++) {
      if (tok !== this._tok || this.questDone) return;
      this.tootlePlays(this.song[i]);
      await this.wait(NOTE_ON + NOTE_GAP);
    }
    if (tok !== this._tok || this.questDone) return;
    await this.wait(0.15);
    this._faceDir = null;
    this.friend.faceTarget = this.body;
    this.cam.release(0.8);
    this.mode = 'play';
    this.state = 'turn';
    this.step = 0;
    this.armPads();
    this.game.ui.toast('Your turn! Hop on the pads!', 1.6);
  }

  tootlePlays(i) {
    const p = this.padList[i], a = this.game.audio;
    p.hold = NOTE_ON;
    p.tootled = true;                   // full-strength light beam for Tootle's notes
    this._faceDir = p.dir;
    padNote(a, p.freq);
    tootVoice(a, p.freq, { dur: NOTE_ON * 0.8, vol: 0.55 });
    this.tootle.toot({ color: PAD_COLORS[i], dur: NOTE_ON });
    this.noteBurst(p);
  }

  noteBurst(p, count = 14) {
    this.particles.burst(p.point, { count, color: [PAD_COLORS[p.i], 0xffffff], speed: 3.2, size: 0.4, life: 0.7, drag: 0.2 });
  }

  /** Pip just landed / walked onto pad i. */
  onPadStep(i) {
    const p = this.padList[i], a = this.game.audio;
    p.dip = 1;
    if (this.state !== 'turn') {
      // free play: the pads are a toy, and Tootle toots along
      p.hold = Math.max(p.hold, 0.3);
      padNote(a, p.freq);
      if (this.state === 'free') this.tootle.toot({ color: PAD_COLORS[i], dur: 0.35 });
      this.noteBurst(p, 8);
      return;
    }
    if (i !== this.song[this.step]) return this.wrong(i);
    p.hold = Math.max(p.hold, 0.4);
    padNote(a, p.freq);
    this.noteBurst(p, 18);
    this.pip.flash();
    this.tootle.toot({ color: PAD_COLORS[i], dur: 0.3 });
    this.step++;
    if (this.step >= ROUNDS[this.round]) this.roundWon(this._tok);
  }

  async wrong(i) {
    const tok = this._tok;
    const p = this.padList[i];
    this.state = 'oops';
    p.bad = 1;
    bwomp(this.game.audio);
    this.misses++;
    this.tootle.setSad(true);
    this.friend.faceTarget = this.body;
    await this.wait(0.5);
    if (tok !== this._tok || this.questDone) return;
    await this.say([this.FRIEND("Oops! Let's listen again.")]);
    if (tok !== this._tok || this.questDone) return;
    this.tootle.setSad(false);
    if (this.misses === 1) this.game.ui.toast('Stuck? Hold SHIFT for a hint!', 2.2);
    if (this.misses === 3) this.game.ui.toast('Watch for the twinkly pad!', 2.2);
    this.playRound(tok);
  }

  async roundWon(tok) {
    this.state = 'yay';
    this.round++;
    this.setCounter(this.round, ROUNDS.length, { label: 'Song', icon: '♪' });
    await this.wait(0.45);
    if (tok !== this._tok || this.questDone) return;
    this.chime(this.round);
    this.friend.hop(5);
    this.tootle.toot({ color: PAD_COLORS[this.round % 4], dur: 0.6 });
    this.particles.burst(this.friend.worldPos(1.2, _v), { count: 30, color: [...PAD_COLORS, 0xffffff], speed: 5, size: 0.45, life: 1.0, drag: 0.25 });
    if (this.round >= ROUNDS.length) return this.finale(tok);
    this.misses = 0;
    await this.say([this.round === 1 ? this.FRIEND('Yes! That part! There\'s more...') : this.FRIEND('Almost there! One more note!')]);
    if (tok !== this._tok || this.questDone) return;
    this.playRound(tok);
  }

  /** The whole song as a fanfare, every pad flashing, Tootle singing along. */
  async finale(tok) {
    this.state = 'finale';
    this.mode = 'cutscene';
    const a = this.game.audio, T = this.tootle;
    this.friend.faceTarget = null;
    this.cam.focus(this.world.point(this.stageC, 0.5), { dur: 1.0, dist: 7.5, height: 6.5, look: 0.6 });
    T.sing(true);
    await this.wait(0.9);
    for (const i of this.song) {
      if (tok !== this._tok || this.questDone) return;
      const p = this.padList[i];
      for (const q of this.padList) q.flash = Math.max(q.flash, 0.55);
      p.hold = 0.28; p.tootled = true;
      this._faceDir = p.dir;
      padNote(a, p.freq, { vol: 0.9, dur: 0.3 });
      tootVoice(a, p.freq, { dur: 0.26, vol: 0.9 });
      T.toot({ color: PAD_COLORS[i], dur: 0.3 });
      this.noteBurst(p, 16);
      await this.wait(0.34);
    }
    // big finish: every pad lit, a C chord + a long high toot
    this._faceDir = null;
    for (const q of this.padList) { q.hold = 1.2; q.tootled = true; this.noteBurst(q, 24); }
    PAD_NOTES.forEach((f) => padNote(a, f, { vol: 0.55, dur: 1.0 }));
    tootVoice(a, PAD_NOTES[3], { dur: 1.0, vol: 1 });
    T.toot({ color: 0xffffff, dur: 1.1 });
    this.friend.hop(6);
    this.fireworks(true, this.world.point(this.stageC, 0));
    this.game.shake(0.1, 0.25);
    await this.wait(1.4);
    if (tok !== this._tok || this.questDone) return;
    T.sing(false);
    this.friend.faceTarget = this.body;
    await this.say([this.FRIEND("THAT'S MY SONG! Toot toot! You're amazing!")]);
    if (tok !== this._tok || this.questDone) return;
    this.fireworks(false);
    this.finish();
  }

  finish() {
    this.state = 'done';
    this.questComplete('tootle', {
      lines: this.replay
        ? [this.FRIEND('Come back and jam anytime, Pip!')]
        : [this.FRIEND('Can I live on your planet? I\'ll bring my song!'), PIP('Yes! Our planet needs music!')],
    });
  }

  // ================================================================ per frame
  onUpdate(dt) {
    const t = this.time;
    this.updatePads(dt, t);
    this.updatePillars(dt);
    this.crystals.update(dt);
    this.notes.update(t, this.camera);
    if (this._faceDir) this.friend.body.faceToward(this._faceDir, 10, dt);
    // on the stage the chase camera rises so all 4 pads stay in view
    const onStage = this.mode === 'play' && angDist(this.body.up, this.stageC) * this.R < STAGE_R + 0.6;
    this.cam.baseHeight = damp(this.cam.baseHeight, onStage ? 5.2 : 3, 2.5, dt);
    this.cam.baseDist = damp(this.cam.baseDist, onStage ? 7 : 6.3, 2.5, dt);

    // Star Map: only after a mistake. Otherwise "Listen to Tootle!"
    this._hintCool -= dt;
    const inp = this.game.input;
    if (inp.pressed('Shift') && !this.game.touch?.active && this._hintCool <= 0 && (this.state === 'listen' || this.state === 'turn') && !this.objective()) {
      this._hintCool = 2;
      this.game.ui.toast('Listen to Tootle!', 1.4);
    }
  }

  /** Make every pad ready to be stepped on, except the one Pip already stands on. */
  armPads() {
    for (const p of this.padList) p.armed = angDist(this.body.up, p.dir) * this.R > PAD_R + 0.02;
  }

  updatePads(dt, t) {
    const b = this.body, R = this.R;
    const canStep = this.mode === 'play' && this.state !== 'listen' && this.state !== 'finale' && this.state !== 'done';
    const assist = this.state === 'turn' && this.misses >= 3 ? this.song[this.step] : -1;
    for (const p of this.padList) {
      // step detection: count when Pip is grounded on the pad after entering it
      const d = angDist(b.up, p.dir) * R;
      if (d > PAD_R + 0.15) p.armed = true;
      else if (d < PAD_R + 0.02 && p.armed && canStep && b.grounded && Math.abs(b.h - PAD_TOP) < 0.06) {
        p.armed = false;
        this.onPadStep(p.i);
      }
      // visuals
      if (p.hold > 0) { p.hold -= dt; p.flash = 1; } else p.flash = Math.max(0, p.flash - dt * 5);
      p.bad = Math.max(0, p.bad - dt * 1.6);
      p.dip = Math.max(0, p.dip - dt * 5);
      let level = p.flash;
      if (p.i === assist) level = Math.max(level, 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * 6)));
      const k = 0.62 + level * 1.7;
      p.mat.color.copy(p.color).multiplyScalar(k);
      if (p.bad > 0) p.mat.color.lerp(_c.set(0x6b5f8f), p.bad * 0.8);
      p.disc.position.y = PAD_TOP - 0.06 - p.dip * 0.05;
      p.ringMat.opacity = 0.3 + level * 0.6;
      const beam = p.flash > 0.4 ? p.flash * (p.tootled ? 1 : 0.45) : p.i === assist ? 0.3 * level : 0;
      p.beam.visible = beam > 0.02;
      p.beamMat.opacity = beam * 0.38;
      if (p.hold <= 0 && p.flash <= 0) p.tootled = false;
    }
  }

  updatePillars() {
    if (this.mode !== 'play') return;
    const b = this.body, R = this.R;
    this.pillarList.forEach((pl, i) => {
      const d = angDist(b.up, pl.dir) * R;
      if (d > 0.7 + 0.35 + 0.7) pl.armed = true;
      else if (pl.armed && d < 0.7 + 0.35 + 0.12 && b.h < 3) {
        pl.armed = false;
        crystalChime(this.game.audio, pl.note);
        this.crystals.flash(i, 1);
        this.particles.burst(pl.top, { count: 12, color: [pl.color, 0xffffff], speed: 2.5, size: 0.35, life: 0.8, drag: 0.3 });
      }
    });
  }

  // Star Map: Tootle before the quest; the next correct pad during Pip's turn, only after a mistake.
  objective() {
    if (this.state === 'free' || this.state === 'intro') return this.friend.worldPos(1.2);
    if (this.state === 'turn' && this.misses > 0) return this.padList[this.song[this.step]].point;
    return null;
  }

  debugComplete() {
    this._tok++;
    this.round = ROUNDS.length;
    this.setCounter(this.round, ROUNDS.length, { label: 'Song', icon: '♪' });
    this.tootle.setSad(false);
    this.friend.faceTarget = this.body;
    this.finish();
  }
}

const _c = new THREE.Color();

/** A random 5-note song for replays (no pad twice in a row). */
function randomSong() {
  const s = [];
  while (s.length < 5) {
    const n = Math.floor(Math.random() * 4);
    if (n !== s[s.length - 1]) s.push(n);
  }
  return s;
}
