import { describe, expect, it } from 'vitest';

import {
  analyzeQrCapacity,
  createClassicQr,
  describeQrOverflow,
  ERROR_CORRECTION_LEVELS,
  MAX_SINGLE_QR_BYTES,
  OmniQrError,
  QR_BYTE_CAPACITIES,
  qrByteCapacity,
  rasterizeQr,
  selectQrVersion,
  utf8ByteLength,
  type ErrorCorrectionLevel,
  type QrRaster,
} from '../src';
import { decodeClassicQr } from '../src/decode';

async function decodeWithZxing(raster: QrRaster): Promise<string | null> {
  const { readBarcodesFromImageData } = await import('zxing-wasm/reader');
  const imageData = new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height);
  const results = await readBarcodesFromImageData(imageData);
  return results.find((result) => result.format === 'QRCode')?.text ?? null;
}

function encodeAndDecode(payload: string, level: ErrorCorrectionLevel, size = 640): string {
  const matrix = createClassicQr(payload, { errorCorrectionLevel: level });
  const raster = rasterizeQr(matrix, { targetSize: size });
  const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
  expect(decoded, 'jsQR should decode the generated raster').not.toBeNull();
  return decoded?.text ?? '';
}

function words(count: number, word = 'lorem'): string {
  return Array.from({ length: count }, (_, index) => `${word}${index % 10}`).join(' ');
}

describe('QR capacity table', () => {
  it('has 40 versions per level with exact known version-40 limits', () => {
    for (const level of ERROR_CORRECTION_LEVELS) {
      expect(QR_BYTE_CAPACITIES[level]).toHaveLength(40);
      expect(qrByteCapacity(level, 40)).toBe({ L: 2953, M: 2331, Q: 1663, H: 1273 }[level]);
      // Capacities increase monotonically with version.
      for (let index = 1; index < 40; index += 1) {
        expect(QR_BYTE_CAPACITIES[level][index]!).toBeGreaterThan(
          QR_BYTE_CAPACITIES[level][index - 1]!,
        );
      }
    }
    expect(MAX_SINGLE_QR_BYTES).toBe(2953);
  });

  it('matches the encoder boundary for every version and level', () => {
    for (const level of ERROR_CORRECTION_LEVELS) {
      for (let version = 1; version <= 40; version += 1) {
        const capacity = qrByteCapacity(level, version);
        expect(selectQrVersion(capacity, level)).toBe(version);

        const matrix = createClassicQr('a'.repeat(capacity), {
          errorCorrectionLevel: level,
        });
        expect(matrix.version).toBe(version);

        // One byte above the per-version capacity cannot use that version (the
        // encoder must pick a later version or reject at version 40).
        if (version < 40) {
          expect(selectQrVersion(capacity + 1, level)).toBeGreaterThan(version);
        } else {
          expect(() =>
            createClassicQr('a'.repeat(capacity + 1), { errorCorrectionLevel: level }),
          ).toThrowError(OmniQrError);
        }
      }
    }
  });

  it('rejects invalid versions and byte counts', () => {
    expect(() => qrByteCapacity('M', 0)).toThrowError(RangeError);
    expect(() => qrByteCapacity('M', 41)).toThrowError(RangeError);
    expect(() => qrByteCapacity('M', 1.5)).toThrowError(RangeError);
    expect(() => selectQrVersion(-1, 'M')).toThrowError(RangeError);
    expect(selectQrVersion(0, 'M')).toBe(1);
  });
});

describe('analyzeQrCapacity', () => {
  it('reports bytes, version, headroom, and fitting levels', () => {
    const payload = 'hello';
    const analysis = analyzeQrCapacity(payload, 'M');
    expect(analysis.bytes).toBe(5);
    expect(analysis.characters).toBe(5);
    expect(analysis.capacityBytes).toBe(2331);
    expect(analysis.fits).toBe(true);
    expect(analysis.version).toBe(1);
    expect(analysis.remainingBytes).toBe(2326);
    expect(analysis.overflowBytes).toBe(0);
    expect(analysis.fittingLevels.map((entry) => entry.level)).toEqual(['L', 'Q', 'H']);
  });

  it('counts UTF-8 bytes rather than characters for multilingual text', () => {
    const hindi = 'नमस्ते दुनिया';
    const analysis = analyzeQrCapacity(hindi, 'M');
    expect(analysis.bytes).toBe(utf8ByteLength(hindi));
    expect(analysis.bytes).toBeGreaterThan(analysis.characters);
    expect(analysis.fits).toBe(true);
  });

  it('reports overflow and fitting lower levels when a payload exceeds the selected level', () => {
    const payload = 'x'.repeat(1400); // fits H (1273)? no; fits Q (1663) but not H
    const analysis = analyzeQrCapacity(payload, 'H');
    expect(analysis.fits).toBe(false);
    expect(analysis.overflowBytes).toBe(1400 - 1273);
    expect(analysis.version).toBeNull();
    expect(analysis.fittingLevels.map((entry) => entry.level)).toEqual(['L', 'M', 'Q']);

    const message = describeQrOverflow(analysis);
    expect(message).toContain('1,400 bytes');
    expect(message).toContain('1,273-byte limit');
    expect(message).toContain('127 bytes');
    expect(message).toContain('L, M, Q');
    // Payload content must never leak into user-facing errors.
    expect(message).not.toContain('xxxx');
  });

  it('explains when no single code can hold the content', () => {
    const analysis = analyzeQrCapacity('x'.repeat(3000), 'L');
    expect(analysis.fits).toBe(false);
    expect(analysis.fittingLevels).toEqual([]);
    const message = describeQrOverflow(analysis);
    expect(message).toContain('2,953 bytes');
    expect(message).toContain('multi-frame');
  });

  it('keeps empty input neutral', () => {
    const analysis = analyzeQrCapacity('', 'M');
    expect(analysis.fits).toBe(true);
    expect(analysis.bytes).toBe(0);
    expect(analysis.version).toBeNull();
  });
});

