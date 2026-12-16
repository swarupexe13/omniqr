import { describe, expect, it } from 'vitest';

import {
  calculateImageMask,
  DEFAULT_IMAGE_CONFIG,
  generateArtisticQr,
  maxSafeImageScale,
  validateImageConfig,
  type ImageConfig,
} from '../src/artistic';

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
});
