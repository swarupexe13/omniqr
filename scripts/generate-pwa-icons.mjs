// Generates the PWA icons (apps/web/public/icons/) from the same design as
// apps/web/public/favicon.svg. Run from the repository root:
//
//   node scripts/generate-pwa-icons.mjs
//
// The 64x64 master grid is rasterised programmatically, then nearest-neighbour
// scaled to 192 and 512 so the icon stays crisp and matches the favicon.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(repoRoot, 'apps', 'web', 'public', 'icons');

const FOREGROUND = [0xf6, 0xf1, 0xe5]; // ivory
const ACCENT = [0xa3, 0x4e, 0x34]; // terracotta
const BACKGROUND = [0x10, 0x28, 0x1f]; // forest green

const SIZE = 64;

function inRoundedRect(x, y, size, radius) {
  // Corner distance checks for the 8px rounded square of the favicon.
  const corners = [
    [radius, radius],
    [size - radius, radius],
    [radius, size - radius],
    [size - radius, size - radius],
  ];
  const cx = x < radius ? corners[0][0] : x >= size - radius ? corners[1][0] : null;
  if (cx !== null) {
    const cy = y < radius ? corners[0][1] : corners[2][1];
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= radius * radius;
  }
  return true;
}

function colorAt(x, y) {
  if (!inRoundedRect(x, y, SIZE, 8)) return null; // transparent

  // Four corner brackets: 16px legs, 4px thick, starting at 12px inset.
  const inBand = (v, lo, hi) => v >= lo && v < hi;
  const bracket =
    (inBand(x, 12, 28) && inBand(y, 12, 16)) || // top-left horizontal
    (inBand(x, 12, 16) && inBand(y, 12, 28)) || // top-left vertical
    (inBand(x, 36, 52) && inBand(y, 12, 16)) || // top-right horizontal
    (inBand(x, 48, 52) && inBand(y, 12, 28)) || // top-right vertical
    (inBand(x, 12, 16) && inBand(y, 36, 52)) || // bottom-left vertical
    (inBand(x, 12, 28) && inBand(y, 48, 52)) || // bottom-left horizontal
    (inBand(x, 48, 52) && inBand(y, 36, 52)) || // bottom-right vertical
    (inBand(x, 36, 52) && inBand(y, 48, 52)); // bottom-right horizontal
  if (bracket) return FOREGROUND;

  // Centre 2x2 modules (24..40, 6px cells with 4px gaps), matching the favicon.
  const cell = (cx, cy, color) => (inBand(x, cx, cx + 6) && inBand(y, cy, cy + 6) ? color : null);
  return (
    cell(24, 24, FOREGROUND) ??
    cell(34, 24, ACCENT) ??
    cell(24, 34, FOREGROUND) ??
    cell(34, 34, FOREGROUND) ??
    BACKGROUND
  );
}

function renderMaster() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const color = colorAt(x, y);
      const i = (y * SIZE + x) * 4;
      if (color === null) {
        data[i + 3] = 0;
      } else {
        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
        data[i + 3] = 255;
      }
    }
  }
  return data;
}

function nearestScale(master, target) {
  const factor = target / SIZE;
  const data = new Uint8Array(target * target * 4);
  for (let y = 0; y < target; y++) {
    for (let x = 0; x < target; x++) {
      const src = ((Math.floor(y / factor) * SIZE + Math.floor(x / factor)) * 4) | 0;
      const dst = (y * target + x) * 4;
      data[dst] = master[src];
      data[dst + 1] = master[src + 1];
      data[dst + 2] = master[src + 2];
      data[dst + 3] = master[src + 3];
    }
  }
  return data;
}

mkdirSync(outDir, { recursive: true });
const master = renderMaster();
for (const size of [192, 512]) {
  const png = PNG.sync.write({
    width: size,
    height: size,
    data: Buffer.from(nearestScale(master, size)),
  });
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, png);
  console.log(`wrote ${file} (${png.length} bytes)`);
}
