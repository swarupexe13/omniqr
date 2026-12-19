import { ERROR_CORRECTION_LEVELS, type ErrorCorrectionLevel } from './types';

/**
 * Exact byte-mode capacities (UTF-8 bytes, including mode and character-count
 * overhead) for QR versions 1–40 and every error-correction level, per
 * ISO/IEC 18004. These are the same limits the `qrcode` encoder enforces.
 */
export const QR_BYTE_CAPACITIES: Readonly<Record<ErrorCorrectionLevel, readonly number[]>> = {
  L: [
    17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586, 644, 718, 792, 858,
    929, 1003, 1091, 1171, 1273, 1367, 1465, 1528, 1628, 1732, 1840, 1952, 2068, 2188, 2303, 2431,
    2563, 2699, 2809, 2953,
  ],
  M: [
    14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666,
    711, 779, 857, 911, 997, 1059, 1125, 1190, 1264, 1370, 1452, 1538, 1628, 1722, 1809, 1911, 1989,
    2099, 2213, 2331,
  ],
  Q: [
    11, 20, 32, 46, 60, 74, 86, 108, 130, 151, 177, 203, 241, 258, 292, 322, 364, 394, 442, 482,
    509, 565, 611, 661, 715, 751, 805, 868, 908, 982, 1030, 1112, 1168, 1228, 1283, 1351, 1423,
    1499, 1579, 1663,
  ],
  H: [
    7, 14, 24, 34, 44, 58, 64, 84, 98, 119, 137, 155, 177, 194, 220, 250, 280, 310, 338, 382, 403,
    439, 461, 511, 535, 593, 625, 658, 698, 742, 790, 842, 898, 958, 983, 1051, 1093, 1139, 1219,
    1273,
  ],
};

export const MAX_SINGLE_QR_BYTES = 2953;

export interface FittingLevel {
  readonly level: ErrorCorrectionLevel;
  readonly capacityBytes: number;
  readonly version: number;
  readonly remainingBytes: number;
}

export interface QrCapacityAnalysis {
  /** UTF-8 bytes of the payload. This is the authoritative size for byte mode. */
  readonly bytes: number;
  /** Unicode code points, for display only. */
  readonly characters: number;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  /** Maximum UTF-8 bytes a version-40 code holds at this recovery level. */
  readonly capacityBytes: number;
  /** capacityBytes minus bytes; can be negative when the payload does not fit. */
  readonly remainingBytes: number;
  /** Bytes above capacity, or 0 when it fits. */
  readonly overflowBytes: number;
  readonly fits: boolean;
  /** Smallest version 1–40 that fits, or null for an empty payload / overflow. */
  readonly version: number | null;
  /** bytes divided by capacityBytes, clamped to 0..1 for progress display. */
  readonly usageRatio: number;
  /** Other recovery levels that can hold this payload in one code. */
  readonly fittingLevels: readonly FittingLevel[];
}

export function verifyErrorCorrectionLevel(level: ErrorCorrectionLevel): ErrorCorrectionLevel {
  if (!ERROR_CORRECTION_LEVELS.includes(level)) {
    throw new RangeError(`Unsupported error correction level: ${String(level)}.`);
  }
  return level;
}

export function qrByteCapacity(level: ErrorCorrectionLevel, version = 40): number {
  if (!Number.isInteger(version) || version < 1 || version > 40) {
    throw new RangeError('QR version must be an integer between 1 and 40.');
  }
  const capacity = QR_BYTE_CAPACITIES[level][version - 1];
  if (capacity === undefined) {
    throw new RangeError(`Unsupported error correction level: ${String(level)}.`);
  }
  return capacity;
}

/** Returns the smallest version 1–40 whose byte-mode capacity fits, or null. */
export function selectQrVersion(bytes: number, level: ErrorCorrectionLevel): number | null {
  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new RangeError('Payload byte length must be a non-negative number.');
  }
  const capacities = QR_BYTE_CAPACITIES[level];
  for (let index = 0; index < capacities.length; index += 1) {
    if (bytes <= capacities[index]!) return index + 1;
  }
  return null;
}

function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

/**
 * Human-readable, payload-free explanation for a payload that does not fit the
 * selected level, naming exact byte counts and concrete next steps.
 */
export function describeQrOverflow(analysis: QrCapacityAnalysis): string {
  const { bytes, capacityBytes, errorCorrectionLevel, fittingLevels, overflowBytes } = analysis;
  const base = `This content is too long: ${formatCount(bytes)} bytes exceeds the ${formatCount(capacityBytes)}-byte limit at recovery level ${errorCorrectionLevel} by ${formatCount(overflowBytes)} bytes.`;
  if (fittingLevels.length > 0) {
    const levels = fittingLevels.map((entry) => entry.level).join(', ');
    return `${base} It fits at recovery level ${levels}. Lower the recovery level or shorten the content.`;
  }
  return `${base} No single QR code can hold more than ${formatCount(MAX_SINGLE_QR_BYTES)} bytes. Shorten the content or use multi-frame codes.`;
}

/** Analyses UTF-8 byte size, fit, required version, and alternative levels. */
export function analyzeQrCapacity(
  payload: string,
  level: ErrorCorrectionLevel = 'M',
): QrCapacityAnalysis {
  const bytes = new TextEncoder().encode(payload).byteLength;
  return analyzeQrByteCapacity(bytes, level, Array.from(payload).length);
}

export function analyzeQrByteCapacity(
  bytes: number,
  level: ErrorCorrectionLevel,
  characters = bytes,
): QrCapacityAnalysis {
  const capacityBytes = qrByteCapacity(level, 40);
  const fits = bytes > 0 ? bytes <= capacityBytes : true;
  const version = bytes > 0 ? selectQrVersion(bytes, level) : null;
  const fittingLevels: FittingLevel[] = [];

  for (const candidate of ERROR_CORRECTION_LEVELS) {
    if (candidate === level) continue;
    const candidateCapacity = qrByteCapacity(candidate, 40);
    if (bytes > 0 && bytes <= candidateCapacity) {
      const candidateVersion = selectQrVersion(bytes, candidate);
      if (candidateVersion !== null) {
        fittingLevels.push({
          level: candidate,
          capacityBytes: candidateCapacity,
          version: candidateVersion,
          remainingBytes: candidateCapacity - bytes,
        });
      }
    }
  }

  return {
    bytes,
    characters,
    errorCorrectionLevel: level,
    capacityBytes,
    remainingBytes: capacityBytes - bytes,
    overflowBytes: Math.max(0, bytes - capacityBytes),
    fits,
    version,
    usageRatio: capacityBytes === 0 ? 0 : Math.min(1, bytes / capacityBytes),
    fittingLevels,
  };
}
