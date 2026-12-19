// The Star Map (scene id 'galaxy'): a Super-Mario-World-style overworld of tiny planets.
// Pip hops along a glowing dotted loop: Home -> Puffball Meadow -> Peekaboo Grove -> Jingle Rock -> Chilly Ball -> Home.
// Arrows / stick / D-pad pick the neighbor that lies in that direction on screen (nobody gets stuck);
// Space / ✕ / Enter visits. See docs/GALAXY_DESIGN.md §2.
//
// params (from game.loadScene('galaxy', params)):
//   from: 'home' (blasted up the chimney) | a planet scene id (came back from it) | undefined (dev: save.galaxyNode)
//   rescued: friend id -> celebration at that node (friend hops on, ✓ stamp, star bubble flies Home, population +1)
//
// Draw calls: 1 sky + 2 stars + 1 backdrop + 10 planets (spin + top) + 1 sign + 1 path + 1 ring + 1 arrow
//             + 1 glows + 1 bubble + 1 particles + Pip (~9) + 1 per rescued friend (baked) ≈ 35 with all 4 home.
import * as THREE from 'three';
import { Chapter } from '../../engine/Chapter.js';
import { PALETTE, damp, dampAngle, lerp, clamp, rand, pick, makeStarfield } from '../../engine/fx.js';
import { FRIENDS, loadFriendModel } from '../shared/friends/index.js';
import { makeBakedMaterial, bakeParts, bakeModel, part } from './bake.js';
import { buildPlanet, LAYOUT } from './planets.js';
import { makeNebulaSky, makeTwinkleStars, GlowPoints } from './space.js';
import { MapLabels } from './labels.js';

const ORDERED = [...FRIENDS].sort((a, b) => a.order - b.order);
const CAM_OFFSET = new THREE.Vector3(0, 22, 16.2); // framed so the whole loop + HUD fit at 16:9
const MAP_CENTER = new THREE.Vector3(0, 0, -0.6);
const FRIEND_SCALE = 0.95;
const PIP_SIZE = 1.05;
const DOTS = 96;

const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeIn = (k) => k * k * k;
const smooth = (k) => k * k * (3 - 2 * k);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _c = new THREE.Color(), DOT_BASE = new THREE.Color(PALETTE.star), DOT_HOT = new THREE.Color(0xffffff);

export default class GalaxyMap extends Chapter {
  async init() {
    this.usesPointerLock = false;
    const s = this.scene;
    const game = this.game;
    this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
    this._tweens = [];

    // ---------------------------------------------------------------- space
    s.add(makeNebulaSky());
    s.add(makeStarfield(1600, 420, { size: 1.7 }));
    this.twinkle = makeTwinkleStars(240, 380);
    s.add(this.twinkle);
    s.add(new THREE.HemisphereLight(0xd8dcff, 0x45307a, 1.2));
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.35);
    sun.position.set(-6, 14, 10);
    s.add(sun);

    this.mat = makeBakedMaterial();
    this._buildBackdrop();
    this.glows = new GlowPoints(s, 16);

    // ---------------------------------------------------------------- planets
    this.nodes = [];
    for (const [i, id] of ['home', ...ORDERED.map((f) => f.id)].entries()) {
      const P = buildPlanet(id);
      const group = new THREE.Group();
      group.position.fromArray(LAYOUT[id]);
      const spinner = new THREE.Mesh(bakeParts(P.spin), this.mat);
      const topGeo = bakeParts(P.top);
      stripParts(P.top);
      P.top.add(new THREE.Mesh(topGeo, this.mat));
      group.add(spinner, P.top);
      s.add(group);
      const node = {
        i, id, friend: FRIENDS.find((f) => f.id === id) || null, group, spinner, top: P.top, R: P.R, anchors: P.anchors,
        base: group.position.clone(), phase: i * 1.7, pulse: 0,
        atmo: this.glows.add(P.atmo, P.R * 3.6, 0.32),
      };
      this.nodes.push(node);
    }
    this.home = this.nodes[0];
    this._buildSign();

