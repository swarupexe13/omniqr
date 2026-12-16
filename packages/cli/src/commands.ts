import {
  createClassicQr,
  decodeClassicQr,
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  renderQrSvg,
  type DecodedQr,
  type ErrorCorrectionLevel,
} from '@omniqr/core';

import { decodePng, encodePng } from './png';

export type OutputFormat = 'svg' | 'png';

export interface EncodeOptions {
  readonly format: OutputFormat;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  /** Target pixel size for PNG output. */
  readonly size: number;
}

export interface EncodeResult {
  readonly format: OutputFormat;
  /** SVG text bytes for 'svg', PNG file bytes for 'png'. */
  readonly bytes: Uint8Array;
}

const SVG_TARGET_SIZE = 1024;

const RENDER_BASE = {
  margin: 4,
  foreground: QR_FOREGROUND,
  background: QR_BACKGROUND,
} as const;

/**
 * Encodes a text payload into QR output bytes. Generation is fully local
 * and deterministic for a given input and option set.
 */
export function encodePayload(payload: string, options: EncodeOptions): EncodeResult {
  if (payload.length === 0) {
    throw new Error('Payload is empty. Pass the text to encode as the first argument.');
  }

  const matrix = createClassicQr(payload, {
    errorCorrectionLevel: options.errorCorrectionLevel,
  });

  if (options.format === 'svg') {
    const svg = renderQrSvg(matrix, {
      ...RENDER_BASE,
      targetSize: SVG_TARGET_SIZE,
      title: 'OmniQR code',
      description: 'A standard QR code generated locally with the OmniQR CLI.',
    });
    return { format: 'svg', bytes: new TextEncoder().encode(svg) };
  }

  const raster = rasterizeQr(matrix, { ...RENDER_BASE, targetSize: options.size });
  return {
    format: 'png',
    bytes: encodePng({
      width: raster.width,
      height: raster.height,
      data: Uint8Array.from(raster.data),
    }),
  };
}

/**
 * Decodes the first readable QR code from PNG bytes with the independent
 * jsQR decoder. Returns null when the image holds no readable code.
 */
export function decodeImage(bytes: Uint8Array): DecodedQr | null {
  const image = decodePng(bytes);
  return decodeClassicQr(new Uint8ClampedArray(image.data), image.width, image.height);
}
