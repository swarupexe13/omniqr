/**
 * OmniQR Canvas — artistic QR codes with embedded imagery.
 *
 * All geometry, compositing, and verification are pure TypeScript over RGBA
 * pixel buffers, so the pipeline is deterministic, CPU-only, and fully testable
 * without a DOM. The browser layer only decodes the chosen image file to RGBA
 * pixels and encodes the final verified raster to PNG/SVG/PDF.
 */

import { createClassicQr, type ErrorCorrectionLevel, type QrMatrix } from './classic';
import { decodeClassicQr, type DecodedQr } from './decode';
import { OmniQrError } from './errors';
import { createQrLayout, QR_BACKGROUND } from './render';
import { rasterizeQr, type QrRaster } from './raster';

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
  /** Retained for compatibility; the four-module quiet zone is always kept clear. */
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

export const ARTISTIC_PRESETS = [
  { id: 'clean', label: 'Clean embed', description: 'Rounded image placed at the centre.' },
  { id: 'badge', label: 'Badge frame', description: 'Circular image with a crisp light halo.' },
  {
    id: 'duotone',
    label: 'Duotone print',
    description: 'Image remapped to the QR ink and paper palette.',
  },
] as const;

export type ArtisticPreset = (typeof ARTISTIC_PRESETS)[number]['id'];

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  /** Row-major RGBA pixels (four bytes per pixel). */
  readonly data: Uint8ClampedArray;
}

export interface ArtisticQrOptions {
  readonly payload: string;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly imageConfig: ImageConfig;
}

export interface ArtisticQrResult {
  readonly matrix: QrMatrix;
  readonly raster: QrRaster;
  readonly readabilityScore: number;
  readonly warnings: readonly string[];
}

/**
 * Calculates a conservative image scale for a given error correction level.
 * These values feed fallback candidates; every candidate is still verified by
 * decoding the final composited pixels.
 */
export function maxSafeImageScale(errorCorrectionLevel: ErrorCorrectionLevel): number {
  switch (errorCorrectionLevel) {
    case 'L':
      return 0.15;
    case 'M':
      return 0.2;
    case 'Q':
      return 0.3;
    case 'H':
      return 0.4;
  }
}

/** Validates an image configuration and explains any readability risk. */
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
    const quietZoneMargin = 4 / 100;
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
 * Legacy mask helper describing which modules the configured image rectangle
 * covers. The real renderer additionally refuses to draw over protected
 * function patterns and always preserves the quiet zone.
 */
