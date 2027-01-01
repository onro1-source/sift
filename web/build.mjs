// Assembles the website in docs/ from the extension's own code. Run: node web/build.mjs
import fs from 'node:fs';
const root = new URL('../', import.meta.url), out = new URL('docs/', root);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
for (const f of ['engine.js', 'charts.js', 'xlsx.js', 'panel.js', 'panel.css', 'sample.csv']) fs.copyFileSync(new URL(`sift/${f}`, root), new URL(f, out));
for (const f of ['index.html', 'site.css', 'chatui.js', 'page.js']) fs.copyFileSync(new URL(`web/${f}`, root), new URL(f, out));
fs.writeFileSync(new URL('.nojekyll', out), '');
