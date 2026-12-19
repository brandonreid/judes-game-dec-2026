// Pip, the hero: a chubby glowing 5-point star with big eyes. Shared by every chapter.
//
//   const hero = new StarHero({ light: true, size: 1, crown: game.save.secrets.includes('crown') });
//   (or the shortcut: chapter.makePip(opts), which reads the crown from the save for you)
//   scene.add(hero.group);           // group origin = feet (bottom point of the star)
//   hero.group.position.copy(pos);   // you own position
//   hero.group.rotation.y = yaw;     // facing: local +Z is "forward"
//   hero.update(dt, { speed, grounded, vy });  // animation only (bob, waddle, squash recovery, blink)
//   hero.squash(0.35)   // landing squash; negative = stretch (jump)
//   hero.spin()         // quick cartwheel (double jump, celebrate)
//   hero.setGlow(0..1)  // 1 = full shine, 0.15 = dim sneaking
//   hero.setMood('happy' | 'worried' | 'determined')
//   hero.flash()        // brief white flash (hit / power-up)
//   hero.height         // world units tall (= size)
//   hero.setShadow(groundY | null)  // dark blob disc projected on the ground below Pip (null hides it)
//   hero.setCrown(true)  // the Chapter 4 secret
import * as THREE from 'three';
import { PALETTE, makeGlow, damp } from './fx.js';

function starShape(outer = 0.5, inner = 0.25, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}

// Toon "matcap" (lighting baked into a little texture): Pip looks the same gold in every
// scene and isn't blown out by its own point light.
let _pipMatcap = null;
function pipMatcap() {
  if (_pipMatcap) return _pipMatcap;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d9821a'; g.fillRect(0, 0, 256, 256);
  const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  disc(128, 128, 128, '#e8961f');
  disc(116, 112, 112, '#ffc93a');
  disc(104, 96, 78, '#ffdc5c');
  disc(84, 72, 26, '#fff6c8');
  _pipMatcap = new THREE.CanvasTexture(c);
  _pipMatcap.colorSpace = THREE.SRGBColorSpace;
  return _pipMatcap;
}

