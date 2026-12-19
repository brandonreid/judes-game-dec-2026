// Base class for a chapter. Each chapter module default-exports a subclass.
//
// Lifecycle (driven by Game):
//   const ch = new MyChapter(game, number)
//   await ch.init()       // build the scene. Don't start gameplay yet. (loading screen is up)
//   ...title card plays while the scene renders (update() runs, input is disabled)...
//   ch.start()            // gameplay/story begins (input enabled)
//   ch.update(dt)         // every frame while not paused. dt is seconds (clamped, 0 during hit-stop)
//   ch.respawn()          // pause menu "Back to Checkpoint"
//   ch.dispose()          // leaving: free GPU stuff (base version disposes this.scene + particles)
//
// Talking to the game:
//   this.game.input / .audio / .ui        (see engine files for APIs)
//   this.complete()                       // chapter won -> next chapter (after your outro)
//   this.game.shake(0.3, 0.25)            // screen shake (intensity in world units, seconds)
//   this.game.hitStop(0.06)               // freeze gameplay for a moment
//   this.game.collectStardust(pos)        // counts + sound + HUD; pass a position for a pop burst
//   this.game.save                        // { unlocked, stardust, secrets, finished, settings }
//   this.game.unlockSecret('crown')       // saved
//   this.game.setBloom({ strength, radius, threshold })
//   this.wait(s)                          // pause-aware Promise for cutscenes; never resolves after dispose
//   this.say(lines)                       // captions (ui.say) that stop if the chapter is disposed
//   this.makePip(opts)                    // the shared hero, wearing the crown if unlocked
//   this.alive                            // false after dispose: bail out of async sequences
import * as THREE from 'three';
import { Particles, disposeTree } from './fx.js';
import { StarHero } from './StarHero.js';

export class Chapter {
  constructor(game, number) {
    this.game = game;
    this.number = number;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1200);
    this.particles = new Particles(this.scene, 1200);
    this.time = 0;
    this.alive = true;
    this.started = false;
    this._timers = [];
    // Set to true if the chapter uses mouse-look; Game handles pointer lock + "click to look" hint.
    this.usesPointerLock = false;
    // Extra pause-menu buttons: [{ act: 'galaxy', label: 'Back to Star Map', run: () => ... }]
    this.pauseMenuExtras = [];
  }

  async init() {}
  start() {}
  update(dt) {}
  respawn() {}

  /** Called by Game every frame BEFORE update(). */
  _tick(dt) {
    this.time += dt;
    for (let i = this._timers.length - 1; i >= 0; i--) {
      const t = this._timers[i];
      t.left -= dt;
      if (t.left <= 0) { this._timers.splice(i, 1); t.resolve(); }
    }
    this.particles.update(dt);
  }

  wait(seconds) {
    return new Promise((resolve) => {
      if (!this.alive) return; // never resolves
      this._timers.push({ left: seconds, resolve });
    });
  }

  async say(lines, opts) {
    if (!this.alive) return new Promise(() => {});
    await this.game.ui.say(lines, opts);
    if (!this.alive) return new Promise(() => {});
  }

  makePip(opts = {}) {
    return new StarHero({ crown: this.game.save.secrets.includes('crown'), ...opts });
  }

  complete() { if (this.alive) this.game.completeChapter(this.number); }

  dispose() {
    this.alive = false;
    this._timers.length = 0;
    this.particles.dispose();
    disposeTree(this.scene);
    this.scene.clear();
  }
}
