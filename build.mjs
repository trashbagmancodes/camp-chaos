// Bundles the client into one self-contained HTML file (public/index.html + CampChaos-Standalone.html).
import { build, transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
const cssRaw = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');

const cssRes = await transform(cssRaw, { loader: 'css', minify: true });
const jsRes = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true, format: 'iife', minify: true, target: ['es2020'],
  write: false, legalComments: 'none', logLevel: 'silent',
});
const js = jsRes.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = cssRes.code.replace(/<\/style/gi, '<\\/style');

const html = template.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public/index.html'), html);
fs.writeFileSync(path.join(root, 'CampChaos-Standalone.html'), html);
console.log(`Built public/index.html and CampChaos-Standalone.html (${(html.length / 1024).toFixed(0)} KB)`);

// Bundle the Sites Worker (static assets + auth + D1 lobbies + realtime tickets).
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
await build({
  entryPoints: [path.join(root, 'worker/index.js')], bundle: true, format: 'esm', target: ['es2022'],
  platform: 'browser', conditions: ['workerd', 'worker', 'browser'], legalComments: 'none', logLevel: 'silent',
  outfile: path.join(root, 'dist/worker.js'),
});
console.log('Built dist/worker.js');
