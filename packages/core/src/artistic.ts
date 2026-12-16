/**
 * OmniQR Canvas — artistic QR code generation with embedded imagery.
 *
 * This module provides the core algorithm for embedding images into QR codes
 * while maintaining decodability. The actual image compositing is performed
 * in the browser layer using Canvas API; this module defines the algorithm
 * and validation logic.
 */

import { createClassicQr, type QrMatrix, type ErrorCorrectionLevel } from './classic';
import { type QrRaster } from './raster';
import { type DecodedQr } from './decode';

export interface ArtisticQrOptions {
  /** The QR payload to encode. */
  readonly payload: string;
  /** Error correction level. Higher levels allow more image coverage. */
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  /** Image positioning and sizing parameters. */
  readonly imageConfig: ImageConfig;
}

export interface ImageConfig {
  /** Relative size of the embedded image (0.0 to 1.0 of QR width). */
  readonly scale: number;
  /** X offset as fraction of QR width (-0.5 to 0.5, center is 0). */
  readonly offsetX: number;
  /** Y offset as fraction of QR height (-0.5 to 0.5, center is 0). */
  readonly offsetY: number;
  /** Corner radius as fraction of image size (0.0 to 0.5). */
  readonly cornerRadius: number;
  /** Opacity of the embedded image (0.0 to 1.0). */
  readonly opacity: number;
  /** Whether to preserve the quiet zone around the image. */
  readonly protectQuietZone: boolean;
}

export const DEFAULT_IMAGE_CONFIG: ImageConfig = {
  scale: 0.2,
  offsetX: 0,
  offsetY: 0,
  cornerRadius: 0.1,
  opacity: 1.0,
  protectQuietZone: true,
};

/**
 * Represents the result of an artistic QR generation attempt.
 */
export interface ArtisticQrResult {
  readonly matrix: QrMatrix;
  readonly raster: QrRaster;
  readonly readabilityScore: number; // 0.0 to 1.0, fraction of modules that decode correctly
  readonly warnings: readonly string[];
}

/**
 * Calculates the maximum safe image scale for a given error correction level.
 * Based on QR code capacity and error correction capability.
 */
export function maxSafeImageScale(errorCorrectionLevel: ErrorCorrectionLevel): number {
  // Conservative estimates based on QR error correction capacity
  switch (errorCorrectionLevel) {
    case 'L':
      return 0.15; // ~7% recovery
    case 'M':
      return 0.2; // ~15% recovery
    case 'Q':
      return 0.3; // ~25% recovery
    case 'H':
      return 0.4; // ~30% recovery
  }
}

/**
 * Validates an image configuration against the error correction level.
 * Returns warnings if the configuration may compromise readability.
 */
export function validateImageConfig(
  config: ImageConfig,
  errorCorrectionLevel: ErrorCorrectionLevel,
): readonly string[] {
  const warnings: string[] = [];
  const maxScale = maxSafeImageScale(errorCorrectionLevel);

  if (config.scale > maxScale) {
    warnings.push(
      `Image scale ${Math.round(config.scale * 100)}% exceeds recommended maximum ${Math.round(maxScale * 100)}% for ${errorCorrectionLevel} error correction. The QR code may not scan reliably.`,
    );
  }

  if (config.protectQuietZone) {
    const quietZoneMargin = 4 / 100; // 4 modules as fraction
    const maxProtectedScale = 1 - 2 * quietZoneMargin - 0.05;
    if (config.scale > maxProtectedScale) {
      warnings.push(
        'Image scale may encroach on the quiet zone. Consider reducing scale or disabling quiet zone protection.',
      );
    }
  }

  if (config.opacity < 0.7) {
    warnings.push('Low image opacity may reduce contrast and make the QR code harder to scan.');
  }

  return warnings;
}

/**
 * Determines which QR modules are covered by the embedded image.
 * Returns a boolean matrix of the same size as the QR matrix.
 */
export function calculateImageMask(matrix: QrMatrix, config: ImageConfig): boolean[][] {
  const size = matrix.size;
  const mask: boolean[][] = [];

  // Calculate image bounds in module coordinates
  const imageSize = config.scale * size;
  const centerX = size / 2;
  const centerY = size / 2;
  const left = Math.floor(centerX - imageSize / 2 + config.offsetX * size);
  const top = Math.floor(centerY - imageSize / 2 + config.offsetY * size);
  const right = Math.ceil(left + imageSize);
  const bottom = Math.ceil(top + imageSize);

  // Corner radius in modules
  const radius = config.cornerRadius * imageSize;

  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) {
      // Check if point is within image bounds
      if (x < left || x >= right || y < top || y >= bottom) {
        row.push(false);
        continue;
      }

      // Check corner radius
      let inCorner = false;
      const dx = x - left;
      const dy = y - top;
      const imgW = right - left;
      const imgH = bottom - top;

      if (dx < radius && dy < radius) {
        // Top-left corner
        const cornerDx = radius - dx;
        const cornerDy = radius - dy;
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx > imgW - radius && dy < radius) {
        // Top-right corner
        const cornerDx = dx - (imgW - radius);
        const cornerDy = radius - dy;
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx < radius && dy > imgH - radius) {
        // Bottom-left corner
        const cornerDx = radius - dx;
        const cornerDy = dy - (imgH - radius);
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx > imgW - radius && dy > imgH - radius) {
        // Bottom-right corner
        const cornerDx = dx - (imgW - radius);
        const cornerDy = dy - (imgH - radius);
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      }

      row.push(!inCorner);
    }
    mask.push(row);
  }

  return mask;
}

/**
 * Composites the image onto the QR raster.
 * This is a pure function that describes the compositing logic.
 * Actual compositing happens in the browser layer with Canvas API.
 */
export interface CompositeParams {
  readonly qrRaster: QrRaster;
  readonly imageData: ImageData;
  readonly mask: boolean[][];
  readonly config: ImageConfig;
}

export interface CompositedRaster {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/**
 * Describes the compositing operation for the browser layer.
 * The actual pixel manipulation is performed in the web component.
 */
export function describeComposite(params: CompositeParams): CompositeDescription {
  return {
    qrRaster: params.qrRaster,
    imageData: params.imageData,
    mask: params.mask,
    config: params.config,
  };
}

export interface CompositeDescription {
  readonly qrRaster: QrRaster;
  readonly imageData: ImageData;
  readonly mask: boolean[][];
  readonly config: ImageConfig;
}

/**
 * Tests the readability of an artistic QR code by decoding it with jsQR
 * and comparing the result to the original payload.
 * This is a placeholder for the browser-layer implementation.
 */
export async function testReadability(): Promise<{ score: number; decoded: DecodedQr | null }> {
  // This function is meant to be called from the browser layer
  // where the actual composited raster is available.
  // The browser layer should call decodeClassicQr on the composited raster.
  return { score: 0, decoded: null };
}

/**
 * Generates an artistic QR code with the given payload and image configuration.
 * This is the main entry point for the core algorithm.
 */
export function generateArtisticQr(
  payload: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
  config: ImageConfig,
): { matrix: QrMatrix; warnings: readonly string[] } {
  const warnings = validateImageConfig(config, errorCorrectionLevel);
  const matrix = createClassicQr(payload, { errorCorrectionLevel });
  return { matrix, warnings };
}
