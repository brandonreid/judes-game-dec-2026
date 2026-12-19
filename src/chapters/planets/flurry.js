// Chilly Ball: Flurry's icy planet that has gone dark (docs/GALAXY_DESIGN.md §7).
//
// Quest: light the 4 beacons by touching them (near the igloo, across the big rink, on top of a
// snow drift, on a tiny island in the second rink). Each one warms the planet up a little (lights,
// sky, ice); all 4 bring back the aurora, Flurry stops shivering and moves to Pip's planet.
// Ice rinks are slippery (see ./flurry/ice.js); everywhere else Pip walks exactly like the kit.
import * as THREE from 'three';
import { MiniPlanet, PIP, dirLL, towards } from '../shared/sphere/index.js';
import { PALETTE, toon, glowMat, makeGlow, damp, rand, pick } from '../../engine/fx.js';
import { makeFriend } from '../shared/friends/flurry.js';
import { IcePlayer } from './flurry/ice.js';
import {
  C, LAMP_Y, iglooParts, snowmanParts, beaconParts, driftParts, iceSpikeParts, snowyPineParts, rinkRimParts,
  makeRinks, makeLightPool, makeAurora, makeSnow,
} from './flurry/props.js';

const BEACONS = 4;
const DRIFT = { rad: 2.6, rim: 0.7, dome: 0.8 }; // top = 1.5 m; the 0.7 m rim is too tall to step onto -> jump
const DARK = { top: new THREE.Color(0x091431), horizon: new THREE.Color(0x1a2a4c), bottom: new THREE.Color(0x0b1430), hemi: 0.78, sun: 0.55 };
const WARM = { top: new THREE.Color(C.sky), horizon: new THREE.Color(0x3d6aa8), bottom: new THREE.Color(0x1b3b6f), hemi: 1.05, sun: 1.0 };
const AURORA_TINT = new THREE.Color(0x2f6f6a);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _pc = new THREE.Vector3();

export default class FlurryPlanet extends MiniPlanet {
  static planet = {
    name: 'Chilly Ball',
    friendId: 'flurry',
    friendColor: '#9FD8FF',
    radius: 15,
    ground: { colors: [C.snow, 0xc3d8ee, 0xffffff], variation: 0.55, tufts: 40, tuftColors: [0xbfe6ff, 0x9fd8ff, 0xffffff, 0xdff2ff], tuftHeight: 0.3 },
    sky: { top: 0x091431, horizon: 0x1a2a4c, bottom: 0x0b1430 },
    stars: 2200,
    light: { sky: 0xa8c0ff, ground: 0x3a4a7a, hemi: DARK.hemi, sun: 0xd6e4ff, sunIntensity: DARK.sun },
    spawn: { lat: 20, lon: 0, heading: 180 },
  };