    // ---------------------------------------------------------------- path of glowing dots
    this.curve = new THREE.CatmullRomCurve3(this.nodes.map((n) => n.base.clone()), true, 'centripetal');
    const pts = this.curve.getSpacedPoints(DOTS).slice(0, DOTS)
      .filter((p) => this.nodes.every((n) => p.distanceTo(n.base) > n.R + 0.35));
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), pts.length);
    const m4 = new THREE.Matrix4();
    pts.forEach((p, i) => { m4.makeTranslation(p.x, p.y - 0.1, p.z); this.dots.setMatrixAt(i, m4); this.dots.setColorAt(i, new THREE.Color(PALETTE.star)); });
    this.dotPts = pts;
    s.add(this.dots);

    // ---------------------------------------------------------------- selection ring, arrow, bubble
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.09, 64), new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.star).multiplyScalar(1.6), transparent: true, opacity: 0.7, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.ring.rotation.x = -Math.PI / 2;
    s.add(this.ring);

    this.arrowPos = new THREE.Vector3();
    this.arrowScale = 1;

    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.bubble.visible = false;
    s.add(this.bubble);
    this.bubbleGlow = this.glows.add(0xffffff, 3, 0);

    // ---------------------------------------------------------------- friends (one baked mesh each)
    this.makers = {};
    await Promise.all(ORDERED.map(async (f) => {
      try { this.makers[f.id] = await loadFriendModel(f.id); } catch (e) { console.warn('friend model failed', f.id, e); }
    }));
    for (const n of this.nodes) {
      if (!n.friend) continue;
      n.holder = new THREE.Group();
      n.holder.position.copy(n.anchors.friend.position);
      n.holder.rotation.y = -0.25;
      n.top.add(n.holder);
      n.mini = this._makeMini(n.friend);
      n.holder.add(n.mini);
    }

    // ---------------------------------------------------------------- Pip
    this.pip = this.makePip({ size: PIP_SIZE, shadow: false, light: false });
    s.add(this.pip.group);
    this.pipLight = new THREE.PointLight(PALETTE.starGlow, 1.4, 4.5, 1.6);
    s.add(this.pipLight);
    game.setBloom({ strength: 0.7, threshold: 0.82 });

    // ---------------------------------------------------------------- UI
    this.labels = new MapLabels(game.ui.hudEl);
    for (const n of this.nodes) if (n.friend) this.labels.addBadge(n.id);

    // ---------------------------------------------------------------- where do we start?
    const p = this.params || {};
    const byScene = (sc) => this.nodes.find((n) => n.friend && (n.friend.scene === sc || n.friend.id === sc));
    this.mode = 'idle';
    let start = this.nodes.find((n) => n.id === game.save.galaxyNode) || this.home;
    // replays of an already-rescued planet (isNew === false) skip the celebration
    if (p.rescued && p.isNew !== false && byScene(p.rescued)) { start = byScene(p.rescued); this.mode = 'celebrate'; }
    else if (p.from === 'home') { start = this.home; this.mode = 'blast'; }
    else if (p.from && byScene(p.from)) { start = byScene(p.from); this.mode = 'return'; }
    this.cur = start.i;
    this.lastDir = 1;
    this.state = 'busy'; // until start()
    this.camFocus = null;
    this.camZoom = 1; this._zoom = 1;
    this.popShown = game.population;
    if (this.mode === 'celebrate' && !game.save.friends.includes(p.rescued)) game.rescueFriend(start.friend.id);
    if (this.mode === 'celebrate') { this.popShown = game.population - 1; start.mini.visible = false; this._celebrating = start.friend.id; }
    this._refresh();

    this._updateNodes(0);
    if (this.mode === 'blast') {
      this.pip.group.visible = false;
      this.camTarget = this.home.group.position.clone();
    } else {
      this._placePipOnNode(start);
      this.camTarget = _v.copy(MAP_CENTER).lerp(this.pip.group.position, 0.35).clone();
    }
    this._updateCamera(0, true);
    this._shootT = 2;
    this._ready = true;
  }

  start() {
    if (!this._ready) return;
    this.game.ui.hud.set('tr', '');
    if (this.mode === 'blast') this._blastIn();
    else if (this.mode === 'celebrate') this._celebrate(this.nodes[this.cur]);
    else {
      if (this.mode === 'return') {
        this.pip.squash(0.4);
        this.particles.burst(this.pip.group.position.clone().add(_v.set(0, 0.5, 0)), { count: 24, color: [PALETTE.star, 0xffffff, PALETTE.stardust], speed: 4, size: 0.6, life: 0.7 });
        this.game.audio.sfx('sparkle');
      }
      this._land(this.nodes[this.cur], true);
    }
  }

  // ================================================================== building bits
  _buildBackdrop() {
    const g = new THREE.Group();
    // a big ringed planet peeking in at the right edge (lit by the same sun)
    g.add(part(new THREE.SphereGeometry(16, 40, 24), 0xffffff, {
      pos: [88, -58, -92],
      colorFn: (p, c) => c.setHSL(0.78 - Math.sin(p.y * 0.55 + Math.sin(p.x * 0.2)) * 0.05, 0.55, 0.52 + Math.sin(p.y * 0.9) * 0.08),
    }));
    g.add(part(new THREE.TorusGeometry(26, 2.2, 3, 64), 0xffb0c8, { glow: 0.75, pos: [88, -58, -92], rot: [Math.PI / 2 - 0.35, -0.25, 0], scale: [1, 1, 0.12] }));
    g.add(part(new THREE.TorusGeometry(21.5, 1.0, 3, 64), 0xc58cff, { glow: 0.7, pos: [88, -58, -92], rot: [Math.PI / 2 - 0.35, -0.25, 0], scale: [1, 1, 0.12] }));
    this.scene.add(new THREE.Mesh(bakeParts(g), this.mat));
  }

  _buildSign() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 136;
    this.signCanvas = c;
    this.signTex = new THREE.CanvasTexture(c);
    this.signTex.colorSpace = THREE.SRGBColorSpace;
    this.signTex.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.6), new THREE.MeshBasicMaterial({ map: this.signTex, color: 0xd6d6d6 }));
    this.home.anchors.signFace.add(face);
    this._signPop = -1;
  }

  _drawSign(pop) {
    if (pop === this._signPop) return;
    this._signPop = pop;
    const x = this.signCanvas.getContext('2d');
    x.fillStyle = '#8b5a3c'; x.fillRect(0, 0, 256, 136);
    x.fillStyle = '#a8714c'; x.fillRect(8, 8, 240, 120);
    x.textAlign = 'center';
    x.fillStyle = '#fff6c8';
    x.font = '800 34px "Baloo 2", system-ui, sans-serif';
    x.fillText("PIP'S PLANET", 128, 56);
    x.fillStyle = '#ffd23f';
    x.font = '800 30px "Baloo 2", system-ui, sans-serif';
    x.fillText(`Population: ${pop}`, 128, 104);
    this.signTex.needsUpdate = true;
  }

  /** A friend standing on their planet, squashed to one draw call (falls back to the live model). */
  _makeMini(friend) {
    const holder = new THREE.Group();
    const make = this.makers[friend.id];
    if (!make) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), this.mat);
      blob.position.y = 0.3;
      holder.add(blob);
      return holder;
    }
    try {
      const f = make({ scale: FRIEND_SCALE });
      f.update?.(0, {});
      const baked = bakeModel(f.group, this.mat);
      if (baked) { holder.add(baked); disposeObj(f.group); return holder; }
      holder.add(f.group);
      holder.userData.live = f;
    } catch (e) {
      console.warn('friend mini failed', friend.id, e);
    }
    return holder;
  }

  // ================================================================== state helpers
  _suggested() {
    const f = ORDERED.find((x) => !this.game.save.friends.includes(x.id));
    return f ? this.nodes.find((n) => n.id === f.id) : this.home;
  }

  /** Sync everything that depends on the save (rescued flags, minis, arrow, HUD, sign). */
  _refresh() {
    const save = this.game.save;
    for (const n of this.nodes) {
      if (!n.friend) continue;
      const done = save.friends.includes(n.id);
      if (n.id !== this._celebrating) {
        n.mini.visible = done && !n.live;
        if (n.live) n.live.group.visible = done;
      }
      const shownDone = done && n.id !== this._celebrating;
      this.labels.setBadge(n.id, shownDone ? '✓' : String(n.friend.order), shownDone);
    }
    this.arrowTarget = this._suggested();
    this._drawSign(this.popShown);
    this._hud();
  }

  _hud(bump = false) {
    if (bump) this._bumpUntil = this.time + 0.8;
    bump = this.time < (this._bumpUntil || 0);
    const pad = this.game.input.pad.connected;
    this.game.ui.hud.set('tl', `<div class="gm-hudcol"><span class="pill">✨ Star Map</span>` +
      `<span class="pill${bump ? ' gm-pop' : ''}" data-n="${this.popShown}">🏠 Population: ${this.popShown}</span></div>`);
    this.game.ui.hud.set('bc', `<span class="pill keys">${pad ? '◀ ▶ choose &nbsp;·&nbsp; ✕ go' : '← → choose &nbsp;·&nbsp; SPACE go'}</span>`);
  }

  _cardHtml(n) {
    const pad = this.game.input.pad.connected;
    const key = pad ? '✕' : this.game.touch?.active ? 'JUMP' : 'SPACE';
    if (!n.friend) {
      const all = ORDERED.every((f) => this.game.save.friends.includes(f.id));
      return `<div class="kick">Home</div><div class="name">🏠 Pip's Planet</div>` +
        `<div class="status done">${all ? 'Everyone is home! 🎉' : `Population: ${this.game.population}`}</div>` +
        `<div class="go"><b>${key}</b>Go home</div>`;
    }
    const f = n.friend, done = this.game.save.friends.includes(f.id) && f.id !== this._celebrating;
    const next = this.arrowTarget === n;
    return `<div class="kick">${next ? '⭐ Next stop' : `Planet ${f.order}`}</div><div class="name">${f.planet}</div>` +
      (done ? `<div class="status done">✓ ${f.name} lives with you!</div>` : `<div class="status">${f.icon} Help ${f.name}!</div>`) +
      `<div class="go"><b>${key}</b>${done ? 'Visit again' : 'Go!'}</div>`;
  }

  _placePipOnNode(n) {
    n.group.updateMatrixWorld(true);
    n.anchors.pip.getWorldPosition(this.pip.group.position);
  }

  _topOf(n, out) {
    n.group.updateMatrixWorld(true);
    return n.anchors.pip.getWorldPosition(out);
  }

  _tween(dur, fn) {
    return new Promise((resolve) => {
      if (!this.alive) return;
      this._tweens.push({ t: 0, dur, fn, resolve });
    });
  }

  // ================================================================== moving around
  _screen(n, out) {
    out.copy(n.group.position).project(this.camera);
    out.x *= this.camera.aspect;
    return out;
  }

  /** Which neighbor lies in screen direction (dx, dy)? Falls back to "keep going" so every press does something. */
  _pick(dx, dy) {
    const N = this.nodes.length, cur = this.nodes[this.cur];
    const a = this._screen(cur, new THREE.Vector3());
    const cands = [1, -1].map((dir) => {
      const n = this.nodes[(this.cur + dir + N) % N];
      const b = this._screen(n, new THREE.Vector3());
      const vx = b.x - a.x, vy = b.y - a.y, l = Math.hypot(vx, vy) || 1;
      return { n, dir, score: (vx * dx + vy * dy) / l };
    }).sort((p, q) => q.score - p.score);
    if (cands[0].score < 0.3) return cands.find((c) => c.dir === this.lastDir);
    if (cands[0].score - cands[1].score < 0.2) {
      // a tie (e.g. ↑ at Home): head toward the suggested planet
      const goal = this._suggested().i;
      const ring = (i) => Math.min((i - goal + N) % N, (goal - i + N) % N);
      return ring(cands[0].n.i) <= ring(cands[1].n.i) ? cands[0] : cands[1];
    }
    return cands[0];
  }

  _readMove() {
    const inp = this.game.input;
    if (inp.pressed('Left')) return [-1, 0];
    if (inp.pressed('Right')) return [1, 0];
    if (inp.pressed('Up')) return [0, 1];
    if (inp.pressed('Down')) return [0, -1];
    return null;
  }

  _startHop(c) {
    const from = this.nodes[this.cur];
    this.state = 'hop';
    this.lastDir = c.dir;
    this.hop = { from, to: c.n, dir: c.dir, t: 0, dur: 0.62 };
    this.labels.hideCard();
    this.pip.squash(-0.35);
    const a = this.game.audio;
    a.tone({ freq: 380, slideTo: 820, dur: 0.16, type: 'sine', vol: 0.2 });
    a.tone({ freq: 760, slideTo: 1200, dur: 0.08, type: 'triangle', vol: 0.06, delay: 0.05 });
  }

  _updateHop(dt) {
    const h = this.hop;
    h.t += dt;
    const k = Math.min(1, h.t / h.dur);
    const N = this.nodes.length;
    const u = ((h.from.i + h.dir * smooth(k)) / N + 1) % 1;
    const p = this.curve.getPoint(u, _v);
    const y0 = this._topOf(h.from, _v2).y, y1 = this._topOf(h.to, _v2).y;
    const pos = this.pip.group.position;
    const prevX = pos.x, prevZ = pos.z;
    pos.set(p.x, lerp(y0, y1, k) + Math.sin(Math.PI * k) * 2.8, p.z);
    if (k < 1) this.pip.group.rotation.y = dampAngle(this.pip.group.rotation.y, Math.atan2(pos.x - prevX, pos.z - prevZ), 14, dt);
    if (Math.random() < 0.9) this.particles.emit(_v.copy(pos).add(_v2.set(rand(-0.2, 0.2), 0.45, rand(-0.2, 0.2))), { color: pick([PALETTE.star, 0xffffff, PALETTE.stardust]), size: 0.5, life: 0.55, vel: _v2.set(rand(-0.4, 0.4), rand(-0.2, 0.5), rand(-0.4, 0.4)) });
    this._pipVy = Math.cos(Math.PI * k) * 12;
    if (k >= 1) {
      this.cur = h.to.i;
      this._land(h.to);
    }
  }

  _land(n, quiet = false) {
    this.state = 'idle';
    this._placePipOnNode(n);
    if (!quiet) {
      this.pip.squash(0.38);
      this.particles.burst(this.pip.group.position.clone().add(_v.set(0, 0.2, 0)), { count: 14, color: [PALETTE.star, 0xffffff], speed: 3, size: 0.45, life: 0.5 });
      this.game.audio.sfx('land', { vol: 0.7 });
      this.game.audio.sfx('blip', { pitch: 1 + n.i * 0.15 });
      this.game.audio.tone({ freq: 880 + n.i * 110, dur: 0.12, type: 'triangle', vol: 0.06, delay: 0.08 });
    }
    n.pulse = 1;
    this.game.save.galaxyNode = n.id;
    this.game.writeSave();
    this._showCard(n);
    if (this.queued) { const q = this.queued; this.queued = null; this._move(q); }
  }

  _showCard(n) {
    this.labels.showCard(this._cardHtml(n));
    this._cardSize = this.labels.cardSize();
    this._cardNode = n;
  }

  _move([dx, dy]) {
    const c = this._pick(dx, dy);
    if (c) this._startHop(c);
  }

  // ================================================================== entering a planet / home
  async _enter() {
    const n = this.nodes[this.cur];
    const game = this.game;
    this.state = 'busy';
    this.labels.hideCard();
    game.save.galaxyNode = n.id;
    game.writeSave();
    game.audio.sfx('sparkle');
    this.pip.squash(0.45);
    await this.wait(0.16);
    const pos = this.pip.group.position;
    const start = pos.clone();

    if (!n.friend) {
      // hop onto the chimney, then slide down it
      const top = n.anchors.chimney.getWorldPosition(new THREE.Vector3());
      this.camFocus = top.clone(); this.camZoom = 0.5;
      game.audio.tone({ freq: 400, slideTo: 900, dur: 0.18, vol: 0.18 });
      this.pip.squash(-0.3);
      await this._tween(0.5, (k) => {
        pos.lerpVectors(start, top, smooth(k));
        pos.y += Math.sin(Math.PI * k) * 1.6;
        this.pip.group.rotation.y = dampAngle(this.pip.group.rotation.y, 0, 10, 1 / 60);
      });
      this.pip.squash(0.3);
      game.audio.sfx('whoosh', { pitch: 0.6 });
      game.audio.tone({ freq: 700, slideTo: 160, dur: 0.45, type: 'triangle', vol: 0.15 });
      await this._tween(0.42, (k) => {
        pos.copy(top); pos.y -= easeIn(k) * 0.9;
        this.pip.group.scale.setScalar(1 - easeIn(k) * 0.75);
        if (Math.random() < 0.6) this.particles.emit(_v.copy(top).add(_v2.set(rand(-0.1, 0.1), 0.1, rand(-0.1, 0.1))), { color: pick([0x9a94b8, 0x6a6488, 0xffffff]), size: 0.5, life: 0.7, vel: _v2.set(rand(-0.4, 0.4), rand(1, 2), rand(-0.4, 0.4)) });
      });
      this.pip.group.visible = false;
      this.particles.burst(top, { count: 18, color: [0x9a94b8, 0x6a6488, 0xffffff], speed: 1.6, up: 1.5, size: 0.6, life: 0.9 });
      game.shake(0.12, 0.2);
      if (!this.alive) return;
      game.loadChapter(3, { entry: 'chimney-return', skipTitle: true });
      return;
    }

    // planet: leap up, then dive into it
    const center = n.group.position;
    this.camFocus = center.clone(); this.camZoom = 0.55;
    const apex = start.clone().add(_v.set(0, 2.3, 0));
    this.pip.squash(-0.45);
    game.audio.tone({ freq: 300, slideTo: 1100, dur: 0.3, type: 'sine', vol: 0.2 });
    await this._tween(0.34, (k) => { pos.lerpVectors(start, apex, easeOut(k)); });
    this.pip.spin();
    game.audio.sfx('whoosh');
    await this._tween(0.3, (k) => {
      pos.lerpVectors(apex, center, easeIn(k));
      this.pip.group.scale.setScalar(1 - easeIn(k) * 0.85);
      this.particles.emit(_v.copy(pos).add(_v2.set(0, 0.4, 0)), { color: pick([PALETTE.star, 0xffffff]), size: 0.6, life: 0.4 });
    });
    this.pip.group.visible = false;
    this.particles.burst(start, { count: 30, color: [PALETTE.star, 0xffffff, n.friend.color], speed: 5, size: 0.7, life: 0.8 });
    game.audio.sfx('boost');
    game.shake(0.2, 0.25);
    n.pulse = 1.6;
    if (!this.alive) return;
    game.loadScene(n.friend.scene);
  }

  // ================================================================== arrivals
  async _blastIn() {
    const game = this.game;
    this.state = 'busy';
    const chim = this.home.anchors.chimney.getWorldPosition(new THREE.Vector3());
    const apex = chim.clone().add(_v.set(1.2, 8.5, 1.5));
    const pos = this.pip.group.position;
    pos.copy(chim);
    this.pip.group.visible = true;
    this.camFocus = chim.clone(); this.camZoom = 0.75;
    this.pip.squash(-0.7);
    game.audio.sfx('boost');
    game.audio.sfx('whoosh', { pitch: 1.3 });
    game.shake(0.3, 0.45);
    this.particles.burst(chim, { count: 24, color: [0x9a94b8, 0x6a6488, 0xffffff], speed: 2.5, up: 2, size: 0.7, life: 1.0 });
    await this._tween(0.8, (k) => {
      pos.lerpVectors(chim, apex, easeOut(k));
      this.camFocus.lerpVectors(chim, apex, easeOut(k) * 0.55);
      for (let i = 0; i < 2; i++) this.particles.emit(_v.copy(pos).add(_v2.set(rand(-0.15, 0.15), 0.2, rand(-0.15, 0.15))), { color: pick([PALETTE.star, PALETTE.lamp, 0xffffff, PALETTE.coneAlert]), size: rand(0.5, 0.9), life: 0.7, vel: _v2.set(rand(-0.6, 0.6), rand(-3, -1), rand(-0.6, 0.6)) });
    });
    this.pip.spin();
    game.audio.sfx('sparkle');
    this.camZoom = 0.9;
    await this._tween(0.65, (k) => {
      const top = this._topOf(this.home, _v2);
      pos.lerpVectors(apex, top, easeIn(k));
      this.camFocus.lerp(top, 0.08);
      if (Math.random() < 0.7) this.particles.emit(_v.copy(pos).add(_v2.set(0, 0.5, 0)), { color: pick([PALETTE.star, 0xffffff]), size: 0.5, life: 0.5 });
    });
    game.shake(0.12, 0.2);
    this.camFocus = null; this.camZoom = 1;
    this.particles.burst(pos.clone().add(_v.set(0, 0.3, 0)), { count: 26, color: [PALETTE.star, 0xffffff, PALETTE.stardust], speed: 4, size: 0.6, life: 0.7 });
    this._land(this.home);
  }

  async _celebrate(n) {
    const game = this.game, f = n.friend;
    this.state = 'busy';
    this.camFocus = this._topOf(n, new THREE.Vector3()); this.camZoom = 0.62;
    await this.wait(0.7);

    // the friend floats down in a star bubble and pops out onto their planet
    let live = null;
    try { live = this.makers[f.id]?.({ scale: FRIEND_SCALE }); } catch (e) { console.warn(e); }
    const body = live ? live.group : n.mini;
    if (live) { n.holder.add(live.group); n.live = live; } else n.mini.visible = true;
    this.bubble.visible = true;
    this.bubble.material.color.set(f.color).multiplyScalar(0.9);
    game.audio.tone({ freq: 500, slideTo: 1000, dur: 0.8, type: 'sine', vol: 0.1 });
    await this._tween(1.0, (k) => {
      body.position.y = (1 - easeOut(k)) * 4.2 + 0.05;
      body.getWorldPosition(this.bubble.position);
      this.bubble.position.y += 0.35;
      this.bubble.scale.setScalar(1 + Math.sin(k * 20) * 0.04);
      this.glows.set(this.bubbleGlow, { pos: this.bubble.position, color: f.color, size: 3.2, alpha: 0.5 });
    });
    body.position.y = 0;
    this.bubble.visible = false;
    this.glows.set(this.bubbleGlow, { alpha: 0 });
    const at = this.bubble.position.clone();
    this.particles.burst(at, { count: 30, color: [f.color, 0xffffff], speed: 4, size: 0.6, life: 0.6 });
    game.audio.sfx('collect', { pitch: 1.2 });
    live?.hop?.();
    await this.wait(0.25);

    // ✓ stamp + confetti + fanfare
    this._celebrating = null;
    this._refresh();
    this.labels.stamp(f.id);
    game.audio.sfx('fanfare');
    game.shake(0.15, 0.25);
    const confetti = [PALETTE.pink, PALETTE.star, PALETTE.stardust, PALETTE.alien, PALETTE.boost, 0xffffff];
    this.particles.burst(at.clone().add(_v.set(0, 0.6, 0)), { count: 80, color: confetti, speed: 7, up: 5, gravity: -9, drag: 0.6, size: 0.55, life: 1.6 });
    this.pip.spin();
    this.pip.squash(-0.3);
    game.ui.toast(`${f.name} is moving to your planet!`, 2.6);
    await this.wait(0.5);
    live?.wave?.();
    await this.wait(1.0);
    live?.hop?.();

    // a little star bubble carries the good news along the path to Home
    this.bubble.visible = true;
    this.bubble.scale.setScalar(0.85);
    const N = this.nodes.length;
    const dir = n.i <= N / 2 ? -1 : 1;
    const steps = dir < 0 ? n.i : N - n.i;
    const u0 = n.i / N;
    this.camZoom = 0.95;
    game.audio.sfx('whoosh', { pitch: 1.4, vol: 0.6 });
    await this._tween(1.0 + steps * 0.45, (k) => {
      const u = ((u0 + dir * smooth(k) * steps / N) % 1 + 1) % 1;
      this.curve.getPoint(u, this.bubble.position);
      this.bubble.position.y += 1.2 + Math.sin(Math.PI * k) * 1.5;
      this.camFocus.lerp(this.bubble.position, 0.06);
      this.glows.set(this.bubbleGlow, { pos: this.bubble.position, color: f.color, size: 4.2, alpha: 0.75 });
      for (let i = 0; i < 2; i++) this.particles.emit(this.bubble.position, { color: pick([f.color, 0xffffff, PALETTE.star]), size: 0.6, life: 0.7, vel: _v.set(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5)) });
    });
    this.bubble.visible = false;
    this.glows.set(this.bubbleGlow, { alpha: 0 });
    this.particles.burst(this.bubble.position, { count: 36, color: [f.color, PALETTE.star, 0xffffff], speed: 5, size: 0.6, life: 0.8 });
    game.audio.sfx('collect', { pitch: 1.5 });
    game.audio.sfx('checkpoint');
    this.popShown = game.population;
    this._drawSign(this.popShown);
    this._hud(true);
    this.home.pulse = 1.6;
    game.ui.toast(`🏠 Population: ${this.popShown}!`, 1.8);
    await this.wait(1.4);

    // back to Pip; the arrow flies on to the next suggested planet
    this.camFocus = null; this.camZoom = 1;
    const next = this._suggested();
    if (next === this.home) game.ui.toast('Everyone is home! 🎉', 2.4);
    else game.ui.toast(`Next: ${next.friend.planet}!`, 2.0);
    game.audio.sfx('sparkle');
    this._land(n, true);
  }

  // ================================================================== per frame
  update(dt) {
    if (!this._ready) return; // (Game can tick a scene before init() resolves if loads overlap)
    const game = this.game, t = this.time;
    for (let i = this._tweens.length - 1; i >= 0; i--) {
      const tw = this._tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { this._tweens.splice(i, 1); tw.resolve(); }
    }

    this._updateNodes(dt);

    // ---- input
    if (this.state === 'idle') {
      const mv = this._readMove();
      if (mv) this._move(mv);
      else if (game.input.pressed('Jump') || game.input.pressed('Action')) this._enter();
    } else if (this.state === 'hop') {
      const mv = this._readMove();
      if (mv) this.queued = mv;
      this._updateHop(dt);
    }
    if (game.debug && this.state !== 'busy') this._debugKeys();

    // ---- Pip
    const pip = this.pip;
    if (this.state === 'idle') {
      this._placePipOnNode(this.nodes[this.cur]);
      pip.group.rotation.y = dampAngle(pip.group.rotation.y, 0, 8, dt);
    }
    pip.update(dt, { grounded: this.state !== 'hop', vy: this._pipVy || 0, speed: 0 });
    this.pipLight.position.copy(pip.group.position).y += 0.9;
    this.pipLight.visible = pip.group.visible;

    this._updateCamera(dt);
    this._updateDots(t);
    this._updateArrow(dt, t);
    this._updateGlows();
    this._updateLabels();
    this._shootingStars(dt);
    this.twinkle.tick(t);
    this._hud();
  }

  _updateNodes(dt) {
    const t = this.time;
    for (const n of this.nodes) {
      n.group.position.y = n.base.y + Math.sin(t * 0.9 + n.phase) * 0.16;
      n.spinner.rotation.y += dt * (n.friend ? 0.16 : 0.08);
      n.pulse = Math.max(0, n.pulse - dt * 2.5);
      const sel = n.i === this.cur && this.state === 'idle';
      const s = 1 + Math.sin(n.pulse * Math.PI) * 0.06 + (sel ? Math.sin(t * 3.2) * 0.012 : 0);
      n.spinner.scale.setScalar(s);
      if (n.holder) {
        const body = n.live ? n.live.group : n.mini;
        if (n.live) n.live.update?.(dt, { walking: false, speed: 0 });
        else if (body.visible) {
          const hp = (t * 0.6 + n.phase) % 3;
          body.position.y = hp < 0.5 ? Math.sin((hp / 0.5) * Math.PI) * 0.35 : 0;
          body.rotation.y = Math.sin(t * 1.3 + n.phase) * 0.35;
        }
      }
    }
    // selection ring around the current planet
    const c = this.nodes[this.cur];
    this.ring.position.copy(c.group.position);
    const rs = c.R + 0.55 + Math.sin(t * 4) * 0.08;
    this.ring.scale.setScalar(rs);
    this.ring.material.opacity = this.state === 'idle' ? 0.55 + Math.sin(t * 4) * 0.25 : 0.15;
  }

  _updateCamera(dt, snap = false) {
    const pp = this.pip.group.position;
    const focus = this.camFocus || _v.set(lerp(MAP_CENTER.x, pp.x, 0.2), pp.y * 0.3, lerp(MAP_CENTER.z, pp.z, 0.3));
    const r = snap ? 1e9 : (this.camFocus ? 3.2 : 2.4), d = snap ? 1 : dt;
    this.camTarget.x = damp(this.camTarget.x, focus.x, r, d);
    this.camTarget.y = damp(this.camTarget.y, focus.y, r, d);
    this.camTarget.z = damp(this.camTarget.z, focus.z, r, d);
    this._zoom = snap ? this.camZoom : damp(this._zoom, this.camZoom, 2.6, dt);
    const t = this.time;
    this.camera.position.copy(this.camTarget).addScaledVector(CAM_OFFSET, this._zoom);
    this.camera.position.x += Math.sin(t * 0.21) * 0.6;
    this.camera.position.y += Math.sin(t * 0.17) * 0.3;
    this.camera.lookAt(this.camTarget);
  }

  _updateDots(t) {
    const c = _c, base = DOT_BASE, hot = DOT_HOT;
    const pip = this.pip.group.position;
    for (let i = 0; i < this.dotPts.length; i++) {
      const p = this.dotPts[i];
      const tw = 0.5 + 0.5 * Math.sin(t * 2.6 - i * 0.55);
      const near = Math.max(0, 1 - p.distanceTo(pip) / 6);
      c.copy(base).lerp(hot, near * 0.7).multiplyScalar(0.75 + tw * 0.9 + near * 0.8);
      this.dots.setColorAt(i, c);
    }
    this.dots.instanceColor.needsUpdate = true;
  }

  /** The bouncing "go here next" arrow (DOM, crisp at any size) sits on the numbered flag and flies between planets. */
  _updateArrow(dt, t) {
    const target = this.arrowTarget;
    let top;
    if (target.friend) { target.group.updateMatrixWorld(true); top = target.anchors.flag.getWorldPosition(_v); }
    else { top = this._topOf(target, _v); top.y += 2.6; }
    if (this.arrowPos.lengthSq() === 0) this.arrowPos.copy(top);
    this.arrowPos.x = damp(this.arrowPos.x, top.x, 4, dt);
    this.arrowPos.y = damp(this.arrowPos.y, top.y, 6, dt);
    this.arrowPos.z = damp(this.arrowPos.z, top.z, 4, dt);
    // tuck it away while Pip stands on that planet (the card says "Next stop" instead) and during dives
    const hide = (this.state === 'idle' && this.nodes[this.cur] === target) || this._celebrating || (this.state === 'busy' && this.camZoom < 0.7);
    this.arrowScale = damp(this.arrowScale, hide ? 0 : 1, 8, dt);
    const s = _v2.copy(this.arrowPos).project(this.camera);
    const x = (s.x * 0.5 + 0.5) * window.innerWidth;
    const y = Math.max(62, (-s.y * 0.5 + 0.5) * window.innerHeight - 24) - Math.abs(Math.sin(t * 3.6)) * 14;
    this.labels.placeArrow(x, y, this.arrowScale, this.arrowScale > 0.03 && s.z < 1);
  }

  _updateGlows() {
    for (const n of this.nodes) {
      const sel = n.i === this.cur;
      this.glows.set(n.atmo, { pos: n.group.position, size: n.R * (sel ? 4.0 : 3.5) * (1 + n.pulse * 0.15), alpha: sel ? 0.3 : 0.2 });
    }
    this.glows.update(this.camera, window.innerHeight);
  }

  _updateLabels() {
    const w = window.innerWidth, h = window.innerHeight;
    const toPx = (v) => ({ x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, on: v.z < 1 });
    for (const n of this.nodes) {
      if (!n.friend) continue;
      n.group.updateMatrixWorld(true);
      const s = toPx(n.anchors.flag.getWorldPosition(_v).project(this.camera));
      this.labels.placeBadge(n.id, s.x, s.y, s.on);
    }
    const n = this._cardNode;
    if (n && this.labels.cardShown) {
      // above Pip's head if it fits, otherwise hang it under the planet
      const cw = this._cardSize?.w || 260, ch = this._cardSize?.h || 120;
      const top = this._topOf(n, _v);
      top.y += PIP_SIZE + (n.friend ? 1.2 : 2.3);
      const a = toPx(top.project(this.camera));
      const room = a.y - 14 - ch;
      const below = this.labels.below ? room < 110 : room < 80;
      let y;
      if (below) {
        _v.copy(n.group.position); _v.y -= n.R; _v.z += n.R * 0.6;
        y = clamp(toPx(_v.project(this.camera)).y + 16, 80, h - 70 - ch);
      } else y = clamp(a.y - 14, ch + 80, h - 70);
      this.labels.placeCard(clamp(a.x, cw / 2 + 12, w - cw / 2 - 12), y, below);
    }
  }

  _shootingStars(dt) {
    this._shootT -= dt;
    if (this._shootT <= 0) {
      this._shootT = rand(2.5, 5.5);
      const side = Math.random() < 0.5 ? -1 : 1;
      this._shoot = { p: new THREE.Vector3(side * rand(18, 34), rand(-9, -4), rand(-30, -14)), v: new THREE.Vector3(-side * rand(18, 26), rand(-4, -1), rand(4, 9)), life: 0.9 };
    }
    const sh = this._shoot;
    if (sh && sh.life > 0) {
      sh.life -= dt;
      for (let i = 0; i < 3; i++) {
        sh.p.addScaledVector(sh.v, dt / 3);
        this.particles.emit(sh.p, { color: i ? 0xbfe6ff : 0xffffff, size: 0.55, life: 0.45 });
      }
    }
  }

  // ================================================================== debug (?debug)
  _debugKeys() {
    const inp = this.game.input, save = this.game.save;
    let changed = false;
    ORDERED.forEach((f, i) => {
      if (!inp.pressed(`Digit${i + 1}`)) return;
      const k = save.friends.indexOf(f.id);
      if (k >= 0) save.friends.splice(k, 1); else save.friends.push(f.id);
      changed = true;
    });
    if (inp.pressed('Digit0')) { save.friends.length = 0; changed = true; }
    if (changed) {
      this.game.writeSave();
      this.popShown = this.game.population;
      this._refresh();
      if (this.state === 'idle') this._showCard(this.nodes[this.cur]);
      this.game.ui.toast(`debug: ${save.friends.join(', ') || 'no friends'}`, 1.2);
    }
    if (inp.pressed('KeyR')) {
      const n = this.nodes[this.cur];
      if (!n.friend) { this.game.ui.toast('debug: stand on a planet first', 1.2); return; }
      const k = save.friends.indexOf(n.id);
      if (k >= 0) save.friends.splice(k, 1); // so the return counts as a new rescue
      this.game.writeSave();
      this.game.loadScene('galaxy', { from: n.friend.scene, rescued: n.id, skipTitle: true });
    }
  }

  dispose() {
    this.labels?.dispose();
    this.signTex?.dispose();
    this.game.ui.hud.set('tl', '');
    this.game.ui.hud.set('bc', '');
    super.dispose();
  }
}

/** Remove the bake-only part() meshes once they're merged (anchors and groups stay). */
function stripParts(root) {
  const out = [];
  root.traverse((o) => { if (o.isMesh && o.userData.color !== undefined) out.push(o); });
  for (const o of out) o.parent.remove(o);
}

function disposeObj(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    // shared toon() materials are cached engine-wide; only dispose one-offs
    for (const m of mats) if (m.isMeshBasicMaterial) m.dispose();
  });
}