describe('capacity across realistic content sizes', () => {
  it('encodes and decodes 1–1000 word English texts without truncation', () => {
    for (const count of [1, 10, 12, 50, 100, 200, 400, 600, 1000]) {
      const payload = words(count);
      const bytes = utf8ByteLength(payload);
      const level: ErrorCorrectionLevel =
        bytes <= 1273 ? 'H' : bytes <= 1663 ? 'Q' : bytes <= 2331 ? 'M' : 'L';

      if (bytes > 2953) {
        const analysis = analyzeQrCapacity(payload, level);
        expect(analysis.fits, `${count} words at ${level}`).toBe(false);
        expect(() => createClassicQr(payload, { errorCorrectionLevel: level })).toThrowError(
          OmniQrError,
        );
        continue;
      }

      const decoded = encodeAndDecode(payload, level, 1200);
      expect(decoded, `${count} words at ${level}`).toBe(payload);
    }
  });

  it('encodes and decodes text longer than the old 10–12 word symptom', () => {
    const sentences =
      'The quick brown fox jumps over the lazy dog while the team reviews the quarterly design plan. ';
    const payload = sentences.repeat(3).trim(); // > 20 words
    expect(payload.split(/\s+/).length).toBeGreaterThan(20);
    expect(encodeAndDecode(payload, 'H')).toBe(payload);
  });

  it('round-trips Unicode, Devanagari, Marathi, emoji, and CJK exactly', () => {
    const payloads = [
      'नमस्ते दुनिया, यह एक छोटा संदेश है।',
      'श्री गणेशाय नमः — महाराष्ट्राची संस्कृती आणि भाषा.',
      'Hello 🌍🚀 — café ☕ — 日本語のテキスト — 한국어 — العربية',
      'Line one\nLine two\r\nLine three\tTabbed  spaced',
      'https://example.com/path?q=%E2%9C%93&emoji=🎉',
    ];
    for (const payload of payloads) {
      expect(encodeAndDecode(payload, 'H')).toBe(payload);
    }
  });

  it('uses the smallest version and agrees with the byte-based version for ASCII', () => {
    const payload = 'A'.repeat(100);
    const matrix = createClassicQr(payload, { errorCorrectionLevel: 'M' });
    expect(matrix.version).toBe(selectQrVersion(100, 'M'));
    expect(matrix.version).toBeLessThanOrEqual(40);
    expect(matrix.modules).toHaveLength(matrix.size);
  });

  it('decodes exact capacity boundaries with jsQR and zxing-wasm', async () => {
    for (const level of ERROR_CORRECTION_LEVELS) {
      const capacity = qrByteCapacity(level, 40);
      const payload = 'A'.repeat(capacity);
      const matrix = createClassicQr(payload, { errorCorrectionLevel: level });
      expect(matrix.version).toBe(40);
      const raster = rasterizeQr(matrix, { targetSize: 1400 });
      expect(decodeClassicQr(raster.data, raster.width, raster.height)?.text).toBe(payload);
      expect(await decodeWithZxing(raster)).toBe(payload);
    }
  }, 30000);

  it('throws a payload-free TOO_LONG error with actionable guidance one byte past capacity', () => {
    for (const level of ERROR_CORRECTION_LEVELS) {
      const capacity = qrByteCapacity(level, 40);
      let caught: unknown;
      try {
        createClassicQr('Z'.repeat(capacity + 1), { errorCorrectionLevel: level });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(OmniQrError);
      const message = (caught as OmniQrError).message;
      expect((caught as OmniQrError).code).toBe('TOO_LONG');
      expect(message).toContain(`${(capacity + 1).toLocaleString('en-US')} bytes`);
      expect(message).toContain(`${capacity.toLocaleString('en-US')}-byte limit`);
      expect(message).not.toContain('ZZZZ');
    }
  });

  it('throws TOO_LONG at the exact byte boundary for multibyte text', () => {
    // 'é' is two bytes in UTF-8; fill to exactly 1273 bytes at H then add more.
    const exact = `a${'é'.repeat(635)}ab`;
    expect(utf8ByteLength(exact)).toBe(1273);
    expect(createClassicQr(exact, { errorCorrectionLevel: 'H' }).version).toBe(40);

    const over = `${exact}é`; // 1275 bytes
    expect(utf8ByteLength(over)).toBe(1275);
    expect(() => createClassicQr(over, { errorCorrectionLevel: 'H' })).toThrowError(OmniQrError);
  });
});
