import QRCode from 'qrcode';

import { OmniQrError } from './errors';
import { ERROR_CORRECTION_LEVELS, type ErrorCorrectionLevel, type QrMatrix } from './types';

export type { ErrorCorrectionLevel, QrMatrix } from './types';

export interface ClassicQrOptions {
  /** Defaults to M (about 15% recoverable damage). */
  readonly errorCorrectionLevel?: ErrorCorrectionLevel;
}

/** Standard QR byte-mode capacities at versions 1–40, for user guidance. */
export const CLASSIC_BYTE_CAPACITY: Readonly<Record<ErrorCorrectionLevel, number>> = {
  L: 2953,
  M: 2331,
  Q: 1663,
  H: 1273,
};

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Encodes text verbatim as a standard ISO/IEC 18004 QR code. No OmniQR wrapper
 * or metadata is added, so ordinary camera scanners can read the result.
 */
export function createClassicQr(payload: string, options: ClassicQrOptions = {}): QrMatrix {
  if (payload.length === 0) {
    throw new OmniQrError('EMPTY_INPUT', 'Enter some text or a link to generate a QR code.');
  }

  const errorCorrectionLevel = options.errorCorrectionLevel ?? 'M';
  if (!ERROR_CORRECTION_LEVELS.includes(errorCorrectionLevel)) {
    throw new OmniQrError(
      'INVALID_OPTIONS',
      `Unsupported error correction level: ${String(errorCorrectionLevel)}.`,
    );
  }

  let created: QRCode.QRCode;
  try {
    created = QRCode.create(payload, { errorCorrectionLevel });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/too big|too long|overflow/i.test(message)) {
      throw new OmniQrError(
        'TOO_LONG',
        'This content is too long for one standard QR code at the selected recovery level.',
      );
    }
    throw new OmniQrError('ENCODING_FAILED', 'This content could not be encoded as a QR code.');
  }

  const size = created.modules.size;
  const bits = created.modules.data;
  const modules: Uint8Array[] = [];

  for (let row = 0; row < size; row += 1) {
    const line = new Uint8Array(size);
    for (let column = 0; column < size; column += 1) {
      line[column] = bits[row * size + column] === 1 ? 1 : 0;
    }
    modules.push(line);
  }

  return {
    size,
    modules,
    version: created.version,
    errorCorrectionLevel,
    maskPattern: created.maskPattern ?? null,
  };
}
