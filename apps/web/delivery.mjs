import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { URL, fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const read = (path) => readFileSync(join(root, path));
const routes = {};
const sizes = {};
const digest = createHash('sha256');
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !f.name.endsWith('.gz'))
  .map((f) => join(f.parentPath, f.name))
  .sort();
for (const path of files) {
  digest.update(readFileSync(path));
}
for (const page of ['/', '/unlock.html', '/cards.html', '/image.html']) {
  const html = read(page === '/' ? 'index.html' : page).toString();
  const assets = [
    ...new Set(
      [...html.matchAll(/(?:href|src)="(\/(?:assets\/[^"]+|theme-init\.js))"/g)].map((m) => m[1]),
    ),
  ];
  if (!assets.some((asset) => asset.endsWith('.js') && asset.startsWith('/assets/')))
    throw new Error('Missing bundled JavaScript for ' + page);
  routes[page] = assets;
  sizes[page] = [Buffer.from(html), ...assets.map(read)].reduce(
    (total, data) => total + gzipSync(data, { level: 9 }).length,
    0,
  );
}
const worker = read('sw.js')
  .toString()
  .replace('__RELEASE__', digest.digest('hex').slice(0, 16))
  .replace(/\/\* ROUTE_ASSETS \*\/\s*\{\}/, JSON.stringify(routes));
if (!worker.includes('/cards.html')) throw new Error('Service worker manifest injection failed');
writeFileSync(join(root, 'sw.js'), worker);
for (const path of files) {
  if (/\.(js|css|svg|html|webmanifest)$/.test(path))
    writeFileSync(path + '.gz', gzipSync(readFileSync(path), { level: 9 }));
}
console.log('Initial HTML + direct scripts/styles, gzip bytes', sizes);
for (const [page, limit] of Object.entries({
  '/': 260 * 1024,
  '/image.html': 110 * 1024,
  '/cards.html': 100 * 1024,
  '/unlock.html': 210 * 1024,
})) {
  if (sizes[page] > limit)
    throw new Error(page + ' exceeds its initial transfer budget of ' + limit + ' bytes');
}
