// Tootle: the dramatic, music-loving alien from Jingle Rock (docs/GALAXY_DESIGN.md §6).
// An orange ball with a long trumpet nose, floppy ears, a curly antenna and big shiny eyes.
//
//   const t = makeFriend({ scale });   // { group, update(dt, { walking, speed }), hop(), wave(), ... }
//   t.toot({ color, dur })              // the nose bell flares + glows, the cheeks puff (call per note)
//   t.setSad(bool) / t.setMood('happy'|'sad')
//   t.sing(on)                          // happy swaying while a song plays
//   playTootleTune(audio, { vol, pan })  // Tootle's 4-note signature tune (returns its length in s)
//   TOOTLE_TUNE                          // [{ freq, at, dur }] so a scene can sync glows to the notes
//   tootVoice(audio, freq, { dur, vol, pan, delay })   // one trumpety "toot"
//
// Origin = feet, facing +Z, about 1.05 m tall at scale 1. 12 meshes. The body/ears/nose use cached
// toon() materials (never mutated); the bell, antenna ball and eyes have their own materials.
import * as THREE from 'three';
import { toon } from '../../../engine/fx.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ORANGE = 0xff9f45;
const EAR = 0xf07f2e;
const BRASS = 0xffc24d;
const BLUSH = 0xff6f91;
const BELL = 0xd99a3a;   // brass inside the bell (lights up in the note color when tooting)

// ---------------------------------------------------------------- the tune
const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;
export const TOOTLE_TUNE = [
  { freq: C5, at: 0.0, dur: 0.16 },
  { freq: E5, at: 0.22, dur: 0.16 },
  { freq: G5, at: 0.44, dur: 0.2 },
  { freq: C6, at: 0.72, dur: 0.6 },
];

/** One brassy toot: a little pitch scoop + square/triangle layers. */
export function tootVoice(audio, freq, { dur = 0.3, vol = 1, pan = 0, delay = 0 } = {}) {
  if (!audio?.ctx) return;
  audio.tone({ freq: freq * 0.94, slideTo: freq, dur: 0.06, type: 'square', vol: 0.05 * vol, pan, delay });
  audio.tone({ freq, dur, type: 'square', vol: 0.045 * vol, attack: 0.03, release: 0.08, pan, delay: delay + 0.04 });
  audio.tone({ freq, dur, type: 'triangle', vol: 0.16 * vol, attack: 0.02, release: 0.12, pan, delay });
  audio.tone({ freq: freq * 2, dur: dur * 0.6, type: 'sine', vol: 0.03 * vol, pan, delay: delay + 0.02 });
}

/** Tootle's signature "toot-toot-toot-TOOOT". Returns the tune length in seconds. */
export function playTootleTune(audio, { vol = 1, pan = 0, delay = 0 } = {}) {
  for (const n of TOOTLE_TUNE) tootVoice(audio, n.freq, { dur: n.dur, vol, pan, delay: delay + n.at });
  const last = TOOTLE_TUNE[TOOTLE_TUNE.length - 1];
  return last.at + last.dur;
}

