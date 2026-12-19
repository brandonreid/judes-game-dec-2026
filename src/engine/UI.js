// DOM overlay UI. Everything kid-readable: big font, short text.
//
//   ui.titleCard('Chapter 1', 'Escape the House', 'Don\'t get seen!')  -> Promise (resolves when it fades out)
//   ui.say([{ who: 'Twinkle', text: 'Where am I?' }, 'Plain line'], { hold: 2.5 }) -> Promise
//   ui.caption('text', seconds)          // one-off caption, no queue
//   ui.toast('BOOST!')                   // short pop-up in the upper middle
//   ui.hud.set('tl', html)               // slots: tl tr tc bl br bc  (html string; '' clears)
//   ui.hud.bar('bc', 0.5, 'Boost')       // progress bar 0..1 with label
//   ui.hud.clear()
//   ui.fadeOut() / ui.fadeIn()           // Promise, 0.6s
//   ui.clickHint(true/false)             // "Click to look around" hint
//   ui.isTalking                         // true while a say() queue is running

// Speaker name colors (design doc): Pip gold, Zib green, Moon cream, Mr. Pickles orange.
import { touchText } from './Touch.js';

const SPEAKER_COLORS = { pip: '#FFD23F', zib: '#7CFC6B', moon: '#F4EBC1', 'mr. pickles': '#FF9F45', sweepy: '#FF5A5F' };

export class UI {
  constructor(root) {
    this.root = root;
    this.fadeEl = this._el('div', 'fade');
    this.titleEl = this._el('div', 'title-card');
    this.captionEl = this._el('div', 'caption');
    this.toastEl = this._el('div', 'toast');
    this.hintEl = this._el('div', 'click-hint');
    this.hintEl.textContent = 'Click to look around with the mouse';
    this.hintEl.dataset.touch = 'Drag on the right side to look around';
    this.hudEl = this._el('div', 'hud');
    this.root.prepend(this.hudEl);
    this.hud = new Hud(this.hudEl);
    this.isTalking = false;
    this._sayToken = 0;
    this._toastTimer = null;
    this._captionTimer = null;
  }

  _el(tag, cls, parent = this.root) {
    const e = document.createElement(tag);
    e.className = cls;
    parent.appendChild(e);
    return e;
  }

  wait(s) { return new Promise((r) => setTimeout(r, s * 1000)); }

