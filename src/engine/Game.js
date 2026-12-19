// The Game: renderer, main loop, chapter flow, menus, pause, save, shake, hit-stop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Input } from './Input.js';
import { Audio } from './Audio.js';
import { UI } from './UI.js';
import { TouchControls, isTouchDevice } from './Touch.js';
import { StarHero } from './StarHero.js';
import { makeStarfield, makeSkyDome, PALETTE, glowMat, makeGlow, rand } from './fx.js';

// Global glow amount. Chapters set bloom in their own terms; this scales all of it (0.5 = half glow).
const BLOOM_SCALE = 0.5;
import { CHAPTERS, SCENES } from '../chapters/index.js';

const SAVE_KEY = 'pipsWayHome.save.v1';
const GAME_TITLE = 'STAR ESCAPE';
const GAME_SUBTITLE = "Pip's Way Home";

function defaultSave() {
  return { unlocked: 1, stardust: { 1: 0, 2: 0, 3: 0, 4: 0 }, secrets: [], finished: false,
    // post-game galaxy: rescued friend ids, ids already celebrated at home, Wish Tree party played, last map node
    friends: [], friendsWelcomed: [], partyDone: false, galaxyNode: 'home',
    settings: { fancyGlow: true } };
}

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.params = new URLSearchParams(location.search);
    this.debug = this.params.has('debug');

    // ---- renderer
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Phones have very dense screens (3x); 1.5x looks the same at arm's length and is much cheaper.
    this._maxDpr = isTouchDevice() ? 1.5 : 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this._maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.info.autoReset = !this.debug;

    // ---- post (half-res bloom)
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8 * BLOOM_SCALE, 0.45, 0.72);
    this.bloomStrength = 0.8; // the chapter-facing value (before BLOOM_SCALE)
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this._bloomDefaults = { strength: 0.8, radius: 0.45, threshold: 0.72 };

    // ---- systems
    this.input = new Input(canvas);
    this.audio = new Audio();
    this.ui = new UI(uiRoot);
    this.touch = new TouchControls(this.input, uiRoot);
    this.input.touch = this.touch;
    this.save = this._loadSave();

    // ---- state
    this.state = 'title';        // title | loading | intro | playing | paused | ending
    this.chapter = null;
    this.chapterIndex = -1;
    this.runStardust = 0;
    this._shake = { t: 0, dur: 0, amp: 0 };
    this._hitStop = 0;
    this._streak = { n: 0, t: 0 };
    this._fps = { frames: 0, t: 0, value: 0 };
    this._last = performance.now();
    this._loadToken = 0;

    this.menuEl = document.createElement('div');
    this.menuEl.style.display = 'none';
    uiRoot.appendChild(this.menuEl);
    if (this.debug) {
      this.debugEl = document.createElement('div');
      Object.assign(this.debugEl.style, { position: 'absolute', left: '8px', bottom: '8px', font: '12px monospace', color: '#0f0', background: 'rgba(0,0,0,0.5)', padding: '4px 6px', zIndex: 10 });
      uiRoot.appendChild(this.debugEl);
    }

    window.addEventListener('resize', () => this._resize());
    this._resize();

    // first gesture unlocks audio
    const unlock = () => { this.audio.unlock(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // switching apps / locking the phone mid-game pauses it
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });
    // iPhone Safari only lets sound start from these
    window.addEventListener('touchend', unlock);
    window.addEventListener('click', unlock);

    // losing pointer lock while playing (Esc) = pause
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.state === 'playing' && this.chapter?.usesPointerLock) this.pause();
      this._updateClickHint();
    });

    // menus: keyboard + controller navigation
    window.addEventListener('keydown', (e) => this._menuKey(e));
    this.input.onPadConnect = () => {
      this.audio.unlock();
      this.ui.toast('🎮 Controller ready!', 1.6);
      this.ui.clickHint(false);
    };

    window.__game = this; // handy for debugging/automation
    this._buildTitleScene();
  }

  // ------------------------------------------------------------------ boot
  start() {
    const ch = parseInt(this.params.get('chapter'), 10);
    const scene = this.params.get('scene');
    if (scene && SCENES[scene]) {
      // dev shortcut: ?scene=galaxy  (acts as if the main story is finished)
      this.save.unlocked = CHAPTERS.length;
      this.save.finished = true;
      this.loadScene(scene);
    } else if (ch >= 1 && ch <= CHAPTERS.length) {
      this.save.unlocked = Math.max(this.save.unlocked, CHAPTERS.length);
      this.loadChapter(ch - 1);
    } else {
      this.showTitle();
    }
    this.renderer.setAnimationLoop(() => this._frame());
  }

  // ------------------------------------------------------------------ save
  _loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && typeof s === 'object') return { ...defaultSave(), ...s, settings: { ...defaultSave().settings, ...(s.settings || {}) } };
    } catch { /* ignore */ }
    return defaultSave();
  }
  writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* ignore */ } }
  unlockSecret(name) {
    if (!this.save.secrets.includes(name)) { this.save.secrets.push(name); this.writeSave(); }
  }
  markFinished() { this.save.finished = true; this.writeSave(); }
  /** Post-game: an alien friend moved to Pip's planet. Returns true if new. */
  rescueFriend(id) {
    if (this.save.friends.includes(id)) return false;
    this.save.friends.push(id);
    this.writeSave();
    return true;
  }
  /** Pip + Zib + rescued friends. */
  get population() { return 2 + this.save.friends.length; }

  // ------------------------------------------------------------------ chapter flow
  /**
   * Load a chapter by index (0-based). params are handed to the chapter as `this.params`
   * (e.g. loadChapter(3, { entry: 'chimney-return' })). params.skipTitle skips the title card.
   */
  loadChapter(index, params = {}) {
    const meta = CHAPTERS[index];
    if (!meta) return;
    return this._load(meta, index, params, `Chapter ${meta.number}`);
  }

  /**
   * Load an extra scene that isn't in the chapter list (galaxy map, mini-planets):
   *   game.loadScene('galaxy', { from: 'home' })
   * See SCENES in src/chapters/index.js. They count as part of their `chapter` for HUD/stardust.
   */
  loadScene(id, params = {}) {
    const meta = SCENES[id];
    if (!meta) { console.warn('unknown scene', id); return; }
    return this._load(meta, (meta.chapter || 4) - 1, { ...params, sceneId: id }, meta.kicker || '');
  }

  async _load(meta, index, params, kicker) {
    if (this.state === 'loading') return;
    // A newer load supersedes any older one still awaiting (e.g. a load started during a title card).
    const token = ++this._loadToken;
    if (this._perf) this._perf.grace = 4; // loading hitches don't count as "slow device"
    const stale = () => token !== this._loadToken;
    this.state = 'loading';
    this._hideMenu();
    this.input.enabled = false;
    await this.ui.fadeOut();
    this._disposeChapter();
    this.ui.reset();
    this.audio.music(null);

    const mod = await meta.load();
    const ChapterClass = mod.default;
    const ch = new ChapterClass(this, meta.number || meta.chapter || 4);
    ch.params = params || {};
    ch.sceneId = params?.sceneId || null;
    this.chapter = ch;
    this.chapterIndex = index;
    this.runStardust = 0;
    this.setBloom(this._bloomDefaults);
    await ch.init();
    if (this.chapter !== ch || stale()) return;
    this._resize();
    this.input.wantPointerLock(!!ch.usesPointerLock);

    this.state = 'intro';
    // render a frame before fading in to compile shaders
    this.renderer.compile(ch.scene, ch.camera);
    this.ui.fadeIn();
    this.audio.music(meta.music);
    if (!params?.skipTitle && meta.title) await this.ui.titleCard(kicker, meta.title, meta.sub || '', meta.titleHold ?? 2.4);
    else await this.ui.wait(0.4);
    if (this.chapter !== ch || stale() || this.state !== 'intro') return;
    this.state = 'playing';
    this.input.enabled = true;
    this._updateHud();
    ch.started = true;
    ch.start();
    this._updateClickHint();
  }

  /** Called by a chapter (via this.complete()) when it is won and its outro is over. */
  completeChapter(number) {
    const s = this.save;
    s.unlocked = Math.max(s.unlocked, Math.min(CHAPTERS.length, number + 1));
    s.stardust[number] = Math.max(s.stardust[number] || 0, this.runStardust);
    this.writeSave();
    if (number < CHAPTERS.length) this.loadChapter(number); // index of the next chapter = number
    else this.showTitle();
  }

  _disposeChapter() {
    if (!this.chapter) return;
    // remember best stardust even when quitting mid-chapter
    const n = this.chapter.number;
    this.save.stardust[n] = Math.max(this.save.stardust[n] || 0, this.runStardust);
    this.writeSave();
    this.chapter.dispose();
    this.chapter = null;
    this.input.wantPointerLock(false);
    this.renderer.renderLists.dispose();
  }

  // ------------------------------------------------------------------ helpers for chapters
  shake(amp = 0.25, dur = 0.25) {
    this.input.rumble(Math.min(1, amp * 1.6), Math.min(1, amp * 2.4), Math.max(80, dur * 1000));
    if (amp >= this._shake.amp * (1 - this._shake.t / Math.max(0.001, this._shake.dur))) this._shake = { t: 0, dur, amp };
  }
  hitStop(s = 0.06) { this._hitStop = Math.max(this._hitStop, s); this.input.rumble(0.7, 0.4, 120); }
  setBloom({ strength, radius, threshold } = {}) {
    if (strength !== undefined) { this.bloomStrength = strength; this.bloom.strength = strength * BLOOM_SCALE; }
    if (radius !== undefined) this.bloom.radius = radius;
    if (threshold !== undefined) this.bloom.threshold = threshold;
  }
  collectStardust(pos = null) {
    this.runStardust++;
    const now = performance.now() / 1000;
    this._streak.n = now - this._streak.t < 1.5 ? Math.min(this._streak.n + 1, 12) : 0;
    this._streak.t = now;
    this.audio.sfx('collect', { pitch: 1 + this._streak.n * 0.06 });
    if (pos && this.chapter) this.chapter.particles.burst(pos, { count: 10, color: [PALETTE.stardust, 0xffffff], speed: 3, size: 0.3, life: 0.5 });
    this._updateHud();
  }
  _updateHud() {
    const meta = CHAPTERS[this.chapterIndex];
    if (!meta) return;
    this.ui.hud.set('tr', `<span class="pill">✦ ${this.runStardust}</span>`);
  }

  // ------------------------------------------------------------------ pause
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._pausedAt = performance.now();
    this.input.enabled = false;
    this._showMenu(this._pauseMenuHtml(), (act) => {
      if (act === 'resume') this.resume();
      if (act === 'checkpoint') { this.resume(); this.chapter?.respawn(); }
      if (act === 'chapters') this.showChapterSelect(true);
      if (act === 'title') { this._disposeChapter(); this.showTitle(); }
      if (act === 'sound') { this.audio.setMuted(!this.audio.muted); this.state = 'playing'; this.pause(); }
      const extra = this.chapter?.pauseMenuExtras?.find((x) => x.act === act);
      if (extra) { this._hideMenu(); this.state = 'playing'; this.input.enabled = true; extra.run(); return; }
      if (act === 'glow') { this.save.settings.fancyGlow = !this.save.settings.fancyGlow; this.writeSave(); this.state = 'playing'; this.pause(); }
    });
  }
  resume() {
    if (this.state !== 'paused') return;
    this._hideMenu();
    this.state = 'playing';
    this.input.enabled = true;
    if (this.chapter?.usesPointerLock) this.canvas.requestPointerLock?.();
    this._last = performance.now();
  }
  _pauseMenuHtml() {
    return `<h2>Paused</h2>
      <div class="row pause-list" style="flex-direction:column;align-items:center">
        <button data-act="resume">Keep Playing</button>
        <button class="secondary" data-act="checkpoint">Back to Checkpoint</button>
        ${(this.chapter?.pauseMenuExtras || []).map((x) => `<button class="secondary" data-act="${x.act}">${x.label}</button>`).join('')}
        <button class="secondary" data-act="chapters">Chapter Select</button>
        <button class="secondary" data-act="sound">Sound: ${this.audio.muted ? 'OFF' : 'ON'}</button>
        <button class="secondary" data-act="glow">Fancy Glow: ${this.save.settings.fancyGlow ? 'ON' : 'OFF'}</button>
        <button class="secondary" data-act="title">Title Screen</button>
      </div>`;
  }

  // ------------------------------------------------------------------ menus
  showTitle() {
    this._disposeChapter();
    this.ui.reset();
    this.state = 'title';
    this.chapterIndex = -1;
    this.input.enabled = true;
    this.ui.fadeIn();
    this.audio.music('title');
    const star = this.save.finished ? ' <span title="You finished the game!">⭐</span>' : '';
    this._showMenu(`
      <h1>${GAME_TITLE}</h1>
      <h2>${GAME_SUBTITLE}${star}</h2>
      <div class="row" style="margin-top:20px">
        <button data-act="play">${this.save.unlocked > 1 ? 'Continue' : 'Play'}</button>
        <button class="secondary" data-act="chapters">Chapter Select</button>
      </div>
      ${this.touch.active ? `
      <p class="controls" style="margin-top:14px">👍 Left thumb = move (push gently to sneak) &nbsp;·&nbsp; ⤒ JUMP &nbsp;·&nbsp; stand still = Star Map</p>
      <p class="controls">👆 Tap the bubbles to talk &amp; play &nbsp;·&nbsp; drag the right side to look around &nbsp;·&nbsp; hold your phone sideways</p>` : `
      <p class="controls" style="margin-top:18px">Arrow keys = move &nbsp;·&nbsp; Space = jump &nbsp;·&nbsp; Shift = star power &nbsp;·&nbsp; Esc = pause</p>
      <p class="controls">🎮 Controller: stick = move &nbsp;·&nbsp; ✕ = jump &nbsp;·&nbsp; R2 / L2 = star power &nbsp;·&nbsp; ▢ = use &nbsp;·&nbsp; right stick = look &nbsp;·&nbsp; Options = pause</p>`}
      <p class="controls" style="opacity:0.55">A game by Jude</p>`, (act) => {
      this.audio.unlock();
      this.audio.sfx('click');
      // After the ending, Continue goes to your finished home planet (friends, open door), not a story replay.
      if (act === 'play') {
        if (this.save.finished) this.loadChapter(CHAPTERS.length - 1, { entry: 'continue' });
        else this.loadChapter(Math.min(this.save.unlocked, CHAPTERS.length) - 1);
      }
      if (act === 'chapters') this.showChapterSelect(false);
    });
  }

  showChapterSelect(fromPause) {
    const cards = CHAPTERS.map((c) => {
      const locked = c.number > this.save.unlocked;
      const dust = this.save.stardust[c.number] || 0;
      return `<button class="chapter" data-act="ch${c.number}" ${locked ? 'disabled' : ''}>
        ${locked ? '🔒' : '⭐'} Chapter ${c.number}<small>${c.title}</small><small>✦ ${dust}</small></button>`;
    }).join('');
    this._showMenu(`<h2>Chapter Select</h2><div class="row">${cards}</div>
      <button class="secondary" data-act="back" style="margin-top:10px">Back</button>`, (act) => {
      this.audio.sfx('click');
      if (act === 'back') { if (fromPause) { this.state = 'playing'; this.pause(); } else this.showTitle(); return; }
      const n = parseInt(act.slice(2), 10);
      if (n) this.loadChapter(n - 1);
    });
  }

  _showMenu(html, onAction) {
    this.menuEl.className = 'menu';
    this.menuEl.innerHTML = html;
    this.menuEl.style.display = 'flex';
    this.menuEl.onclick = (e) => {
      this.touch.goFullscreen(); // phones: a menu tap is a good moment to go full screen
      const b = e.target.closest('button[data-act]');
      if (b && !b.disabled) onAction(b.dataset.act);
    };
    this.menuEl.onmouseover = (e) => {
      const b = e.target.closest('button[data-act]');
      if (b && !b.disabled) this._selectButton(this._menuButtons().indexOf(b));
    };
    this.ui.clickHint(false);
    // pre-select a button so controller / keyboard players can navigate right away
    const btns = this._menuButtons();
    const first = btns.findIndex((b) => ['play', 'resume'].includes(b.dataset.act));
    this._selectButton(first >= 0 ? first : 0);
  }

  _menuButtons() { return [...this.menuEl.querySelectorAll('button[data-act]')].filter((b) => !b.disabled); }

  _selectButton(i) {
    const btns = this._menuButtons();
    if (!btns.length) return;
    this._menuSel = (i + btns.length) % btns.length;
    btns.forEach((b, j) => b.classList.toggle('sel', j === this._menuSel));
    btns[this._menuSel].focus({ preventScroll: true });
  }

  /** Arrow keys / D-pad / stick move the highlight; Cross/Space/Enter press it; Circle/Backspace goes back. */
  _menuKey(e) {
    if (this.menuEl.style.display === 'none') return;
    const prev = ['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyA'], next = ['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD'];
    if (prev.includes(e.code) || next.includes(e.code)) {
      e.preventDefault();
      this._selectButton((this._menuSel ?? 0) + (prev.includes(e.code) ? -1 : 1));
      this.audio.sfx('blip');
      return;
    }
    // Real keyboard Space/Enter already "click" the focused button; synthetic (controller) ones need a hand.
    if ((e.code === 'Space' || e.code === 'Enter') && !e.isTrusted) {
      this._menuButtons()[this._menuSel ?? 0]?.click();
      return;
    }
    if (e.code === 'Backspace') {
      const back = this.menuEl.querySelector('button[data-act="back"], button[data-act="resume"]');
      back?.click();
    }
  }
  _hideMenu() { this.menuEl.style.display = 'none'; this.menuEl.onclick = null; }

  _updateClickHint() {
    const show = this.state === 'playing' && this.chapter?.usesPointerLock && !document.pointerLockElement && this.chapter.time < 20 && !this.input.pad.connected && !this.touch.active;
    this.ui.clickHint(show);
  }

  // ------------------------------------------------------------------ title backdrop
  _buildTitleScene() {
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
    cam.position.set(0, 0.6, 5.5);
    scene.add(makeSkyDome(PALETTE.night, PALETTE.twilight));
    scene.add(makeStarfield(1800, 400, { size: 2 }));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 16), glowMat(PALETTE.moon, 1.0));
    moon.position.set(52, 26, -110);
    const moonGlow = makeGlow(PALETTE.moon, 34, 0.22);
    moonGlow.position.copy(moon.position);
    scene.add(moon, moonGlow);
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const pip = new StarHero({ light: false, shadow: false, size: 1.3, crown: this.save.secrets.includes('crown') });
    pip.group.position.set(-3.4, 0, 0);
    pip.setGlow(0.55);
    scene.add(pip.group);
    this.title = { scene, cam, pip, t: 0, moon };
  }

  _updateTitle(dt) {
    const T = this.title;
    T.t += dt;
    T.pip.group.position.y = 0.35 + Math.sin(T.t * 1.6) * 0.15;
    T.pip.group.rotation.y = 0.5 + Math.sin(T.t * 0.7) * 0.4;
    if (Math.random() < dt * 0.25) T.pip.spin();
    T.pip.update(dt, { grounded: true });
    T.cam.position.x = Math.sin(T.t * 0.15) * 0.4;
    T.cam.lookAt(0, 0.2, 0);
  }

  // ------------------------------------------------------------------ loop
  /**
   * Safety net for slower phones/laptops: if the game runs under ~40 fps for a few seconds while playing,
   * step the quality down (sharpness first, then the glow effect). Each step happens at most once.
   */
  _watchPerformance(rawDt) {
    const pf = this._perf ??= { t: 0, frames: 0, slow: 0, level: 0, grace: 4 };
    if (this.state !== 'playing' || rawDt > 0.5) return;
    if (pf.grace > 0) { pf.grace -= rawDt; return; }
    pf.t += rawDt; pf.frames++;
    if (pf.t < 2.5) return;
    const fps = pf.frames / pf.t;
    pf.t = 0; pf.frames = 0;
    pf.slow = fps < 40 ? pf.slow + 1 : 0;
    if (pf.slow < 2 || pf.level >= 3) return;
    pf.slow = 0; pf.level++; pf.grace = 2;
    const dpr = this.renderer.getPixelRatio();
    if (pf.level === 1 && dpr > 1) this.renderer.setPixelRatio(1);
    else if (pf.level <= 2 && this.save.settings.fancyGlow) { pf.level = 2; this.save.settings.fancyGlow = false; }
    else { pf.level = 3; this.renderer.setPixelRatio(Math.max(0.75, dpr * 0.8)); }
    this._resize();
    if (this.debug) console.log('[perf] lowered quality to level', pf.level, 'at', Math.round(fps), 'fps');
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    // half-res bloom
    this.bloom.resolution.set(w / 2, h / 2);
    this.bloom.setSize?.(w / 2, h / 2);
    const cams = [this.chapter?.camera, this.title?.cam].filter(Boolean);
    for (const c of cams) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }

  _frame() {
    const now = performance.now();
    const rawDt = (now - this._last) / 1000;
    let dt = Math.min(rawDt, 1 / 20);
    this._last = now;
    if (this.debug) this.renderer.info.reset();
    this.input.pollGamepads(dt);
    this.ui.padGlyphs = this.input.pad.connected;
    this.ui.menuOpen = this.menuEl.style.display === 'flex';
    this.input.menuMode = this.menuEl.style.display !== 'none';
    // touch screens: controls only while playing; holding the phone upright pauses with a "turn sideways" note
    const portrait = this.touch.portrait;
    this.touch.showRotate(portrait);
    if (portrait && this.state === 'playing') this.pause();
    this.touch.update(this.state === 'playing' && !this.ui.menuOpen && !this.input.pad.connected && !portrait, Math.min(rawDt, 0.1));
    this._watchPerformance(rawDt);
    this.audio.update();
    // music ducks during captions
    if (this.audio.musicBus) this.audio.musicBus.gain.value += ((this.ui.isTalking ? 0.18 : 0.35) - this.audio.musicBus.gain.value) * 0.1;

    // (Esc may both release pointer lock -> pause, and arrive as a keydown; ignore the echo)
    const escOk = performance.now() - (this._pausedAt || 0) > 350;
    if (this.state === 'playing' && this.input.pressed('Escape')) this.pause();
    else if (this.state === 'paused' && escOk && this.input.down.has('Escape') && this.input.justDown.has('Escape')) this.resume();

    let scene, camera;
    if (this.chapter && this.state !== 'title') {
      const ch = this.chapter;
      if (this.state !== 'paused' && this.state !== 'loading') {
        if (this._hitStop > 0) { this._hitStop -= dt; dt = 0; }
        ch._tick(dt);
        ch.update(dt);
      }
      scene = ch.scene; camera = ch.camera;
    } else {
      this._updateTitle(dt);
      scene = this.title.scene; camera = this.title.cam;
    }

    // screen shake (applied only for this render)
    let sdx = 0, sdy = 0;
    const sh = this._shake;
    if (sh.t < sh.dur && this.state !== 'paused') {
      sh.t += Math.max(dt, 1 / 120);
      const k = sh.amp * Math.max(0, 1 - sh.t / sh.dur);
      sdx = (Math.random() - 0.5) * 2 * k;
      sdy = (Math.random() - 0.5) * 2 * k;
      camera.position.x += sdx;
      camera.position.y += sdy;
    }

    if (this.save.settings.fancyGlow) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
      this.composer.render(dt);
    } else {
      this.renderer.render(scene, camera);
    }

    camera.position.x -= sdx;
    camera.position.y -= sdy;

    if (this.debug) {
      const f = this._fps;
      f.frames++; f.t += dt;
      if (f.t >= 0.5) { f.value = Math.round(f.frames / f.t); f.frames = 0; f.t = 0; }
      const info = this.renderer.info;
      this.debugEl.textContent = `${f.value} fps · ${info.render.calls} calls · ${info.render.triangles} tris · ${this.state}`;
    }
    if (this.state === 'playing' && this.chapter?.usesPointerLock && (this.chapter.time > 20 || this.input.pad.connected || this.touch.active)) this.ui.clickHint(false);
    this.input.endFrame();
  }
}
