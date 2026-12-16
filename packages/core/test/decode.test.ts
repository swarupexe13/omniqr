import { describe, expect, it } from 'vitest';

import { createClassicQr, decodeClassicQr, OmniQrError, rasterizeQr, type QrRaster } from '../src';

function rasterFor(payload: string): QrRaster {
  return rasterizeQr(createClassicQr(payload, { errorCorrectionLevel: 'M' }), {
    targetSize: 900,
  });
}

function invert(raster: QrRaster): QrRaster {
  const data = new Uint8ClampedArray(raster.data);
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    data[pixel] = 255 - data[pixel]!;
    data[pixel + 1] = 255 - data[pixel + 1]!;
    data[pixel + 2] = 255 - data[pixel + 2]!;
  }
  return { width: raster.width, height: raster.height, data };
}

function expectInvalidOptions(action: () => unknown): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(OmniQrError);
    expect((error as OmniQrError).code).toBe('INVALID_OPTIONS');
    return;
  }
  throw new Error('Expected an INVALID_OPTIONS error.');
}

describe('decodeClassicQr', () => {
  it('decodes a generated code exactly', () => {
    const raster = rasterFor('https://example.com/scan?q=café');
    const result = decodeClassicQr(raster.data, raster.width, raster.height);

    expect(result).not.toBeNull();
    expect(result?.text).toBe('https://example.com/scan?q=café');
    expect(result?.version).toBe(createClassicQr('https://example.com/scan?q=café').version);
  });

  it('decodes inverted codes', () => {
    const raster = invert(rasterFor('WIFI:T:WPA;S:Cafe;P:secret;;'));
    expect(decodeClassicQr(raster.data, raster.width, raster.height)?.text).toBe(
      'WIFI:T:WPA;S:Cafe;P:secret;;',
    );
  });

  it('returns null when the image contains no readable code', () => {
    const width = 320;
    const height = 240;
    const blank = new Uint8ClampedArray(width * height * 4).fill(255);

    expect(decodeClassicQr(blank, width, height)).toBeNull();
  });

  it('rejects invalid dimensions instead of guessing', () => {
    const raster = rasterFor('bounds');

    expectInvalidOptions(() => decodeClassicQr(raster.data, 0, raster.height));
    expectInvalidOptions(() => decodeClassicQr(raster.data, raster.width, 10));
    expectInvalidOptions(() => decodeClassicQr(raster.data, 10.5, raster.height));
  });
});
