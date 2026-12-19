// Engine example + placeholder chapter. Shows the intended use of the shared engine:
// Chapter base, Pip, CharacterController + FollowCamera, Stardust, particles, captions, checkpoints.
// Chapter developers: copy patterns from here. (Press Enter at the gold pad to "win".)
import * as THREE from 'three';
import { Chapter } from '../engine/Chapter.js';
import { CharacterController, FollowCamera, boxCollider } from '../engine/ThirdPerson.js';
import { Stardust } from '../engine/Stardust.js';
import { PALETTE, toon, makeSkyDome, makeStarfield, glowMat } from '../engine/fx.js';

export default class SandboxChapter extends Chapter {
  async init() {
    this.usesPointerLock = true;
    const s = this.scene;
    s.add(makeSkyDome(PALETTE.night, PALETTE.twilight), makeStarfield(1500, 450));
    s.add(new THREE.HemisphereLight(0xb8c4ff, 0x1b1f5e, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(5, 10, 3);
    s.add(sun);

    this.colliders = [];
    const box = (x, y, z, w, h, d, color, extra) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
      m.position.set(x, y + h / 2, z);
      s.add(m);
      const c = boxCollider(m, extra);
      this.colliders.push(c);
      return { mesh: m, col: c };
    };
    box(0, -1, 0, 40, 1, 40, PALETTE.grass);
    box(4, 0, -4, 3, 1, 3, PALETTE.wood);
    box(8, 0, -8, 3, 2.2, 3, PALETTE.wood);
    box(12, 0, -12, 3, 3.6, 3, PALETTE.wood);
    box(-5, 0, -3, 2.5, 0.4, 2.5, PALETTE.bounce, { bounce: 16 });
    for (let i = 0; i < 5; i++) box(-8 - i * 0.0, 0, 2 + i * 0.6, 3, 0.3 * (i + 1), 0.6, PALETTE.houseWall); // stairs
    this.mover = box(0, 3, -14, 3, 0.5, 3, PALETTE.cloud);
    this.mover.col.delta = new THREE.Vector3();
    this.goal = box(0, 0, 10, 2, 0.3, 2, PALETTE.star);

    this.pip = this.makePip();
    s.add(this.pip.group);
    this.checkpoint = new THREE.Vector3(0, 0, 4);
    this.ctrl = new CharacterController({ position: this.checkpoint, colliders: this.colliders, glideFallSpeed: 2.5 });
    this.cam = new FollowCamera(this.camera, this.game.input, { distance: 7 });
    this.cam.snap(this.ctrl.position, Math.PI);
    this.ctrl.facing = Math.PI;
    this.ctrl.controlsEnabled = false;

    this.dust = new Stardust(this);
    this.dust.arc(new THREE.Vector3(4, 1.6, -4), new THREE.Vector3(12, 4.4, -12), 8, 2.5);
    this.dust.line(new THREE.Vector3(-3, 0.6, 4), new THREE.Vector3(3, 0.6, 4), 5);
  }

  async start() {
    this.ctrl.controlsEnabled = true;
    this.game.ui.hud.set('tl', '<span class="pill">Engine Sandbox</span>');
    await this.say([{ who: 'Pip', text: 'This is the test playground!' }, 'Stand on the gold pad and press Enter to finish.']);
  }

  respawn() { this.ctrl.teleport(this.checkpoint); }

  update(dt) {
    const g = this.game, t = this.time;
    // moving platform: compute delta BEFORE controller update
    const p = this.mover.mesh.position;
    const nx = Math.sin(t * 0.8) * 5;
    this.mover.col.delta.set(nx - p.x, 0, 0);
    p.x = nx;
    this.mover.col.box.setFromObject(this.mover.mesh);

    const ev = this.ctrl.update(dt, g.input, this.cam.yaw);
    if (ev.jumped) { g.audio.sfx('jump'); this.pip.squash(-0.25); }
    if (ev.doubleJumped) { g.audio.sfx('doubleJump'); this.pip.spin(); this.particles.burst(this.ctrl.position, { count: 12, color: PALETTE.starGlow, speed: 3 }); }
    if (ev.landed && ev.landSpeed > 4) { g.audio.sfx('land'); this.pip.squash(Math.min(0.4, ev.landSpeed * 0.03)); this.particles.burst(this.ctrl.position, { count: 8, color: 0xffffff, speed: 2, size: 0.3, life: 0.4 }); }
    if (ev.bounced) { g.audio.sfx('boost'); this.pip.squash(-0.4); }
    if (this.ctrl.position.y < -15) { g.audio.sfx('hit'); this.respawn(); }

    this.cam.update(dt, this.ctrl.position, this.ctrl);
    this.pip.group.position.copy(this.ctrl.position);
    this.pip.group.rotation.y = this.ctrl.facing;
    this.pip.setGlow(g.input.isDown('Shift') ? 0.15 : 1);
    this.pip.update(dt, { speed: this.ctrl.horizontalSpeed, grounded: this.ctrl.grounded, vy: this.ctrl.velocity.y });
    this.pip.setShadow(this.ctrl.groundBelow());
    if (this.ctrl.horizontalSpeed > 2 && Math.random() < dt * 20) this.particles.emit(this.pip.group.position.clone().setY(this.ctrl.position.y + 0.5), { size: 0.25, life: 0.5, color: PALETTE.starGlow });

    this.dust.update(dt, this.pip.group.position.clone().setY(this.ctrl.position.y + 0.5));

    if (this.ctrl.ground === this.goal.col && g.input.pressed('Action')) {
      g.audio.sfx('win');
      this.complete();
    }
  }
}
