// Builds web/dist/index.html as one self-contained file (plus manifest, icons, sw).
// node web/build.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const order = ['../shared/sim.js', 'src/audio.js', 'src/api.js', 'src/ads.js', 'src/game.js', 'src/share.js', 'src/main.js'];

let js = '';
for (const f of order) {
  let src = readFileSync(join(root, f), 'utf8');
  src = src.replace(/^import .*?;\s*$/gm, '').replace(/^export (const|function|class|async function) /gm, '$1 ');
  js += `\n// ---- ${f} ----\n` + src;
}
js = `(function(){'use strict';\n${js}\n})();`;
const css = readFileSync(join(root, 'src/style.css'), 'utf8');
let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html.replace('/*CSS*/', () => css).replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'));

const out = join(root, 'dist');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), out, { recursive: true });
console.log('built web/dist/index.html', (html.length / 1024).toFixed(1) + ' KB');
