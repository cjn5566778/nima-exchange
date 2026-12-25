import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');

let html = await readFile(path.join(srcDir, 'index.html'), 'utf8');

const css = await readFile(path.join(srcDir, 'style.css'), 'utf8');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`);

const scriptNames = ['data.js', 'engine.js', 'charts.js', 'render.js', 'actions.js'];
for (const name of scriptNames) {
  const js = await readFile(path.join(srcDir, name), 'utf8');
  if (js.includes('</script>')) throw new Error(`${name} contains a closing script tag`);
  html = html.replace(`<script src="${name}"></script>`, () => `<script>\n${js}\n</script>`);
}

if (/<script src=|<link rel="stylesheet"/.test(html)) throw new Error('A source reference was not inlined');

const out = path.join(root, 'nima-exchange.html');
await writeFile(out, html, 'utf8');
console.log(`Built ${out} (${Buffer.byteLength(html, 'utf8')} bytes)`);
