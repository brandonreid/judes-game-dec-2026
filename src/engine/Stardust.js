// Stardust: the light optional collectible in every chapter (cyan sparkly bits).
// One InstancedMesh, so hundreds cost one draw call.
//
//   this.dust = new Stardust(this, [new Vector3(1,1,0), ...]);   // chapter = `this`
//   this.dust.add(pos)                         // more later
//   this.dust.line(from, to, n)                // n pieces in a line (paths/trails)
//   this.dust.arc(from, to, n, height)         // n pieces in a jump arc
//   // every frame:
//   this.dust.update(dt, pipCenterWorldPos, 0.9)  // spins + collects within radius; returns # collected this frame
//   this.dust.remaining / this.dust.total
import * as THREE from 'three';
import { PALETTE, glowMat } from './fx.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export class Stardust {
  constructor(chapter, positions = [], { size = 0.28, max = 200, color = PALETTE.stardust } = {}) {
    this.chapter = chapter;
    this.size = size;
    this.max = max;
    this.items = [];
    const geo = new THREE.OctahedronGeometry(size, 0);
    this.mesh = new THREE.InstancedMesh(geo, glowMat(color, 1.25), max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    chapter.scene.add(this.mesh);
    for (const p of positions) this.add(p);
    this.time = Math.random() * 10;
  }

  get total() { return this.items.length; }
  get remaining() { return this.items.filter((i) => !i.taken).length; }

  add(pos) {
    if (this.items.length >= this.max) return;
    this.items.push({ pos: pos.clone(), taken: false, phase: Math.random() * Math.PI * 2, pop: 0 });
    this.mesh.count = this.items.length;
  }

  line(from, to, n) {
    for (let i = 0; i < n; i++) this.add(new THREE.Vector3().lerpVectors(from, to, n === 1 ? 0.5 : i / (n - 1)));
  }

  arc(from, to, n, height = 2) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      p.y += Math.sin(t * Math.PI) * height;
      this.add(p);
    }
  }

  update(dt, pip, radius = 0.9) {
    this.time += dt;
    let got = 0;
    const r2 = radius * radius;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.taken && pip && it.pos.distanceToSquared(pip) < r2) {
        it.taken = true;
        it.pop = 0.18;
        got++;
        this.chapter.game.collectStardust(it.pos);
      }
      let scale;
      if (it.taken) {
        it.pop = Math.max(0, it.pop - dt);
        scale = it.pop > 0 ? 1 + (0.18 - it.pop) * 8 : 0;
      } else {
        scale = 1 + Math.sin(this.time * 4 + it.phase) * 0.15;
      }
      _e.set(0, this.time * 2.5 + it.phase, 0.4);
      _q.setFromEuler(_e);
      _s.setScalar(scale);
      _m.compose(it.pos, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    return got;
  }
}