// ---------------------------------------------------------------- geometry (per model: SurfaceNPC.dispose() frees it)
function geos() {
  const strip = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };
  const paint = (g, c) => {
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  // trumpet nose: a lathe profile (tube that flares into a bell), pointing +Y (rotated onto +Z later)
  const prof = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, y = u * 0.42;
    const r = 0.05 + 0.012 * Math.sin(u * Math.PI) + Math.pow(u, 5) * 0.11;
    prof.push(new THREE.Vector2(r, y));
  }
  prof.push(new THREE.Vector2(0.145, 0.435), new THREE.Vector2(0.13, 0.43)); // bell lip, curled
  const nose = new THREE.LatheGeometry(prof, 14);
  const bell = new THREE.CircleGeometry(0.128, 14);
  bell.rotateX(-Math.PI / 2);
  bell.translate(0, 0.425, 0);
  // eye: white ball + black pupil + 2 shines, one vertex-colored geometry (unlit)
  const white = paint(strip(new THREE.SphereGeometry(0.1, 14, 10)), 0xdde2f4);
  white.scale(1, 1.2, 0.62);
  const pupil = paint(strip(new THREE.SphereGeometry(0.062, 12, 8)), 0x1a1240);
  pupil.scale(1, 1.15, 0.5);
  pupil.translate(0, -0.012, 0.045);
  const shine = paint(strip(new THREE.SphereGeometry(0.021, 6, 4)), 0xffffff);
  shine.translate(0.025, 0.03, 0.075);
  const shine2 = paint(strip(new THREE.SphereGeometry(0.01, 5, 3)), 0xffffff);
  shine2.translate(-0.02, -0.035, 0.074);
  const eye = mergeGeometries([white, pupil, shine, shine2]);
  // curly antenna: a little pig-tail tube
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    if (u < 0.45) pts.push(new THREE.Vector3(0, u * 0.32, -u * 0.05));
    else {
      const a = (u - 0.45) / 0.55 * Math.PI * 1.7, r = 0.055;
      pts.push(new THREE.Vector3(Math.sin(a) * r, 0.144 + 0.02 + (1 - Math.cos(a)) * r * 0.9 + (u - 0.45) * 0.08, -0.0225 - 0.0 + Math.sin(a * 0.5) * 0.01));
    }
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  for (const g of [white, pupil, shine, shine2]) g.dispose();
  const antenna = new THREE.TubeGeometry(curve, 28, 0.016, 5, false);
  const tip = curve.getPoint(1);
  // two round feet in one geometry
  const fl = new THREE.SphereGeometry(0.11, 12, 8); fl.scale(1, 0.5, 1.35); fl.translate(-0.14, 0.05, 0.06);
  const fr = new THREE.SphereGeometry(0.11, 12, 8); fr.scale(1, 0.5, 1.35); fr.translate(0.14, 0.05, 0.06);
  const feet = mergeGeometries([fl, fr]);
  fl.dispose(); fr.dispose();
  return {
    body: new THREE.SphereGeometry(0.38, 24, 18),
    nose, bell, eye, antenna, tip,
    ball: new THREE.SphereGeometry(0.048, 10, 8),
    ear: (() => { const g = new THREE.SphereGeometry(0.1, 12, 10); g.scale(0.62, 2.3, 0.72); g.translate(0, -0.2, 0); return g; })(),
    cheek: (() => { const g = new THREE.SphereGeometry(0.07, 10, 8); g.scale(1.15, 0.75, 0.45); return g; })(),
    feet,
  };
}