  async titleCard(kicker, main, sub = '', hold = 2.4) {
    this.titleEl.innerHTML = `<div class="kicker">${kicker}</div><div class="main">${main}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
    this.titleEl.classList.add('show');
    await this.wait(hold);
    this.titleEl.classList.remove('show');
    await this.wait(0.6);
  }

  /**
   * Queue of caption lines. Each line: string or {who, text, hold, auto}.
   * Conversations wait for the player: E / Enter / click (controller ▢ △ ○) goes to the next line.
   * That press is swallowed so it doesn't also open a door or start a swing.
   * One-line quips ("Wheee!") and lines marked auto ({ auto: true } or line.auto) still move on by themselves,
   * and every line eventually moves on anyway, so a caption can never get stuck during action.
   */
  async say(lines, { hold = null, auto = false } = {}) {
    if (!Array.isArray(lines)) lines = [lines];
    const token = ++this._sayToken;
    this._cancelWait?.();
    this.isTalking = true;
    for (let i = 0; i < lines.length; i++) {
      if (token !== this._sayToken) return;
      const l = typeof lines[i] === 'string' ? { text: lines[i] } : lines[i];
      const text = touchText(String(l.text));
      const plain = text.replace(/<[^>]*>/g, '');
      // one-liners (quips while you play) time out by themselves; conversations wait for the player
      const timed = auto || l.auto || lines.length === 1;
      const col = l.who && SPEAKER_COLORS[String(l.who).replace(/<[^>]*>/g, '').trim().toLowerCase()];
      const more = i < lines.length - 1;
      const btn = this.padGlyphs ? '▢' : document.body.classList.contains('touch') ? 'TAP' : 'E';
      const next = timed ? '' : `<span class="next">${btn} ${more ? '▸' : '✓'}</span>`;
      this.captionEl.innerHTML = `${l.who ? `<span class="who"${col ? ` style="color:${col}"` : ''}>${l.who}</span>` : ''}${text}${next}`;
      this.captionEl.classList.toggle('waiting', !timed);
      this.captionEl.classList.add('show');
      const read = l.hold ?? hold ?? Math.min(6, 2 + plain.length * 0.05);
      await this._waitOrSkip(timed ? read : Math.max(9, read * 3));
    }
    if (token !== this._sayToken) return;
    this.captionEl.classList.remove('show', 'waiting');
    this.isTalking = false;
    await this.wait(0.25);
  }

  _waitOrSkip(secs) {
    return new Promise((resolve) => {
      const start = performance.now();
      const minShow = 300;
      const done = () => {
        window.removeEventListener('keydown', onKey, true);
        this.captionEl.removeEventListener('pointerdown', onClick);
        clearTimeout(t);
        if (this._cancelWait === done) this._cancelWait = null;
        resolve();
      };
      const onKey = (e) => {
        if (e.code !== 'Enter' && e.code !== 'KeyE') return;
        if (this.menuOpen) return; // pause menu has the keys
        // Swallow the press (capture phase runs before Input's listener) so it only advances the talk.
        e.stopImmediatePropagation();
        if (!e.repeat && performance.now() - start > minShow) done();
      };
      const onClick = () => { if (performance.now() - start > minShow) done(); };
      window.addEventListener('keydown', onKey, true);
      this.captionEl.addEventListener('pointerdown', onClick);
      const t = setTimeout(done, secs * 1000);
      this._cancelWait = done;
    });
  }

  /** Stop any running say() queue immediately. */
  stopTalking() {
    this._sayToken++;
    this._cancelWait?.();
    this.captionEl.classList.remove('waiting');
    this.isTalking = false;
    this.captionEl.classList.remove('show');
  }

  caption(text, secs = 2.5) {
    this.captionEl.innerHTML = touchText(text);
    this.captionEl.classList.add('show');
    clearTimeout(this._captionTimer);
    this._captionTimer = setTimeout(() => this.captionEl.classList.remove('show'), secs * 1000);
  }

  toast(text, secs = 1.2) {
    this.toastEl.textContent = touchText(text);
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth; // restart transition
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), secs * 1000);
  }

  fadeOut() { this.fadeEl.classList.add('on'); return this.wait(0.65); }
  fadeIn() { this.fadeEl.classList.remove('on'); return this.wait(0.65); }

  clickHint(show) { this.hintEl.classList.toggle('show', !!show); }

  /** Remove everything chapter-specific (called between chapters). */
  reset() {
    this.stopTalking();
    this.hud.clear();
    this.titleEl.classList.remove('show');
    this.toastEl.classList.remove('show');
    this.clickHint(false);
  }
}

class Hud {
  constructor(el) {
    this.el = el;
    this.slots = {};
    for (const s of ['tl', 'tr', 'tc', 'bl', 'br', 'bc']) {
      const d = document.createElement('div');
      d.className = `slot ${s}`;
      el.appendChild(d);
      this.slots[s] = d;
      this['_last_' + s] = '';
    }
  }
  /** Set raw HTML for a slot. Cheap to call every frame (skips identical updates). */
  set(slot, html) {
    if (this['_last_' + slot] === html) return;
    this['_last_' + slot] = html;
    this.slots[slot]._bar = null;
    this.slots[slot].innerHTML = touchText(html);
  }
  /** A labelled progress bar (0..1). Reuses its DOM so it is cheap every frame. */
  bar(slot, value, label = '') {
    const el = this.slots[slot];
    if (!el._bar) {
      el.innerHTML = `<div class="label"></div><div class="bar"><div></div></div>`;
      el._bar = el.querySelector('.bar > div');
      el._label = el.querySelector('.label');
      this['_last_' + slot] = null;
    }
    el._bar.style.width = `${Math.max(0, Math.min(1, value)) * 100}%`;
    if (el._label.textContent !== label) el._label.textContent = label;
  }
  clear() {
    for (const s in this.slots) { this.slots[s].innerHTML = ''; this.slots[s]._bar = null; this['_last_' + s] = ''; }
  }
}
