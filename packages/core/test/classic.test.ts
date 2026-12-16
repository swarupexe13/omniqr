import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';

import {
  createClassicQr,
  ERROR_CORRECTION_LEVELS,
  OmniQrError,
  rasterizeQr,
  type QrRaster,
} from '../src';

function decode(raster: QrRaster): string {
  const result = jsQR(raster.data, raster.width, raster.height, {
    inversionAttempts: 'dontInvert',
  });
  expect(result, 'independent decoder should find a QR code').not.toBeNull();
  return result?.data ?? '';
}

function finderIsDark(row: number, column: number): boolean {
  return (
    row === 0 ||
    row === 6 ||
    column === 0 ||
    column === 6 ||
    (row >= 2 && row <= 4 && column >= 2 && column <= 4)
  );
}

describe('createClassicQr', () => {
  it.each(ERROR_CORRECTION_LEVELS)(
    'round-trips a URL through an independent decoder at recovery level %s',
    (level) => {
      const payload = `https://example.com/omniqr?level=${level}&source=roundtrip`;
      const matrix = createClassicQr(payload, { errorCorrectionLevel: level });
      const raster = rasterizeQr(matrix, { targetSize: 640 });

      expect(matrix.errorCorrectionLevel).toBe(level);
      expect(matrix.version).toBeGreaterThanOrEqual(1);
      expect(matrix.version).toBeLessThanOrEqual(40);
      expect(matrix.modules).toHaveLength(matrix.size);
      for (const row of matrix.modules) {
        expect(row).toHaveLength(matrix.size);
      }
      expect(raster.width).toBe(640);
      expect(raster.height).toBe(640);
      expect(decode(raster)).toBe(payload);
    },
  );

  it('round-trips multilingual text and emoji byte-for-byte', () => {
    const payload = 'こんにちは世界 · Привет · مرحبا · Hello 🌍';
    const matrix = createClassicQr(payload, { errorCorrectionLevel: 'H' });
    const raster = rasterizeQr(matrix, { targetSize: 800 });

    expect(decode(raster)).toBe(payload);
  });

  it('preserves whitespace, line breaks, and punctuation exactly', () => {
    const payload = 'Line one\nLine two\tTabbed\n  indented  — “quotes” & symbols';
    const matrix = createClassicQr(payload);
    const raster = rasterizeQr(matrix, { targetSize: 640 });

    expect(decode(raster)).toBe(payload);
  });

  it('includes intact finder patterns in three corners', () => {
    const matrix = createClassicQr('finder-pattern-check');
    const max = matrix.size - 7;
    const corners = [
      [0, 0],
      [0, max],
      [max, 0],
    ] as const;

    for (const [rowOffset, columnOffset] of corners) {
      for (let row = 0; row < 7; row += 1) {
        for (let column = 0; column < 7; column += 1) {
          expect(matrix.modules[rowOffset + row]?.[columnOffset + column]).toBe(
            finderIsDark(row, column) ? 1 : 0,
          );
        }
      }
    }
  });

  it('rejects empty input without generating a partial matrix', () => {
    expect(() => createClassicQr('')).toThrowError(OmniQrError);
    try {
      createClassicQr('');
    } catch (error) {
      expect(error).toBeInstanceOf(OmniQrError);
      expect((error as OmniQrError).code).toBe('EMPTY_INPUT');
    }
  });

  it('fails safely when content exceeds standard QR capacity', () => {
    expect(() => createClassicQr('a'.repeat(2400), { errorCorrectionLevel: 'M' })).toThrowError(
      OmniQrError,
    );
    try {
      createClassicQr('a'.repeat(2400), { errorCorrectionLevel: 'M' });
    } catch (error) {
      expect((error as OmniQrError).code).toBe('TOO_LONG');
    }
  });
});