export function makeFriend({ scale = 1 } = {}) {
  const G = geos();
  const group = new THREE.Group();
  const root = new THREE.Group();          // hop / bob / waddle
  root.scale.setScalar(scale);
  group.add(root);
  const bodyG = new THREE.Group();         // squash & stretch around the feet
  root.add(bodyG);

  const orange = toon(ORANGE);
  const feet = new THREE.Mesh(G.feet, toon(EAR));
  root.add(feet);

  const body = new THREE.Mesh(G.body, orange);
  body.position.y = 0.46;
  body.scale.set(1, 0.96, 0.96);
  bodyG.add(body);

  // eyes (big, shiny, a little apart)
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(G.eye, eyeMat);
    e.position.set(s * 0.135, 0.6, 0.3);
    e.rotation.set(-0.12, s * 0.38, 0);
    bodyG.add(e);
    eyes.push(e);
  }

  // cheeks (puff when tooting)
  const cheekMat = toon(BLUSH);
  const cheeks = [];
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(G.cheek, cheekMat);
    c.position.set(s * 0.215, 0.43, 0.29);
    c.rotation.y = s * 0.62;
    bodyG.add(c);
    cheeks.push(c);
  }

  // trumpet nose, angled a little upward, with a glowing bell
  const noseG = new THREE.Group();
  noseG.position.set(0, 0.47, 0.3);
  noseG.rotation.x = Math.PI / 2 - 0.42;
  const nose = new THREE.Mesh(G.nose, toon(BRASS));
  const bellMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(BELL), toneMapped: false, side: THREE.DoubleSide });
  const bell = new THREE.Mesh(G.bell, bellMat);
  noseG.add(nose, bell);
  bodyG.add(noseG);

  // floppy ears (pivot at the top of the head)
  const earMat = toon(EAR);
  const ears = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.3, 0.72, 0.0);
    const ear = new THREE.Mesh(G.ear, earMat);
    pivot.add(ear);
    bodyG.add(pivot);
    ears.push({ pivot, s });
  }

  // curly antenna with a glowing ball that takes the color of the note
  const antG = new THREE.Group();
  antG.position.set(0, 0.8, -0.03);
  const ant = new THREE.Mesh(G.antenna, orange);
  const ballMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd23f).multiplyScalar(1.3), toneMapped: false });
  const ball = new THREE.Mesh(G.ball, ballMat);
  ball.position.copy(G.tip);
  antG.add(ant, ball);
  bodyG.add(antG);

  // ---------------------------------------------------------------- animation state
  let t = Math.random() * 10, hopT = 0, waveT = 0, tootT = 0, tootDur = 0.5, sad = 0, sadTarget = 0, singing = false;
  const restBall = new THREE.Color(0xffd23f).multiplyScalar(1.3);
  const restBell = new THREE.Color(BELL);
  const tootCol = new THREE.Color(0xffd23f);
  const tmp = new THREE.Color();
  let blinkT = 2 + Math.random() * 2;

  const api = {
    group, root, eyes, nose: noseG, ears, cheeks,
    hop() { hopT = 0.45; },
    wave() { waveT = 1.6; },
    /** Nose bell flares and glows (optionally in a note color), cheeks puff. */
    toot({ color = 0xffd23f, dur = 0.5 } = {}) { tootT = tootDur = Math.max(0.15, dur); tootCol.set(color); },
    setSad(on) { sadTarget = on ? 1 : 0; },
    setMood(m) { sadTarget = m === 'sad' ? 1 : 0; },
    sing(on = true) { singing = on; },
    update(dt, { walking = false, speed = 0 } = {}) {
      t += dt;
      sad += (sadTarget - sad) * Math.min(1, dt * 6);
      // hop / bob / waddle
      let squash = 0;
      if (hopT > 0) {
        hopT -= dt;
        const u = 1 - hopT / 0.45;
        root.position.y = Math.sin(u * Math.PI) * 0.5;
        squash = u < 0.15 ? -0.15 : u > 0.85 ? 0.12 : -0.08 * Math.sin(u * Math.PI);
      } else if (walking) {
        root.position.y = Math.abs(Math.sin(t * 10)) * 0.09 * Math.min(1, speed / 3);
        squash = Math.cos(t * 20) * 0.04;
      } else {
        root.position.y = singing ? Math.abs(Math.sin(t * 6)) * 0.05 : 0;
        squash = Math.sin(t * 2.2) * 0.025;
      }
      root.rotation.z = walking ? Math.sin(t * 10) * 0.1 : singing ? Math.sin(t * 3) * 0.12 : 0;
      bodyG.scale.set(1 - squash * 0.6, 1 + squash, 1 - squash * 0.6);
      bodyG.rotation.x = sad * 0.18;
      // toot: nose stretches + bell flares, cheeks puff, bell + antenna glow in the note color
      let k = 0;
      if (tootT > 0) {
        tootT -= dt;
        const u = 1 - tootT / tootDur;
        k = u < 0.12 ? u / 0.12 : Math.max(0, 1 - (u - 0.12) / 0.88) ** 0.6;
      }
      noseG.scale.set(1 + k * 0.35, 1 + k * 0.16, 1 + k * 0.35);
      noseG.rotation.x = Math.PI / 2 - 0.42 - k * 0.25 + sad * 0.4;
      for (const c of cheeks) c.scale.setScalar(1 + k * 0.6);
      bellMat.color.copy(restBell).lerp(tmp.copy(tootCol).multiplyScalar(2.4), k);
      ballMat.color.copy(restBall).lerp(tmp.copy(tootCol).multiplyScalar(2.6), Math.min(1, k * 1.5));
      // floppy ears: sway, flop with bounces, droop when sad, one waves
      const bounce = walking ? Math.sin(t * 20) * 0.25 : 0;
      for (const e of ears) {
        let z = e.s * (0.95 + Math.sin(t * 2.3 + e.s) * 0.08 + bounce * 0.5 + k * 0.35) - e.s * sad * 0.45;
        let x = -0.12 + sad * 0.2;
        if (waveT > 0 && e.s === 1) { z = 2.3 + Math.sin(t * 16) * 0.45; x = -0.2; }
        e.pivot.rotation.set(x, 0, z);
      }
      if (waveT > 0) waveT -= dt;
      // curly antenna wobble
      antG.rotation.z = Math.sin(t * 4.2) * 0.18 + (walking ? Math.sin(t * 10) * 0.2 : 0) + k * Math.sin(t * 30) * 0.15;
      antG.rotation.x = Math.cos(t * 3.1) * 0.12 - sad * 0.3;
      // blink (and squint while tooting / sad)
      blinkT -= dt;
      if (blinkT < -0.12) blinkT = 2.2 + Math.random() * 2.5;
      const open = blinkT < 0 ? 0.12 : 1 - k * 0.45 - sad * 0.3;
      for (const e of eyes) e.scale.set(1, open, 1);
    },
  };
  return api;
}
