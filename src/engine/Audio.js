// Tiny WebAudio synth: sound effects + procedural music loops. No audio files.
//
//   game.audio.sfx('jump')                  // play a preset
//   game.audio.sfx('collect', { pitch: 1.5 }) // pitch multiplier
//   game.audio.music('sneaky')              // start/switch a loop: sneaky | night | chase | home | title | null
//   game.audio.tone({ freq, dur, type, vol, slideTo, attack, delay, pan }) // raw blip (pan -1 left .. 1 right)
//   game.audio.noise({ dur, vol, filterFreq, filterTo, type, pan })        // raw noise burst
//
// Presets: jump, doubleJump, land, step, collect, boost, hit, whoosh, alert, spotted,
//          win, checkpoint, click, hide, wind, blip, fanfare, sparkle, thud.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI -> Hz

const SONGS = {
  // chords as MIDI root lists; arp patterns as indexes into chord; bpm
  title:  { bpm: 84,  chords: [[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,65]], arp: [0,1,2,3,2,1], lead: 'bell', kick: false, bass: true, vol: 0.5 },
  sneaky: { bpm: 96,  chords: [[57,60,64],[53,57,60],[52,55,59],[57,60,64]], arp: [0,-1,2,-1,1,-1,2,0], lead: 'pluck', kick: false, bass: true, vol: 0.45, staccato: true },
  night:  { bpm: 118, chords: [[60,64,67],[55,59,62],[57,60,64],[53,57,60]], arp: [0,1,2,1,0,2,1,2], lead: 'bell', kick: true, bass: true, vol: 0.45 },
  chase:  { bpm: 148, chords: [[57,60,64],[53,57,60],[55,59,62],[52,56,59]], arp: [0,1,2,0,1,2,0,2], lead: 'saw', kick: true, bass: true, vol: 0.42, drive: true },
  home:   { bpm: 76,  chords: [[60,64,67,72],[65,69,72,76],[57,60,64,69],[55,59,62,67]], arp: [0,2,1,3,2,1], lead: 'bell', kick: false, bass: true, vol: 0.5 },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.muted = localStorage.getItem('starGame.muted') === '1';
    this.song = null;
    this._nextBeatTime = 0;
    this._beat = 0;
    this._timer = null;
    this._noiseBuf = null;
    this._lastPlay = {};
  }

  /** Must be called from a user gesture (click/keydown) the first time. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.7; this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.35; this.musicBus.connect(this.master);
      // shared noise buffer
      const len = this.ctx.sampleRate * 1.5;
      this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') this.ctx.resume(); // 'interrupted' = iPhone after a call or lock
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('starGame.muted', m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // ---------------------------------------------------------------- primitives
  _out(bus, pan) {
    const dest = bus || this.sfxBus;
    if (!pan) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(dest);
    return p;
  }

  tone({ freq = 440, dur = 0.15, type = 'sine', vol = 0.3, slideTo = null, attack = 0.005, delay = 0, bus = null, release = null, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + (release ?? 0));
    o.connect(g).connect(this._out(bus, pan));
    o.start(t);
    o.stop(t + dur + (release ?? 0) + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, filterFreq = 1200, filterTo = null, type = 'bandpass', q = 1, delay = 0, bus = null, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(filterFreq, t);
    if (filterTo) f.frequency.exponentialRampToValueAtTime(filterTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this._out(bus, pan));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- presets
  /** Play a preset. opts: pitch multiplier, vol multiplier. */
  sfx(name, { pitch = 1, vol = 1 } = {}) {
    if (!this.ctx) return;
    // de-dupe spam of the same sound within 40ms
    const now = this.ctx.currentTime;
    if (this._lastPlay[name] && now - this._lastPlay[name] < 0.04) return;
    this._lastPlay[name] = now;
    const p = pitch, v = vol;
    switch (name) {
      case 'jump': this.tone({ freq: 300 * p, slideTo: 620 * p, dur: 0.14, type: 'square', vol: 0.12 * v }); break;
      case 'doubleJump':
        this.tone({ freq: 500 * p, slideTo: 1000 * p, dur: 0.12, type: 'square', vol: 0.1 * v });
        this.tone({ freq: 750 * p, slideTo: 1500 * p, dur: 0.12, type: 'sine', vol: 0.12 * v, delay: 0.05 }); break;
      case 'land': this.noise({ dur: 0.08, vol: 0.18 * v, filterFreq: 400 * p, type: 'lowpass' }); break;
      case 'step': this.noise({ dur: 0.04, vol: 0.06 * v, filterFreq: 900 * p, q: 2 }); break;
      case 'thud': this.tone({ freq: 140 * p, slideTo: 50, dur: 0.2, type: 'sine', vol: 0.4 * v }); break;
      case 'collect':
        this.tone({ freq: 880 * p, dur: 0.08, type: 'triangle', vol: 0.2 * v });
        this.tone({ freq: 1320 * p, dur: 0.16, type: 'triangle', vol: 0.2 * v, delay: 0.07 }); break;
      case 'sparkle':
        [0, 1, 2, 3].forEach((i) => this.tone({ freq: (1200 + i * 300) * p, dur: 0.08, type: 'sine', vol: 0.08 * v, delay: i * 0.04 })); break;
      case 'boost':
        this.tone({ freq: 200 * p, slideTo: 1200 * p, dur: 0.45, type: 'sawtooth', vol: 0.12 * v });
        this.noise({ dur: 0.5, vol: 0.2 * v, filterFreq: 300, filterTo: 4000 }); break;
      case 'whoosh': this.noise({ dur: 0.35, vol: 0.22 * v, filterFreq: 300 * p, filterTo: 2500 * p, q: 3 }); break;
      case 'wind': this.noise({ dur: 1.2, vol: 0.18 * v, filterFreq: 200, filterTo: 900, q: 4 }); break;
      case 'hit':
        this.tone({ freq: 220 * p, slideTo: 60, dur: 0.3, type: 'square', vol: 0.18 * v });
        this.noise({ dur: 0.25, vol: 0.25 * v, filterFreq: 800, type: 'lowpass' }); break;
      case 'alert': // "huh?" suspicion rising
        this.tone({ freq: 500 * p, slideTo: 800 * p, dur: 0.18, type: 'triangle', vol: 0.18 * v }); break;
      case 'spotted':
        this.tone({ freq: 880 * p, dur: 0.1, type: 'square', vol: 0.16 * v });
        this.tone({ freq: 1175 * p, dur: 0.25, type: 'square', vol: 0.16 * v, delay: 0.1 }); break;
      case 'hide': this.tone({ freq: 600 * p, slideTo: 300 * p, dur: 0.18, type: 'sine', vol: 0.15 * v }); break;
      case 'checkpoint':
        [0, 4, 7, 12].forEach((s, i) => this.tone({ freq: NOTE(72 + s) * p, dur: 0.12, type: 'triangle', vol: 0.15 * v, delay: i * 0.07 })); break;
      case 'win': case 'fanfare':
        [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => this.tone({ freq: NOTE(67 + s) * p, dur: i === 6 ? 0.6 : 0.14, type: 'square', vol: 0.1 * v, delay: i * 0.11 }));
        [0, 4, 7].forEach((s) => this.tone({ freq: NOTE(55 + s) * p, dur: 1.1, type: 'triangle', vol: 0.12 * v, delay: 0.66 })); break;
      case 'click': this.tone({ freq: 1000 * p, dur: 0.04, type: 'square', vol: 0.08 * v }); break;
      case 'blip': this.tone({ freq: 660 * p, dur: 0.06, type: 'sine', vol: 0.12 * v }); break;
      default: this.tone({ freq: 440 * p, dur: 0.1, vol: 0.1 * v });
    }
  }

  // ---------------------------------------------------------------- music
  music(name) {
    if (!this.ctx) { this._pendingSong = name; return; }
    if (this.song === name) return;
    this.song = name;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    if (!name || !SONGS[name]) return;
    this._beat = 0;
    this._nextBeatTime = this.ctx.currentTime + 0.1;
    this._timer = setInterval(() => this._schedule(), 50);
  }

  _schedule() {
    const s = SONGS[this.song];
    if (!s || !this.ctx) return;
    const stepDur = 60 / s.bpm / 2; // eighth notes
    while (this._nextBeatTime < this.ctx.currentTime + 0.2) {
      const t = this._nextBeatTime - this.ctx.currentTime;
      const step = this._beat;
      const chord = s.chords[Math.floor(step / 16) % s.chords.length];
      const idx = s.arp[step % s.arp.length];
      const vol = s.vol;
      // arpeggio lead
      if (idx >= 0) {
        const n = chord[idx % chord.length] + (s.lead === 'bell' ? 12 : 0);
        const type = s.lead === 'saw' ? 'sawtooth' : s.lead === 'pluck' ? 'triangle' : 'sine';
        this.tone({ freq: NOTE(n), dur: s.staccato ? 0.08 : stepDur * 0.9, type, vol: (s.lead === 'saw' ? 0.05 : 0.1) * vol, delay: t, bus: this.musicBus });
        if (s.lead === 'bell') this.tone({ freq: NOTE(n + 12), dur: 0.3, type: 'sine', vol: 0.03 * vol, delay: t, bus: this.musicBus });
      }
      // bass on beats
      if (s.bass && step % 4 === 0) {
        this.tone({ freq: NOTE(chord[0] - 24), dur: stepDur * (s.drive ? 1.5 : 3.5), type: 'triangle', vol: 0.22 * vol, delay: t, bus: this.musicBus });
      }
      if (s.drive && step % 2 === 1) {
        this.tone({ freq: NOTE(chord[0] - 12), dur: stepDur * 0.6, type: 'sawtooth', vol: 0.04 * vol, delay: t, bus: this.musicBus });
      }
      // pad at chord change
      if (step % 16 === 0) {
        chord.forEach((n) => this.tone({ freq: NOTE(n), dur: stepDur * 15, type: 'sine', vol: 0.05 * vol, attack: 0.4, delay: t, bus: this.musicBus }));
      }
      // drums
      if (s.kick && step % 4 === 0) this.tone({ freq: 120, slideTo: 40, dur: 0.15, type: 'sine', vol: 0.5 * vol, delay: t, bus: this.musicBus });
      if (s.kick && step % 4 === 2) this.noise({ dur: 0.05, vol: 0.1 * vol, filterFreq: 7000, type: 'highpass', delay: t, bus: this.musicBus });
      if (s.drive && step % 8 === 4) this.noise({ dur: 0.12, vol: 0.18 * vol, filterFreq: 1800, delay: t, bus: this.musicBus });
      this._nextBeatTime += stepDur;
      this._beat++;
    }
  }

  /** Optional per-frame hook (resumes a pending song after unlock). */
  update() {
    if (this.ctx && this._pendingSong !== undefined) {
      const s = this._pendingSong; this._pendingSong = undefined; this.music(s);
    }
  }
}
