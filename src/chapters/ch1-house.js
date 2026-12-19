// Chapter 1: The Great House Escape (stealth).
// Pip sneaks from the fireplace to the cat flap past Mr. Pickles and Sweepy the robot vacuum.
// House: 30 x 12 m on XZ, rooms along +X (living 0-10, kitchen 10-20, hallway 20-30).
// The camera looks from +Z (south) toward -Z, so W = up the screen = -Z, and rooms go left -> right.
import * as THREE from 'three';
import { Chapter } from '../engine/Chapter.js';
import { CharacterController } from '../engine/ThirdPerson.js';
import { Stardust } from '../engine/Stardust.js';
import { PALETTE, toon, glowMat, makeGlow, makeSkyDome, makeStarfield, damp, dampAngle, clamp, lerp, rand } from '../engine/fx.js';
import { makeUFO } from './shared/Zib.js';
import { StaticBuilder, plankTexture, tileTexture, rugTexture, makePool, disposeTextTextures } from './ch1/props.js';
import { Watcher, deg } from './ch1/Watcher.js';
import { makePickles, makeSweepy, makeMoon } from './ch1/characters.js';

const CAM_YAW = 0;
const CAM_OFFSET = new THREE.Vector3(0, 9.0, 5.6);
const WALL_H = 1.5;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const CHECKPOINTS = [
  { x: 0.6, z: 5.8, facing: Math.PI / 2 },   // 0: fireplace
  { x: 10.9, z: 1.6, facing: Math.PI / 2 },  // 1: kitchen door
  { x: 21.0, z: 10.4, facing: Math.PI / 2 }, // 2: hallway door
];
// kitchen patrol corners around the island (x 14-16, z 4-8)
const K = { SW: [12.6, 9.4], NW: [12.6, 2.6], NE: [17.4, 2.6], SE: [17.4, 9.4] };
const E = Math.PI / 2, S = 0, W = -Math.PI / 2, N = Math.PI; // facings: east/south/west/north
const PATROL = [
  { walk: K.NW }, { scan: 1.5, base: E },
  { walk: K.NE }, { fridge: 3, base: N }, { scan: 1.5, base: S },
  { walk: K.SE }, { scan: 1.5, base: W },
  { walk: K.SW }, { scan: 1.5, base: N },
];
const WALK_TO_KITCHEN = [[7, 4.4], [9.0, 9.2], [10.0, 9.9], [11.2, 9.5], [12.6, 9.4]];
const PEEK = { closed: 6, opening: 0.4, open: 4 };
const EYE_SVG = {
  open: '<svg width="38" height="22" viewBox="0 0 38 22" style="vertical-align:-4px"><path d="M2 11 Q19 -6 36 11 Q19 28 2 11Z" fill="#fff" stroke="#0b1033" stroke-width="2"/><circle cx="19" cy="11" r="6" fill="COL"/><circle cx="19" cy="11" r="2.6" fill="#0b1033"/></svg>',
  half: '<svg width="38" height="22" viewBox="0 0 38 22" style="vertical-align:-4px"><path d="M2 11 Q19 -6 36 11 Q19 28 2 11Z" fill="#fff" stroke="#0b1033" stroke-width="2"/><circle cx="19" cy="12" r="6" fill="COL"/><circle cx="19" cy="12" r="2.6" fill="#0b1033"/><path d="M2 11 Q19 -6 36 11 Z" fill="#7d86b8" stroke="#0b1033" stroke-width="2"/></svg>',
  closed: '<svg width="38" height="22" viewBox="0 0 38 22" style="vertical-align:-4px"><path d="M3 9 Q19 22 35 9" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M10 15 l-3 5 M19 17 v5 M28 15 l3 5" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>',
};
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const easeOutBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

export default class HouseChapter extends Chapter {
  async init() {
    const s = this.scene;
    s.background = new THREE.Color(PALETTE.night);
    this.colliders = [];
    this.blockers = [];
    this.hides = [];
    this.pools = [];
    this.fadeables = [];
    this._tweens = [];
    this._extraDispose = [];
    this.mode = 'intro';
    this.catches = [0, 0, 0];
    this.cp = 0;
    this.roomReached = 0;
    this.hintDone = false;
    this.stepT = 0;
    this.saidFridge = false;
    this.saidPeek = false;

    // ---- lights (4 + Pip's)
    s.add(new THREE.HemisphereLight(0xa8b8ff, 0x2a2350, 1.9));
    const moonLight = new THREE.DirectionalLight(0xc6d0ff, 1.1);
    moonLight.position.set(-6, 12, 8);
    s.add(moonLight);
    this.lampLight = new THREE.PointLight(PALETTE.lamp, 7, 7, 1.4);
    this.lampLight.position.set(1.0, 1.6, 9.8);
    this.fridgeLight = new THREE.PointLight(0xdff3ff, 0, 6, 1.4);
    this.fridgeLight.position.set(17.3, 1.1, 1.8);
    s.add(this.lampLight, this.fridgeLight);

    // sky for the outro (cheap)
    this.sky = makeSkyDome(PALETTE.night, PALETTE.twilight, 400);
    this.stars = makeStarfield(1400, 380, { size: 1.8, minY: 0.05 });
    s.add(this.sky, this.stars);

    this._buildHouse();
    this._buildYard();

    // ---- Pip
    this.pip = this.makePip({ size: 0.6, lightDistance: 5 });
    s.add(this.pip.group);
    this.pip.group.visible = false;
    const c0 = CHECKPOINTS[0];
    this.ctrl = new CharacterController({
      position: V(c0.x, 0, c0.z), colliders: this.colliders,
      radius: 0.2, height: 0.6, walkSpeed: 5, accel: 60, decel: 70,
      maxJumps: 1, jumpVelocity: 7.2, gravity: -32, stepHeight: 0.1,
    });
    this.ctrl.facing = c0.facing;
    this.ctrl.controlsEnabled = false;
    this.pipInfo = { x: 0, z: 0, hidden: false, dim: false, inLamp: false, hideSpot: null };
    this._dimK = 1;

    // ---- watchers + characters
    this.pickles = makePickles();
    s.add(this.pickles.group);
    this.sweepy = makeSweepy();
    s.add(this.sweepy.group);
    this.wPickles = new Watcher(s, { name: 'Mr. Pickles', range: 8, halfAngle: deg(35), dimFactor: 0.45, seesDim: true, indicatorSize: 0.95 });
    this.wSweepy = new Watcher(s, { name: 'Sweepy', range: 3, halfAngle: deg(45), seesDim: false, indicatorSize: 0.6, rays: 20 });
    this.watchers = [this.wPickles, this.wSweepy];
    this.pk = { mode: 'chair', t: 0, x: 7, z: 3.3, facing: 0, step: 0, stepT: 0, walking: false, path: null, pathI: 0 };
    this.sw = { z: 1.5, dir: 1, facing: 0, turning: 0 };
    this._resetRoom(0);
    this._resetSweepy();

    // ---- stardust (25)
    this.dust = new Stardust(this, [
      // living room (8)
      V(1.0, 0.45, 8.9), V(1.9, 0.45, 10.2), V(5.6, 0.45, 9.7), V(8.6, 0.45, 9.5),
      V(3.5, 0.35, 4.7), V(4.4, 0.45, 1.3), V(6.2, 0.45, 1.2), V(8.2, 0.45, 1.3),
      // kitchen (9)
      V(11.4, 0.45, 4.0), V(11.4, 0.45, 6.0), V(11.4, 0.45, 8.0), V(15.0, 0.45, 3.0), V(15.0, 0.45, 9.0),
      V(18.6, 0.45, 4.5), V(18.6, 0.45, 8.2), V(12.3, 0.4, 10.7), V(14.6, 0.35, 0.6),
      // hallway (8)
      V(22.6, 0.45, 8.4), V(23.6, 0.45, 6.0), V(25.0, 0.45, 6.0), V(25.5, 0.45, 3.2),
      V(27.4, 0.45, 4.2), V(28.6, 0.45, 6.0), V(27.6, 0.5, 8.6), V(26.4, 0.45, 10.6),
    ], { size: 0.2 });

    // ---- camera
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.camTarget = V(c0.x, 0, c0.z);
    this.camMode = 'follow';
    this._placeCamera(1);

    // white flash overlay (caught)
    this.flashEl = document.createElement('div');
    Object.assign(this.flashEl.style, { position: 'absolute', inset: '0', background: '#fff', opacity: '0', pointerEvents: 'none' });
    this.game.ui.root.appendChild(this.flashEl);
  }

