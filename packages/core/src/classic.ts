import QRCode from 'qrcode';

import {
  analyzeQrByteCapacity,
  describeQrOverflow,
  qrByteCapacity,
  selectQrVersion,
  type QrCapacityAnalysis,
} from './capacity';
import { OmniQrError } from './errors';
import { ERROR_CORRECTION_LEVELS, type ErrorCorrectionLevel, type QrMatrix } from './types';

export type { ErrorCorrectionLevel, QrMatrix } from './types';

export interface ClassicQrOptions {
  /** Defaults to M (about 15% recoverable damage). */
  readonly errorCorrectionLevel?: ErrorCorrectionLevel;
}

/** Standard QR byte-mode capacities at versions 1–40, for user guidance. */
export const CLASSIC_BYTE_CAPACITY: Readonly<Record<ErrorCorrectionLevel, number>> = {
  L: qrByteCapacity('L', 40),
  M: qrByteCapacity('M', 40),
  Q: qrByteCapacity('Q', 40),
  H: qrByteCapacity('H', 40),
};

const textEncoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return textEncoder.encode(text).byteLength;
}

/**
 * Encodes text verbatim as a standard ISO/IEC 18004 QR code. No OmniQR wrapper
 * or metadata is added, so ordinary camera scanners can read the result.
 *
 * Encoding deliberately uses a single UTF-8 byte-mode segment and an explicit
 * version chosen from the exact byte-capacity table. That keeps the live
 * capacity indicator and the encoder in exact agreement for every payload,
 * including numeric-looking text and multilingual content.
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

  const bytes = textEncoder.encode(payload);
  const capacity = analyzeQrByteCapacity(bytes.byteLength, errorCorrectionLevel);
  const version = selectQrVersion(bytes.byteLength, errorCorrectionLevel);
  if (version === null) {
    throw new OmniQrError('TOO_LONG', describeQrOverflow(capacity));
  }

  let created: QRCode.QRCode;
  try {
    // The segment array form bypasses the library's segment optimiser, which
    // could otherwise pick numeric/alphanumeric modes and disagree with the
    // byte-based capacity UI or fail to pick an explicit version.
    created = QRCode.create([{ mode: 'byte', data: bytes }], {
      errorCorrectionLevel,
      version,
    });
  } catch {
    // A failure here is an encoder fault, not a capacity fault; never include
    // payload bytes in the message.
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

/** Capacity analysis re-exported from the classic module for convenience. */
export function analyzeClassicQrCapacity(
  payload: string,
  level: ErrorCorrectionLevel = 'M',
): QrCapacityAnalysis {
  const bytes = textEncoder.encode(payload).byteLength;
  return analyzeQrByteCapacity(bytes, level, Array.from(payload).length);
}
