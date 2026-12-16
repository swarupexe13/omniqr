import { describe, expect, it } from 'vitest';

import { createClassicQr } from '../src/classic';
import { decodeClassicQr } from '../src/decode';
import { rasterizeQr } from '../src/raster';

import {
  boxBlur,
  brightness,
  centerCrop,
  invert,
  scale,
  threshold,
  type Rgba,
} from './helpers/transforms';

/**
 * Readability assessment across image transforms.
 *
 * Method: generate a Classic QR code, rasterise it, apply a pixel transform
 * that models a real-world degradation, then decode with the independent
 * jsQR decoder and compare the payload exactly.
 *
 * These tests measure behaviour for the payloads, sizes, and parameters
 * below. They are recorded evidence about this build, not universal
 * guarantees: different QR versions, module sizes, cameras, or decoders
 * will move the boundaries. When a transform defeats the decoder the test
 * asserts the decoder fails gracefully (null, never a wrong payload).
 */

const PAYLOAD = 'https://example.com/readability';

function rasterFor(
  payload: string,
  errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H',
  size: number,
): Rgba {
  const matrix = createClassicQr(payload, { errorCorrectionLevel });
  const raster = rasterizeQr(matrix, { margin: 4, targetSize: size });
  return { width: raster.width, height: raster.height, data: raster.data };
}

function decode(raster: Rgba): string | null {
  const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
  return decoded?.text ?? null;
}

describe('readability across transforms (measured behaviour)', () => {
  it('decodes the untransformed code at every tested size', () => {
    for (const size of [128, 256, 512, 1024]) {
      expect(decode(rasterFor(PAYLOAD, 'M', size))).toBe(PAYLOAD);
    }
  });

  it('survives nearest-neighbour upscaling and moderate downscaling', () => {
    expect(decode(scale(rasterFor(PAYLOAD, 'M', 256), 2))).toBe(PAYLOAD);
    expect(decode(scale(rasterFor(PAYLOAD, 'M', 512), 0.5))).toBe(PAYLOAD);
    // Measured: even 4x downscaling keeps this short payload readable.
    expect(decode(scale(rasterFor(PAYLOAD, 'M', 512), 0.25))).toBe(PAYLOAD);
  });

  it('survives moderate blur but fails gracefully beyond it', () => {
    const base = rasterFor(PAYLOAD, 'M', 512);
    expect(decode(boxBlur(base, 1))).toBe(PAYLOAD);
    expect(decode(boxBlur(base, 2))).toBe(PAYLOAD);
    expect(decode(boxBlur(base, 5))).toBe(PAYLOAD);

    // Measured boundary for this payload/size: radius 10 destroys the code.
    // The decoder must return null rather than a wrong payload.
    expect(decode(boxBlur(base, 10))).toBeNull();
  });

  it('survives binarisation and photographic inversion', () => {
    const base = rasterFor(PAYLOAD, 'M', 512);
    expect(decode(threshold(base))).toBe(PAYLOAD);
    // jsQR is invoked with inversionAttempts: attemptBoth, so a negative
    // image decodes without an extra inversion step.
    expect(decode(invert(base))).toBe(PAYLOAD);
  });

  it('survives a gentle centre crop but fails gracefully when the code is cut', () => {
    const base = rasterFor(PAYLOAD, 'M', 512);
    // 20% crop trims the quiet zone but leaves the code intact.
    expect(decode(centerCrop(base, 0.8))).toBe(PAYLOAD);
    // 40% crop cuts finder patterns; expect graceful failure, never a wrong payload.
    expect(decode(centerCrop(base, 0.6))).toBeNull();
  });

  it('tolerates brightness shifts while contrast remains', () => {
    const base = rasterFor(PAYLOAD, 'M', 512);
    expect(decode(brightness(base, 40))).toBe(PAYLOAD);
    // Both extremes clamp to a still-contrastive dark-on-dark / washed image;
    // the +200 case washes the code out completely.
    expect(decode(brightness(base, 200))).toBeNull();
  });

  it('never returns a wrong payload for any degraded input', () => {
    const base = rasterFor(PAYLOAD, 'M', 512);
    const degraded = [
      boxBlur(base, 10),
      centerCrop(base, 0.6),
      brightness(base, 200),
      scale(rasterFor(PAYLOAD, 'M', 128), 0.25),
    ];
    for (const raster of degraded) {
      const text = decode(raster);
      expect(text === null || text === PAYLOAD).toBe(true);
    }
  });

  it('records that higher error correction does not extend the blur boundary here', () => {
    // Measured at this payload/size: even H-level fails at radius 10 blur.
    // Error correction protects printed-code damage differently from heavy
    // resampling blur; the roadmap does not claim otherwise.
    const h = rasterFor(PAYLOAD, 'H', 512);
    expect(decode(boxBlur(h, 5))).toBe(PAYLOAD);
    expect(decode(boxBlur(h, 10))).toBeNull();
  });
});
