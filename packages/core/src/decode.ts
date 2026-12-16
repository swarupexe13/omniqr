import jsQR from 'jsqr';

import { OmniQrError } from './errors';

export interface DecodedQr {
  /** The exact text encoded in the QR code, decoded as UTF-8. */
  readonly text: string;
  readonly version: number;
}

/**
 * Decodes a standard QR code from RGBA pixel data with an independent decoder.
 * Returns null when no readable code is present. The caller is responsible for
 * turning an image into pixels; this function has no DOM or network access.
 */
export function decodeClassicQr(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): DecodedQr | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new OmniQrError('INVALID_OPTIONS', 'QR image dimensions must be positive whole numbers.');
  }
  if (data.length !== width * height * 4) {
    throw new OmniQrError('INVALID_OPTIONS', 'QR image data does not match its dimensions.');
  }

  const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  if (result === null || result.data.length === 0) {
    return null;
  }

  return { text: result.data, version: result.version };
}
