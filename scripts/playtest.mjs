// Headless playtest harness: load the game, script some key presses, take screenshots,
// report console errors + FPS. Uses a locally installed Chromium browser (Chrome/Brave/Edge).
//
//   node scripts/playtest.mjs --chapter 2 --out /tmp/shots/ch2 \
//     --steps '[{"wait":4},{"shot":"start"},{"hold":"KeyW","for":1.5},{"press":"Space"},{"wait":0.3},{"shot":"jump"},{"eval":"__game.chapter.ctrl.position"}]'
//
// Steps: {wait:s} | {shot:name} | {hold:code, for:s} | {holdMany:[codes], for:s} | {press:code} | {eval:"js expr"} | {click:true}
//        {tap:[x,y]} | {fingers:[{x,y, x2,y2, t0,t1}], dur:s}  (multi-touch: each finger goes down at t0 s,
//        slides from x,y to x2,y2, lifts at t1 s; use with --mobile)
// --mobile: phone held sideways (844x390, 2x, touch screen, mobile).
// Key codes are KeyboardEvent.code values (KeyW, Space, ShiftLeft, Enter, Escape, ArrowUp...).
// Env: PLAYTEST_URL (default http://localhost:5199/), BROWSER_PATH (auto-detected).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const candidates = [
  process.env.BROWSER_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);
const executablePath = candidates.find((p) => fs.existsSync(p));
if (!executablePath) { console.error('No Chromium-based browser found. Set BROWSER_PATH.'); process.exit(1); }

const base = process.env.PLAYTEST_URL || 'http://localhost:5199/';
const url = args.url || `${base}?${args.chapter ? `chapter=${args.chapter}&` : ''}debug`;
const out = args.out || path.join(os.tmpdir(), 'playtest', 'shot');
fs.mkdirSync(path.dirname(out), { recursive: true });
const steps = args.steps ? JSON.parse(args.steps) : [{ wait: 4 }, { shot: 'start' }];
const mobile = !!args.mobile;
const width = parseInt(args.width || (mobile ? '844' : '1280'), 10), height = parseInt(args.height || (mobile ? '390' : '720'), 10);

// Throwaway profile, removed on exit (each one is ~100 MB; they used to pile up and fill the disk).
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playtest-profile-'));
const cleanup = () => { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  userDataDir: profileDir,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`],
  defaultViewport: mobile ? { width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: width > height } : { width, height },
});
const page = (await browser.pages())[0] || await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
// Block Vite's hot-reload socket so other people's file saves don't reload the page mid-test
// (pass --hmr to keep it).
if (!args.hmr) {
  await page.evaluateOnNewDocument(() => {
    const WS = window.WebSocket;
    window.WebSocket = function (u, protocols) {
      const p = [].concat(protocols || []);
      if (p.includes('vite-hmr') || p.includes('vite-ping')) {
        return { readyState: 0, send() {}, close() {}, addEventListener() {}, removeEventListener() {} };
      }
      return new WS(u, protocols);
    };
    window.WebSocket.prototype = WS.prototype;
    Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  });
}
await page.goto(url, { waitUntil: 'load' });
await page.bringToFront();
await page.evaluate(() => { const c = document.querySelector('canvas'); c.tabIndex = 0; c.focus(); });

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const fpsSamples = [];
const sampleFps = async () => {
  const t = await page.evaluate(() => document.querySelector('#ui div[style*="monospace"]')?.textContent || '');
  const m = t.match(/(\d+) fps · (\d+) calls/);
  if (m) fpsSamples.push({ fps: +m[1], calls: +m[2] });
};

// multi-touch through the DevTools protocol (what a real thumb + finger on a phone sends)
const cdp = await page.createCDPSession();
async function fingers(list, dur) {
  const end = dur ?? Math.max(...list.map((f) => f.t1 ?? 1));
  const down = new Set();
  const t0 = Date.now();
  for (;;) {
    const t = (Date.now() - t0) / 1000;
    const pts = [];
    let type = 'touchMove';
    for (const [i, f] of list.entries()) {
      const a = f.t0 ?? 0, b = f.t1 ?? end;
      if (t < a || t > b) {
        if (t > b && down.has(i)) { down.delete(i); type = 'touchEnd'; }
        continue;
      }
      const k = Math.min(1, (t - a) / Math.max(0.15, Math.min(0.3, b - a)));
      const x = f.x + ((f.x2 ?? f.x) - f.x) * k, y = f.y + ((f.y2 ?? f.y) - f.y) * k;
      if (!down.has(i)) { down.add(i); type = 'touchStart'; }
      pts.push({ x, y, id: i, radiusX: 8, radiusY: 8, force: 1 });
    }
    if (pts.length || type === 'touchEnd') await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    if (t >= end) break;
    await sleep(1 / 30);
  }
  if (down.size) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

for (const s of steps) {
  if (s.wait) { await sleep(s.wait); await sampleFps(); }
  if (s.shot) {
    const file = `${out}-${s.shot}.png`;
    await page.screenshot({ path: file });
    console.log(`shot: ${file}`);
  }
  if (s.hold) { await page.keyboard.down(s.hold); await sleep(s.for ?? 0.5); await page.keyboard.up(s.hold); }
  if (s.holdMany) { for (const k of s.holdMany) await page.keyboard.down(k); await sleep(s.for ?? 0.5); for (const k of s.holdMany) await page.keyboard.up(k); }
  if (s.press) { await page.keyboard.press(s.press); await sleep(0.05); }
  if (s.click) { await page.mouse.click(width / 2, height / 2); }
  if (s.tap) { await page.touchscreen.tap(s.tap[0], s.tap[1]); await sleep(0.05); }
  if (s.fingers) await fingers(s.fingers, s.dur);
  if (s.eval) {
    try {
      const v = await page.evaluate((code) => { const r = (0, eval)(code); return JSON.stringify(r, (k, x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)); }, s.eval);
      console.log(`eval ${s.eval} => ${v}`);
    } catch (e) { console.log(`eval ${s.eval} threw: ${e.message}`); }
  }
}
await sampleFps();
if (fpsSamples.length) {
  const fps = fpsSamples.map((f) => f.fps);
  console.log(`fps samples: ${fps.join(', ')} (headless; real GPU is usually faster) · draw calls: ${fpsSamples.at(-1).calls}`);
}
console.log(errors.length ? `console problems (${errors.length}):\n${[...new Set(errors)].slice(0, 30).join('\n')}` : 'console: no errors/warnings');
await browser.close();
