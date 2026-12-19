// Independent QR decoder for exported PNG images.
//
// Reads actual PNG pixels with pngjs and decodes them with ZXing-C++ (WASM),
// a completely separate implementation from OmniQR's in-app jsQR verifier.
// Prints one JSON object per file: {"file": "...", "ok": true, "text": "..."}
// and exits non-zero if any file could not be decoded.
//
// Usage: node e2e/decode_png.mjs <image.png> [more.png ...]

import { readFileSync } from 'node:fs';
import process from 'node:process';

import { PNG } from 'pngjs';
import { readBarcodes } from 'zxing-wasm';

const files = process.argv.slice(2);
if (files.length === 0) {
  process.stderr.write('usage: node e2e/decode_png.mjs <image.png> [more.png ...]\n');
  process.exit(64);
}

let failed = false;

for (const file of files) {
  let decoded = null;
  try {
    const png = PNG.sync.read(readFileSync(file));
    // zxing-wasm duck-types ImageData in non-DOM runtimes; supply RGBA pixels.
    const imageData = {
      data: new Uint8ClampedArray(png.data),
      width: png.width,
      height: png.height,
      colorSpace: 'srgb',
    };
    const results = await readBarcodes(imageData, {
      formats: ['QRCode'],
      tryHarder: true,
      tryRotate: true,
      tryInvert: false,
    });
    const qr = results.find((result) => result.format === 'QRCode' && result.isValid !== false);
    if (qr && typeof qr.text === 'string') {
      decoded = qr.text;
    }
  } catch (error) {
    process.stderr.write(`decode failed for ${file}: ${String(error)}\n`);
  }

  if (decoded === null) {
    process.stdout.write(`${JSON.stringify({ file, ok: false })}\n`);
    failed = true;
  } else {
    process.stdout.write(`${JSON.stringify({ file, ok: true, text: decoded })}\n`);
  }
}

if (failed) {
  process.exit(1);
}
