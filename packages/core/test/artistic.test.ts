import { describe, expect, it } from 'vitest';

import {
  alignmentPatternCenters,
  ARTISTIC_PRESETS,
  buildProtectedModuleMask,
  calculateImageMask,
  compositeArtisticRaster,
  createClassicQr,
  createQrLayout,
  decodeClassicQr,
  DEFAULT_IMAGE_CONFIG,
  generateArtisticQr,
  isProtectedModule,
  maxSafeImageScale,
  OmniQrError,
  rasterizeQr,
  renderArtisticQr,
  validateImageConfig,
  type ArtisticPreset,
  type ImageConfig,
  type RgbaImage,
} from '../src';

describe('artistic.ts — OmniQR Canvas core', () => {
  describe('maxSafeImageScale', () => {
    it('returns conservative limits for each error correction level', () => {
      expect(maxSafeImageScale('L')).toBe(0.15);
      expect(maxSafeImageScale('M')).toBe(0.2);
      expect(maxSafeImageScale('Q')).toBe(0.3);
      expect(maxSafeImageScale('H')).toBe(0.4);
    });
  });

  describe('validateImageConfig', () => {
    it('returns no warnings for safe defaults', () => {
      const warnings = validateImageConfig(DEFAULT_IMAGE_CONFIG, 'M');
      expect(warnings.length).toBe(0);
    });

    it('warns when scale exceeds recommended maximum', () => {
      const config: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.3 };
      const warnings = validateImageConfig(config, 'M');
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings[0]).toContain('exceeds recommended maximum');
    });

    it('warns about quiet zone encroachment', () => {
      const config: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.95 };
      const warnings = validateImageConfig(config, 'H');
      expect(warnings.some((w) => w.includes('quiet zone'))).toBe(true);
    });

    it('warns about low opacity', () => {
      const config: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, opacity: 0.5 };
      const warnings = validateImageConfig(config, 'M');
      expect(warnings.some((w) => w.includes('opacity'))).toBe(true);
    });
  });

  describe('calculateImageMask', () => {
    it('creates a square mask at the center by default', () => {
      const size = 100;
      const matrix = {
        size,
        modules: Array.from({ length: size }, () => new Uint8Array(size)),
        version: 1,
        errorCorrectionLevel: 'M' as const,
        maskPattern: null,
      };
      const mask = calculateImageMask(matrix, DEFAULT_IMAGE_CONFIG);

      expect(mask.length).toBe(size);
      expect(mask[0]!.length).toBe(size);

      // Center should be true (image covers it)
      const center = Math.floor(size / 2);
      expect(mask[center]![center]!).toBe(true);

      // Corners should be false
      expect(mask[0]![0]!).toBe(false);
      expect(mask[0]![size - 1]!).toBe(false);
      expect(mask[size - 1]![0]!).toBe(false);
      expect(mask[size - 1]![size - 1]!).toBe(false);
    });

    it('respects scale parameter', () => {
      const size = 100;
      const matrix = {
        size,
        modules: Array.from({ length: size }, () => new Uint8Array(size)),
        version: 1,
        errorCorrectionLevel: 'M' as const,
        maskPattern: null,
      };

      const smallConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.1 };
      const largeConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.3 };

      const smallMask = calculateImageMask(matrix, smallConfig);
      const largeMask = calculateImageMask(matrix, largeConfig);

      let smallCount = 0;
      let largeCount = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (smallMask[y]![x]!) smallCount++;
          if (largeMask[y]![x]!) largeCount++;
        }
      }

      expect(largeCount).toBeGreaterThan(smallCount);
    });

    it('respects offset parameters', () => {
      const size = 100;
      const matrix = {
        size,
        modules: Array.from({ length: size }, () => new Uint8Array(size)),
        version: 1,
        errorCorrectionLevel: 'M' as const,
        maskPattern: null,
      };

      const centeredConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, offsetX: 0, offsetY: 0 };
      const offsetConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, offsetX: 0.3, offsetY: 0.3 };

      const centeredMask = calculateImageMask(matrix, centeredConfig);
      const offsetMask = calculateImageMask(matrix, offsetConfig);

      // The offset mask should have true values shifted toward bottom-right
      const center = Math.floor(size / 2);
      expect(centeredMask[center]![center]!).toBe(true);
      // With positive offset, the center of the original QR should be outside the image
      expect(offsetMask[center]![center]!).toBe(false);
    });

    it('respects corner radius', () => {
      const size = 100;
      const matrix = {
        size,
        modules: Array.from({ length: size }, () => new Uint8Array(size)),
        version: 1,
        errorCorrectionLevel: 'M' as const,
        maskPattern: null,
      };

      const sharpConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, cornerRadius: 0 };
      const roundedConfig: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, cornerRadius: 0.5 };

      const sharpMask = calculateImageMask(matrix, sharpConfig);
      const roundedMask = calculateImageMask(matrix, roundedConfig);

      // Rounded corners should have fewer true pixels at the corners
      let sharpCorners = 0;
      let roundedCorners = 0;
      const cornerSize = 10;
      for (let y = 0; y < cornerSize; y++) {
        for (let x = 0; x < cornerSize; x++) {
          if (sharpMask[y]![x]!) sharpCorners++;
          if (roundedMask[y]![x]!) roundedCorners++;
        }
      }

      expect(sharpCorners).toBeGreaterThanOrEqual(roundedCorners);
    });
  });

  describe('generateArtisticQr', () => {
    it('generates a matrix and warnings', () => {
      const { matrix, warnings } = generateArtisticQr(
        'https://example.com',
        'H',
        DEFAULT_IMAGE_CONFIG,
      );

      expect(matrix).toBeDefined();
      expect(matrix.size).toBeGreaterThan(0);
      expect(Array.isArray(warnings)).toBe(true);
    });

    it('includes scale warning when appropriate', () => {
      const { warnings } = generateArtisticQr('https://example.com', 'M', {
        ...DEFAULT_IMAGE_CONFIG,
        scale: 0.5,
      });

      expect(warnings.some((w) => w.includes('exceeds recommended maximum'))).toBe(true);
    });
  });

  describe('protected module mask', () => {
    const payload = 'https://example.com/artistic-protected-mask-check?ref=' + 'x'.repeat(160);
    const matrix = createClassicQr(payload, { errorCorrectionLevel: 'H' });

    it('builds a mask matching the matrix dimensions', () => {
      const mask = buildProtectedModuleMask(matrix);
      expect(mask).toHaveLength(matrix.size);
      for (const row of mask) expect(row).toHaveLength(matrix.size);
    });

    it('protects finder patterns, separators, timing patterns, and format areas', () => {
      const size = matrix.size;
      expect(matrix.version).toBeGreaterThanOrEqual(7);
      for (let index = 0; index < 9; index += 1) {
        expect(isProtectedModule(matrix, 0, index)).toBe(true);
        expect(isProtectedModule(matrix, index, 0)).toBe(true);
        expect(isProtectedModule(matrix, 0, size - 1 - index)).toBe(true);
        expect(isProtectedModule(matrix, index, size - 1)).toBe(true);
        expect(isProtectedModule(matrix, size - 9, index)).toBe(true);
        expect(isProtectedModule(matrix, index, size - 9)).toBe(true);
        expect(isProtectedModule(matrix, 6, index)).toBe(true);
        expect(isProtectedModule(matrix, 6, size - 1 - index)).toBe(true);
        expect(isProtectedModule(matrix, index, 6)).toBe(true);
        expect(isProtectedModule(matrix, size - 1 - index, 6)).toBe(true);
      }
      // Out-of-bounds modules are treated as protected too.
      expect(isProtectedModule(matrix, -1, 5)).toBe(true);
      expect(isProtectedModule(matrix, 5, size)).toBe(true);
    });

    it('protects every non-finder alignment pattern and version information', () => {
      const centers = alignmentPatternCenters(matrix.version);
      expect(centers.length).toBeGreaterThanOrEqual(3);
      const far = matrix.size - 7;
      let checkedAlignment = 0;
      for (const row of centers) {
        for (const column of centers) {
          const finderCorner =
            (row === 6 && column === 6) ||
            (row === 6 && column === far) ||
            (row === far && column === 6);
          if (finderCorner) continue;
          checkedAlignment += 1;
          for (let dr = -2; dr <= 2; dr += 1) {
            for (let dc = -2; dc <= 2; dc += 1) {
              expect(isProtectedModule(matrix, row + dr, column + dc)).toBe(true);
            }
          }
        }
      }
      expect(checkedAlignment).toBeGreaterThan(0);

      // Version information blocks (v >= 7): 3×6 modules below the top-right
      // finder and above the bottom-left finder.
      for (let row = 0; row <= 5; row += 1) {
        for (let column = matrix.size - 11; column <= matrix.size - 9; column += 1) {
          expect(isProtectedModule(matrix, row, column)).toBe(true);
        }
      }
      for (let row = matrix.size - 11; row <= matrix.size - 9; row += 1) {
        for (let column = 0; column <= 5; column += 1) {
          expect(isProtectedModule(matrix, row, column)).toBe(true);
        }
      }
    });

    it('leaves ordinary data modules unprotected', () => {
      const protectedMap = buildProtectedModuleMask(matrix);
      let unprotected = 0;
      for (let row = 0; row < matrix.size; row += 1) {
        for (let column = 0; column < matrix.size; column += 1) {
          if (!protectedMap[row]![column]) unprotected += 1;
        }
      }
      expect(unprotected).toBeGreaterThan(matrix.size * matrix.size * 0.4);
    });
  });

  describe('compositeArtisticRaster', () => {
    const payload = 'https://example.com/artistic-composite';
    const matrix = createClassicQr(payload, { errorCorrectionLevel: 'H' });
    const targetSize = 640;
    const baseRaster = rasterizeQr(matrix, { targetSize, margin: 4 });
    const layout = createQrLayout(matrix, { targetSize, margin: 4 });

    function makeImage(width = 200, height = 200): RgbaImage {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const offset = (y * width + x) * 4;
          data[offset] = (x * 7 + y * 3) % 256;
          data[offset + 1] = (x * 3 + y * 11) % 256;
          data[offset + 2] = (x * 13 + y * 5) % 256;
          data[offset + 3] = 255;
        }
      }
      return { width, height, data };
    }

    it.each(ARTISTIC_PRESETS.map((preset) => preset.id))(
      'keeps the quiet zone and protected modules pixel-identical for preset %s',
      (preset: ArtisticPreset) => {
        const config: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.35, cornerRadius: 0.15 };
        const raster = compositeArtisticRaster(
          matrix,
          baseRaster,
          makeImage(),
          config,
          preset,
          targetSize,
        );

        expect(raster.width).toBe(baseRaster.width);
        expect(raster.height).toBe(baseRaster.height);
        expect(raster.data).toHaveLength(baseRaster.data.length);

        const { offsetX, offsetY, moduleSize } = layout;
        const qrSpan = matrix.size * moduleSize;
        let changedOutsideSpan = 0;
        let changedInSpan = 0;

        for (let y = 0; y < raster.height; y += 1) {
          for (let x = 0; x < raster.width; x += 1) {
            const offset = (y * raster.width + x) * 4;
            const same =
              raster.data[offset] === baseRaster.data[offset] &&
              raster.data[offset + 1] === baseRaster.data[offset + 1] &&
              raster.data[offset + 2] === baseRaster.data[offset + 2] &&
              raster.data[offset + 3] === baseRaster.data[offset + 3];
            const outside =
              x < offsetX || y < offsetY || x >= offsetX + qrSpan || y >= offsetY + qrSpan;
            if (outside) {
              if (!same) changedOutsideSpan += 1;
            } else if (!same) {
              changedInSpan += 1;
              const column = Math.floor((x - offsetX) / moduleSize);
              const row = Math.floor((y - offsetY) / moduleSize);
              expect(
                isProtectedModule(matrix, row, column),
                `protected module (${row}, ${column}) must not be painted over`,
              ).toBe(false);
            }
          }
        }

        expect(changedOutsideSpan).toBe(0);
        expect(changedInSpan).toBeGreaterThan(0);
      },
    );

    it('preserves alpha as opaque and respects zero scale', () => {
      const zero = compositeArtisticRaster(
        matrix,
        baseRaster,
        makeImage(),
        { ...DEFAULT_IMAGE_CONFIG, scale: 0 },
        'clean',
        targetSize,
      );
      expect(Array.from(zero.data)).toEqual(Array.from(baseRaster.data));

      const raster = compositeArtisticRaster(
        matrix,
        baseRaster,
        makeImage(),
        { ...DEFAULT_IMAGE_CONFIG, scale: 0.3, opacity: 0.5 },
        'duotone',
        targetSize,
      );
      for (let offset = 3; offset < raster.data.length; offset += 4) {
        expect(raster.data[offset]).toBe(255);
      }
    });

    it('rejects invalid pixel buffers and out-of-range configuration', () => {
      const badImage: RgbaImage = { width: 10, height: 10, data: new Uint8ClampedArray(8) };
      expect(() =>
        compositeArtisticRaster(
          matrix,
          baseRaster,
          badImage,
          DEFAULT_IMAGE_CONFIG,
          'clean',
          targetSize,
        ),
      ).toThrowError(OmniQrError);
      expect(() =>
        compositeArtisticRaster(
          matrix,
          baseRaster,
          makeImage(),
          { ...DEFAULT_IMAGE_CONFIG, scale: 1.5 },
          'clean',
          targetSize,
        ),
      ).toThrowError(OmniQrError);
      expect(() =>
        compositeArtisticRaster(
          matrix,
          baseRaster,
          makeImage(),
          { ...DEFAULT_IMAGE_CONFIG, offsetX: 2 },
          'clean',
          targetSize,
        ),
      ).toThrowError(OmniQrError);
      expect(() =>
        compositeArtisticRaster(
          matrix,
          baseRaster,
          makeImage(),
          { ...DEFAULT_IMAGE_CONFIG, opacity: -0.1 },
          'clean',
          targetSize,
        ),
      ).toThrowError(OmniQrError);
    });

    it('supports portrait and landscape cover images without crashing', () => {
      const config: ImageConfig = { ...DEFAULT_IMAGE_CONFIG, scale: 0.3 };
      for (const [width, height] of [
        [300, 100],
        [100, 300],
        [64, 64],
      ] as const) {
        const raster = compositeArtisticRaster(
          matrix,
          baseRaster,
          makeImage(width, height),
          config,
          'badge',
          targetSize,
        );
        expect(raster.width).toBe(baseRaster.width);
      }
    });
  });

  describe('renderArtisticQr', () => {
    const payload = 'https://example.com/artistic-render?ref=qr';
    const image = (() => {
      const width = 256;
      const height = 256;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const offset = (y * width + x) * 4;
          data[offset] = (x * 5 + y * 2) % 256;
          data[offset + 1] = (x * 2 + y * 9) % 256;
          data[offset + 2] = (x * 11 + y * 3) % 256;
          data[offset + 3] = 255;
        }
      }
      return { width, height, data } satisfies RgbaImage;
    })();

    it.each(ARTISTIC_PRESETS.map((preset) => preset.id))(
      'produces a verified raster for preset %s that decodes to the exact payload',
      (preset: ArtisticPreset) => {
        const result = renderArtisticQr({
          payload,
          errorCorrectionLevel: 'H',
          image,
          config: DEFAULT_IMAGE_CONFIG,
          preset,
          targetSize: 640,
        });

        expect(result.verified).toBe(true);
        expect(result.payload).toBe(payload);
        expect(result.preset).toBe(preset);
        expect(result.requestedErrorCorrectionLevel).toBe('H');
        expect(result.errorCorrectionLevel).toBe('H');
        expect(result.attempts).toBeGreaterThanOrEqual(1);
        expect(result.readabilityScore).toBe(1);

        const decoded = decodeClassicQr(
          result.raster.data,
          result.raster.width,
          result.raster.height,
        );
        expect(decoded?.text).toBe(payload);
        expect(result.matrix.version).toBeGreaterThanOrEqual(1);
      },
    );

    it('embeds imagery that is visibly different from the plain QR code', () => {
      const result = renderArtisticQr({
        payload,
        errorCorrectionLevel: 'H',
        image,
        config: { ...DEFAULT_IMAGE_CONFIG, scale: 0.3 },
        preset: 'clean',
        targetSize: 640,
      });
      const plain = rasterizeQr(result.matrix, { targetSize: 640, margin: 4 });
      let differences = 0;
      for (let index = 0; index < plain.data.length; index += 4) {
        if (
          plain.data[index] !== result.raster.data[index] ||
          plain.data[index + 1] !== result.raster.data[index + 1] ||
          plain.data[index + 2] !== result.raster.data[index + 2]
        ) {
          differences += 1;
        }
      }
      expect(differences).toBeGreaterThan(500);
    });

    it('falls back to safer candidates when the requested design is unreadable', () => {
      const longPayload = `https://example.com/artistic-fallback?data=${'abcdefghij'.repeat(25)}`;
      const requested: ImageConfig = {
        ...DEFAULT_IMAGE_CONFIG,
        scale: 0.9,
        cornerRadius: 0,
        opacity: 1,
        offsetX: 0,
        offsetY: 0,
      };
      const result = renderArtisticQr({
        payload: longPayload,
        errorCorrectionLevel: 'L',
        image,
        config: requested,
        preset: 'clean',
        targetSize: 640,
      });

      expect(result.verified).toBe(true);
      expect(result.attempts).toBeGreaterThan(1);
      expect(result.adjusted).toBe(true);
      expect(result.adjustments.length).toBeGreaterThan(0);
      expect(result.config.scale).toBeLessThan(requested.scale);
      expect(result.requestedConfig).toEqual(requested);
      expect(
        decodeClassicQr(result.raster.data, result.raster.width, result.raster.height)?.text,
      ).toBe(longPayload);
      // The verified configuration would itself pass the legacy validation check.
      expect(
        result.warnings.some((warning) => warning.includes('exceeds recommended maximum')),
      ).toBe(true);
    });

    it('reports when the quiet zone setting was ignored to keep the code readable', () => {
      const result = renderArtisticQr({
        payload,
        errorCorrectionLevel: 'H',
        image,
        config: { ...DEFAULT_IMAGE_CONFIG, protectQuietZone: false },
        targetSize: 512,
      });
      expect(result.warnings).toContain(
        'The quiet zone is always kept clear so scanners can find the code.',
      );
    });

    it('never returns an unverified artifact for empty, oversized, or invalid requests', () => {
      expect(() =>
        renderArtisticQr({
          payload: '',
          errorCorrectionLevel: 'H',
          image,
          config: DEFAULT_IMAGE_CONFIG,
        }),
      ).toThrowError(expect.objectContaining({ code: 'EMPTY_INPUT' }));

      expect(() =>
        renderArtisticQr({
          payload: 'x'.repeat(1300),
          errorCorrectionLevel: 'H',
          image,
          config: DEFAULT_IMAGE_CONFIG,
        }),
      ).toThrowError(expect.objectContaining({ code: 'TOO_LONG' }));

      expect(() =>
        renderArtisticQr({
          payload,
          errorCorrectionLevel: 'H',
          image: { width: 3, height: 3, data: new Uint8ClampedArray(4) },
          config: DEFAULT_IMAGE_CONFIG,
        }),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTIONS' }));

      expect(() =>
        renderArtisticQr({
          payload,
          errorCorrectionLevel: 'H',
          image,
          config: { ...DEFAULT_IMAGE_CONFIG, scale: 2 },
        }),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTIONS' }));

      expect(() =>
        renderArtisticQr({
          payload,
          errorCorrectionLevel: 'H',
          image,
          config: DEFAULT_IMAGE_CONFIG,
          preset: 'unknown' as ArtisticPreset,
        }),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTIONS' }));

      expect(() =>
        renderArtisticQr({
          payload,
          errorCorrectionLevel: 'H',
          image,
          config: DEFAULT_IMAGE_CONFIG,
          targetSize: 32,
        }),
      ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTIONS' }));
    });

    it('produces an artistic raster that a second independent decoder also reads', async () => {
      const result = renderArtisticQr({
        payload,
        errorCorrectionLevel: 'H',
        image,
        config: { ...DEFAULT_IMAGE_CONFIG, scale: 0.25 },
        preset: 'badge',
        targetSize: 640,
      });
      const { readBarcodesFromImageData } = await import('zxing-wasm/reader');
      const imageData = new ImageData(
        new Uint8ClampedArray(result.raster.data),
        result.raster.width,
        result.raster.height,
      );
      const results = await readBarcodesFromImageData(imageData);
      expect(results.find((entry) => entry.format === 'QRCode')?.text).toBe(payload);
    });
  });
});
