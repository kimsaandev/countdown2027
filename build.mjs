// Bundles src/ into one self-contained HTML file: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const read = f => readFileSync(new URL('./src/' + f, import.meta.url), 'utf8');
const js = ['glyphs.js', 'show.js', 'sheep.js', 'audio.js', 'wgsl.js', 'gpu.js', 'gl.js', 'main.js'].map(f => `// ═══ ${f} ═══\n` + read(f)).join('\n');
const html = read('index.html').replace('/*CSS*/', () => read('style.css')).replace('/*JS*/', () => `(() => {\n'use strict';\n${js}\n})();`);
for (const f of ['countdown2027.html', 'index.html']) writeFileSync(new URL('./' + f, import.meta.url), html); // index.html is the copy GitHub Pages serves
console.log('countdown2027.html', (html.length / 1024).toFixed(0) + ' KB');
