import { OmniQrError } from './errors';
import type { QrMatrix } from './types';

export const QR_FOREGROUND = '#0e211a';
export const QR_BACKGROUND = '#ffffff';
export const MIN_QUIET_ZONE_MODULES = 4;
export const DEFAULT_QUIET_ZONE_MODULES = 4;
const DEFAULT_MODULE_SIZE = 16;
const MAX_TARGET_SIZE = 16384;
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export interface QrRenderOptions {
  /** Quiet-zone width in modules. Must be at least 4 for reliable scanning. */
  readonly margin?: number;
  /** Square output edge in pixels. Omitting it uses 16 px per module. */
  readonly targetSize?: number;
  /** Hex colour, without alpha. Defaults to near-black forest ink. */
  readonly foreground?: string;
  /** Hex colour, without alpha. Defaults to white for scanner contrast. */
  readonly background?: string;
}

export interface ResolvedQrRenderOptions {
  readonly margin: number;
  readonly targetSize: number | null;
  readonly foreground: string;
  readonly background: string;
}

export interface QrLayout extends ResolvedQrRenderOptions {
  readonly width: number;
  readonly height: number;
  readonly moduleSize: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface QrSvgOptions extends QrRenderOptions {
  readonly title?: string;
  readonly description?: string;
}

function resolveColor(value: string, name: string): string {
  if (!HEX_COLOR.test(value)) {
    throw new OmniQrError('INVALID_OPTIONS', `${name} must be a 3- or 6-digit hexadecimal colour.`);
  }
  return value.toLowerCase();
}

export function resolveRenderOptions(options: QrRenderOptions = {}): ResolvedQrRenderOptions {
  const margin = options.margin ?? DEFAULT_QUIET_ZONE_MODULES;
  if (!Number.isInteger(margin) || margin < MIN_QUIET_ZONE_MODULES || margin > 64) {
    throw new OmniQrError(
      'INVALID_OPTIONS',
      `Quiet-zone margin must be an integer between ${MIN_QUIET_ZONE_MODULES} and 64 modules.`,
    );
  }

  const targetSize = options.targetSize ?? null;
  if (
    targetSize !== null &&
    (!Number.isInteger(targetSize) || targetSize < 1 || targetSize > MAX_TARGET_SIZE)
  ) {
    throw new OmniQrError(
      'INVALID_OPTIONS',
      `Target size must be an integer between 1 and ${MAX_TARGET_SIZE} pixels.`,
    );
  }

  return {
    margin,
    targetSize,
    foreground: resolveColor(options.foreground ?? QR_FOREGROUND, 'Foreground colour'),
    background: resolveColor(options.background ?? QR_BACKGROUND, 'Background colour'),
  };
}

export function createQrLayout(matrix: QrMatrix, options: QrRenderOptions = {}): QrLayout {
  const resolved = resolveRenderOptions(options);
  const totalModules = matrix.size + resolved.margin * 2;

  let moduleSize: number;
  let width: number;

  if (resolved.targetSize === null) {
    moduleSize = DEFAULT_MODULE_SIZE;
    width = totalModules * moduleSize;
  } else {
    moduleSize = Math.max(1, Math.floor(resolved.targetSize / totalModules));
    width = Math.max(resolved.targetSize, totalModules * moduleSize);
  }

  const qrSpan = matrix.size * moduleSize;
  const offset = Math.floor((width - qrSpan) / 2);

  return {
    ...resolved,
    width,
    height: width,
    moduleSize,
    offsetX: offset,
    offsetY: offset,
  };
}

/**
 * Builds a compact SVG path, merging consecutive dark modules into horizontal runs.
 */
export function buildQrPath(matrix: QrMatrix, layout: QrLayout): string {
  const { moduleSize, offsetX, offsetY } = layout;
  const parts: string[] = [];

  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row];
    if (!line) continue;

    let column = 0;
    while (column < matrix.size) {
      while (column < matrix.size && line[column] !== 1) column += 1;
      const start = column;
      while (column < matrix.size && line[column] === 1) column += 1;

      if (column > start) {
        const runWidth = (column - start) * moduleSize;
        const x = offsetX + start * moduleSize;
        const y = offsetY + row * moduleSize;
        parts.push(`M${x} ${y}h${runWidth}v${moduleSize}h-${runWidth}z`);
      }
    }
  }

  return parts.join('');
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Renders a standalone SVG. The payload is deliberately not embedded in any
 * metadata, title, description, or comment.
 */
export function renderQrSvg(matrix: QrMatrix, options: QrSvgOptions = {}): string {
  const layout = createQrLayout(matrix, options);
  const title = options.title ?? 'OmniQR code';
  const description =
    options.description ??
    'A standard QR code generated locally. Scan it with a compatible QR reader.';
  const path = buildQrPath(matrix, layout);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" role="img">`,
    `  <title>${escapeXml(title)}</title>`,
    `  <desc>${escapeXml(description)}</desc>`,
    `  <rect width="${layout.width}" height="${layout.height}" fill="${layout.background}"/>`,
    `  <path d="${path}" fill="${layout.foreground}" shape-rendering="crispEdges"/>`,
    '</svg>',
    '',
  ].join('\n');
}
