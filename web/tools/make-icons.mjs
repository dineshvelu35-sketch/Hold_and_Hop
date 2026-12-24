// Makes the app icons: the tile and rangoli from web/public/icon.svg, with Bommi painted on top
// by the same code the game uses (web/src/doll.js).
//
// Only needed when the icon or the doll changes. It needs Playwright and Chrome on the machine:
//   PLAYWRIGHT=/path/to/playwright/index.mjs CHROME=/usr/bin/google-chrome node web/tools/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const svg = readFileSync(join(root, 'web/public/icon.svg'), 'utf8');
const doll = readFileSync(join(root, 'web/src/doll.js'), 'utf8').replace(/^export /gm, '');

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage();
await page.setContent('<body></body>');
await page.addScriptTag({ content: doll + ';window.__doll = { DOLLS, paintDoll };' });
const out = await page.evaluate(async (svg) => {
  const load = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
  const url = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  const full = await load(url(svg));
  const bare = await load(url(svg.replace(/<rect width="512" height="512"[^>]*\/>/, ''))); // no floor, for the adaptive icon
  const { DOLLS, paintDoll } = window.__doll;
  const L = { smooth: true, outline: null };
  const scene = (im) => {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.scale(2, 2);
    g.drawImage(im, 0, 0, 512, 512);
    g.translate(262, 322); g.rotate(0.14);
    paintDoll(g, DOLLS.bommi, L, 232, 'idle');
    return c;
  };
  const shrink = (src, size, k) => {
    // halve in steps so small sizes stay clean
    let c = src;
    while (c.width / 2 >= size * 1.01 && !k) { const n = document.createElement('canvas'); n.width = n.height = c.width / 2; const g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, n.width, n.height); c = n; }
    const o = document.createElement('canvas'); o.width = o.height = size;
    const g = o.getContext('2d'); g.imageSmoothingQuality = 'high';
    const w = size * (k || 1);
    g.drawImage(c, (size - w) / 2, (size - w) / 2, w, w);
    return o.toDataURL('image/png').split(',')[1];
  };
  const a = scene(full), b = scene(bare);
  const half = document.createElement('canvas'); half.width = half.height = 512; { const g = half.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, 512, 512); }
  return {
    'web/public/icon-512.png': shrink(a, 512), 'web/public/icon-192.png': shrink(a, 192),
    'android/app/src/main/res/mipmap-mdpi/ic_launcher.png': shrink(a, 48),
    'android/app/src/main/res/mipmap-hdpi/ic_launcher.png': shrink(a, 72),
    'android/app/src/main/res/mipmap-xhdpi/ic_launcher.png': shrink(a, 96),
    'android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png': shrink(a, 144),
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png': shrink(a, 192),
    // adaptive icon: the picture sits inside the middle of a 432 px square, the launcher crops the rest
    'android/app/src/main/res/drawable-xxxhdpi/ic_launcher_fg.png': shrink(half, 432, 0.66),
  };
}, svg);
for (const [file, b64] of Object.entries(out)) { writeFileSync(join(root, file), Buffer.from(b64, 'base64')); console.log('wrote', file); }
await browser.close();
