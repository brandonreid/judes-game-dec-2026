// Little canvas paintings for Pip's house: the window view and the Friend Photo Wall portraits.
// No image files: everything is drawn with a few 2D canvas shapes.
import * as THREE from 'three';

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// tiny seeded random so the paintings look the same every time
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/** The view out of the window: dawn sky, stars, the Moon and the curve of Pip's planet. */
export function paintWindow() {
  const W = 512, H = 448;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d1650');
  sky.addColorStop(0.45, '#5a3a9e');
  sky.addColorStop(0.8, '#ff8fb1');
  sky.addColorStop(1, '#ffc27a');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  const r = rng(7);
  for (let i = 0; i < 90; i++) {
    const sx = r() * W, sy = r() * H * 0.6, s = r() * 2.2 + 0.6;
    x.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`;
    x.beginPath(); x.arc(sx, sy, s, 0, Math.PI * 2); x.fill();
  }
  // a twinkly 4-point star
  const twinkle = (px, py, s, col) => {
    x.fillStyle = col; x.beginPath();
    x.moveTo(px, py - s); x.quadraticCurveTo(px, py, px + s, py); x.quadraticCurveTo(px, py, px, py + s);
    x.quadraticCurveTo(px, py, px - s, py); x.quadraticCurveTo(px, py, px, py - s); x.fill();
  };
  twinkle(90, 70, 16, '#fff6c8'); twinkle(300, 40, 11, '#5ce1e6'); twinkle(200, 150, 9, '#ffd23f');
  // the Moon, smiling
  x.fillStyle = '#f4ebc1'; x.beginPath(); x.arc(400, 110, 52, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#2a2140';
  x.beginPath(); x.ellipse(384, 100, 6, 9, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(416, 100, 6, 9, 0, 0, Math.PI * 2); x.fill();
  x.lineWidth = 5; x.strokeStyle = '#2a2140'; x.beginPath(); x.arc(400, 116, 16, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  x.fillStyle = 'rgba(255,176,160,0.7)';
  x.beginPath(); x.arc(372, 120, 7, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(428, 120, 7, 0, Math.PI * 2); x.fill();
  // the planet's curve
  x.fillStyle = '#4fae62'; x.beginPath(); x.arc(W / 2, H + 640, 900, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#6fd07a'; x.beginPath(); x.arc(W / 2, H + 660, 900, 0, Math.PI * 2); x.fill();
  // wish tree on the horizon
  x.fillStyle = '#7a4e36'; x.fillRect(96, 270, 14, 70);
  for (const [px, py, pr, col] of [[103, 262, 40, '#c58cff'], [72, 280, 22, '#ff9fd0'], [134, 280, 22, '#b07cf0'], [103, 236, 24, '#ff9fd0']]) {
    x.fillStyle = col; x.beginPath(); x.arc(px, py, pr, 0, Math.PI * 2); x.fill();
  }
  // tiny UFO parked on the right
  x.fillStyle = '#b8c4d6'; x.beginPath(); x.ellipse(380, 318, 44, 12, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#7cfc6b'; x.beginPath(); x.arc(380, 310, 17, Math.PI, 0); x.fill();
  // flowers
  const fc = ['#ff8fb1', '#ffd23f', '#9b5de5', '#5ce1e6', '#fff6c8'];
  for (let i = 0; i < 40; i++) {
    const fx = r() * W, fy = 330 + r() * 120;
    x.fillStyle = fc[i % fc.length]; x.beginPath(); x.arc(fx, fy, 4 + r() * 3, 0, Math.PI * 2); x.fill();
  }
  return tex(c);
}

// ------------------------------------------------------------------ portraits
const SLOT_W = 160, SLOT_H = 200;

function eyes(x, cx, cy, r, gap, pupil = '#0b1033') {
  for (const s of [-1, 1]) {
    x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(cx + s * gap, cy, r, r * 1.2, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = pupil; x.beginPath(); x.ellipse(cx + s * gap + 1, cy + 2, r * 0.62, r * 0.8, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(cx + s * gap + r * 0.3, cy - r * 0.3, r * 0.25, 0, Math.PI * 2); x.fill();
  }
}
function smile(x, cx, cy, w, col = '#0b1033') {
  x.lineWidth = 4; x.strokeStyle = col; x.lineCap = 'round';
  x.beginPath(); x.arc(cx, cy - w * 0.4, w, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke();
}
function cheeks(x, cx, cy, gap) {
  x.fillStyle = 'rgba(255,120,150,0.55)';
  for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * gap, cy, 9, 6, 0, 0, Math.PI * 2); x.fill(); }
}

const PAINTERS = {
  zib(x) {
    x.strokeStyle = '#4fbf45'; x.lineWidth = 5; x.beginPath(); x.moveTo(80, 70); x.quadraticCurveTo(92, 40, 84, 28); x.stroke();
    x.fillStyle = '#d9ff9e'; x.beginPath(); x.arc(84, 26, 10, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#7cfc6b'; x.beginPath(); x.ellipse(80, 130, 46, 62, 0, 0, Math.PI * 2); x.fill();
    eyes(x, 80, 112, 15, 20); cheeks(x, 80, 140, 32); smile(x, 80, 150, 10);
  },
  bloop(x) {
    x.fillStyle = '#ff8fb1'; x.beginPath(); x.ellipse(80, 136, 56, 46, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.beginPath(); x.ellipse(58, 112, 14, 9, -0.5, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#5ccf6a'; x.beginPath(); x.moveTo(62, 96); x.lineTo(80, 50); x.lineTo(98, 96); x.closePath(); x.fill();
    eyes(x, 80, 128, 14, 20); cheeks(x, 80, 152, 36); smile(x, 80, 160, 10);
  },
  peeka(x) {
    x.fillStyle = '#6ec6ff'; x.beginPath(); x.moveTo(80, 52);
    x.bezierCurveTo(120, 100, 128, 130, 120, 152); x.arc(80, 148, 42, 0.05 * Math.PI, 0.95 * Math.PI); x.bezierCurveTo(32, 130, 40, 100, 80, 52); x.fill();
    x.fillStyle = '#5ccf6a'; x.beginPath(); x.ellipse(92, 50, 14, 6, -0.6, 0, Math.PI * 2); x.fill();
    eyes(x, 80, 128, 18, 21); cheeks(x, 80, 158, 34); smile(x, 80, 168, 7);
  },
  tootle(x) {
    x.fillStyle = '#e07a2e';
    x.beginPath(); x.ellipse(34, 118, 12, 30, 0.4, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(126, 118, 12, 30, -0.4, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ff9f45'; x.beginPath(); x.arc(80, 126, 48, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#ff9f45'; x.lineWidth = 4; x.beginPath(); x.moveTo(80, 80); x.bezierCurveTo(70, 60, 98, 56, 90, 44); x.stroke();
    eyes(x, 80, 112, 13, 19);
    x.fillStyle = '#ffd23f'; x.beginPath(); x.moveTo(74, 132); x.lineTo(118, 140); x.lineTo(128, 128); x.lineTo(128, 160); x.lineTo(118, 148); x.lineTo(74, 146); x.closePath(); x.fill();
    cheeks(x, 80, 132, 34);
  },
  flurry(x) {
    x.fillStyle = '#ffffff';
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; x.beginPath(); x.arc(80 + Math.cos(a) * 42, 122 + Math.sin(a) * 42, 14, 0, Math.PI * 2); x.fill(); }
    x.beginPath(); x.arc(80, 122, 44, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ff5a5f'; x.fillRect(38, 150, 84, 14); x.fillRect(96, 156, 14, 34);
    x.fillStyle = '#5c8dff'; x.beginPath(); x.arc(80, 126, 7, 0, Math.PI * 2); x.fill();
    eyes(x, 80, 108, 12, 19); cheeks(x, 80, 132, 32);
  },
};

const BACKS = { zib: ['#2f6b4f', '#8de08a'], bloop: ['#7a3d63', '#ffc4d8'], peeka: ['#2b2d6b', '#8fd6ff'], tootle: ['#6b3b1f', '#ffd08a'], flurry: ['#1b3b6f', '#cfe8ff'] };

/**
 * One canvas atlas with a portrait per slot (left to right). ids[i] = friend id, or null for an
 * empty frame (a "?" silhouette waiting for a new friend).
 */
export function paintPortraits(ids) {
  const c = document.createElement('canvas');
  c.width = SLOT_W * ids.length; c.height = SLOT_H;
  const x = c.getContext('2d');
  ids.forEach((id, i) => {
    x.save();
    x.translate(i * SLOT_W, 0);
    x.beginPath(); x.rect(0, 0, SLOT_W, SLOT_H); x.clip();
    if (id && PAINTERS[id]) {
      const [a, b] = BACKS[id];
      const g = x.createLinearGradient(0, 0, 0, SLOT_H);
      g.addColorStop(0, a); g.addColorStop(1, b);
      x.fillStyle = g; x.fillRect(0, 0, SLOT_W, SLOT_H);
      const r = rng(11 + i * 13);
      x.fillStyle = 'rgba(255,255,255,0.7)';
      for (let k = 0; k < 10; k++) { x.beginPath(); x.arc(r() * SLOT_W, r() * SLOT_H * 0.5, 1 + r() * 2, 0, Math.PI * 2); x.fill(); }
      PAINTERS[id](x);
    } else {
      x.fillStyle = '#231a45'; x.fillRect(0, 0, SLOT_W, SLOT_H);
      x.fillStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.ellipse(80, 130, 44, 54, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,210,63,0.55)'; x.font = 'bold 72px system-ui, sans-serif'; x.textAlign = 'center';
      x.fillText('?', 80, 150);
    }
    x.restore();
  });
  return tex(c);
}
