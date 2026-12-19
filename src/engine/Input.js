// Keyboard + mouse input.
// - isDown(code): held this frame
// - pressed(code): went down this frame (edge)
// - released(code): went up this frame
// - axis(): {x, y} from WASD / arrow keys, x = right, y = forward, length <= 1
// - mouse.dx / mouse.dy: pointer-lock (or drag) movement this frame
// Codes are KeyboardEvent.code values: 'KeyW', 'Space', 'ShiftLeft', 'ArrowUp', ...
// Aliases: 'Shift' (either), 'Jump' (Space), 'Action' (KeyE or Enter).

const ALIASES = {
  Shift: ['ShiftLeft', 'ShiftRight'],
  Jump: ['Space'],
  Action: ['KeyE', 'Enter'],
  Up: ['KeyW', 'ArrowUp'],
  Down: ['KeyS', 'ArrowDown'],
  Left: ['KeyA', 'ArrowLeft'],
  Right: ['KeyD', 'ArrowRight'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.justDown = new Set();
    this.justUp = new Set();
    this.mouse = { dx: 0, dy: 0, buttons: 0, clicked: false, locked: false, wheel: 0 };
    this.pointerLockWanted = false;
    this.enabled = true;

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
    this.pointerLockWanted = on;
    if (!on && this.mouse.locked) document.exitPointerLock?.();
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