  // ------------------------------------------------------------------ build
  build() {
    const W = this.world, R = this.R, home = this.spawn.dir, fwd = this.spawn.fwd;
    this.replay = this.game.save.friends.includes('flurry');
    this.lit = 0;
    this.bright = 0;
    this.auroraOn = 0;
    this.saidSlippery = false;
    this.jumpHint = false;

    // ---- landmarks
    const flurryHome = dirLL(-3, -7);   // ~6 m ahead, a little to the right so Pip doesn't hide Flurry
    const igloo = dirLL(0, 15);
    this.rinks = [
      { dir: dirLL(-36, 0), rad: 5, hole: 0 },            // the big rink, between Flurry and beacon 2
      { dir: dirLL(-4, 162), rad: 4.5, hole: 1.25 },      // far side, with a tiny island
    ];
    const drifts = [dirLL(2, 64), dirLL(-28, -58), dirLL(42, 112)];
    const beaconAt = [
      { dir: dirLL(8, 5), base: 0 },                      // 1: near the igloo (easy)
      { dir: dirLL(-64, 0), base: 0 },                    // 2: across the big rink
      { dir: drifts[0], base: DRIFT.rim + DRIFT.dome },   // 3: on top of a snow drift (jump!)
      { dir: this.rinks[1].dir, base: 0.35 },             // 4: on the island in the second rink
    ];

    // ---- terrain: rinks (one shiny mesh), their snowbank rims, the island
    this.rinkMesh = makeRinks(W, this.rinks);
    this.scene.add(this.rinkMesh);
    for (const r of this.rinks) this.bake(rinkRimParts(R, r.rad), r.dir, 0, 0);
    this.addHill(this.rinks[1].dir, 1.4, 0.35);

    // ---- props (all baked: 2 draw calls)
    this.bake(iglooParts(), igloo, towards(igloo, flurryHome));
    this.addSolid({ name: 'igloo', dir: igloo, rad: 2.2, top: 2.1, dome: 1.6, camHeight: 2.1 });
    for (const d of drifts) {
      this.bake(driftParts(DRIFT.rad, DRIFT.rim, DRIFT.dome), d, rand(0, 360), -0.05);
      this.addSolid({ name: 'drift', dir: d, rad: DRIFT.rad, top: DRIFT.rim + DRIFT.dome, dome: DRIFT.dome });
    }
    const hats = [0x2a3358, 0x7a2f8f, 0x245a4a];
    [dirLL(28, 34), dirLL(-52, 62), dirLL(16, -58)].forEach((d, i) => {
      this.bake(snowmanParts(hats[i]), d, towards(d, home));
      this.addSolid({ name: 'snowman', dir: d, rad: 0.65, camHeight: 2.6 });
    });
    const spikes = [dirLL(56, -18), dirLL(-18, 98), dirLL(58, 172), dirLL(-42, -122), dirLL(-82, 60), dirLL(24, -110)];
    spikes.forEach((d, i) => {
      this.bake(iceSpikeParts(2.0 + (i % 3) * 0.45), d, rand(0, 360));
      this.addSolid({ name: 'iceSpike', dir: d, rad: 0.7, camHeight: 2.4 });
    });
    [dirLL(46, -66), dirLL(-14, -92), dirLL(24, 140), dirLL(-48, 142), dirLL(72, 50), dirLL(8, -150), dirLL(-70, -150)].forEach((d, i) => {
      const s = 0.8 + (i % 3) * 0.15;
      this.bake(snowyPineParts(s), d, rand(0, 360));
      this.addSolid({ name: 'pine', dir: d, rad: 0.9 * s, camHeight: 4.5 * s });
    });
    for (let i = 0, n = 0; i < 120 && n < 8; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.blocked(d, 1.2) || this.onRink(d, 1.2) || W.dist(d, home) < 4 || W.dist(d, flurryHome) < 3) continue;
      this.addRock(d, { size: 0.25 + Math.random() * 0.3, color: pick([0x8ea3c0, 0xa9bcd6, 0x7d90ad]) });
      n++;
    }

    // ---- beacons (static post baked; the lamp, glow and light pool are live)
    this.lampOff = toon(C.beaconOff);
    this.lampOn = glowMat(C.beaconOn, 2.2);
    const lampGeo = new THREE.SphereGeometry(0.24, 14, 10);
    this.beacons = beaconAt.map(({ dir, base }, i) => {
      this.bake(beaconParts(), dir, 0, base - 0.05);
      this.addSolid({ name: 'beacon', dir, rad: 0.32, camHeight: base + 2.4 });
      const root = new THREE.Group();
      W.placeOn(root, dir, 0, base);
      const lamp = new THREE.Mesh(lampGeo, this.lampOff);
      lamp.position.y = LAMP_Y;
      const glow = makeGlow(C.beaconOn, 4.2, 0);
      glow.position.y = LAMP_Y;
      glow.visible = false;
      root.add(lamp, glow);
      this.scene.add(root);
      const pool = makeLightPool(W, dir, i === 2 ? 1.5 : 3.2, base + 0.05);
      this.scene.add(pool);
      return {
        i, dir: dir.clone(), base, root, lamp, glow, pool, lit: false, t: 0,
        world: W.point(dir, base + LAMP_Y), trigger: W.point(dir, base + 0.9),
      };
    });

    // ---- sky: aurora (hidden until the end) + falling snow
    this.aurora = makeAurora(R);
    this.snow = makeSnow(R);
    this.scene.add(this.aurora, this.snow);

    // ---- Flurry
    this.friend = this.addNPC(makeFriend(), { dir: flurryHome, fwd: towards(flurryHome, home), color: 0xdff2ff, speed: 2.6 }).wander(flurryHome, 1.6);
    this.addPrompt({ at: this.friend, text: 'Press E to talk to Flurry', radius: 2.4, when: () => this.lit < BEACONS, onPress: () => this.talk() });

    // ---- stardust: a slide line across the big rink, a ring on the island, a hop arc onto the beacon drift
    const r0 = this.rinks[0].dir;
    for (let k = -3; k <= 3; k++) this.dust.add(W.point(W.walk(r0, towards(r0, home), k * 1.3), 0.7));
    for (let k = 0; k < 8; k++) this.dust.add(W.point(W.along(this.rinks[1].dir, k * 45, 2.8), 0.7));
    const d0 = drifts[0], toD = towards(d0, flurryHome);
    for (let k = 0; k < 4; k++) this.dust.add(W.point(W.walk(d0, toD, DRIFT.rad + 1.6 - k * 0.9), 0.8 + [0, 0.9, 1.4, 1.3][k]));

