// The big friendly Moon: eyes that follow Pip, a mouth that talks, cheeks that puff.
// Its face looks toward -Z (back down the level at Pip).
//
//   const moon = new Moon(); scene.add(moon.group);
//   moon.update(dt, pipWorldPos)
//   moon.talking = true/false      // mouth flaps
//   moon.mood = 'smile' | 'open' | 'pucker'
//   moon.puff = 0..1               // cheeks puff (1 = scale 1.4)
import * as THREE from 'three';
import { PALETTE, toon, makeGlow, damp, clamp } from '../../engine/fx.js';

const _v = new THREE.Vector3();

export class Moon {
  constructor({ center = [0, 100, 200], radius = 20 } = {}) {
    const R = radius;
    this.radius = R;
    this.group = new THREE.Group();
    this.group.position.set(...center);
    this.face = new THREE.Group(); // turns a little toward Pip
    this.group.add(this.face);

    this.bodyMat = toon(PALETTE.moon, { emissive: PALETTE.moon, emissiveIntensity: 0.3, fog: false });
    const body = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), this.bodyMat);
    this.face.add(body);
    this.body = body;

    // craters (merged, away from the face)
    const craterMat = toon(PALETTE.moonShadow, { emissive: PALETTE.moonShadow, emissiveIntensity: 0.3, fog: false });
    const parts = [];
    const crater = new THREE.SphereGeometry(1, 16, 8);
    const spots = [[0.55, 0.62, -0.56, 2.6], [-0.7, 0.55, -0.45, 2.0], [-0.35, 0.86, -0.36, 1.5], [0.82, 0.05, -0.57, 1.8],
      [-0.84, -0.25, -0.48, 2.3], [0.3, -0.8, -0.52, 1.6], [-0.15, 0.95, 0.1, 2.4], [0.9, 0.3, 0.2, 2.2], [-0.9, 0.2, 0.3, 2.6]];
    for (const [x, y, z, r] of spots) {
      const n = new THREE.Vector3(x, y, z).normalize();
      const g = crater.clone();
      g.scale(r, r, r * 0.25);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      g.applyQuaternion(q);
      g.translate(n.x * (R - 0.1), n.y * (R - 0.1), n.z * (R - 0.1));
      parts.push(g);
    }
    const craters = new THREE.Mesh(mergeAll(parts), craterMat);
    this.face.add(craters);
    crater.dispose();

    const ink = new THREE.MeshBasicMaterial({ color: PALETTE.ink, fog: false });
    const white = new THREE.MeshBasicMaterial({ color: 0xcfd4ea, fog: false });
    const pink = new THREE.MeshBasicMaterial({ color: 0xff9fb8, fog: false });
    this._mats = [ink, white, pink];

    // put a group on the sphere surface, local +Z pointing outward
    const onSurface = (dx, dy, out = 0) => {
      const n = new THREE.Vector3(dx, dy, -1).normalize();
      const grp = new THREE.Group();
      grp.position.copy(n).multiplyScalar(R + out);
      grp.lookAt(n.clone().multiplyScalar(R * 3));
      this.face.add(grp);
      return grp;
    };

    // eyes
    this.eyes = [];
    const scleraGeo = new THREE.SphereGeometry(3.3, 24, 16);
    const pupilGeo = new THREE.SphereGeometry(2.0, 20, 12);
    const shineGeo = new THREE.SphereGeometry(0.55, 10, 8);
    for (const side of [-1, 1]) {
      const eye = onSurface(side * 0.34, 0.26, -0.6);
      const sclera = new THREE.Mesh(scleraGeo, white);
      sclera.scale.set(1, 1.2, 0.42);
      const pupil = new THREE.Group();
      const pm = new THREE.Mesh(pupilGeo, ink);
      pm.scale.set(1, 1.15, 0.4);
      const shine = new THREE.Mesh(shineGeo, white);
      shine.position.set(0.6, 0.75, 0.6);
      pupil.add(pm, shine);
      pupil.position.z = 1.0;
      eye.add(sclera, pupil);
      this.eyes.push({ eye, pupil });
    }

    // mouth: smile (torus arc), open "O" (disc + tongue), pucker (small ring for blowing)
    this.mouth = onSurface(0, -0.3, -0.2);
    this.smile = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.55, 8, 24, Math.PI), ink);
    this.smile.rotation.z = Math.PI;
    this.smile.position.y = 1.2;
    this.open = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), ink);
    const tongue = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), pink);
    tongue.position.set(0, -1.2, 0.05);
    tongue.scale.y = 0.6;
    this.open.add(hole, tongue);
    this.open.position.z = 0.3;
    this.pucker = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.45, 8, 20), ink);
    this.pucker.position.z = 0.4;
    this.mouth.add(this.smile, this.open, this.pucker);

    // cheeks
    this.cheeks = [];
    const cheekGeo = new THREE.SphereGeometry(2.6, 20, 12);
    for (const side of [-1, 1]) {
      const c = onSurface(side * 0.56, -0.14, -0.7);
      const m = new THREE.Mesh(cheekGeo, new THREE.MeshBasicMaterial({ color: 0xffa0bd, transparent: true, opacity: 0.85, fog: false }));
      m.scale.set(1, 0.75, 0.45);
      c.add(m);
      this.cheeks.push(c);
    }

    // halo
    this.halo = makeGlow(PALETTE.moon, R * 5.2, 0.32);
    this.halo.material.fog = false;
    this.halo.renderOrder = -1;
    this.group.add(this.halo);

    this.talking = false;
    this.mood = 'smile';
    this.puff = 0;
    this._puff = 0;
    this._blink = 3;
    this._t = 0;
    this._yaw = 0; this._pitch = 0;
    this._mouthOpen = 0;
  }

  /** World position of the mouth (for the wind cone). */
  mouthWorld(target = new THREE.Vector3()) { return this.mouth.getWorldPosition(target); }

  update(dt, pip) {
    this._t += dt;
    // turn the face a little toward Pip
    if (pip) {
      _v.copy(pip).sub(this.group.position);
      const yaw = clamp(Math.atan2(_v.x, -_v.z) * -1, -0.3, 0.3);
      const pitch = clamp(Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -0.5, 0.25);
      this._yaw = damp(this._yaw, yaw, 2, dt);
      this._pitch = damp(this._pitch, pitch * 0.5, 2, dt);
      this.face.rotation.set(this._pitch, this._yaw, 0);
      // pupils
      for (const { eye, pupil } of this.eyes) {
        eye.updateWorldMatrix(true, false);
        const l = eye.worldToLocal(_v.copy(pip));
        l.normalize();
        pupil.position.x = damp(pupil.position.x, clamp(l.x * 3.2, -1.4, 1.4), 8, dt);
        pupil.position.y = damp(pupil.position.y, clamp(l.y * 3.2, -1.6, 1.6), 8, dt);
      }
    }
    // blink
    this._blink -= dt;
    const closed = this._blink < 0.13;
    for (const { eye } of this.eyes) eye.scale.y = damp(eye.scale.y, closed ? 0.12 : 1, 30, dt);
    if (this._blink < 0) this._blink = 2.5 + Math.random() * 3;

    // mouth
    const wantOpen = this.mood === 'open' ? 1 : this.talking ? 0.35 + 0.65 * Math.abs(Math.sin(this._t * 9)) : 0;
    this._mouthOpen = damp(this._mouthOpen, wantOpen, 18, dt);
    const o = this._mouthOpen;
    this.open.visible = o > 0.05 && this.mood !== 'pucker';
    this.open.scale.set(0.8 + o * 0.3, Math.max(0.05, o), 1);
    this.smile.visible = !this.open.visible && this.mood !== 'pucker';
    this.pucker.visible = this.mood === 'pucker';

    // cheeks
    this._puff = damp(this._puff, this.puff, 6, dt);
    const s = 1 + this._puff * 0.4;
    for (const c of this.cheeks) { c.scale.setScalar(s); c.position.setLength(this.radius - 0.7 + this._puff * 1.2); }
    this.body.scale.setScalar(1 + this._puff * 0.04);
    this.halo.material.opacity = 0.3 + Math.sin(this._t * 0.8) * 0.03;
  }

  dispose() {
    for (const m of this._mats) m.dispose();
  }
}

// tiny local merge (all inputs share the same attribute layout)
function mergeAll(geos) {
  let count = 0;
  const parts = geos.map((g) => { const n = g.index ? g.toNonIndexed() : g; count += n.attributes.position.count; return n; });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  for (const g of geos) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
