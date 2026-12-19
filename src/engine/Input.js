// Keyboard + mouse input.
// - isDown(code): held this frame
// - pressed(code): went down this frame (edge)
// - released(code): went up this frame
// - axis(): {x, y} from WASD / arrow keys, x = right, y = forward, length <= 1
// - mouse.dx / mouse.dy: pointer-lock (or drag) movement this frame
// Codes are KeyboardEvent.code values: 'KeyW', 'Space', 'ShiftLeft', 'ArrowUp', ...
// Aliases: 'Shift' (either), 'Jump' (Space), 'Action' (KeyE or Enter).
//
// Gamepads (PS5 DualSense, Xbox, ... via the browser's standard mapping): pollGamepads(dt) each frame.
// Buttons are turned into the same key codes the keyboard uses (dispatched as synthetic key events,
// so every chapter, caption-skip and menu works unchanged). Left stick drives axis() analog,
// right stick feeds mouse.dx/dy like a mouse.
//   Cross (X) = Space · Square / Triangle = E · Circle = E (Back in menus) · L1/R1/L2/R2 = Shift
//   Options = Esc (pause) · D-pad = arrow keys · Left stick = move · Right stick = camera

const ALIASES = {
  Shift: ['ShiftLeft', 'ShiftRight'],
  Jump: ['Space'],
  Action: ['KeyE', 'Enter'],
  Up: ['KeyW', 'ArrowUp'],
  Down: ['KeyS', 'ArrowDown'],
  Left: ['KeyA', 'ArrowLeft'],
  Right: ['KeyD', 'ArrowRight'],
};

// Standard-mapping button index -> key code (gameplay). Circle is context dependent (see _padCodes).
const PAD_BUTTONS = {
  0: 'Space',       // Cross / A
  2: 'KeyE',        // Square / X
  3: 'KeyE',        // Triangle / Y
  4: 'ShiftLeft', 5: 'ShiftLeft', 6: 'ShiftLeft', 7: 'ShiftLeft', // L1 R1 L2 R2
  9: 'Escape',      // Options / Menu
  12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight',
};
const DEADZONE = 0.18;

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.justDown = new Set();
    this.justUp = new Set();
    this.mouse = { dx: 0, dy: 0, buttons: 0, clicked: false, locked: false, wheel: 0 };
    this.pointerLockWanted = false;
    this.enabled = true;
    // gamepad state
    this.pad = { connected: false, id: '', stick: { x: 0, y: 0 }, held: new Set() };
    this.menuMode = false; // set by Game while a menu is open (Circle = Back)
    this.onPadConnect = null; // (id) => void
    window.addEventListener('gamepadconnected', (e) => {
      this.pad.connected = true; this.pad.id = e.gamepad.id;
      this.onPadConnect?.(e.gamepad.id);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.pad.connected = [...(navigator.getGamepads?.() || [])].some(Boolean);
      this._releasePad();
    });

    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.justDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.justUp.add(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); });

    canvas.addEventListener('mousedown', (e) => {
      this.mouse.buttons |= 1 << e.button;
      this.mouse.clicked = true;
      if (this.pointerLockWanted && !this.mouse.locked) canvas.requestPointerLock?.();
    });
    window.addEventListener('mouseup', (e) => { this.mouse.buttons &= ~(1 << e.button); });
    window.addEventListener('mousemove', (e) => {
      // Accept movement when pointer-locked, or while dragging with any button.
      if (this.mouse.locked || this.mouse.buttons) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
      }
    });
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.mouse.locked = document.pointerLockElement === canvas;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _codes(code) { return ALIASES[code] || [code]; }
  isDown(code) { return this.enabled && this._codes(code).some((c) => this.down.has(c)); }
  pressed(code) { return this.enabled && this._codes(code).some((c) => this.justDown.has(c)); }
  released(code) { return this.enabled && this._codes(code).some((c) => this.justUp.has(c)); }

  axis() {
    if (!this.enabled) return { x: 0, y: 0 };
    // analog stick wins when it's being pushed
    const st = this.pad.stick;
    if (Math.hypot(st.x, st.y) > DEADZONE) return { x: st.x, y: st.y };
    const ts = this.touch?.stick; // on-screen joystick (Touch.js)
    if (ts && (ts.x || ts.y)) { const l = Math.max(1, Math.hypot(ts.x, ts.y)); return { x: ts.x / l, y: ts.y / l }; }
    let x = 0, y = 0;
    if (this.isDown('Left')) x -= 1;
    if (this.isDown('Right')) x += 1;
    if (this.isDown('Up')) y += 1;
    if (this.isDown('Down')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  /** Ask for pointer lock on the next canvas click (for mouse-look chapters). */
  wantPointerLock(on) {
    if (this.touch?.active) on = false; // touch screens look around by dragging instead
    this.pointerLockWanted = on;
    if (!on && this.mouse.locked) document.exitPointerLock?.();
  }

  // ---------------------------------------------------------------- gamepad
  /** Call at the START of each frame. */
  pollGamepads(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { if (this.pad.held.size) this._releasePad(); this.pad.stick.x = this.pad.stick.y = 0; return; }
    this.pad.connected = true;
    this._gp = gp;

    const ax = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE); };
    // left stick: analog movement (y up = forward)
    let lx = ax(0), ly = -ax(1);
    const len = Math.hypot(lx, ly);
    if (len > 1) { lx /= len; ly /= len; }
    this.pad.stick.x = lx; this.pad.stick.y = ly;

    // right stick: camera, like moving the mouse (pixels/second)
    const rx = ax(2), ry = ax(3);
    if (this.enabled && (rx || ry)) {
      const k = (v) => Math.sign(v) * v * v; // finer control near the center
      this.mouse.dx += k(rx) * 800 * dt;
      this.mouse.dy += k(ry) * 600 * dt;
    }

    // buttons (+ stick-as-arrows, so menus and any key-based code also respond)
    const want = new Set();
    gp.buttons.forEach((b, i) => {
      if (!(b.pressed || b.value > 0.35)) return;
      if (i === 1) want.add(this.menuMode ? 'Backspace' : 'KeyE'); // Circle
      else if (PAD_BUTTONS[i]) want.add(PAD_BUTTONS[i]);
    });
    const rawX = gp.axes[0] || 0, rawY = gp.axes[1] || 0;
    if (rawY < -0.6) want.add('ArrowUp');
    if (rawY > 0.6) want.add('ArrowDown');
    if (rawX < -0.6) want.add('ArrowLeft');
    if (rawX > 0.6) want.add('ArrowRight');

    for (const code of want) if (!this.pad.held.has(code)) this._synth('keydown', code);
    for (const code of this.pad.held) if (!want.has(code)) this._synth('keyup', code);
    this.pad.held = want;
  }

  _synth(type, code) {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
  }

  _releasePad() {
    for (const code of this.pad.held) this._synth('keyup', code);
    this.pad.held = new Set();
    this.pad.stick.x = this.pad.stick.y = 0;
  }

  /** Controller rumble (DualSense/Xbox in Chromium). strong/weak 0..1, ms duration. Safe no-op elsewhere. */
  rumble(strong = 0.5, weak = 0.5, ms = 150) {
    const act = this._gp?.vibrationActuator;
    if (!act?.playEffect) return;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
  }

  /** Call at the END of each frame. */
  endFrame() {
    this.justDown.clear();
    this.justUp.clear();
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    this.mouse.wheel = 0;
    this.mouse.clicked = false;
  }
}