export function calculateImageMask(matrix: QrMatrix, config: ImageConfig): boolean[][] {
  const size = matrix.size;
  const mask: boolean[][] = [];

  const imageSize = config.scale * size;
  const centerX = size / 2;
  const centerY = size / 2;
  const left = Math.floor(centerX - imageSize / 2 + config.offsetX * size);
  const top = Math.floor(centerY - imageSize / 2 + config.offsetY * size);
  const right = Math.ceil(left + imageSize);
  const bottom = Math.ceil(top + imageSize);
  const radius = config.cornerRadius * imageSize;

  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) {
      if (x < left || x >= right || y < top || y >= bottom) {
        row.push(false);
        continue;
      }

      let inCorner = false;
      const dx = x - left;
      const dy = y - top;
      const imgW = right - left;
      const imgH = bottom - top;

      if (dx < radius && dy < radius) {
        const cornerDx = radius - dx;
        const cornerDy = radius - dy;
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx > imgW - radius && dy < radius) {
        const cornerDx = dx - (imgW - radius);
        const cornerDy = radius - dy;
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx < radius && dy > imgH - radius) {
        const cornerDx = radius - dx;
        const cornerDy = dy - (imgH - radius);
        inCorner = cornerDx * cornerDx + cornerDy * cornerDy > radius * radius;
      } else if (dx > imgW - radius && dy > imgH - radius) {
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

const alignmentCache = new Map<number, readonly number[]>();

/** Standard QR alignment-pattern centre coordinates (ISO/IEC 18004). */
export function alignmentPatternCenters(version: number): readonly number[] {
  const cached = alignmentCache.get(version);
  if (cached) return cached;
  if (version < 2 || version > 40) {
    alignmentCache.set(version, []);
    return [];
  }

  const size = version * 4 + 17;
  const count = Math.floor(version / 7) + 2;
  // Version 32 is the one exception to the evenly spaced formula.
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const positions: number[] = [6];
  for (let position = size - 7; positions.length < count; position -= step) {
    positions.splice(1, 0, position);
  }
  const frozen = Object.freeze(positions);
  alignmentCache.set(version, frozen);
  return frozen;
}

function isFinderCorner(row: number, column: number, size: number): boolean {
  const far = size - 7;
  // QR codes have three finder patterns: top-left, top-right, bottom-left.
  // The bottom-right corner holds an alignment pattern instead.
  return (
    (row === 6 && column === 6) || (row === 6 && column === far) || (row === far && column === 6)
  );
}

/**
 * True for QR modules that must never be painted over: finder patterns and
 * separators, format information, timing patterns, alignment patterns, and
 * version information blocks. Everything else may be styled and is protected
 * by the error-correction budget plus the final decoder verification.
 */
export function isProtectedModule(matrix: QrMatrix, row: number, column: number): boolean {
  const size = matrix.size;
  if (row < 0 || column < 0 || row >= size || column >= size) return true;

  // Three finder patterns with separators and adjacent format information.
  if (row <= 8 && column <= 8) return true;
  if (row <= 8 && column >= size - 9) return true;
  if (row >= size - 9 && column <= 8) return true;

  // Timing patterns.
  if (row === 6 || column === 6) return true;

  // Alignment patterns (5×5, excluding the three finder corners).
  const centers = alignmentPatternCenters(matrix.version);
  for (const centerRow of centers) {
    for (const centerColumn of centers) {
      if (isFinderCorner(centerRow, centerColumn, size)) continue;
      if (Math.abs(row - centerRow) <= 2 && Math.abs(column - centerColumn) <= 2) return true;
    }
  }

  // Version information blocks for versions 7–40.
  if (matrix.version >= 7) {
    if (row <= 5 && column >= size - 11 && column <= size - 9) return true;
    if (row >= size - 11 && row <= size - 9 && column <= 5) return true;
  }

  return false;
}

export function buildProtectedModuleMask(matrix: QrMatrix): boolean[][] {
  const mask: boolean[][] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    const line: boolean[] = [];
    for (let column = 0; column < matrix.size; column += 1) {
      line.push(isProtectedModule(matrix, row, column));
    }
    mask.push(line);
  }
  return mask;
}

function clampUnit(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function validImage(image: RgbaImage): boolean {
  return (
    Number.isInteger(image.width) &&
    Number.isInteger(image.height) &&
    image.width > 0 &&
    image.height > 0 &&
    image.data.length === image.width * image.height * 4
  );
}

function validateConfig(config: ImageConfig): void {
  const numbers: readonly [number, string, number, number][] = [
    [config.scale, 'Image scale', 0, 1],
    [config.offsetX, 'Horizontal offset', -0.5, 0.5],
    [config.offsetY, 'Vertical offset', -0.5, 0.5],
    [config.cornerRadius, 'Corner radius', 0, 0.5],
    [config.opacity, 'Opacity', 0, 1],
  ];
  for (const [value, label, min, max] of numbers) {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new OmniQrError('INVALID_OPTIONS', `${label} must be between ${min} and ${max}.`);
    }
  }
}

interface Sample {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Bilinear sample at normalised coordinates (u, v) within a source region. */
function sampleRegion(
  image: RgbaImage,
  u: number,
  v: number,
  uMin: number,
  uMax: number,
  vMin: number,
  vMax: number,
): Sample {
  const su = clampUnit((u - uMin) / (uMax - uMin));
  const sv = clampUnit((v - vMin) / (vMax - vMin));
  const x = su * (image.width - 1);
  const y = sv * (image.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(image.width - 1, x0 + 1);
  const y1 = Math.min(image.height - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;

  const pixel = (px: number, py: number): Sample => {
    const offset = (py * image.width + px) * 4;
    return {
      r: image.data[offset] ?? 0,
      g: image.data[offset + 1] ?? 0,
      b: image.data[offset + 2] ?? 0,
      a: image.data[offset + 3] ?? 0,
    };
  };

  const p00 = pixel(x0, y0);
  const p10 = pixel(x1, y0);
  const p01 = pixel(x0, y1);
  const p11 = pixel(x1, y1);
  const mix = (a00: number, a10: number, a01: number, a11: number): number =>
    a00 * (1 - fx) * (1 - fy) + a10 * fx * (1 - fy) + a01 * (1 - fx) * fy + a11 * fx * fy;

  return {
    r: mix(p00.r, p10.r, p01.r, p11.r),
    g: mix(p00.g, p10.g, p01.g, p11.g),
    b: mix(p00.b, p10.b, p01.b, p11.b),
    a: mix(p00.a, p10.a, p01.a, p11.a),
  };
}

function insideRoundedRect(u: number, v: number, radius: number): boolean {
  if (radius <= 0) return true;
  if (u >= radius && u <= 1 - radius) return true;
  if (v >= radius && v <= 1 - radius) return true;
  const cx = u < radius ? radius : 1 - radius;
  const cy = v < radius ? radius : 1 - radius;
  const dx = u - cx;
  const dy = v - cy;
  return dx * dx + dy * dy <= radius * radius;
}

const DUOTONE_DARK: readonly [number, number, number] = [14, 33, 26];
const DUOTONE_LIGHT: readonly [number, number, number] = [244, 239, 228];

function blendPixel(
  output: Uint8ClampedArray,
  offset: number,
  base: Uint8ClampedArray,
  color: readonly [number, number, number],
  alpha: number,
): void {
  const a = clampUnit(alpha);
  output[offset] = Math.round(color[0] * a + (base[offset] ?? 0) * (1 - a));
  output[offset + 1] = Math.round(color[1] * a + (base[offset + 1] ?? 0) * (1 - a));
  output[offset + 2] = Math.round(color[2] * a + (base[offset + 2] ?? 0) * (1 - a));
  output[offset + 3] = 255;
}

/**
 * Composites the image into a rasterised QR code. Protected function-pattern
 * modules and the quiet zone are copied verbatim from the base raster.
 */
export function compositeArtisticRaster(
  matrix: QrMatrix,
  baseRaster: QrRaster,
  image: RgbaImage,
  config: ImageConfig,
  preset: ArtisticPreset,
  targetSize: number,
): QrRaster {
  if (!validImage(image)) {
    throw new OmniQrError('INVALID_OPTIONS', 'The cover image pixels are not valid RGBA data.');
  }
  validateConfig(config);

  const layout = createQrLayout(matrix, {
    targetSize,
    margin: 4,
    background: QR_BACKGROUND,
  });
  const output = new Uint8ClampedArray(baseRaster.data);
  const protectedMask = buildProtectedModuleMask(matrix);

  const qrLeft = layout.offsetX;
  const qrTop = layout.offsetY;
  const qrSpan = matrix.size * layout.moduleSize;
  const moduleSize = layout.moduleSize;

  const imageSize = config.scale * qrSpan;
  if (imageSize <= 0) return { width: baseRaster.width, height: baseRaster.height, data: output };

  const centerX = qrLeft + qrSpan / 2 + config.offsetX * qrSpan;
  const centerY = qrTop + qrSpan / 2 + config.offsetY * qrSpan;
  const left = centerX - imageSize / 2;
  const top = centerY - imageSize / 2;
  const right = left + imageSize;
  const bottom = top + imageSize;

  const startX = Math.max(0, Math.floor(left));
  const endX = Math.min(baseRaster.width - 1, Math.ceil(right));
  const startY = Math.max(0, Math.floor(top));
  const endY = Math.min(baseRaster.height - 1, Math.ceil(bottom));

  const aspect = image.width / image.height;

  // Aspect-fit source window for clean/duotone; badge uses a centre cover crop.
  const containU: readonly [number, number] =
    aspect >= 1 ? [0, 1] : [(1 - aspect) / 2, (1 + aspect) / 2];
  const containV: readonly [number, number] =
    aspect >= 1 ? [(1 - 1 / aspect) / 2, (1 + 1 / aspect) / 2] : [0, 1];

  for (let py = startY; py <= endY; py += 1) {
    for (let px = startX; px <= endX; px += 1) {
      // Never paint outside the QR module span (quiet zone stays clear).
      if (px < qrLeft || py < qrTop || px >= qrLeft + qrSpan || py >= qrTop + qrSpan) {
        continue;
      }

      const u = (px + 0.5 - left) / imageSize;
      const v = (py + 0.5 - top) / imageSize;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;

      const moduleRow = Math.min(
        matrix.size - 1,
        Math.max(0, Math.floor((py - qrTop) / moduleSize)),
      );
      const moduleColumn = Math.min(
        matrix.size - 1,
        Math.max(0, Math.floor((px - qrLeft) / moduleSize)),
      );
      if (protectedMask[moduleRow]?.[moduleColumn]) continue;

      const offset = (py * baseRaster.width + px) * 4;

      if (preset === 'badge') {
        const dx = u - 0.5;
        const dy = v - 0.5;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance > 0.5) continue;
        if (distance > 0.41) {
          blendPixel(output, offset, baseRaster.data, [255, 255, 255], config.opacity);
          continue;
        }
        const innerU = (u - 0.5) / 0.82 + 0.5;
        const innerV = (v - 0.5) / 0.82 + 0.5;
        const sample =
          aspect >= 1
            ? sampleRegion(image, innerU, innerV, 0.5 - 0.5 / aspect, 0.5 + 0.5 / aspect, 0, 1)
            : sampleRegion(image, innerU, innerV, 0, 1, 0.5 - aspect / 2, 0.5 + aspect / 2);
        const alpha = (sample.a / 255) * config.opacity;
        blendPixel(output, offset, baseRaster.data, [sample.r, sample.g, sample.b], alpha);
        continue;
      }

      if (!insideRoundedRect(u, v, config.cornerRadius)) continue;

      const sample = sampleRegion(image, u, v, containU[0], containU[1], containV[0], containV[1]);

      let color: readonly [number, number, number] = [sample.r, sample.g, sample.b];
      if (preset === 'duotone') {
        const luminance = (0.2126 * sample.r + 0.7152 * sample.g + 0.0722 * sample.b) / 255;
        const t = clampUnit((luminance - 0.08) / 0.84);
        color = [
          DUOTONE_DARK[0] + (DUOTONE_LIGHT[0] - DUOTONE_DARK[0]) * t,
          DUOTONE_DARK[1] + (DUOTONE_LIGHT[1] - DUOTONE_DARK[1]) * t,
          DUOTONE_DARK[2] + (DUOTONE_LIGHT[2] - DUOTONE_DARK[2]) * t,
        ];
      }

      const alpha = (sample.a / 255) * config.opacity;
      blendPixel(output, offset, baseRaster.data, color, alpha);
    }
  }

  return { width: baseRaster.width, height: baseRaster.height, data: output };
}

export interface ArtisticRenderOptions {
  readonly payload: string;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly image: RgbaImage;
  readonly config: ImageConfig;
  readonly preset?: ArtisticPreset;
  /** Square output edge in pixels. Defaults to 1024. */
  readonly targetSize?: number;
}

export interface ArtisticRenderResult {
  readonly payload: string;
  readonly matrix: QrMatrix;
  readonly raster: QrRaster;
  readonly requestedErrorCorrectionLevel: ErrorCorrectionLevel;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly preset: ArtisticPreset;
  readonly requestedConfig: ImageConfig;
  readonly config: ImageConfig;
  readonly adjusted: boolean;
  readonly adjustments: readonly string[];
  readonly attempts: number;
  readonly warnings: readonly string[];
  readonly readabilityScore: number;
  readonly verified: boolean;
}

const SCALE_FACTORS = [0.8, 0.65, 0.5] as const;
const FALLBACK_SCALES = [0.22, 0.15] as const;

function scaleCandidates(config: ImageConfig, level: ErrorCorrectionLevel): ImageConfig[] {
  const scales = new Set<number>();
  for (const factor of SCALE_FACTORS) scales.add(config.scale * factor);
  scales.add(maxSafeImageScale(level));
  for (const fallback of FALLBACK_SCALES) scales.add(fallback);

  const ordered = [config.scale];
  for (const candidate of [...scales].sort((a, b) => b - a)) {
    if (candidate <= 0.005) continue;
    if (ordered.some((value) => Math.abs(value - candidate) < 0.01)) continue;
    if (candidate > config.scale) continue;
    ordered.push(candidate);
  }

  return ordered.map((scale) => ({
    ...config,
    scale: Math.min(1, Math.max(0.02, Number(scale.toFixed(4)))),
  }));
}

function describeAdjustments(
  requestedLevel: ErrorCorrectionLevel,
  requestedConfig: ImageConfig,
  resultLevel: ErrorCorrectionLevel,
  resultConfig: ImageConfig,
): string[] {
  const adjustments: string[] = [];
  if (resultLevel !== requestedLevel) {
    adjustments.push(
      `Recovery was raised from ${requestedLevel} to ${resultLevel} to keep the code readable.`,
    );
  }
  if (Math.abs(resultConfig.scale - requestedConfig.scale) > 0.005) {
    adjustments.push(
      `Image scale was reduced from ${Math.round(requestedConfig.scale * 100)}% to ${Math.round(resultConfig.scale * 100)}% so the code stays scannable.`,
    );
  }
  return adjustments;
}

/**
 * Renders an artistic QR code and verifies the final composited pixels with the
 * independent decoder. If the requested configuration is unreadable, safer
 * candidates (smaller image, then higher recovery) are tried automatically. If
 * none decode to the exact payload, no artifact is returned.
 */
export function renderArtisticQr(options: ArtisticRenderOptions): ArtisticRenderResult {
  const payload = options.payload;
  if (payload.length === 0) {
    throw new OmniQrError('EMPTY_INPUT', 'Enter the content to encode.');
  }
  if (!validImage(options.image)) {
    throw new OmniQrError('INVALID_OPTIONS', 'The cover image pixels are not valid RGBA data.');
  }
  validateConfig(options.config);

  const preset: ArtisticPreset = options.preset ?? 'clean';
  if (!ARTISTIC_PRESETS.some((entry) => entry.id === preset)) {
    throw new OmniQrError('INVALID_OPTIONS', 'Choose a supported artistic preset.');
  }
  const targetSize = options.targetSize ?? 1024;
  if (!Number.isInteger(targetSize) || targetSize < 64 || targetSize > 8192) {
    throw new OmniQrError(
      'INVALID_OPTIONS',
      'Artistic output size must be between 64 and 8192 pixels.',
    );
  }

  const levels: ErrorCorrectionLevel[] =
    options.errorCorrectionLevel === 'H' ? ['H'] : [options.errorCorrectionLevel, 'H'];

  let attempts = 0;
  let firstError: unknown = null;

  for (const level of levels) {
    for (const config of scaleCandidates(options.config, level)) {
      attempts += 1;
      let matrix: QrMatrix;
      try {
        matrix = createClassicQr(payload, { errorCorrectionLevel: level });
      } catch (error) {
        if (level === options.errorCorrectionLevel) throw error;
        // Raising recovery can exceed capacity even when the requested level
        // fits. That is not a readability failure; skip the higher level.
        firstError = firstError ?? error;
        continue;
      }

      const baseRaster = rasterizeQr(matrix, {
        targetSize,
        margin: 4,
      });
      const raster = compositeArtisticRaster(
        matrix,
        baseRaster,
        options.image,
        config,
        preset,
        targetSize,
      );
      const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
      if (decoded && decoded.text === payload) {
        const warnings = [...validateImageConfig(options.config, options.errorCorrectionLevel)];
        if (!options.config.protectQuietZone) {
          warnings.push('The quiet zone is always kept clear so scanners can find the code.');
        }
        return {
          payload,
          matrix,
          raster,
          requestedErrorCorrectionLevel: options.errorCorrectionLevel,
          errorCorrectionLevel: level,
          preset,
          requestedConfig: options.config,
          config,
          adjusted:
            level !== options.errorCorrectionLevel ||
            Math.abs(config.scale - options.config.scale) > 0.005,
          adjustments: describeAdjustments(
            options.errorCorrectionLevel,
            options.config,
            level,
            config,
          ),
          attempts,
          warnings,
          readabilityScore: 1,
          verified: true,
        };
      }
    }
  }

  if (firstError instanceof OmniQrError && firstError.code === 'TOO_LONG') throw firstError;
  throw new OmniQrError(
    'ARTISTIC_FAILED',
    'This image could not be embedded while keeping the QR code readable. Try a smaller image scale, a higher recovery level, or a simpler image. Nothing was exported.',
  );
}

/**
 * Legacy helper: builds the QR matrix and readability warnings without an
 * image. New code should call renderArtisticQr for a verified composite.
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

/** Checks whether an already-composited raster decodes to the expected text. */
export function testReadability(
  raster: QrRaster,
  expectedPayload?: string,
): { score: number; decoded: DecodedQr | null } {
  const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
  const matches =
    decoded !== null && (expectedPayload === undefined || decoded.text === expectedPayload);
  return { score: matches ? 1 : 0, decoded };
}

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

export interface CompositeDescription {
  readonly qrRaster: QrRaster;
  readonly imageData: ImageData;
  readonly mask: boolean[][];
  readonly config: ImageConfig;
}

export function describeComposite(params: CompositeParams): CompositeDescription {
  return {
    qrRaster: params.qrRaster,
    imageData: params.imageData,
    mask: params.mask,
    config: params.config,
  };
}