    // ---- ice skates for Pip (same body + camera; only the rinks behave differently)
    const old = this.player;
    this.player = new IcePlayer(this, this.pip, W, { up: this.body.up, fwd: this.body.fwd, rinks: this.rinks });
    this.player.body = this.body;
    this.player.usedKeys = old.usedKeys;
    this.player.onEnterIce = () => this.enteredIce();

    // Pip's own light is tuned for grass; on bright snow it washes everything out, so tone it down a bit
    if (this.pip.light) this.pip._lightBase = 2.6;

    this.applyBrightness(0);
  }

  onRink(d, margin = 0) { return this.rinks.some((r) => this.world.dist(d, r.dir) < r.rad + margin); }

  // ------------------------------------------------------------------ story
  onArrive() {
    this.setCounter(0, BEACONS, { label: 'Beacons', color: '#FFB347' });
    this.friend.wave();
    if (this.replay) {
      this.say([this.FRIEND('B-b-brr! The beacons blew out again!'), this.FRIEND('Wanna light them and slide around?')]);
    } else {
      this.say([
        this.FRIEND('B-b-brr! Hi! My beacons went out!'),
        this.FRIEND('Your star warmth can light them! Just touch one!'),
        PIP("I'll light them all up, Flurry!"),
      ]);
    }
  }

  talk() {
    const f = this.friend, left = BEACONS - this.lit;
    f.wave();
    f.hop();
    this.say([
      this.FRIEND(`${left} more ${left === 1 ? 'beacon' : 'beacons'} to light! Brrr!`),
      this.FRIEND('Hold SHIFT and your Star Map shows the way!'),
    ]);
  }

  enteredIce() {
    if (this.saidSlippery || this.game.ui.isTalking || !this.control) return;
    this.saidSlippery = true;
    this.say([this.FRIEND('Careful, the ice is sliiiippery! Wheee!')]);
  }

  /** Star Map: the nearest beacon that's still dark. */
  objective() {
    let best = null, bd = Infinity;
    for (const b of this.beacons) {
      if (b.lit) continue;
      const d = this.world.dist(this.body.up, b.dir);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? best.world : null;
  }

  lightBeacon(b, quiet = false) {
    if (b.lit) return;
    b.lit = true;
    b.t = 0;
    this.lit++;
    b.lamp.material = this.lampOn;
    b.glow.visible = true;
    b.pool.visible = true;
    this.setCounter(this.lit, BEACONS, { label: 'Beacons', color: '#FFB347' });
    if (!quiet) {
      const g = this.game, a = g.audio;
      this.chime(this.lit);
      a.noise({ dur: 0.5, vol: 0.16, filterFreq: 180, filterTo: 1400, type: 'lowpass' }); // fwoomp
      a.tone({ freq: 196, slideTo: 392, dur: 0.5, type: 'sine', vol: 0.14 });
      this.particles.burst(b.world, { count: 46, color: [C.beaconOn, PALETTE.star, 0xffffff, 0xffd9a0], speed: 6, size: 0.5, life: 1.1, drag: 0.25 });
      // nearby snow sparkles: a ring of glints popping up off the ground
      for (let k = 0; k < 28; k++) {
        const d = this.world.along(b.dir, rand(0, 360), rand(0.8, 3.4), _v2);
        this.world.point(d, b.base + 0.1, _v);
        this.particles.emit(_v, { vel: _v2.copy(d).multiplyScalar(rand(1, 3)), size: rand(0.15, 0.3), life: rand(0.6, 1.1), color: pick([0xffffff, 0xffe2b0, 0xdff2ff]), drag: 0.3 });
      }
      this.pip.spin(); this.pip.flash();
      g.hitStop(0.05);
      g.shake(0.1, 0.2);
      this.friend.hop();
      if (this.lit < BEACONS) {
        g.ui.toast(`Beacon ${this.lit}/${BEACONS}!`, 1.4);
        g.ui.stopTalking();
        const lines = [PIP('It glows! So warm!'), this.FRIEND('Ooh, toasty! Keep going!'), this.FRIEND('One more! I can almost feel my mittens!')];
        this.say([lines[this.lit - 1]]);
      }
    }
    if (this.lit >= BEACONS) this.finale();
  }

  async finale() {
    if (this._finale) return;
    this._finale = true;
    const g = this.game, a = g.audio;
    this.mode = 'cutscene';
    g.ui.stopTalking();
    g.ui.hud.set('bc', '');
    this.aurora.visible = true;
    await this.wait(0.5);
    // look up at the sky as the aurora ripples in
    this.cam.focus(() => this.player.center(_v), { dur: 1.6, dist: 5.5, height: 0.8, look: 3.2 });
    [0, 4, 7, 11, 14].forEach((s, i) => a.tone({ freq: 392 * Math.pow(2, s / 12), dur: 1.6, type: 'sine', vol: 0.06, delay: i * 0.18, release: 0.8 }));
    a.sfx('sparkle', { pitch: 0.8 });
    await this.wait(1.2);
    g.ui.toast('The aurora is back!', 2.2);
    await this.wait(1.6);
    this.friend.model.setShiver(false);
    this.friend.model.spin();
    this.questComplete('flurry', {
      lines: [
        this.FRIEND("I'm toasty! Can I come where it's cozy?"),
        PIP('Yes! Come live on my planet!'),
      ],
    });
  }

  // ?debug P: light everything, then the aurora + reward
  debugComplete() {
    for (const b of this.beacons) this.lightBeacon(b, true);
  }

  // ------------------------------------------------------------------ per frame
  onUpdate(dt) {
    const t = this.time;
    // beacons: touch to light, lamp pop + flicker, light pool fade-in, snow twinkles
    const pc = this.control ? this.player.center(_pc) : null;
    for (const b of this.beacons) {
      if (!b.lit) {
        if (pc && pc.distanceTo(b.trigger) < 1.6) this.lightBeacon(b);
        continue;
      }
      b.t += dt;
      const pop = b.t < 0.5 ? 1 + Math.sin((b.t / 0.5) * Math.PI) * 0.6 : 1;
      b.lamp.scale.setScalar(pop);
      b.glow.material.opacity = Math.min(1, b.t * 2) * (0.75 + Math.sin(t * 7 + b.i) * 0.06 + Math.sin(t * 13.1 + b.i * 2) * 0.04);
      b.pool.material.uniforms.uOn.value = Math.min(1, b.t / 0.8);
      b.pool.material.uniforms.uTime.value = t;
      if (Math.random() < dt * 5) {
        const d = this.world.along(b.dir, rand(0, 360), rand(0.6, 3.2), _v2);
        this.particles.emit(this.world.point(d, b.base + 0.08, _v), { vel: d.multiplyScalar(0.4), size: rand(0.12, 0.22), life: 0.6, color: pick([0xffffff, 0xffe2b0]) });
      }
    }
    // stuck at the foot of the beacon drift? remind them they can jump
    const bd = this.beacons[2];
    if (pc && !bd.lit && !this.jumpHint && this.body.grounded && this.body.h < 0.3 && this.world.dist(this.body.up, bd.dir) < DRIFT.rad + 0.6) {
      this.jumpHint = true;
      this.game.ui.toast('Press SPACE to jump up!', 2);
    }
    // warmth: lights, sky, ice and snow brighten with each beacon
    const target = this.lit / BEACONS;
    if (Math.abs(this.bright - target) > 1e-3) this.applyBrightness(damp(this.bright, target, 1.6, dt));
    if (this.aurora.visible) {
      this.auroraOn = Math.min(1, this.auroraOn + dt * 0.5);
      this.aurora.material.uniforms.uOn.value = this.auroraOn;
      this.aurora.material.uniforms.uTime.value = t;
      this.sky.material.uniforms.uHorizon.value.copy(WARM.horizon).lerp(AURORA_TINT, this.auroraOn * 0.5);
    }
    this.rinkMesh.material.uniforms.uTime.value = t;
    const su = this.snow.material.uniforms;
    su.uTime.value = t;
    su.uScale.value = window.innerHeight / 2;
  }

  applyBrightness(k) {
    this.bright = k;
    const u = this.sky.material.uniforms;
    u.uTop.value.copy(DARK.top).lerp(WARM.top, k);
    u.uHorizon.value.copy(DARK.horizon).lerp(WARM.horizon, k);
    u.uBottom.value.copy(DARK.bottom).lerp(WARM.bottom, k);
    this.hemi.intensity = DARK.hemi + (WARM.hemi - DARK.hemi) * k;
    this.sun.intensity = DARK.sun + (WARM.sun - DARK.sun) * k;
    this.rinkMesh.material.uniforms.uBright.value = k;
    this.snow.material.uniforms.uBright.value = k;
  }
}
