// On-screen touch controls for phones and tablets.
//
// Works like the gamepad support: everything is turned into the same inputs the keyboard makes,
// so every chapter, menu and caption works unchanged.
//   left side   = a joystick that appears wherever your thumb lands (analog axis() + arrow keys)
//   right side  = drag to look around (like moving the mouse)
//   JUMP = Space · ❚❚ = Esc (pause)
// No STAR or USE buttons (fewer things to learn on a phone):
//   star power (Shift) happens by itself: push the stick gently to tiptoe/dim, or stand still for the Star Map
//   "Press E" prompts become tappable bubbles ("👆 Tap here to swing!"); captions are tapped to go on
//
// Turned on for coarse pointers (phones/tablets), on the first real touch, or with ?touch on desktop.
// Hidden while a menu is open or a controller is connected.

const STICK_ZONE = 0.45; // left share of the screen that starts the joystick
const LOOK_SPEED = 1.7;  // drag pixels -> "mouse" pixels

export const isTouchDevice = () =>
  new URLSearchParams(location.search).has('touch') ||
  (window.matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);

export class TouchControls {
  constructor(input, root) {
    this.input = input;
    this.active = false;
    this.visible = false;
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.held = new Set();       // key codes held by buttons
    this.stickKeys = new Set();  // arrow keys held by the stick

    const el = this.el = document.createElement('div');
    el.className = 'touch-ui';
    el.innerHTML = `
      <div class="tz tz-left"></div>
      <div class="tz tz-right"></div>
      <div class="t-stick"><div class="t-knob"></div></div>
      <button class="tb tb-pause" data-code="Escape" aria-label="Pause"><i></i><i></i></button>
      <button class="tb tb-jump" data-code="Space" aria-label="Jump">⤒<small>JUMP</small></button>`;
    root.appendChild(el);
    this.stickEl = el.querySelector('.t-stick');
    this.stickEl.style.setProperty('--r', `${this._radius()}px`);
    this.knobEl = el.querySelector('.t-knob');

    this.rotateEl = document.createElement('div');
    this.rotateEl.className = 'rotate-msg';
    this.rotateEl.innerHTML = '<div class="phone">📱</div><div>Turn your phone sideways to play!</div>';
    root.appendChild(this.rotateEl);

    // buttons: hold = key down
    for (const b of el.querySelectorAll('.tb')) {
      const code = b.dataset.code;
      const down = (e) => {
        e.preventDefault();
        b.setPointerCapture?.(e.pointerId);
        b.classList.add('on');
        this._key(code, true);
        if (navigator.vibrate) navigator.vibrate(8);
      };
      const up = (e) => {
        e.preventDefault();
        b.classList.remove('on');
        this._key(code, false);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // joystick (left) and look (right)
    const left = el.querySelector('.tz-left'), right = el.querySelector('.tz-right');
    left.addEventListener('pointerdown', (e) => this._stickStart(e));
    right.addEventListener('pointerdown', (e) => {
      // a thumb that lands in the stick area of the right zone (very left edge) still works as a look drag
      e.preventDefault();
      right.setPointerCapture?.(e.pointerId);
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) this._stickMove(e);
      else if (e.pointerId === this.look.id) {
        this.input.mouse.dx += (e.clientX - this.look.x) * LOOK_SPEED;
        this.input.mouse.dy += (e.clientY - this.look.y) * LOOK_SPEED;
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    }, { passive: false });
    const end = (e) => {
      if (e.pointerId === this.stick.id) this._stickEnd();
      if (e.pointerId === this.look.id) this.look.id = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    // iPhone Safari's toolbars make 100vh taller than what you see: track the real height for layout
    const setVh = () => document.documentElement.style.setProperty('--vh', `${window.innerHeight}px`);
    setVh();
    window.addEventListener('resize', setVh);

    // tappable prompt bubbles stand in for the E key
    document.addEventListener('pointerdown', (e) => {
      const t = e.target.closest?.('.tap-act');
      if (!t) return;
      e.preventDefault();
      t.classList.add('on');
      this.input._synth('keydown', 'KeyE');
      setTimeout(() => { this.input._synth('keyup', 'KeyE'); t.classList.remove('on'); }, 90);
    }, true);
    this._still = 0;

    // a phone with no coarse-pointer report (rare) still gets controls on its first touch
    window.addEventListener('touchstart', () => { if (!this.active) this.setActive(true); }, { passive: true });
    if (isTouchDevice()) this.setActive(true);
  }

  setActive(on) {
    this.active = on;
    document.body.classList.toggle('touch', on);
    this.input.wantPointerLock?.(false);
  }

  /** Every frame from Game. show = the player is in control (no menu, no title card, no controller). */
  update(show, dt = 1 / 60) {
    const vis = this.active && show;
    if (vis !== this.visible) {
      this.visible = vis;
      this.el.classList.toggle('show', vis);
      if (!vis) this.releaseAll();
    }
    if (this.visible) this._autoStar(dt);
  }

  /**
   * Star power (Shift) without a button: on while the stick is pushed gently (tiptoe = dim & sneak in
   * Chapter 1) or after standing still for a moment (the Star Map trail on the planets). Off while running.
   */
  _autoStar(dt) {
    const mag = Math.hypot(this.stick.x, this.stick.y);
    if (mag > 0.01) this._still = 0; else this._still += dt;
    const gentle = mag > 0.01 && mag < 0.55;
    const want = gentle || this._still > 0.6;
    if (want !== this.held.has('ShiftLeft')) this._key('ShiftLeft', want);
  }

  get portrait() { return this.active && window.innerHeight > window.innerWidth * 1.05; }
  showRotate(on) { this.rotateEl.classList.toggle('show', on); }

  /** Phones (Android) can go full screen and lock to landscape after a tap. iPhones ignore this. */
  goFullscreen() {
    if (!this.active || document.fullscreenElement) return;
    const de = document.documentElement;
    const p = de.requestFullscreen?.({ navigationUI: 'hide' });
    p?.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  }

  releaseAll() {
    for (const c of [...this.held]) this._key(c, false);
    for (const b of this.el.querySelectorAll('.tb.on')) b.classList.remove('on');
    this._stickEnd();
    this.look.id = null;
  }

  // ---------------------------------------------------------------- internals
  _key(code, down) {
    if (down === this.held.has(code)) return;
    if (down) this.held.add(code); else this.held.delete(code);
    this.input._synth(down ? 'keydown' : 'keyup', code);
  }

  _radius() { return Math.max(42, Math.min(78, window.innerHeight * 0.14)); }

  _stickStart(e) {
    e.preventDefault();
    if (this.stick.id !== null) return;
    e.target.setPointerCapture?.(e.pointerId);
    const R = this._radius();
    // keep the whole stick on screen
    const ox = Math.max(R + 8, e.clientX), oy = Math.min(window.innerHeight - R - 8, Math.max(R + 8, e.clientY));
    Object.assign(this.stick, { id: e.pointerId, ox, oy, x: 0, y: 0 });
    this.stickEl.style.setProperty('--r', `${R}px`);
    this.stickEl.style.transform = `translate(${ox}px, ${oy}px)`;
    this.stickEl.classList.add('on');
    this._stickMove(e);
  }

  _stickMove(e) {
    const R = this._radius();
    let dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; }
    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    // y up = forward (like the gamepad), small dead zone, full tilt a bit before the rim
    const k = (v) => { const a = Math.abs(v); return a < 0.12 ? 0 : Math.sign(v) * Math.min(1, (a - 0.12) / 0.76); };
    this.stick.x = k(dx / R);
    this.stick.y = k(-dy / R);
    this._stickArrows();
  }

  _stickEnd() {
    this.stick.id = null;
    this.stick.x = this.stick.y = 0;
    this.stickEl.classList.remove('on');
    this.stickEl.style.transform = ''; // back to its resting spot (bottom-left, faint)
    this.knobEl.style.transform = '';
    this._stickArrows();
  }

  /** Push past 60% = arrow key held (menus and arrow-key code like the galaxy map respond). */
  _stickArrows() {
    const { x, y } = this.stick, want = new Set();
    if (y > 0.6) want.add('ArrowUp');
    if (y < -0.6) want.add('ArrowDown');
    if (x < -0.6) want.add('ArrowLeft');
    if (x > 0.6) want.add('ArrowRight');
    for (const c of want) if (!this.stickKeys.has(c)) this.input._synth('keydown', c);
    for (const c of this.stickKeys) if (!want.has(c)) this.input._synth('keyup', c);
    this.stickKeys = want;
  }
}

// ---------------------------------------------------------------- hint text
// Chapters write hints for keyboards ("Press E", "hold SHIFT"). On touch screens we reword them for the buttons.
const RULES = [
  // "Press E" prompt bubbles become the button: tap the bubble
  [/<span class="pill">Press E to ([^<]*)<\/span>/g, '<span class="pill tap-act">👆 Tap here to $1</span>'],
  [/<span class="pill">Press E<\/span>/g, '<span class="pill tap-act">👆 Tap here</span>'],
  [/<span class="pill">E = skip<\/span>/g, '<span class="pill tap-act">👆 Skip</span>'],
  [/↑\/↓ walk · ←\/→ turn/g, '🕹️ walk &amp; turn'],
  [/Arrow keys move/gi, '🕹️ move'],
  [/Arrow keys = steer/gi, '🕹️ = steer'],
  [/ARROWS walk/g, '🕹️ walk'],
  [/← → choose/g, '🕹️ choose'],
  [/Press SPACE twice/g, 'Tap JUMP twice'],
  [/hold SPACE = glide/gi, 'hold JUMP = glide'],
  [/Hold SPACE/g, 'Hold JUMP'],
  [/Press (<b>)?SPACE/g, 'Tap $1JUMP'],
  [/Try SPACE/g, 'Tap JUMP'],
  [/\bSPACE\b/g, 'JUMP'],
  // star power happens by itself on touch screens
  [/hold (<b>)?SHIFT(<\/b>)? to dim &amp; sneak/g, 'push gently to sneak'],
  [/ · hold SHIFT Star Map/g, ' · stand still = Star Map'],
  [/\bHold SHIFT\b/g, 'Stand still'],
  [/\bhold SHIFT\b/g, 'stand still'],
  [/\bSHIFT\b/g, 'STAR'],
  [/ · E (talk|use)\b/g, ''],
  [/Press E\b/g, 'Tap here'],
  [/press Enter/g, 'tap here'],
  [/Click to look around with the mouse/g, 'Drag on the right side to look around'],
];
export function touchText(s) {
  if (typeof s !== 'string' || !document.body.classList.contains('touch')) return s;
  for (const [re, to] of RULES) s = s.replace(re, to);
  return s;
}
