// Renders public/icons/icon.svg into the PNG sizes phones and browsers want.
//   node scripts/make-icons.mjs
// Uses the same locally installed Chromium browser as scripts/playtest.mjs.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

const dir = path.resolve('public/icons');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const outputs = [
  ['apple-touch-icon.png', 180],  // iPhone / iPad home screen
  ['icon-192.png', 192],          // Android home screen
  ['icon-512.png', 512],          // Android splash / install
  ['favicon-32.png', 32],         // browser tab
];

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'icons-profile-'));
const browser = await puppeteer.launch({ executablePath, headless: true, userDataDir: profile });
try {
  const page = await browser.newPage();
  for (const [name, size] of outputs) {
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0">${svg.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
    await page.screenshot({ path: path.join(dir, name), clip: { x: 0, y: 0, width: size, height: size } });
    console.log(`icons/${name} (${size}px)`);
  }
} finally {
  await browser.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
