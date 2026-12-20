// Exercise the local Docker image only. No external hosts or redirects.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
const origin = 'http://127.0.0.1:8080';
async function get(path) {
  assert.match(path, /^\/(?!\/)/);
  const result = await fetch(origin + path, {
    headers: { 'Accept-Encoding': 'gzip' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(result.status, 200, path);
  assert.equal(result.headers.get('content-encoding'), 'gzip', path);
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff', path);
  const policy = result.headers.get('cache-control') ?? '';
  assert.match(policy, path.startsWith('/assets/') ? /immutable/ : /no-cache|must-revalidate/);
  const body = await result.text();
  assert.ok(body.length > 0);
  return body;
}
const worker = await get('/sw.js');
assert.ok(!worker.includes('__RELEASE__') && worker.includes('/cards.html'));
const paths = new Set();
for (const page of ['/', '/cards.html', '/image.html', '/unlock.html']) {
  const html = await get(page);
  paths.add(page);
  for (const match of html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)) paths.add(match[1]);
}
assert.ok(paths.size > 6);
const urls = [...paths];
const durations = [];
const start = performance.now();
await Promise.all(
  Array.from({ length: 8 }, async (_, i) => {
    for (let j = 0; j < 24; j++) {
      const before = performance.now();
      await get(urls[(i + j) % urls.length]);
      durations.push(performance.now() - before);
    }
  }),
);
const rate = (durations.length * 1000) / (performance.now() - start);
durations.sort((a, b) => a - b);
console.log(
  'Local container only:',
  durations.length,
  'responses,',
  Math.round(rate),
  'requests/s, p95',
  Math.round(durations[Math.ceil(durations.length * 0.95) - 1]),
  'ms',
);
