// Example mini-planet: the tiny-planet kit's reference planet. COPY THIS FILE to start a quest planet.
// Load it with ?scene=sphere-test&debug   (debug keys: P = finish the quest, T = teleport near the objective)
//
// Quest: Blip lost 3 glow orbs. Talk to Blip (E), collect the orbs (one on a hill, one on top of a
// big mushroom you reach with the bounce pad, one over the north pole), and Blip moves to Pip's planet.
// It's a test planet, so it finishes with rescue: false (nothing is written to save.friends).
//
// The kit guide is at the top of src/chapters/shared/sphere/index.js.
import * as THREE from 'three';
import { MiniPlanet, PIP, dirLL, towards } from '../shared/sphere/index.js';
import { PALETTE } from '../../engine/fx.js';
import { makeFriend } from './_example/friend.js';

const ORBS = 3;

export default class ExamplePlanet extends MiniPlanet {
  static planet = {
    name: 'Sphere Kit Test',
    friendId: 'example',
    friendName: 'Blip',
    friendColor: '#5CE1E6',
    radius: 14,
    ground: { colors: [0x6fcf86, 0x3f9f6a, 0xc6f0a0], tufts: 80 },
    sky: { top: 0x10164a, horizon: 0x6a3fa0, bottom: 0x1b1f5e },
    spawn: { lat: 10, lon: 0, heading: 180 },   // heading 180 = facing "south"
  };

  // ------------------------------------------------------------------ build: props, friend, quest
  build() {
    const W = this.world, home = this.spawn.dir, fwd = this.spawn.fwd;

    // landmarks (lat/lon is only for layout; everything else is relative)
    const hill = dirLL(-25, 70);
    const shroom = dirLL(-10, -75);
    const pole = dirLL(88, 30);

    // terrain + big props
    this.addHill(hill, 5, 1.8);
    this.addMushroom(shroom, { capR: 2.2, stemH: 3.6, cap: PALETTE.planetTeal });
    this.addBouncePad(W.along(shroom, 90, 4.2));

    // trees, crystals, lanterns, rocks (all baked: 2 draw calls for the lot)
    const trees = [dirLL(30, 40), dirLL(40, -30), dirLL(-40, -20), dirLL(-55, 120), dirLL(20, 140), dirLL(-15, -150), dirLL(55, 100)];
    trees.forEach((d, i) => this.addTree(d, { kind: i % 3 === 2 ? 'puff' : 'cone', scale: 0.75 + (i % 3) * 0.12 }));
    for (const d of [dirLL(-5, 40), dirLL(60, -100), dirLL(-30, 170)]) this.addCrystal(d);
    for (const s of [-1, 1]) this.addLantern(W.walk(W.along(home, 270, 2.4 * s), fwd, 2.5));
    for (let i = 0, n = 0; i < 80 && n < 10; i++) {
      const d = new THREE.Vector3().randomDirection();
      if (W.blocked(d, 1.2) || W.dist(d, home) < 5) continue;
      this.addRock(d, { size: 0.25 + Math.random() * 0.4 });
      n++;
    }

    // Blip: 6 m ahead of Pip, facing him, strolling around a little
    const blipHome = W.walk(home, fwd, 6);
    this.friend = this.addNPC(makeFriend(), { dir: blipHome, fwd: towards(blipHome, home), color: PALETTE.stardust }).wander(blipHome, 1.5);
    this.addPrompt({ at: this.friend, text: 'Press E to talk to Blip', radius: 2.2, onPress: () => this.talk() });

    // the 3 orbs
    this.found = 0;
    this.asked = false;
    const orbAt = [hill, shroom, pole];
    orbAt.forEach((d, i) => this.addPickup(d, {
      tag: 'orb', color: [PALETTE.star, PALETTE.pink, PALETTE.stardust][i],
      lift: i === 1 ? 5.0 + 0.9 : 0.9,      // the mushroom cap is 5 m tall
      onCollect: () => this.gotOrb(),
    }));

    // stardust: a ring around Blip and a column above the bounce pad
    for (let i = 0; i < 8; i++) this.dust.add(W.point(W.along(blipHome, i * 45, 2.6), 0.8));
    for (let i = 0; i < 4; i++) this.dust.add(W.point(W.along(shroom, 90, 4.2), 3 + i * 1.6));
  }

  // ------------------------------------------------------------------ story
  onArrive() {
    this.friend.wave();
    this.say([this.FRIEND('Pip! Over here! Come talk to me!')]);
  }

  async talk() {
    const f = this.friend;
    f.wave();
    if (!this.asked) {
      this.asked = true;
      f.hop();
      await this.say([
        this.FRIEND('Oh no, oh no! I lost my 3 glow orbs!'),
        this.FRIEND('Hold SHIFT and your Star Map will point the way!'),
        PIP("Don't worry, Blip. I'll find them!"),
      ]);
      this.setCounter(this.found, ORBS, { label: 'Orbs' });
    } else {
      const left = ORBS - this.found;
      this.say([this.FRIEND(`${left} more ${left === 1 ? 'orb' : 'orbs'} to find! You can do it!`)]);
    }
  }

  gotOrb() {
    this.found++;
    this.setCounter(this.found, ORBS, { label: 'Orbs' });
    this.game.ui.toast(this.found < ORBS ? `Glow Orb ${this.found}/${ORBS}!` : 'All the Glow Orbs!', 1.6);
    if (this.found >= ORBS) return this.finish();
    this.game.ui.stopTalking();
    this.say([this.found === 1 ? PIP('One glow orb!') : this.FRIEND('Just one more!')]);
  }

  finish() {
    // rescue: false keeps the test planet out of save.friends. Real planets leave it out (default true).
    this.questComplete('example', {
      rescue: false,
      lines: [this.FRIEND('My glow orbs! You found them all!'), this.FRIEND('Can I come live on your planet?'), PIP('Of course! Hop in!')],
    });
  }

  // Star Map target: Blip until you've talked, then the nearest orb.
  objective() {
    if (!this.asked) return this.friend.worldPos(1);
    return this.nearestPickup('orb');
  }

  // ?debug P: grab every orb quietly, which finishes the quest
  debugComplete() {
    const left = this.pickupsLeft('orb');
    left.forEach((p) => p.collect(true));
    if (!left.length) this.finish();
  }
}
