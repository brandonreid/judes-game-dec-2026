// Jingle Rock sounds: pad notes, the "bwomp", drum mushrooms and crystal pillar chimes.
// All synthesized with Audio.tone / Audio.noise (no files).

export const PAD_NOTES = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
export const CHIME_NOTES = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0]; // C pentatonic, an octave up
export const DRUM_NOTES = [98, 123, 147, 165];

/** A bright crystal-bell note (what a pad sounds like). */
export function padNote(audio, freq, { vol = 1, dur = 0.55, delay = 0 } = {}) {
  audio.tone({ freq, dur, type: 'triangle', vol: 0.2 * vol, attack: 0.008, release: 0.25, delay });
  audio.tone({ freq, dur: dur * 0.8, type: 'sine', vol: 0.12 * vol, attack: 0.005, release: 0.3, delay });
  audio.tone({ freq: freq * 2, dur: 0.25, type: 'sine', vol: 0.05 * vol, delay });
}

/** Soft, friendly "wrong note". */
export function bwomp(audio) {
  audio.tone({ freq: 233, slideTo: 116, dur: 0.38, type: 'sine', vol: 0.3, attack: 0.02 });
  audio.tone({ freq: 175, slideTo: 87, dur: 0.42, type: 'triangle', vol: 0.12, attack: 0.03, delay: 0.04 });
}

/** A tom-tom thump for the drum mushrooms. */
export function drum(audio, freq = 110) {
  audio.tone({ freq: freq * 1.6, slideTo: freq * 0.7, dur: 0.28, type: 'sine', vol: 0.5 });
  audio.tone({ freq: freq * 3.2, slideTo: freq * 1.4, dur: 0.08, type: 'triangle', vol: 0.12 });
  audio.noise({ dur: 0.09, vol: 0.18, filterFreq: 900, filterTo: 200, type: 'lowpass' });
}

/** A glassy "ting" for the crystal pillars. */
export function crystalChime(audio, freq) {
  audio.tone({ freq, dur: 0.5, type: 'sine', vol: 0.12, attack: 0.004, release: 0.9 });
  audio.tone({ freq: freq * 2.76, dur: 0.18, type: 'sine', vol: 0.035, release: 0.2 });
  audio.tone({ freq: freq * 1.5, dur: 0.3, type: 'sine', vol: 0.03, delay: 0.05, release: 0.5 });
}