export class StarHero {
  constructor({ light = true, lightDistance = 8, color = PALETTE.star, size = 1, crown = false, shadow = true } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Pip';
    this.scaler = new THREE.Group();     // uniform size
    this.scaler.scale.setScalar(size);
    this.group.add(this.scaler);
    this.pivot = new THREE.Group();      // squash/stretch + tilt happens here
    this.body = new THREE.Group();       // spin happens here
    this.scaler.add(this.pivot);
    this.pivot.add(this.body);
    this.pivot.position.y = 0.5;         // star center
    this.size = size;
    this.height = size;

    const geo = new THREE.ExtrudeGeometry(starShape(0.55, 0.27), {
      depth: 0.16, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 3, curveSegments: 4,
    });
    geo.translate(0, 0, -0.08);
    geo.computeVertexNormals();
    this.bodyMat = new THREE.MeshMatcapMaterial({ matcap: pipMatcap(), color: 0xffffff });
    this._baseColor = new THREE.Color(0xffffff);
    this.mesh = new THREE.Mesh(geo, this.bodyMat);
    this.mesh.castShadow = true;
    this.body.add(this.mesh);

    // face (on the +Z side)
    const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeBlack = new THREE.MeshBasicMaterial({ color: PALETTE.ink });
    const blushMat = new THREE.MeshBasicMaterial({ color: PALETTE.pink, transparent: true, opacity: 0.7 });
    this.eyes = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.12, 0.06, 0.2);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), eyeBlack);
      pupil.scale.set(0.85, 1.2, 0.5);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeWhite);
      shine.position.set(0.025, 0.04, 0.035);
      eye.add(pupil, shine);
      this.body.add(eye);
      this.eyes.push(eye);
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), blushMat);
      blush.position.set(side * 0.2, -0.05, 0.19);
      blush.scale.y = 0.6;
      this.body.add(blush);
    }
    // smile
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI), eyeBlack);
    this.mouth.position.set(0, -0.05, 0.2);
    this.mouth.rotation.z = Math.PI;
    this.body.add(this.mouth);

    // glow
    this.glow = makeGlow(PALETTE.starGlow, 2.6, 0.55);
    this.glow.position.y = 0.5;
    this.scaler.add(this.glow);
    this.light = null;
    if (light) {
      this.light = new THREE.PointLight(PALETTE.starGlow, 4, lightDistance, 1.6);
      this.light.position.set(0, 1.1, 0.4);
      this.scaler.add(this.light);
      this._lightBase = 4;
    }

    // blob shadow (lives in the group, counter-offset to sit on the ground)
    this.shadow = null;
    if (shadow) {
      this.shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.42 * size, 20),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.position.y = 0.02;
      this.shadow.renderOrder = 1;
      this.group.add(this.shadow);
    }

    // crown (secret)
    this.crown = new THREE.Group();
    const gold = new THREE.MeshToonMaterial({ color: 0xffc400, emissive: 0x7a4b00, emissiveIntensity: 0.6 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.1, 10, 1, true), gold);
    band.material.side = THREE.DoubleSide;
    this.crown.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 5), gold);
      spike.position.set(Math.cos(a) * 0.14, 0.09, Math.sin(a) * 0.14);
      this.crown.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
    gem.position.set(0, 0.02, 0.15);
    this.crown.add(gem);
    this.crown.position.set(0, 0.6, 0);
    this.crown.rotation.z = 0.15;
    this.crown.visible = crown;
    this.body.add(this.crown);

    this._glow = 1; this._glowTarget = 1;
    this._squash = 0; this._squashVel = 0;
    this._spin = 0;
    this._blinkT = 2 + Math.random() * 2;
    this._walkT = 0;
    this._flash = 0;
    this._tilt = 0;
  }

  squash(amount = 0.3) { this._squashVel -= amount * 14; }
  spin() { this._spin = Math.PI * 2; }
  flash() { this._flash = 1; }

  setCrown(on) { this.crown.visible = !!on; }

  /** Put the blob shadow on the ground at world height groundY (null = hide). Call after positioning group. */
  setShadow(groundY) {
    if (!this.shadow) return;
    if (groundY === null || groundY === undefined) { this.shadow.visible = false; return; }
    const h = this.group.position.y - groundY;
    this.shadow.visible = h < 25;
    this.shadow.position.y = -h + 0.03;
    const k = Math.max(0.35, 1 - h * 0.06);
    this.shadow.scale.setScalar(k);
    this.shadow.material.opacity = 0.45 * k;
  }

  setGlow(v) { this._glowTarget = Math.max(0, Math.min(1, v)); }
  get glowLevel() { return this._glow; }

  setMood(mood) {
    const m = this.mouth;
    if (mood === 'worried') { m.rotation.z = 0; m.position.y = -0.09; m.scale.set(0.8, 0.6, 1); }
    else if (mood === 'determined') { m.rotation.z = Math.PI; m.position.y = -0.06; m.scale.set(1.2, 0.4, 1); }
    else { m.rotation.z = Math.PI; m.position.y = -0.05; m.scale.set(1, 1, 1); }
  }

  update(dt, { speed = 0, grounded = true, vy = 0 } = {}) {
    // glow
    this._glow = damp(this._glow, this._glowTarget, 8, dt);
    const g = this._glow;
    // dim = darker body; flash = over-bright (blooms white)
    const b = 0.55 + g * 0.45 + this._flash * 1.5;
    this.bodyMat.color.setRGB(b, b, b * (0.9 + g * 0.1));
    this.glow.material.opacity = 0.06 + g * 0.3;
    this.glow.scale.setScalar(1.2 + g * 1.3 + Math.sin(performance.now() * 0.004) * 0.08);
    if (this.light) this.light.intensity = this._lightBase * (0.15 + g * 0.85);
    this._flash = Math.max(0, this._flash - dt * 4);

    // squash spring
    const k = 180, d = 14;
    this._squashVel += (-k * this._squash - d * this._squashVel) * dt;
    this._squash += this._squashVel * dt;
    let sy = 1 + this._squash;
    // airborne stretch by vertical speed
    if (!grounded) sy += Math.max(-0.15, Math.min(0.2, vy * 0.012));
    const sxz = 1 / Math.sqrt(Math.max(0.4, sy));
    this.pivot.scale.set(sxz, sy, sxz);

    // walk waddle + bob
    if (grounded && speed > 0.2) {
      this._walkT += dt * (6 + speed * 1.4);
      this.pivot.position.y = 0.5 + Math.abs(Math.sin(this._walkT)) * 0.08 * Math.min(1, speed / 4);
      this._tilt = damp(this._tilt, Math.sin(this._walkT) * 0.18 * Math.min(1, speed / 4), 20, dt);
    } else {
      this.pivot.position.y = damp(this.pivot.position.y, 0.5 + (grounded ? Math.sin(performance.now() * 0.003) * 0.02 : 0), 10, dt);
      this._tilt = damp(this._tilt, 0, 10, dt);
    }
    this.pivot.rotation.z = this._tilt;
    // lean forward when running fast
    this.pivot.rotation.x = damp(this.pivot.rotation.x, Math.min(0.25, speed * 0.03), 8, dt);

    // spin (cartwheel around forward axis looks great for a star)
    if (this._spin > 0) {
      const step = Math.min(this._spin, dt * 16);
      this._spin -= step;
      this.body.rotation.z += step;
    } else {
      this.body.rotation.z = damp(this.body.rotation.z % (Math.PI * 2), 0, 12, dt);
    }

    // blink
    this._blinkT -= dt;
    const blinking = this._blinkT < 0.12;
    for (const e of this.eyes) e.scale.y = blinking ? 0.15 : 1;
    if (this._blinkT < 0) this._blinkT = 2 + Math.random() * 3;
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}