  // =================================================================== level
  _solid(x0, z0, x1, z1, y0 = 0, y1 = WALL_H, { blocker = false } = {}) {
    const c = { box: new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)) };
    this.colliders.push(c);
    let r = null;
    if (blocker) { r = { x0, z0, x1, z1 }; this.blockers.push(r); }
    return { col: c, rect: r };
  }

  _buildHouse() {
    const s = this.scene;
    const b = new StaticBuilder();
    this.builder = b;
    const wallMat = PALETTE.houseWall, capMat = 0x8d9ad8;
    const wall = (x0, z0, x1, z1, visH = WALL_H) => {
      b.boxMinMax(x0, 0, z0, x1, visH - 0.06, z1, wallMat);
      b.boxMinMax(x0 - 0.02, visH - 0.06, z0 - 0.02, x1 + 0.02, visH, z1 + 0.02, capMat);
      this._solid(x0, z0, x1, z1, 0, WALL_H, { blocker: true });
    };

    // floor slab + collider
    this._solid(-60, -60, 90, 70, -1, 0);
    b.boxMinMax(-0.4, -0.35, -0.4, 30.4, 0, 12.4, 0x3b3552);
    const floor = (x0, z0, x1, z1, tex) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), toon(0xffffff, { map: tex }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, 0.002, (z0 + z1) / 2);
      s.add(m);
      this._extraDispose.push(tex);
    };
    floor(0, 0, 10, 12, plankTexture('#7a5340', '#4d3326', [5, 6]));
    floor(10, 0, 20, 12, tileTexture('#8796c4', '#6d7aab', [8.3, 10]));
    floor(20, 0, 30, 12, plankTexture('#8a6448', '#56392a', [5, 6]));

    // ---- walls (north full, south cut low = dollhouse front)
    wall(-0.15, -0.15, 30.15, 0.15);
    wall(-0.15, 11.85, 30.15, 12.15, 0.32);
    wall(-0.15, 0.15, 0.15, 11.85);
    wall(9.85, 0.15, 10.15, 0.6); wall(9.85, 2.6, 10.15, 9.3); wall(9.85, 11.5, 10.15, 11.85, 0.32);
    wall(19.85, 0.15, 20.15, 1.2); wall(19.85, 3.0, 20.15, 9.3); wall(19.85, 11.5, 20.15, 11.85, 0.32);
    wall(29.85, 0.15, 30.15, 4.8); wall(29.85, 7.2, 30.15, 11.85);
    // door thresholds (little mats show the way)
    b.boxMinMax(9.7, 0, 0.7, 10.3, 0.03, 2.5, 0xc9a27a);
    b.boxMinMax(9.7, 0, 9.4, 10.3, 0.03, 11.4, 0xc9a27a);
    b.boxMinMax(19.7, 0, 9.4, 20.3, 0.03, 11.4, 0xc9a27a);
    // wall pictures (north wall, inner face)
    for (const [x, col] of [[1.6, 0xffd23f], [6.0, 0x4ecdc4], [12.2, 0xff8fb1], [22.0, 0x9b5de5], [28.2, 0x7be07b]]) {
      b.boxMinMax(x - 0.45, 0.65, 0.15, x + 0.45, 1.3, 0.2, 0xe8d2a6);
      b.boxMinMax(x - 0.36, 0.72, 0.19, x + 0.36, 1.23, 0.22, col);
    }

    this._buildLivingRoom(b);
    this._buildKitchen(b);
    this._buildHallway(b);
    b.build(s);
  }

  _buildLivingRoom(b) {
    const s = this.scene;
    const brick = 0xa4503f, darkWood = 0x5e3b27, wood = PALETTE.wood;
    // fireplace (west wall, z 6), opening faces east. Thin low pillars so the camera sees inside.
    b.boxMinMax(0.15, 0, 4.6, 0.35, 1.45, 7.4, brick);
    b.boxMinMax(0.15, 0, 4.6, 1.0, 1.0, 4.9, brick);
    b.boxMinMax(0.15, 0, 7.1, 1.0, 1.0, 7.4, brick);
    b.boxMinMax(0.82, 0.82, 4.9, 1.0, 1.0, 7.1, brick);          // lintel (front only: open top = dollhouse cut)
    b.boxMinMax(0.82, 1.0, 4.45, 1.18, 1.1, 7.55, darkWood);      // mantel shelf
    b.boxMinMax(0.1, 1.0, 4.45, 0.82, 1.06, 4.9, darkWood);
    b.boxMinMax(0.1, 1.0, 7.1, 0.82, 1.06, 7.55, darkWood);
    b.boxMinMax(0.35, 0, 4.9, 0.4, 0.82, 7.1, 0x1d1730);       // sooty back
    b.boxMinMax(0.35, 0, 4.7, 1.6, 0.04, 7.3, 0x56506b);       // hearth stone
    b.sphere(0.6, 0.02, 6.2, 0.3, 0x77728a, [1.2, 0.35, 1.5]); // ash pile
    for (const z of [5.5, 6.5]) { b.boxMinMax(0.45, 0.04, z - 0.03, 0.75, 0.12, z + 0.03, 0x3a3550); } // grate
    this._solid(0.15, 4.6, 0.35, 7.4);
    this._solid(0.15, 4.6, 1.0, 4.9);
    this._solid(0.15, 7.1, 1.0, 7.4);
    this.hides.push({ x0: 0.3, z0: 4.9, x1: 1.05, z1: 7.1, name: 'fireplace' });
    this.embers = makeGlow(0xff7a2a, 1.4, 0.5);
    this.embers.position.set(0.6, 0.2, 6.2);
    s.add(this.embers);
    // little things on the mantel
    b.cyl(0.45, 1.06, 4.68, 0.08, 0.1, 0.25, 0x4ecdc4);
    b.cyl(0.45, 1.06, 7.32, 0.1, 0.1, 0.18, 0xff8fb1);

    // armchair at (7, 3.2) facing +Z (toward the TV)
    const chair = 0xb33c4a, chairDark = 0x8a2a38;
    b.boxMinMax(6.3, 0, 2.55, 7.7, 0.45, 3.95, chairDark);
    b.boxMinMax(6.35, 0.45, 2.75, 7.65, 0.58, 3.95, chair);
    b.boxMinMax(6.3, 0, 2.3, 7.7, 1.5, 2.75, chair);
    b.boxMinMax(6.1, 0, 2.3, 6.42, 0.82, 3.95, chairDark);
    b.boxMinMax(7.58, 0, 2.3, 7.9, 0.82, 3.95, chairDark);
    this._solid(6.1, 2.3, 7.9, 3.95, 0, 1.5);
    // side table with a mug
    b.boxMinMax(8.2, 0, 2.7, 8.9, 0.62, 3.4, wood);
    // the Jar of Shiny Things (where Pip would end up!)
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 16), toon(0xbfe6ff, { transparent: true, opacity: 0.35, depthWrite: false }));
    jar.position.set(8.55, 0.83, 3.05);
    s.add(jar);
    const shinyMats = [PALETTE.star, PALETTE.stardust, PALETTE.boost].map((c) => glowMat(c, 1.3));
    for (let i = 0; i < 7; i++) b.sphere(8.55 + Math.cos(i * 2.4) * 0.09, 0.69 + (i % 3) * 0.08, 3.05 + Math.sin(i * 2.4) * 0.09, 0.055, shinyMats[i % 3]);
    b.cyl(8.55, 1.04, 3.05, 0.21, 0.21, 0.06, 0xd94a4a, 16);
    this._solid(8.2, 2.7, 8.9, 3.4, 0, 0.62);

    // TV on a stand (south side), screen faces -Z
    b.boxMinMax(5.9, 0, 10.95, 8.1, 0.55, 11.6, darkWood);
    b.boxMinMax(6.05, 0.55, 11.15, 7.95, 1.6, 11.4, 0x23253a);
    b.boxMinMax(6.85, 1.6, 11.25, 7.15, 1.75, 11.3, 0x23253a); // antenna base
    this._solid(5.9, 10.95, 8.1, 11.6, 0, 1.6, { blocker: true });
    this.tvScreenMat = glowMat(0x7fc8ff, 1.2);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), this.tvScreenMat);
    screen.position.set(7, 1.075, 11.14);
    screen.rotation.y = Math.PI;
    s.add(screen);
    this.tvPool = makePool(0x7fc8ff, 1.9, 0.35);
    this.tvPool.position.set(7, 0.025, 9.9);
    s.add(this.tvPool);
    this.pools.push({ x: 7, z: 9.9, r: 1.6, on: true });

    // couch (raised: Pip fits underneath), E-W, facing the TV
    const couch = new THREE.Group();
    const cm = toon(0x6a5acd, { transparent: true });
    const cc = toon(0x8f80ea, { transparent: true });
    const add = (x0, y0, z0, x1, y1, z1, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      couch.add(mesh);
    };
    add(2.1, 0.66, 4.2, 4.9, 0.85, 5.3, cm);
    add(2.25, 0.85, 4.5, 4.75, 1.0, 5.25, cc);
    add(2.1, 0.66, 4.15, 4.9, 1.5, 4.5, cm);
    add(2.0, 0.66, 4.15, 2.3, 1.15, 5.3, cm);
    add(4.7, 0.66, 4.15, 5.0, 1.15, 5.3, cm);
    s.add(couch);
    for (const [x, z] of [[2.1, 4.25], [4.9, 4.25], [2.1, 5.2], [4.9, 5.2]]) b.cyl(x, 0, z, 0.05, 0.04, 0.66, darkWood, 6);
    this._solid(2.0, 4.15, 5.0, 5.3, 0.66, 1.5);
    this.blockers.push({ x0: 2.1, z0: 4.2, x1: 4.9, z1: 4.5 }); // the couch back hides you
    const couchHide = { x0: 2.15, z0: 4.2, x1: 4.85, z1: 5.3, name: 'couch', fade: [cm, cc] };
    this.hides.push(couchHide);
    this.fadeables.push(couchHide);

    // floor lamp (SW corner) + its light pool
    b.cyl(1.0, 0, 9.8, 0.25, 0.3, 0.06, 0x3a3550);
    b.cyl(1.0, 0.06, 9.8, 0.035, 0.035, 1.25, 0x3a3550, 6);
    this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 0.4, 14, 1, true), glowMat(0xffd08a, 1.1, { side: THREE.DoubleSide })), V(1.0, 1.45, 9.8));
    const bulb = makeGlow(PALETTE.lamp, 2.2, 0.6);
    bulb.position.set(1.0, 1.4, 9.8);
    s.add(bulb);
    this._solid(0.75, 9.55, 1.25, 10.05, 0, 1.6);
    this.lampPool = makePool(PALETTE.lamp, 2.2, 0.42);
    this.lampPool.position.set(1.0, 0.025, 9.8);
    s.add(this.lampPool);
    this.pools.push({ x: 1.0, z: 9.8, r: 2.0, on: true });

    // round rug
    const rugTex = rugTexture(['#2f8f83', '#f4ebc1', '#4ecdc4', '#ff8fb1', '#4ecdc4']);
    this._extraDispose.push(rugTex);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.1, 36), toon(0xffffff, { map: rugTex }));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(4.4, 0.01, 7.7);
    s.add(rug);

    // bookshelf on the north wall
    b.boxMinMax(2.6, 0, 0.15, 4.6, 1.45, 0.62, wood);
    const bookCols = [0xff8c42, 0x4ecdc4, 0x9b5de5, 0xffd23f, 0xff5a5f, 0x7be07b];
    for (let shelf = 0; shelf < 3; shelf++) {
      for (let i = 0; i < 7; i++) {
        const h = 0.26 + ((i * 7 + shelf * 3) % 4) * 0.03;
        b.boxMinMax(2.72 + i * 0.25, 0.12 + shelf * 0.44, 0.5, 2.92 + i * 0.25, 0.12 + shelf * 0.44 + h, 0.66, bookCols[(i + shelf * 2) % 6]);
      }
    }
    this._solid(2.6, 0.15, 4.6, 0.66, 0, 1.45);
    // potted plant (NE corner)
    b.cyl(9.3, 0, 0.8, 0.28, 0.22, 0.45, 0xd9774a);
    b.sphere(9.3, 0.8, 0.8, 0.42, 0x3fa66b);
    b.sphere(9.15, 1.1, 0.7, 0.28, 0x4fbf7b);
    this._solid(9.0, 0.5, 9.6, 1.1, 0, 1.2);
  }

  add(mesh, pos) { mesh.position.copy(pos); this.scene.add(mesh); return mesh; }

  _buildKitchen(b) {
    const s = this.scene;
    const cab = 0x6fb8a6, top = 0xeae4d6, dark = 0x1d1a33;
    // north counters with an open low cupboard (hide) and the fridge
    const counter = (x0, z0, x1, z1) => {
      b.boxMinMax(x0, 0, z0, x1, 0.85, z1, cab);
      b.boxMinMax(x0 - 0.02, 0.85, z0 - 0.02, x1 + 0.02, 0.95, z1 + 0.04, top);
      this._solid(x0, z0, x1, z1, 0, 0.95);
    };
    counter(11.6, 0.15, 14.2, 0.95);
    counter(15.0, 0.15, 16.5, 0.95);
    counter(18.1, 0.15, 19.85, 0.95);
    // cupboard: top slab only, dark inside, door swung open
    b.boxMinMax(14.18, 0.72, 0.13, 15.02, 0.95, 0.99, top);
    b.boxMinMax(14.2, 0, 0.15, 15.0, 0.72, 0.3, dark);
    b.boxMinMax(14.95, 0, 0.98, 15.02, 0.7, 1.75, cab);
    this._solid(14.2, 0.15, 15.0, 0.95, 0.72, 0.95);
    this._solid(14.95, 0.98, 15.02, 1.75, 0, 0.7);
    this.hides.push({ x0: 14.22, z0: 0.2, x1: 14.98, z1: 0.98, name: 'cupboard' });
    // sink + tap
    b.boxMinMax(12.3, 0.93, 0.3, 13.3, 0.97, 0.8, 0xb8c4d6);
    b.cyl(12.8, 0.95, 0.25, 0.03, 0.03, 0.3, 0xb8c4d6, 6);

    // fridge (x 16.5-18.1) with a door that opens
    b.boxMinMax(16.5, 0, 0.15, 18.1, 2.0, 0.95, 0xdfe7f2);
    b.boxMinMax(16.58, 0.05, 0.94, 18.02, 1.95, 0.98, 0x2a3555); // dark gap when open
    this._solid(16.5, 0.15, 18.1, 1.0, 0, 2.0, { blocker: true });
    this.fridgeDoor = new THREE.Group();
    this.fridgeDoor.position.set(16.5, 0, 1.0);
    const fd = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.95, 0.1), toon(0xf2f6fc));
    fd.position.set(0.8, 0.98, 0.05);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), toon(0xb8c4d6));
    handle.position.set(1.45, 1.2, 0.13);
    const magnet = new THREE.Mesh(new THREE.CircleGeometry(0.12, 5), toon(PALETTE.star));
    magnet.position.set(0.6, 1.5, 0.11);
    this.fridgeDoor.add(fd, handle, magnet);
    s.add(this.fridgeDoor);
    this.fridgeGlow = makeGlow(0xdff3ff, 3, 0);
    this.fridgeGlow.position.set(17.3, 1.0, 1.2);
    s.add(this.fridgeGlow);
    this.fridgePool = makePool(0xdff3ff, 2.2, 0);
    this.fridgePool.position.set(17.3, 0.025, 2.0);
    s.add(this.fridgePool);
    this.fridgePoolInfo = { x: 17.3, z: 2.0, r: 2.0, on: false };
    this.pools.push(this.fridgePoolInfo);
    this.fridgeOpen = 0;

    // trash can (hide behind it, north side)
    b.cyl(12.4, 0, 1.8, 0.32, 0.28, 0.75, 0x8a96ad, 14);
    b.cyl(12.4, 0.75, 1.8, 0.35, 0.35, 0.06, 0x5e6a84, 14);
    b.sphere(12.4, 0.84, 1.8, 0.07, 0x5e6a84);
    this._solid(12.08, 1.48, 12.72, 2.12, 0, 0.8, { blocker: true });
    this.hides.push({ x0: 11.95, z0: 0.95, x1: 12.85, z1: 1.48, name: 'trash' });

    // island (blocker)
    b.boxMinMax(14, 0, 4, 16, 0.85, 8, cab);
    b.boxMinMax(13.9, 0.85, 3.9, 16.1, 0.97, 8.1, top);
    b.cyl(15, 0.97, 6.0, 0.4, 0.25, 0.15, 0xffffff, 14);   // fruit bowl
    b.sphere(14.85, 1.15, 5.9, 0.12, 0xff5a5f);
    b.sphere(15.12, 1.15, 6.08, 0.12, 0xffd23f);
    b.sphere(15.0, 1.2, 5.8, 0.1, 0x7be07b);
    this._solid(13.9, 3.9, 16.1, 8.1, 0, 0.97, { blocker: true });

    // table (hide under it) + chairs
    const tm = toon(0xb07a52, { transparent: true });
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.7), tm);
    tableTop.position.set(12.3, 0.85, 10.7);
    s.add(tableTop);
    for (const [x, z] of [[11.3, 9.95], [13.3, 9.95], [11.3, 11.45], [13.3, 11.45]]) b.cyl(x, 0, z, 0.05, 0.05, 0.8, PALETTE.wood, 6);
    this._solid(11.15, 9.85, 13.45, 11.55, 0.8, 0.9);
    const tableHide = { x0: 11.3, z0: 9.95, x1: 13.3, z1: 11.45, name: 'table', fade: [tm] };
    this.hides.push(tableHide);
    this.fadeables.push(tableHide);
    for (const x of [10.75, 13.85]) {
      b.boxMinMax(x - 0.25, 0.55, 10.45, x + 0.25, 0.62, 10.95, PALETTE.wood);
      b.boxMinMax(x + (x < 12 ? -0.25 : 0.19), 0.62, 10.45, x + (x < 12 ? -0.19 : 0.25), 1.15, 10.95, PALETTE.wood);
      for (const [dx, dz] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) b.cyl(x + dx, 0, 10.7 + dz, 0.03, 0.03, 0.55, PALETTE.wood, 5);
      this._solid(x - 0.25, 10.45, x + 0.25, 10.95, 0.55, 1.15);
    }

    // east counter with an open cupboard (hide)
    counter(19.15, 3.6, 19.85, 5.7);
    counter(19.15, 6.5, 19.85, 8.6);
    b.boxMinMax(19.13, 0.72, 5.68, 19.87, 0.95, 6.52, top);
    b.boxMinMax(19.7, 0, 5.7, 19.85, 0.72, 6.5, dark);
    b.boxMinMax(18.4, 0, 6.48, 19.15, 0.7, 6.55, cab);
    this._solid(19.15, 5.7, 19.85, 6.5, 0.72, 0.95);
    this._solid(18.4, 6.48, 19.15, 6.55, 0, 0.7);
    this.hides.push({ x0: 19.18, z0: 5.72, x1: 19.85, z1: 6.48, name: 'cupboard2' });
    b.cyl(19.5, 0.95, 4.2, 0.18, 0.2, 0.35, 0xff8c42); // cookie jar
    b.sphere(19.5, 1.33, 4.2, 0.08, 0xffffff);
    // pickle jar on the counter (he IS Mr. Pickles)
    b.cyl(18.9, 0.95, 0.55, 0.16, 0.16, 0.38, 0x7be07b);
    b.cyl(18.9, 1.33, 0.55, 0.17, 0.17, 0.06, 0xff5a5f);
  }

  _buildHallway(b) {
    const s = this.scene;
    // runner rug pointing at the cat flap
    b.boxMinMax(20.6, 0, 5.3, 29.7, 0.012, 6.7, 0x7e2f50);
    b.boxMinMax(20.75, 0, 5.45, 29.55, 0.016, 6.55, 0xb84a62);
    // moon window (north wall) + moonbeam pool
    b.boxMinMax(24.3, 0.45, 0.13, 26.7, 1.42, 0.2, 0xe8d2a6);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.8), glowMat(0x9fb8ff, 0.9));
    glass.position.set(25.5, 0.93, 0.21);
    s.add(glass);
    b.boxMinMax(25.46, 0.5, 0.2, 25.54, 1.36, 0.24, 0xe8d2a6);
    b.boxMinMax(24.35, 0.9, 0.2, 26.65, 0.96, 0.24, 0xe8d2a6);
    this.moonPool = makePool(0xbfd0ff, 2.3, 0.4);
    this.moonPool.position.set(25.5, 0.025, 3.2);
    this.moonPool.scale.set(1.2, 1, 1);
    s.add(this.moonPool);
    this.pools.push({ x: 25.5, z: 3.2, r: 2.0, on: true });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.4), beamMat);
    beam.position.set(25.5, 0.7, 1.7);
    beam.rotation.x = -1.2;
    s.add(beam);

    // coat rack (NW), umbrella stand (SE), boots (hide), Sweepy's dock, plant
    b.cyl(22.6, 0, 1.0, 0.3, 0.32, 0.06, 0x5e3b27);
    b.cyl(22.6, 0.06, 1.0, 0.05, 0.05, 1.7, 0x5e3b27, 6);
    b.sphere(22.75, 1.2, 1.05, 0.32, 0xd94a4a, [0.9, 1.6, 0.7]); // red coat
    b.sphere(22.45, 1.65, 0.95, 0.2, 0x4ecdc4, [1.2, 0.6, 1.2]);  // hat
    this._solid(22.3, 0.7, 22.9, 1.3, 0, 1.8, { blocker: true });
    b.cyl(28.8, 0, 10.9, 0.3, 0.26, 0.7, 0x4ecdc4, 12);
    b.cyl(28.7, 0.5, 10.8, 0.04, 0.04, 0.9, 0xff8fb1, 6);
    b.cyl(28.9, 0.5, 11.0, 0.04, 0.04, 0.8, 0xffd23f, 6);
    this._solid(28.5, 10.6, 29.1, 11.2, 0, 0.9, { blocker: true });
    // yellow rain boots (Pip can hide inside)
    for (const dx of [-0.22, 0.22]) {
      b.cyl(27.6 + dx, 0, 8.6, 0.2, 0.18, 0.55, 0xffcc33, 12);
      b.sphere(27.6 + dx, 0.08, 8.72, 0.19, 0xffcc33, [1, 0.5, 1.4]);
      b.cyl(27.6 + dx, 0.55, 8.6, 0.21, 0.21, 0.05, 0xe0a800, 12);
    }
    this.hides.push({ x0: 27.2, z0: 8.25, x1: 28.0, z1: 8.95, name: 'boots' });
    // Sweepy's charging dock
    b.boxMinMax(24.6, 0, 11.45, 25.4, 0.35, 11.8, 0x3a4266);
    b.sphere(25.0, 0.3, 11.44, 0.05, 0x7be07b);
    this._solid(24.6, 11.45, 25.4, 11.8, 0, 0.35);
    // bench with a plant (NE)
    b.cyl(29.2, 0, 1.0, 0.3, 0.24, 0.45, 0xd9774a);
    b.sphere(29.2, 0.75, 1.0, 0.38, 0x3fa66b);
    this._solid(28.9, 0.7, 29.5, 1.3, 0, 1.1);

    // front door with the cat flap
    b.boxMinMax(29.8, 0, 4.8, 29.95, 1.5, 7.2, 0x8f3b5f);
    b.boxMinMax(29.75, 0.6, 5.05, 29.8, 1.3, 6.95, 0xa94d73);
    b.sphere(29.73, 0.85, 6.85, 0.06, PALETTE.star);
    b.boxMinMax(29.74, 0, 5.62, 29.8, 0.62, 6.38, 0x3b2240); // flap frame
    this._solid(29.85, 4.8, 30.15, 7.2, 0, WALL_H, { blocker: true });
    this.flap = new THREE.Group();
    this.flap.position.set(29.76, 0.58, 6.0);
    const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.66), toon(0xffb3cf));
    flapMesh.position.y = -0.27;
    this.flap.add(flapMesh);
    const flapStar = new THREE.Mesh(new THREE.CircleGeometry(0.1, 5), toon(PALETTE.star));
    flapStar.position.set(-0.025, -0.28, 0);
    flapStar.rotation.y = -Math.PI / 2;
    this.flap.add(flapStar);
    s.add(this.flap);
    this.flapGlow = makeGlow(PALETTE.star, 1.3, 0.35);
    this.flapGlow.position.set(29.6, 0.35, 6.0);
    s.add(this.flapGlow);

    // the hallway door Mr. Pickles peeks through (x 20, z 1.2-3.0), hinged at z 1.2
    this.peekDoor = new THREE.Group();
    this.peekDoor.position.set(20.0, 0, 1.2);
    const pd = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.8), toon(0xc98b5a));
    pd.position.set(0, 0.75, 0.9);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toon(PALETTE.star));
    knob.position.set(0.09, 0.75, 1.6);
    const knob2 = knob.clone(); knob2.position.x = -0.09;
    this.peekDoor.add(pd, knob, knob2);
    s.add(this.peekDoor);
    this._solid(19.85, 1.2, 20.15, 3.0);
    this.peekRect = { x0: 19.85, z0: 1.2, x1: 20.15, z1: 3.0 };
    this.blockers.push(this.peekRect);
  }

  _buildYard() {
    const s = this.scene;
    const b = new StaticBuilder();
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), toon(PALETTE.grass));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(20, -0.03, 6);
    s.add(grass);
    // bushes around the house
    const bush = [0x24573f, 0x2f7a52, 0x3a8f60];
    for (let i = 0; i < 16; i++) {
      const x = -1 + i * 2.1 + Math.sin(i * 3.1) * 0.5;
      b.sphere(x, 0.1, -1.1 + Math.sin(i) * 0.25, 0.55 + (i % 3) * 0.15, bush[i % 3], [1.2, 0.8, 1]);
    }
    for (let i = 0; i < 6; i++) b.sphere(-1.2, 0.1, 1 + i * 2, 0.5 + (i % 2) * 0.15, bush[i % 3], [1, 0.8, 1.2]);
    // front path, step and mailbox outside the cat flap
    b.boxMinMax(30.2, -0.03, 5.0, 31.6, 0.12, 7.0, 0x8a8aa6);
    for (let i = 0; i < 6; i++) b.boxMinMax(32 + i * 1.6, -0.03, 5.4, 33.1 + i * 1.6, 0.03, 6.6, 0x77779a);
    b.boxMinMax(30.15, 0, 5.62, 30.22, 0.62, 6.38, 0x3b2240);   // cat flap, outside
    b.boxMinMax(30.25, 0.08, 5.68, 30.27, 0.55, 6.32, 0xffb3cf);
    const lantern = glowMat(PALETTE.lamp, 1.3);
    b.boxMinMax(30.15, 1.05, 7.45, 30.35, 1.35, 7.7, lantern);  // porch lamps
    b.boxMinMax(30.15, 1.05, 4.3, 30.35, 1.35, 4.55, lantern);
    b.boxMinMax(30.2, 0.04, 4.0, 31.0, 0.1, 4.6, 0x4fbf7b);      // little flower box
    for (let i = 0; i < 3; i++) b.sphere(30.6, 0.18, 4.12 + i * 0.18, 0.08, [0xff8fb1, 0xffd23f, 0x9b5de5][i]);
    b.cyl(34.5, 0, 9.0, 0.06, 0.06, 1.0, 0x5e3b27, 6);
    b.boxMinMax(34.25, 1.0, 8.8, 34.75, 1.35, 9.25, 0x4ecdc4);
    // picket fence along the far side
    for (let i = 0; i < 40; i++) b.boxMinMax(-6 + i * 1.2, 0, -5.0, -5.8 + i * 1.2, 0.9, -4.9, 0xd8d0f0);
    b.boxMinMax(-6, 0.55, -5.05, 42, 0.65, -4.95, 0xd8d0f0);
    // a big round tree
    b.cyl(36, 0, -2.5, 0.3, 0.4, 2.2, 0x5e3b27, 8);
    b.sphere(36, 3.0, -2.5, 1.8, 0x2f7a52);
    b.sphere(35.2, 2.4, -1.8, 1.1, 0x3a8f60);
    b.build(s);

    for (const z of [7.57, 4.42]) {
      const pg = makeGlow(PALETTE.lamp, 1.6, 0.55);
      pg.position.set(30.4, 1.2, z);
      s.add(pg);
    }
    // moon + UFO for the outro (far away, +X and up)
    this.moon = makeMoon(16);
    this.moon.group.position.set(150, 62, -20);
    this.moon.group.lookAt(30, 2, 6);
    s.add(this.moon.group);
    this.ufo = makeUFO({ scale: 1, withZib: false });
    this.ufo.group.visible = false;
    s.add(this.ufo.group);
    this.mapGlow = makeGlow(PALETTE.star, 5, 0.9);
    this.ufo.group.add(this.mapGlow);
    this.mapGlow.position.y = -3.2;
  }

  // =================================================================== flow
  async start() {
    const g = this.game;
    this.mode = 'intro';
    this._hud();
    // Pip drops down the chimney into the fireplace
    const c0 = CHECKPOINTS[0];
    this.ctrl.teleport(V(c0.x, 2.8, c0.z), c0.facing);
    this.pip.group.visible = true;
    this.pip.spin();
    g.audio.sfx('whoosh', { pitch: 0.7 });
    await this.wait(0.45);
    this.particles.burst(V(0.7, 0.3, 5.7), { count: 26, color: [0x8f8aa3, 0x5d5870, 0xb9b4cc], speed: 2.6, size: 0.45, life: 0.9, gravity: 1.5, up: 1 });
    g.audio.sfx('thud');
    g.shake(0.12, 0.2);
    this.ctrl.controlsEnabled = true;
    this.mode = 'play';
    await this.say([
      { who: 'Pip', text: 'Oof! Down the chimney... where am I?' },
      { who: 'Pip', text: 'Uh-oh! If he sees me, I go in his jar!' },
    ]);
  }

  /** Pause menu "Back to Checkpoint". */
  respawn() {
    if (this.mode !== 'play') return;
    this._respawnAtCheckpoint();
  }

  _respawnAtCheckpoint() {
    const c = CHECKPOINTS[this.cp];
    this.ctrl.teleport(V(c.x, 0, c.z), c.facing);
    this.pip.group.scale.setScalar(1);
    this._resetRoom(this.cp);
    if (this.cp === 2) this._resetSweepy();
    this.camTarget.set(clamp(c.x, 3.2, 26.8), 0, clamp(c.z, 3.6, 8.4));
    this._placeCamera(1);
  }

  _enterRoom(room, { silent = false } = {}) {
    if (room <= this.roomReached) return;
    this.roomReached = room;
    this.cp = room;
    for (const w of this.watchers) w.sleepy = false;
    if (!silent) {
      this.game.audio.sfx('checkpoint');
      this.game.ui.toast('Checkpoint!');
      this.particles.burst(V(this.ctrl.position.x, 0.4, this.ctrl.position.z), { count: 18, color: [PALETTE.star, PALETTE.stardust], speed: 3, size: 0.35, life: 0.7, up: 1.5 });
    }
    if (room === 1) {
      this._pkSet('walk');
      if (!silent) this.say([{ who: 'Mr. Pickles', text: 'Yawn... Midnight snack time!' }, { who: 'Pip', text: 'Uh-oh. Hide while he snacks!' }]);
    }
    if (room === 2) {
      this._pkSet('peek');
      this.pk.t = PEEK.closed * 0.5;
      if (!silent) this.say([{ who: 'Pip', text: 'A robot vacuum! It only spots bright things.' }, { who: 'Pip', text: 'Stay dim and get to the cat flap!' }]);
    }
  }

  /** Put the watchers of a room back to their start. */
  _resetRoom(room) {
    for (const w of this.watchers) w.reset();
    const pk = this.pickles.state;
    pk.reach = 0; pk.mouthOpen = 0; pk.lean = 0;
    if (room === 0) this._pkSet('chair');
    else if (room === 1) this._pkSet('patrol');
    else { this._pkSet('peek'); this.pk.t = PEEK.closed * 0.5; }
    for (const w of this.watchers) w.sleepy = this.catches[room] >= 3;
  }

  _resetSweepy() { this.sw.z = 1.5; this.sw.dir = 1; this.sw.facing = 0; this.sw.turning = 0; }

  // =================================================================== Mr. Pickles brain
  _pkSet(mode) {
    const pk = this.pk;
    pk.mode = mode; pk.t = 0; pk.step = 0; pk.stepT = 0; pk.pathI = 0;
    const ps = this.pickles.state;
    if (mode === 'chair') {
      pk.x = 7; pk.z = 3.3; pk.facing = 0; ps.sitTarget = 1; ps.sit = 1;
      this.pickles.setFlashlight(false);
    } else if (mode === 'walk') {
      ps.sitTarget = 0;
      this.pickles.setFlashlight(true);
    } else if (mode === 'patrol') {
      // (re)start at the fridge corner, facing the fridge: the kitchen door behind him is safe
      [pk.x, pk.z] = K.NE; pk.facing = N; pk.step = 3; ps.sitTarget = 0; ps.sit = 0;
      this.pickles.setFlashlight(true);
    } else if (mode === 'peek') {
      pk.x = 18.9; pk.z = 2.1; pk.facing = E; ps.sitTarget = 0; ps.sit = 0;
      this.pickles.setFlashlight(true);
    }
    this._setFridge(false);
    ps.headYaw = 0;
  }

  _walkTo(tx, tz, dt, speed = 1.6) {
    const pk = this.pk;
    const dx = tx - pk.x, dz = tz - pk.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.03) { pk.x = tx; pk.z = tz; return true; }
    const step = Math.min(d, speed * dt);
    pk.x += (dx / d) * step; pk.z += (dz / d) * step;
    pk.facing = dampAngle(pk.facing, Math.atan2(dx, dz), 7, dt);
    pk.walking = true;
    return false;
  }

  _setFridge(open) {
    this.fridgeTarget = open ? 1 : 0;
    this.fridgePoolInfo.on = open;
  }

  _updatePickles(dt) {
    const pk = this.pk, ps = this.pickles.state, w = this.wPickles;
    const stare = (w.sus > 0 && this.mode === 'play') || this.mode === 'caught'; // while suspicious, stop and stare
    const pdt = stare ? 0 : dt;
    pk.walking = false;
    let eyeFacing = pk.facing;
    w.active = true;

    if (pk.mode === 'chair') {
      pk.t += pdt;
      ps.headYaw = Math.sin((pk.t / 6) * Math.PI * 2) * deg(60);
      eyeFacing = pk.facing + ps.headYaw;
    } else if (pk.mode === 'walk') {
      pk.t += pdt;
      if (pk.t > 0.7 && pdt > 0) {
        const p = WALK_TO_KITCHEN[pk.pathI];
        if (this._walkTo(p[0], p[1], pdt)) {
          pk.pathI++;
          if (pk.pathI >= WALK_TO_KITCHEN.length) { pk.mode = 'patrol'; pk.step = 0; pk.stepT = 0; }
        }
      }
    } else if (pk.mode === 'patrol') {
      const st = PATROL[pk.step];
      let done = false;
      if (pdt > 0) {
        if (st.walk) done = this._walkTo(st.walk[0], st.walk[1], pdt);
        else {
          pk.stepT += pdt;
          const dur = st.scan || st.fridge;
          if (st.scan) {
            const k = pk.stepT / dur;
            pk.facing = dampAngle(pk.facing, st.base + Math.sin(k * Math.PI * 2) * deg(45), 9, pdt);
          } else {
            pk.facing = dampAngle(pk.facing, st.base, 8, pdt);
            if (pk.stepT > 0.3 && pk.stepT < dur - 0.4) this._setFridge(true); else this._setFridge(false);
            ps.reach = pk.stepT > 0.3 && pk.stepT < dur - 0.4 ? 0.35 : 0;
            if (!this.saidFridge && pk.stepT > 0.5) {
              this.saidFridge = true;
              this.game.ui.caption('<span class="who">Mr. Pickles</span>Mmm... pickles!', 1.8);
            }
          }
          done = pk.stepT >= dur;
        }
      }
      if (done) { pk.step = (pk.step + 1) % PATROL.length; pk.stepT = 0; ps.reach = 0; }
      eyeFacing = pk.facing;
    } else if (pk.mode === 'peek') {
      pk.t += pdt;
      const cyc = PEEK.closed + PEEK.opening + PEEK.open;
      if (pk.t >= cyc) pk.t -= cyc;
      const t = pk.t;
      let open = 0;
      if (t < PEEK.closed) open = 0;
      else if (t < PEEK.closed + PEEK.opening) open = (t - PEEK.closed) / PEEK.opening;
      else open = t > cyc - 0.3 ? (cyc - t) / 0.3 : 1;
      if (open > 0 && this._peekOpen === 0) this.game.audio.tone({ freq: 180, slideTo: 260, dur: 0.35, type: 'sawtooth', vol: 0.05 });
      this._peekOpen = open;
      this.peekDoor.rotation.y = open * 1.35;
      this.peekRect.enabled = open < 0.5;
      pk.x = 18.9 + open * 0.85; pk.z = 2.1;
      pk.facing = dampAngle(pk.facing, open > 0.5 ? deg(62) : E, 6, dt);
      ps.lean = open * 0.25;
      w.active = open > 0.6;
      eyeFacing = pk.facing;
      if (w.active && !this.saidPeek && this.mode === 'play') {
        this.saidPeek = true;
        this.game.ui.caption('<span class="who">Mr. Pickles</span>Sweepy? Is that you?', 2);
      }
    }
    if (this._peekOpen === undefined) this._peekOpen = 0;
    if (pk.mode !== 'peek') { this.peekDoor.rotation.y = damp(this.peekDoor.rotation.y, 0, 8, dt); this.peekRect.enabled = true; this._peekOpen = 0; }

    // pose model
    const g = this.pickles.group;
    g.position.set(pk.x, 0, pk.z);
    g.rotation.y = pk.facing;
    this.pickles.update(dt, { walking: pk.walking, speed: 1.6 });
    // eye point a little in front of the face
    const ex = pk.x + Math.sin(pk.facing) * 0.25, ez = pk.z + Math.cos(pk.facing) * 0.25;
    w.setPose(ex, ez, eyeFacing);

    // fridge door/light
    this.fridgeOpen = damp(this.fridgeOpen, this.fridgeTarget || 0, 7, dt);
    this.fridgeDoor.rotation.y = -this.fridgeOpen * 1.7;
    this.fridgeLight.intensity = this.fridgeOpen * 2.2;
    this.fridgeGlow.material.opacity = this.fridgeOpen * 0.3;
    this.fridgePool.material.opacity = this.fridgeOpen * 0.4;
  }

  _updateSweepy(dt) {
    const sw = this.sw, w = this.wSweepy;
    const stare = w.sus > 0 && this.mode === 'play';
    let moving = false;
    if (!stare) {
      if (sw.turning > 0) {
        sw.turning -= dt;
        const target = sw.dir > 0 ? 0 : Math.PI;
        sw.facing = dampAngle(sw.facing, target, 9, dt);
      } else {
        sw.z += sw.dir * 1.2 * dt;
        moving = true;
        if (sw.z > 10.5 || sw.z < 1.5) {
          sw.z = clamp(sw.z, 1.5, 10.5);
          sw.dir *= -1;
          sw.turning = 0.8;
          this.game.audio.tone({ freq: 900, dur: 0.05, type: 'square', vol: 0.03 });
        }
      }
    }
    this.sweepy.group.position.set(25, 0, sw.z);
    this.sweepy.group.rotation.y = sw.facing;
    this.sweepy.update(dt, moving);
    w.setPose(25 + Math.sin(sw.facing) * 0.35, sw.z + Math.cos(sw.facing) * 0.35, sw.facing);
  }

  // =================================================================== caught!
  async _caught(w) {
    if (this.mode !== 'play') return;
    this.mode = 'caught';
    const g = this.game;
    const room = this.cp;
    this.ctrl.controlsEnabled = false;
    this.ctrl.velocity.set(0, 0, 0);
    g.audio.sfx('spotted');
    g.hitStop(0.08);
    g.shake(0.18, 0.25);
    const isPk = w === this.wPickles;
    if (isPk) { const ps = this.pickles.state; ps.reach = 1; ps.mouthOpen = 1; ps.lean = 0.2; }
    g.ui.stopTalking();
    g.ui.caption(isPk ? '<span class="who">Mr. Pickles</span>Ooh! Something SHINY!' : '<span class="who">Sweepy</span>BEEP BOOP! SHINY THING!', 1.6);
    this._flash();
    this.pip.flash();
    this.pip.setMood('worried');
    await this.wait(0.3);
    // Pip squirts out of his hands with a boing
    g.audio.tone({ freq: 160, slideTo: 620, dur: 0.22, type: 'sine', vol: 0.3 });
    g.audio.tone({ freq: 620, slideTo: 300, dur: 0.25, type: 'sine', vol: 0.2, delay: 0.2 });
    this.ctrl.launch(V(Math.sin(this.ctrl.facing + Math.PI) * 2, 7, Math.cos(this.ctrl.facing + Math.PI) * 2));
    this.pip.spin();
    this.particles.burst(V(this.ctrl.position.x, 0.5, this.ctrl.position.z), { count: 18, color: [PALETTE.star, 0xffffff], speed: 4, size: 0.35, life: 0.6 });
    await g.ui.fadeOut();
    if (!this.alive) return;
    this.catches[room]++;
    this._respawnAtCheckpoint();
    this.pip.setMood('happy');
    g.ui.fadeIn();
    this.ctrl.controlsEnabled = true;
    this.mode = 'play';
    if (this.catches[room] === 3) {
      for (const ww of this.watchers) ww.sleepy = true;
      const lines = room === 2
        ? [{ who: 'Sweepy', text: 'Bzzz... low... battery...' }, { who: 'Mr. Pickles', text: 'Yaaawn... so... sleepy...' }]
        : [{ who: 'Mr. Pickles', text: 'Yaaawn... so... sleepy...' }];
      this.say(lines);
    }
  }

  _flash() {
    const el = this.flashEl;
    el.style.transition = 'none';
    el.style.opacity = '0.9';
    void el.offsetWidth;
    el.style.transition = 'opacity 0.45s ease';
    el.style.opacity = '0';
  }

  // =================================================================== outro
  tween(dur, fn, ease = easeInOut) {
    return new Promise((resolve) => {
      if (!this.alive) return;
      this._tweens.push({ t: 0, dur, fn, ease, resolve });
    });
  }

  async _outro() {
    if (this.mode === 'outro') return;
    this.mode = 'outro';
    const g = this.game;
    g.ui.stopTalking();
    g.ui.hud.set('tc', '');
    this.ctrl.controlsEnabled = false;
    this.ctrl.frozen = true;
    for (const w of this.watchers) { w.active = false; w.reset(); }
    const pip = this.pip, grp = pip.group;
    const start = grp.position.clone();
    this.ctrl.facing = E;
    grp.rotation.y = E;
    pip.setGlow(1);
    pip.setMood('determined');
    // 1) squash down in front of the flap
    g.audio.sfx('hide', { pitch: 1.3 });
    await this.tween(0.28, (k) => {
      grp.position.set(lerp(start.x, 29.45, k), 0, lerp(start.z, 6.0, k));
      grp.scale.set(1 + k * 0.35, 1 - k * 0.4, 1 + k * 0.35);
    });
    // 2) stretch through (local z = forward)
    g.audio.sfx('whoosh', { pitch: 1.4 });
    await this.tween(0.32, (k) => {
      grp.position.x = lerp(29.45, 30.75, k);
      grp.scale.set(0.6, 0.6, 1 + Math.sin(k * Math.PI) * 0.9);
      this.flap.rotation.z = -Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5) * 1.3;
    }, (k) => k);
    // 3) pop out with a boing
    g.audio.tone({ freq: 200, slideTo: 700, dur: 0.18, type: 'sine', vol: 0.3 });
    g.audio.sfx('sparkle');
    g.shake(0.08, 0.15);
    this.particles.burst(V(31, 0.4, 6), { count: 30, color: [PALETTE.star, PALETTE.starGlow, PALETTE.stardust], speed: 4, size: 0.4, life: 0.8, up: 1 });
    this.tween(1.2, (k) => { this.flap.rotation.z = -Math.sin(k * Math.PI * 4) * 0.6 * (1 - k); }, (k) => k);
    await this.tween(0.35, (k) => {
      grp.position.x = lerp(30.75, 31.4, k);
      const sq = easeOutBack(k);
      grp.scale.set(lerp(0.6, 1, sq), lerp(0.6, 1, sq), lerp(1, 1, sq));
    }, (k) => k);
    grp.scale.setScalar(1);
    pip.squash(0.3);
    g.audio.sfx('land');
    this.ctrl.position.copy(grp.position);
    pip.setShadow(0.12);

    // 4) camera swoops down in front of Pip (looking back at the house), Pip looks up, camera tilts to the Moon
    this.camMode = 'outro';
    g.ui.hud.set('tl', '');
    const cam = this.camera;
    const fromPos = cam.position.clone();
    const fromLook = this._camLook.clone();
    const pipPos = grp.position.clone();
    const lowPos = V(35.2, 0.75, 7.9);
    const lookPip = V(pipPos.x, 0.45, pipPos.z);
    // place the Moon up over the house, just right of Pip as seen from the low camera
    const bearing = V(pipPos.x - lowPos.x, 0, pipPos.z - lowPos.z).normalize().applyAxisAngle(V(0, 1, 0), deg(-9));
    const moonPos = lowPos.clone().addScaledVector(bearing, 150).setY(58);
    this.moon.group.position.copy(moonPos);
    this.moon.group.lookAt(lowPos);
    const fov0 = cam.fov;
    await this.tween(1.6, (k) => {
      cam.position.lerpVectors(fromPos, lowPos, k);
      this._camLook.lerpVectors(fromLook, lookPip, k);
      cam.fov = lerp(fov0, 56, k); cam.updateProjectionMatrix();
      cam.lookAt(this._camLook);
    });
    // everything inside the house is behind the walls now: stop drawing it (draw-call budget)
    this.pickles.group.visible = false;
    this.sweepy.group.visible = false;
    for (const w of this.watchers) { w.cone.visible = false; w.indicator.visible = false; }
    this.dust.mesh.visible = false;
    await this.wait(0.3);
    // Pip looks up; camera tilts until the Moon is in the top of the frame and Pip at the bottom
    const toPip = lookPip.clone().sub(lowPos).normalize();
    const toMoon = moonPos.clone().sub(lowPos).normalize();
    const lookFinal = lowPos.clone().addScaledVector(toPip.multiplyScalar(1.3).add(toMoon).normalize(), 10);
    const faceMoon = Math.atan2(moonPos.x - pipPos.x, moonPos.z - pipPos.z) + 0.5; // 3/4 toward the Moon
    this.tween(0.9, (k) => { pip.body.rotation.x = -k * 0.5; grp.rotation.y = lerp(E, faceMoon, k); });
    await this.tween(2.0, (k) => {
      this._camLook.lerpVectors(lookPip, lookFinal, k);
      cam.lookAt(this._camLook);
    });
    // 5) tiny UFO zips across the moon
    const ufo = this.ufo;
    const viewDir = moonPos.clone().sub(cam.position).normalize();
    const right = viewDir.clone().cross(V(0, 1, 0)).normalize();
    const mid = cam.position.clone().addScaledVector(viewDir, moonPos.distanceTo(cam.position) * 0.6);
    const a = mid.clone().addScaledVector(right, -55).add(V(0, 10, 0));
    const b2 = mid.clone().addScaledVector(right, 60).add(V(0, -2, 0));
    ufo.group.visible = true;
    ufo.group.lookAt(cam.position);
    g.audio.sfx('whoosh', { pitch: 0.6 });
    g.audio.tone({ freq: 900, slideTo: 1400, dur: 0.5, type: 'sine', vol: 0.06 });
    this.tween(2.4, (k) => {
      ufo.group.position.lerpVectors(a, b2, k);
      ufo.group.position.y += Math.sin(k * Math.PI * 3) * 1.5;
      if (Math.random() < 0.6) this.particles.emit(ufo.group.position.clone().add(V(0, -3, 0)), { color: PALETTE.star, size: 3.5, life: 0.7, vel: V(0, -1, 0) });
    }, (k) => k).then(() => { ufo.group.visible = false; });
    await this.wait(1.1);
    pip.spin();
    await this.say([{ who: 'Pip', text: 'My map! It\'s up there!' }], { hold: 2.4 });
    g.audio.sfx('fanfare');
    await this.say([{ who: 'Pip', text: 'Hang on, Moon... here I come!' }], { hold: 2.0 });
    this.complete();
  }

  // =================================================================== camera
  _placeCamera(dt) {
    const t = this.camTarget;
    this.camera.position.set(t.x + CAM_OFFSET.x, CAM_OFFSET.y, t.z + CAM_OFFSET.z);
    if (!this._camLook) this._camLook = new THREE.Vector3();
    this._camLook.set(t.x, 0, t.z - 0.4);
    this.camera.lookAt(this._camLook);
  }

  _updateCamera(dt) {
    if (this.camMode !== 'follow') return;
    const p = this.ctrl.position;
    const tx = clamp(p.x, 3.2, 26.8), tz = clamp(p.z, 3.6, 8.4);
    this.camTarget.x = damp(this.camTarget.x, tx, 4, dt);
    this.camTarget.z = damp(this.camTarget.z, tz, 3, dt);
    this._placeCamera(dt);
  }

  // =================================================================== HUD
  _hud() {
    const pi = this.pipInfo;
    const state = pi.hidden ? 'closed' : pi.dim ? 'half' : 'open';
    const alert = this.watchers.some((w) => w.sus > 0);
    const label = pi.hidden ? 'Hidden' : pi.dim ? 'Sneaky' : 'Bright!';
    const col = alert ? '#ff5a5f' : '#ffd23f';
    const html = `<span class="pill" style="${alert ? 'border-color:#ff5a5f' : ''}">${EYE_SVG[state].replace('COL', col)} <span style="font-size:20px">${label}</span></span>`;
    this.game.ui.hud.set('tl', html);
    // control hint, top center: hidden once Shift is used or after ~10 s of play
    if (!this.hintDone && this.mode === 'play') {
      this.game.ui.hud.set('tc', '<span class="pill keys" style="font-size:19px;opacity:0.9">Arrow keys move · hold <b>SHIFT</b> to dim &amp; sneak · <b>SPACE</b> hop</span>');
    }
  }

  // =================================================================== update
  update(dt) {
    const g = this.game, input = g.input;
    this._updateTweens(dt);

    // ---- debug cheats
    if (g.debug && this.mode === 'play') {
      if (input.pressed('KeyP')) { this._enterRoom(1, { silent: true }); this._enterRoom(2, { silent: true }); this.ctrl.teleport(V(29.3, 0, 6), E); this._outro(); }
      const warps = { Digit1: [1, CHECKPOINTS[1]], Digit2: [2, CHECKPOINTS[2]], Digit3: [2, { x: 28.6, z: 6, facing: E }] };
      for (const k in warps) {
        if (!input.pressed(k)) continue;
        const [room, p] = warps[k];
        for (let r = 1; r <= room; r++) this._enterRoom(r, { silent: true });
        this._resetRoom(room);
        this.ctrl.teleport(V(p.x, 0, p.z), p.facing);
        this.camTarget.set(clamp(p.x, 3.2, 26.8), 0, clamp(p.z, 3.6, 8.4));
        this._placeCamera(1);
      }
    }

    // ---- Pip
    const ctrl = this.ctrl, pip = this.pip, pi = this.pipInfo;
    const playing = this.mode === 'play';
    const dim = playing && input.isDown('Shift');
    // (on touch screens dimming happens by itself, so it doesn't mean the hint was learned)
    if (dim && !this.hintDone && !g.touch?.active) { this.hintDone = true; g.ui.hud.set('tc', ''); }
    if (!this.hintDone && this.time > 14) { this.hintDone = true; g.ui.hud.set('tc', ''); }
    ctrl.speedMultiplier = dim ? 0.5 : 1;
    const ev = ctrl.update(dt, input, CAM_YAW);
    if (ev.jumped) { g.audio.sfx('jump', { pitch: 1.3, vol: 0.7 }); pip.squash(-0.25); }
    if (ev.landed) {
      if (this.mode === 'intro' || ev.landSpeed > 3) {
        g.audio.sfx('land'); pip.squash(Math.min(0.4, ev.landSpeed * 0.04));
        this.particles.burst(V(ctrl.position.x, 0.05, ctrl.position.z), { count: 6, color: 0xc9c4e0, speed: 1.4, size: 0.2, life: 0.35 });
      }
    }
    const p = ctrl.position;
    pi.x = p.x; pi.z = p.z; pi.dim = dim;
    const spot = this.mode === 'outro' ? null : this.hides.find((h) => p.x > h.x0 && p.x < h.x1 && p.z > h.z0 && p.z < h.z1) || null;
    if (spot && spot !== pi.hideSpot && playing) { g.audio.sfx('hide'); this.particles.burst(V(p.x, 0.4, p.z), { count: 8, color: PALETTE.stardust, speed: 1.5, size: 0.2, life: 0.4 }); }
    if (!spot && pi.hideSpot && playing) g.audio.sfx('blip', { pitch: 0.8, vol: 0.6 });
    pi.hideSpot = spot;
    pi.hidden = !!spot;
    pi.inLamp = this.pools.some((l) => l.on && (p.x - l.x) ** 2 + (p.z - l.z) ** 2 < l.r * l.r);

    // rooms / checkpoints
    if (playing) {
      if (p.x > 10.4) this._enterRoom(1);
      if (p.x > 20.4) this._enterRoom(2);
      if (p.x > 29.3 && Math.abs(p.z - 6) < 0.42) this._outro();
    }

    // ---- watchers
    this._updatePickles(dt);
    this._updateSweepy(dt);
    if (this.mode === 'outro') for (const w of this.watchers) w.active = false;
    const hv = this._hv || (this._hv = new THREE.Vector3());
    for (const w of this.watchers) {
      let head;
      if (w === this.wPickles) head = this.pickles.headWorld(hv);
      else head = hv.set(25, 0.85, this.sw.z);
      const caught = w.update(playing ? dt : 0, pi, this.blockers, head, playing ? g.audio : null);
      if (caught && playing) this._caught(w);
      w.updateCone(dt, this.blockers);
    }

    // ---- Pip visuals
    if (this.mode !== 'outro') {
      pip.group.position.copy(p);
      // A flat star seen edge-on from this high camera reads as a stick: keep the face toward the
      // camera, turned up to ~45 degrees toward where Pip is going, and tilted back a little.
      pip.group.rotation.y = Math.sin(ctrl.facing) * 0.8;
      pip.scaler.rotation.x = -0.32;
      this._dimK = damp(this._dimK, dim ? 0.9 : 1, 10, dt);
      pip.group.scale.setScalar(this._dimK);
      pip.setGlow(pi.hidden ? 0.3 : dim ? 0.15 : 1);
      pip.setShadow(ctrl.groundBelow());
    }
    pip.update(dt, { speed: ctrl.horizontalSpeed, grounded: ctrl.grounded, vy: ctrl.velocity.y });
    if (playing && ctrl.grounded && ctrl.horizontalSpeed > 1) {
      this.stepT -= dt;
      if (this.stepT <= 0) { this.stepT = dim ? 0.42 : 0.26; g.audio.sfx('step', { vol: dim ? 0.35 : 1, pitch: dim ? 0.8 : 1.2 }); }
      if (!dim && Math.random() < dt * 14) this.particles.emit(V(p.x + rand(-0.1, 0.1), 0.35, p.z + rand(-0.1, 0.1)), { size: 0.16, life: 0.45, color: PALETTE.starGlow, vel: V(0, 0.4, 0) });
    }
    this.dust.update(dt, hv.set(p.x, p.y + 0.3, p.z), 0.6);

    // ---- ambience
    const t = this.time;
    const flick = 0.85 + Math.sin(t * 13) * 0.06 + Math.sin(t * 31) * 0.05 + (Math.sin(t * 2.3) > 0.95 ? 0.2 : 0);
    this.tvScreenMat.color.setRGB(0.5 * flick * 1.2, 0.78 * flick * 1.2, 1.0 * flick * 1.2);
    this.tvPool.material.opacity = 0.28 * flick;
    this.embers.material.opacity = 0.35 + Math.sin(t * 5) * 0.1 + Math.sin(t * 17) * 0.05;
    this.flapGlow.material.opacity = 0.25 + Math.sin(t * 3) * 0.12;
    for (const f of this.fadeables) {
      const target = pi.hideSpot === f ? 0.35 : 1;
      for (const m of f.fade) m.opacity = damp(m.opacity, target, 10, dt);
    }
    if (this.ufo.group.visible) this.ufo.update(dt);

    this._updateCamera(dt);
    if (this.mode !== 'outro') this._hud();
  }

  _updateTweens(dt) {
    for (let i = this._tweens.length - 1; i >= 0; i--) {
      const tw = this._tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k));
      if (k >= 1) { this._tweens.splice(i, 1); tw.resolve(); }
    }
  }

  dispose() {
    this._tweens.length = 0;
    this.flashEl?.remove();
    for (const w of this.watchers) w.dispose();
    this.pickles.dispose();
    this.sweepy.dispose();
    this.moon.dispose();
    for (const t of this._extraDispose) t.dispose();
    disposeTextTextures();
    super.dispose();
  }
}
