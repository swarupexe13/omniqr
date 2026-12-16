import { describe, expect, it } from 'vitest';

import { createClassicQr } from '../src/classic';
import { decodeClassicQr } from '../src/decode';
import { rasterizeQr } from '../src/raster';

import { boxBlur, threshold, type Rgba } from './helpers/transforms';

/**
 * Cross-decoder verification: every generated code must be readable by two
 * independent decoders — jsQR (bundled with the core for scanning) and
 * zxing-wasm (MIT, a test-only devDependency that never ships in the core
 * API). Agreement between the two is stronger evidence of standards
 * compliance than either decoder alone.
 */

async function decodeWithZxing(raster: Rgba): Promise<string | null> {
  const { readBarcodesFromImageData } = await import('zxing-wasm/reader');
  // happy-dom provides the ImageData constructor; the copy satisfies both
  // the runtime and the DOM type signature.
  const imageData = new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height);
  const results = await readBarcodesFromImageData(imageData);
  const qr = results.find((result) => result.format === 'QRCode');
  return qr?.text ?? null;
}

function rasterFor(
  payload: string,
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H',
  size: number,
): Rgba {
  const matrix = createClassicQr(payload, { errorCorrectionLevel });
  const raster = rasterizeQr(matrix, { margin: 4, targetSize: size });
  return { width: raster.width, height: raster.height, data: raster.data };
}

const PAYLOADS = [
  'https://example.com/cross-decoder',
  'WIFI:T:WPA;S:CrossDecoderTest;P:correct-horse;;',
  'BEGIN:VCARD\nVERSION:3.0\nN:Doe;Jane\nTEL:+1-555-0100\nEND:VCARD',
  'A'.repeat(300),
];

describe('cross-decoder agreement', () => {
  it('both decoders recover the exact payload at every error correction level', async () => {
    for (const level of ['L', 'M', 'Q', 'H'] as const) {
      const raster = rasterFor(PAYLOADS[0]!, level, 512);
      expect(decodeClassicQr(raster.data, raster.width, raster.height)?.text).toBe(PAYLOADS[0]);
      expect(await decodeWithZxing(raster)).toBe(PAYLOADS[0]);
    }
  });

  it('both decoders recover diverse payload types', async () => {
    for (const payload of PAYLOADS) {
      const raster = rasterFor(payload, 'M', 512);
      expect(decodeClassicQr(raster.data, raster.width, raster.height)?.text).toBe(payload);
      expect(await decodeWithZxing(raster)).toBe(payload);
    }
  });

  it('both decoders agree on binarised input', async () => {
    const raster = threshold(rasterFor(PAYLOADS[1]!, 'M', 512));
    expect(decodeClassicQr(raster.data, raster.width, raster.height)?.text).toBe(PAYLOADS[1]);
    expect(await decodeWithZxing(raster)).toBe(PAYLOADS[1]);
  });

  it('both decoders fail gracefully (no wrong payload) beyond the blur boundary', async () => {
    const raster = boxBlur(rasterFor(PAYLOADS[0]!, 'M', 512), 10);
    const jsqr = decodeClassicQr(raster.data, raster.width, raster.height);
    const zxing = await decodeWithZxing(raster);

    // Whichever decoder copes, neither may invent a different payload.
    expect(jsqr === null || jsqr.text === PAYLOADS[0]).toBe(true);
    expect(zxing === null || zxing === PAYLOADS[0]).toBe(true);
  });

  it('both decoders agree that a blank image holds no code', async () => {
    const blank: Rgba = {
      width: 128,
      height: 128,
      data: new Uint8ClampedArray(128 * 128 * 4).fill(255),
    };
    expect(decodeClassicQr(blank.data, blank.width, blank.height)).toBeNull();
    expect(await decodeWithZxing(blank)).toBeNull();
  });
});
