// Puffball Meadow: Bloop's planet (docs/GALAXY_DESIGN.md §4). Suggested first planet.
// Load it with ?scene=planet-bloop&debug   (debug keys: P = finish the quest, T = teleport near the objective)
//
// Quest: conga line. Bloop's 5 Puffpups ran away. Boop one (walk into it) and it joins a conga line
// behind Pip, walking his exact breadcrumb trail (jumps too). Walk into the nest and they hop in one
// by one on rising notes; partial trips count. All 5 home -> party in the nest -> questComplete('bloop').
// Pups: two out in the open, one on top of a mound (jump!), one behind the lollipop trees, one on the
// far side of the planet. Star Map: nearest wandering pup, then the nest once everyone is following.
import * as THREE from 'three';
import { MiniPlanet, PIP, towards, angDist } from '../shared/sphere/index.js';
import { PALETTE, rand, pick } from '../../engine/fx.js';
import { makeFriend } from '../shared/friends/bloop.js';
import { PuffHerd } from './bloop/herd.js';
import { COL, lollipopParts, bushParts, moundParts, nestParts, bridgeParts, flowerParts, streamStrips } from './bloop/props.js';
import { part } from '../shared/sphere/index.js';

const PUPS = 5;
const BOOP_R = 1.2;
const NEST_R = 2.5;
const NEST_H = 0.28;
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const SCALE = [72, 74, 76, 79, 84];   // rising notes as pups land in the nest

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export default class BloopPlanet extends MiniPlanet {
  static planet = {
    name: 'Puffball Meadow',
    friendId: 'bloop',
    radius: 14,
    ground: { colors: [COL.grass, 0x93d985, 0xd2f5b4], variation: 0.55, tufts: 80, tuftColors: [0x9de08a, 0x7fcf78, 0xc8f5b0, 0xa8e890] },
    sky: { top: COL.sky, horizon: 0xff9fc0, bottom: 0x2b3f78 },
    stars: 1400,
    light: { sky: 0xffeef6, ground: 0x6f9f8a, hemi: 1.0, sun: 0xfff0dc, sunIntensity: 1.2 },
    spawn: { lat: 20, lon: 0, heading: 180 },
  };

  // ================================================================== build
  build() {
    const W = this.world, home = this.spawn.dir, fwd = this.spawn.fwd;
    const at = (deg, m) => W.along(home, deg, m);
    this.replay = !!this.game.save.friends?.includes('bloop');
    this.keepOut = [];   // [dir, radius] spots the random scatter avoids
    const keep = (d, r) => this.keepOut.push([d.clone(), r]);
    keep(home, 2.5);

    // ---- the nest (near the spawn point)
    const nestDir = at(218, 8);
    this.nest = { dir: nestDir, slots: [] };
    this.bake(nestParts({ R: NEST_R }), nestDir, 0, 0);
    this.addSolid({ name: 'nest', dir: nestDir, rad: NEST_R, top: NEST_H, camHeight: 0.6 });
    for (let i = 0; i < PUPS; i++) this.nest.slots.push(W.along(nestDir, i * 72 + 20, 1.35));
    keep(nestDir, NEST_R + 1);

    // ---- mounds (1.5 m, steep sides: jump up!)
    const moundA = at(25, 11), moundB = at(255, 19);
    for (const d of [moundA, moundB]) {
      this.bake(moundParts({ rad: 2.2, H: 1.5, dome: 0.5 }), d, rand(0, 360), 0);
      this.addSolid({ name: 'mound', dir: d, rad: 2.2, top: 1.5, dome: 0.5, camHeight: 1.6 });
      keep(d, 3);
    }

    // ---- stream + little bridge (south of the spawn, on the way to the far side)
    const bridge = at(180, 17.5);
    const pathT = towards(bridge, home).negate();                   // "away from home" at the bridge
    const across = new THREE.Vector3().crossVectors(bridge, pathT).normalize();
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const s = -13 + (i / 44) * 26;
      const p = W.walk(bridge, across, s);
      pts.push(W.walk(p, towards(p, W.walk(bridge, pathT, 5)), Math.sin(s * 0.45) * 0.9));
    }
    this.streamPts = pts;
    this.bakeWorld(streamStrips(W, pts, { width: 1.8 }).map(({ geo, color }) => part(geo, color)), bridge);
    this.bake(bridgeParts({ len: 3.6, wide: 1.5, arch: 0.45 }), bridge, pathT, 0);
    this.addSolid({ name: 'bridge', dir: bridge, rad: 1.5, top: 0.5, dome: 0.42, camHeight: 1 });
    keep(bridge, 2.5);
    // a few stepping stones and reeds along the banks
    for (let i = 0; i < 8; i++) {
      const p = pts[3 + i * 5];
      if (W.dist(p, bridge) < 3) continue;
      const side = new THREE.Vector3().crossVectors(p, towards(p, pts[Math.min(44, 4 + i * 5)])).normalize();
      this.addRock(W.walk(p, side, (i % 2 ? 1 : -1) * 1.35), { size: 0.22 + (i % 3) * 0.06, color: [0xd8d2ff, 0xffe3ef, 0xcfe9ff][i % 3] });
    }

    // ---- lollipop grove: 4 candy trees with a pup hiding behind them
    const grove = at(78, 19);
    const front = towards(grove, home), gside = new THREE.Vector3().crossVectors(grove, front).normalize();
    const lolliColors = [[COL.pink, COL.puff], [COL.gold, COL.pink], [COL.mint, COL.puff], [COL.lilac, COL.pinkLight]];
    [-2.7, -0.9, 0.9, 2.7].forEach((o, i) => {
      const d = W.walk(W.walk(grove, gside, o), front, i % 2 ? 0.5 : -0.3);
      this.bake(lollipopParts({ colors: lolliColors[i], height: 2.3 + (i % 2) * 0.4, r: 0.95 + (i % 3) * 0.1 }), d, front, 0);
      this.addSolid({ name: 'lollipop', dir: d, rad: 0.3, camHeight: 3.6 });
      keep(d, 1.4);
    });
    const behindTrees = W.walk(grove, front, -3);

    // ---- far side of the planet
    const far = home.clone().negate();
    const farPup = W.along(far, 30, 2);

    // ---- bushes (6) and a bounce pad for fun on the far side
    const bushes = [at(60, 5.5), at(305, 7), at(140, 13), at(335, 16), W.along(far, 110, 6), W.along(far, 250, 7)];
    bushes.forEach((d, i) => {
      const s = 0.9 + (i % 3) * 0.15;
      this.bake(bushParts({ size: s, berry: [COL.pink, COL.gold, COL.puff][i % 3] }), d, rand(0, 360), 0);
      this.addSolid({ name: 'bush', dir: d, rad: 0.85 * s, top: 0.95 * s, dome: 0.45 * s, camHeight: 1.1 });
      keep(d, 1.6);
    });
    const padDir = W.along(far, 200, 5.5);
    this.addBouncePad(padDir, { speed: 15, color: COL.pink });
    keep(padDir, 2.2);
    // more lollipops near the far side so it isn't empty
    [W.along(far, 330, 7), W.along(far, 150, 8.5)].forEach((d, i) => {
      this.bake(lollipopParts({ colors: lolliColors[(i + 2) % 4], height: 2.6, r: 1.05 }), d, rand(0, 360), 0);
      this.addSolid({ name: 'lollipop', dir: d, rad: 0.3, camHeight: 3.8 });
      keep(d, 1.4);
    });

    // ---- flowers (all baked: no extra draw calls)
    const petals = [COL.pink, COL.puff, COL.gold, COL.lilac, COL.pinkLight];
    for (let n = 0, tries = 0; n < 200 && tries < 2000; tries++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.blocked(d, 0.4) || this._nearStream(d, 1.6) || this.keepOut.some(([k, r]) => W.dist(d, k) < r * 0.7)) continue;
      // little clusters of 2-3
      const c = 1 + (n % 3);
      for (let j = 0; j < c; j++) {
        const dd = W.along(d, rand(0, 360), rand(0, 0.5));
        this.bake(flowerParts(pick(petals), j % 2 ? COL.gold : 0xffffff, rand(1.0, 1.6)), dd, rand(0, 360), -0.02);
      }
      n += c;
    }

    // ---- Bloop: 6 m ahead of Pip, facing him
    // (a little to the nest side, so Pip doesn't hide Bloop during the intro)
    const bloopHome = W.walk(W.walk(home, fwd, 6), towards(W.walk(home, fwd, 6), nestDir), 1.6);
    this.bloopHome = bloopHome;
    this.bloop = makeFriend();
    this.bloop.setMood('worried');
    this.friend = this.addNPC(this.bloop, { dir: bloopHome, fwd: towards(bloopHome, home), color: PALETTE.pink, height: 1.0, radius: 0.45, shadowSize: 0.52 }).wander(bloopHome, 1.2);
    this.addPrompt({ at: this.friend, text: 'Press E to talk to Bloop', radius: 2.4, onPress: () => this.talk() });

    // ---- the Puffpups
    this.herd = new PuffHerd(this, [
      { dir: at(118, 10), radius: 3 },              // out in the open
      { dir: at(292, 11.5), radius: 3 },            // out in the open
      { dir: moundA, radius: 1.1 },                 // on top of the mound
      { dir: behindTrees, radius: 1.3 },            // behind the lollipop trees
      { dir: farPup, radius: 3 },                   // far side of the planet
    ]);
    this.delivered = 0;
    this.delivering = false;
    this.booped = 0;
    this.hintT = 30;

    // nest glow ring (pulses brighter when you have pups following)
    const rg = new THREE.RingGeometry(NEST_R + 0.05, NEST_R + 0.45, 48);
    rg.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.gold).multiplyScalar(1.3), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.ring = new THREE.Mesh(rg, this.ringMat);
    W.placeOn(this.ring, nestDir, 0, 0.05);
    this.scene.add(this.ring);

    // ---- stardust: a ring round the nest, a line over the bridge, a crown on mound B
    for (let i = 0; i < 8; i++) this.dust.add(W.point(W.along(nestDir, i * 45, NEST_R + 1.3), 0.7));
    for (let i = -2; i <= 2; i++) this.dust.add(W.point(W.walk(bridge, pathT, i * 1.1), 1.2 + 0.4 * Math.cos(i * 0.6)));
    for (let i = 0; i < 5; i++) this.dust.add(W.point(W.along(moundB, i * 72, 1.0), 2.2));
    for (let i = 0; i < 4; i++) this.dust.add(W.point(padDir, 3 + i * 1.5));
  }

  /** Bake world-space parts (geometries already in world coordinates) as static scenery. */
  bakeWorld(parts, anchor) {
    const ref = new THREE.Group();
    this.world.placeOn(ref, anchor, 0, 0);
    ref.updateMatrixWorld(true);
    const inv = ref.matrixWorld.clone().invert();
    const g = new THREE.Group();
    for (const p of parts) { p.geometry.applyMatrix4(inv); g.add(p); }
    this.bake(g, anchor, 0, 0);
  }

  _nearStream(d, r) { return this.streamPts.some((p) => this.world.dist(p, d) < r); }

  // ================================================================== story
  onArrive() {
    this.updateCounter();
    this.bloop.wave();
    this.friend.hop();
    if (this.replay) {
      this.say([
        this.FRIEND('Pip, you came back! Yay!'),
        this.FRIEND('Uh-oh. The Puffpups ran off AGAIN!'),
        this.FRIEND('Boop them and bring them to the nest!'),
        PIP('Conga line time!'),
      ]);
    } else {
      this.say([
        this.FRIEND('Pip! My Puffpups ran away! All FIVE!'),
        this.FRIEND('They follow anyone who boops them!'),
        this.FRIEND('Bring them back to the nest, please!'),
        PIP("Don't worry, Bloop! I'll find them!"),
      ]);
    }
  }

  talk() {
    const f = this.friend, left = PUPS - this.delivered, following = this.herd.followers.length;
    f.wave();
    f.hop();
    let line;
    if (following && following + this.delivered >= PUPS) line = 'Everybody is following you! To the nest!';
    else if (following) line = `${following} following you! Bring them to the nest!`;
    else if (this.delivered === 0) line = 'Walk into a Puffpup to boop it!';
    else line = `${left} more Puffpup${left === 1 ? '' : 's'} out there! Hold SHIFT!`;
    this.say([this.FRIEND(line)]);
  }

  /** Quest pill: "Puffpups 2/5" + dots (pink = home in the nest, white = following, dim = lost). */
  updateCounter() {
    const following = this.herd.followers.length;
    let dots = '';
    for (let i = 0; i < PUPS; i++) {
      const c = i < this.delivered ? '#FF8FB1' : i < this.delivered + following ? '#FFFFFF' : 'rgba(255,255,255,0.3)';
      dots += `<span style="color:${c}">●</span>`;
    }
    this.game.ui.hud.set('tc', `<span class="pill">Puffpups ${this.delivered}/${PUPS} <span style="letter-spacing:3px;font-size:18px">${dots}</span></span>`);
  }

  // ================================================================== quest
  squeak(pitch = 1, vol = 1, pan = 0) {
    const a = this.game.audio;
    a.tone({ freq: 950 * pitch, slideTo: 1750 * pitch, dur: 0.11, type: 'sine', vol: 0.2 * vol, pan });
    a.tone({ freq: 1400 * pitch, slideTo: 2300 * pitch, dur: 0.09, type: 'triangle', vol: 0.06 * vol, delay: 0.09, pan });
  }

  boop(q) {
    this.herd.join(q);
    this.booped++;
    const g = this.game, at = this.herd.worldPos(q, 0.4, new THREE.Vector3());
    this.squeak(1 + q.i * 0.06);
    g.audio.sfx('collect', { pitch: 1.2 + this.herd.followers.length * 0.08 });
    g.audio.sfx('sparkle', { pitch: 1.3 });
    this.particles.burst(at, { count: 28, color: [0xffffff, PALETTE.pink, PALETTE.star], speed: 5, size: 0.42, life: 0.8, drag: 0.2 });
    this.pip.spin(); this.pip.flash?.();
    g.hitStop(0.04);
    g.shake(0.06, 0.12);
    this.updateCounter();
    const following = this.herd.followers.length;
    const allOut = this.herd.wanderers.length === 0;
    g.ui.toast(allOut ? 'Everybody! Back to the nest!' : `Boop! ${following} following you!`, 1.6);
    if (g.ui.isTalking) return;
    if (this.booped === 1) this.say([PIP("Hee hee! It's following me!")]);
    else if (allOut) this.say([PIP("That's everybody! Back to Bloop's nest!")]);
  }

  async deliver() {
    if (this.delivering) return;
    this.delivering = true;
    const H = this.herd;
    let trip = 0;
    while (H.followers.length && this.alive && !this.questDone) {
      const q = H.followers[0];
      trip++;
      H.hopIn(q, this.nest.slots[q.i], NEST_H).then(() => this.landed(q));
      this.squeak(1.15, 0.7);
      await this.wait(0.3);
    }
    await this.wait(0.5);
    this.delivering = false;
    if (!this.alive || this.questDone) return;
    if (this.delivered >= PUPS) return this.finish();
    const left = PUPS - this.delivered;
    if (!trip) return;
    this.friend.hop();
    if (!this.game.ui.isTalking) this.say([this.FRIEND(left === 1 ? 'Just ONE more Puffpup! You can do it!' : `Yay! ${left} more Puffpups to find!`)]);
    else this.game.ui.toast(`${left} more to find!`, 1.8);
  }

  landed(q) {
    if (!this.alive) return;
    this.delivered++;
    const n = this.delivered, f = NOTE(SCALE[Math.min(n, SCALE.length) - 1]), a = this.game.audio;
    a.tone({ freq: f * 0.6, slideTo: f, dur: 0.16, type: 'sine', vol: 0.28 });
    a.tone({ freq: f * 2, dur: 0.35, type: 'triangle', vol: 0.08, delay: 0.05 });
    a.sfx('sparkle', { pitch: 0.9 + n * 0.08 });
    this.particles.burst(this.herd.worldPos(q, 0.3, _v), { count: 22, color: [PALETTE.pink, 0xffffff, PALETTE.star], speed: 4, size: 0.4, life: 0.7 });
    if (n >= 3) this.bloop.setMood('happy');
    this.friend.hop();
    this.updateCounter();
  }

  async finish() {
    if (this.finishing || this.questDone) return;
    this.finishing = true;
    this.mode = 'cutscene';
    this.game.ui.stopTalking();
    this.clearCounter();
    this.bloop.setMood('happy');
    const W = this.world, nestPt = W.point(this.nest.dir, 0.6);
    this.herd.party(true);
    this.cam.focus(nestPt, { dur: 1.0, dist: 7, height: 3.4 });
    this.chime(5);
    this.fireworks(true, nestPt);
    this.particles.burst(W.point(this.nest.dir, 1.2), { count: 70, color: [PALETTE.pink, 0xffffff, PALETTE.star, PALETTE.stardust, COL.mint], speed: 8, size: 0.5, life: 1.4, drag: 0.3 });
    this.game.ui.toast('All 5 Puffpups are home!', 2);
    // Bloop bounces over to the nest
    const b = this.body, edge = W.walk(this.nest.dir, towards(this.nest.dir, b.up), NEST_R + 0.9);
    this.friend.idle();
    await Promise.race([this.friend.goTo(edge, { speed: 4.5 }), this.wait(1.6)]);
    await this.wait(0.6);
    this.fireworks(false);
    this.questComplete('bloop', {
      lines: this.replay
        ? [this.FRIEND("Hooray! Everybody's home again!"), this.FRIEND('Thanks for playing with us, Pip!')]
        : [
          this.FRIEND("You found everybody! You're a super-star!"),
          this.FRIEND("Can we live with you? Puffpups are pets, so they don't count!"),
          PIP('Yes! Come on, everybody!'),
        ],
    });
  }

  // Star Map: the nearest wandering Puffpup, then the nest once everyone's following.
  objective() {
    if (this.finishing) return null;
    const b = this.body;
    let best = null, bd = Infinity;
    for (const q of this.herd.wanderers) { const d = angDist(b.up, q.up); if (d < bd) { bd = d; best = q; } }
    if (best) return this.herd.worldPos(best, 0.4);
    if (this.herd.followers.length) return this.world.point(this.nest.dir, 0.5);
    return null;
  }

  debugComplete() {
    for (const q of this.herd.pups) if (q.state !== 'nest') this.herd.placeInNest(q, this.nest.slots[q.i], NEST_H);
    this.delivered = PUPS;
    this.updateCounter();
    this.finish();
  }

  // ================================================================== per frame
  onUpdate(dt) {
    const H = this.herd, b = this.body, W = this.world;
    H.update(dt, this.time);

    if (this.mode === 'play' && !this.finishing) {
      // boop!
      for (const q of H.wanderers) {
        const d = angDist(b.up, q.up) * W.R;
        if (d < BOOP_R && Math.abs(b.h - q.h) < 1.0) this.boop(q);
        // lonely squeaks when Pip is nearby (panned left/right)
        else if (d < 8) {
          q.squeakT -= dt;
          if (q.squeakT <= 0) {
            q.squeakT = rand(2.5, 4.5);
            const side = _v.crossVectors(b.up, b.fwd).normalize().dot(towards(b.up, q.up, _v2));
            this.squeak(1.1 + q.i * 0.05, 0.35 * (1 - d / 10), -side * 0.7);
            this.particles.emit(H.worldPos(q, 0.9, _v), { vel: _v2.copy(q.up).multiplyScalar(1.2), size: 0.35, life: 0.6, color: PALETTE.pink });
          }
        }
      }
      // into the nest
      if (H.followers.length && !this.delivering && angDist(b.up, this.nest.dir) * W.R < NEST_R + 0.2) this.deliver();
      // gentle hint if nothing has happened for a while
      if (!this.booped) {
        this.hintT -= dt;
        if (this.hintT <= 0) { this.hintT = 30; this.game.ui.toast('Hold SHIFT for the Star Map!', 2.5); }
      }
      if (H.followers.length !== this._lastFollowing) { this._lastFollowing = H.followers.length; this.updateCounter(); }
    }

    // happy sparkles over the conga line
    for (const q of H.followers) {
      if (Math.random() < dt * 1.5) this.particles.emit(H.worldPos(q, 0.85, _v), { vel: _v2.copy(q.up).multiplyScalar(0.9), size: 0.28, life: 0.6, color: pick([PALETTE.pink, 0xffffff, PALETTE.star]) });
    }

    // nest ring: soft pulse, brighter when you're bringing pups home
    const want = H.followers.length ? 0.55 + Math.sin(this.time * 6) * 0.2 : 0.18 + Math.sin(this.time * 2) * 0.06;
    this.ringMat.opacity += (want - this.ringMat.opacity) * Math.min(1, dt * 6);
  }
}
