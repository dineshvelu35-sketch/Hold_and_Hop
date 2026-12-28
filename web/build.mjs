// Builds web/dist/index.html as one self-contained file (fonts included),
// plus the manifest, icons and service worker.   node web/build.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const order = ['../shared/sim.js', 'src/audio.js', 'src/api.js', 'src/ads.js', 'src/doll.js', 'src/game.js', 'src/share.js', 'src/main.js'];

let js = '';
for (const f of order) {
  let src = readFileSync(join(root, f), 'utf8');
  src = src.replace(/^import .*?;\s*$/gm, '').replace(/^export (const|function|class|async function) /gm, '$1 ');
  js += `\n// ---- ${f} ----\n` + src;
}
js = `(function(){'use strict';\n${js}\n})();`;

// fonts are bundled so the first open works offline and looks the same everywhere
const FONTS = [
  ['Baloo 2', '400 800', 'baloo2-var.woff'],
  ['Mukta', '400', 'mukta-400.woff'],
  ['Mukta', '600', 'mukta-600.woff'],
  ['Rozha One', '400', 'rozha-400.woff'],
];
const fontCss = FONTS.map(([family, weight, file]) => {
  const b64 = readFileSync(join(root, 'fonts', file)).toString('base64');
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(data:font/woff;base64,${b64}) format("woff")}`;
}).join('\n');

const css = readFileSync(join(root, 'src/style.css'), 'utf8');
let html = readFileSync(join(root, 'index.html'), 'utf8');
// where the server lives (web/server.json). The game and invite links use it; leave it out to play offline only.
let server = {};
try { server = JSON.parse(readFileSync(join(root, 'server.json'), 'utf8')); } catch (e) {}
const config = `window.HH_API_BASE=${JSON.stringify(server.api || '')};window.HH_SHARE_BASE=${JSON.stringify(server.share || '')};`;
js = config + js;
html = html.replace('/*FONTS*/', () => fontCss).replace('/*CSS*/', () => css).replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'));
// the logo on the home screen travels inside the page too (web/tools/make-logo.py makes it from web/art/logo.png)
const logo = readFileSync(join(root, 'art/logo-title.webp')).toString('base64');
if (!html.includes('src="logo-title.webp"')) throw new Error('index.html has no logo-title.webp to fill in');
html = html.replace('src="logo-title.webp"', () => `src="data:image/webp;base64,${logo}"`);

const out = join(root, 'dist');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), out, { recursive: true });
console.log('built web/dist/index.html', (html.length / 1024).toFixed(1) + ' KB');

// node web/build.mjs --android  also puts the game inside the Android app
if (process.argv.includes('--android')) {
  const www = join(root, '../android/app/src/main/assets/www');
  mkdirSync(www, { recursive: true });
  writeFileSync(join(www, 'index.html'), html);
  console.log('copied to android/app/src/main/assets/www/index.html');
}
