/**
 * OmniQR Multi-Frame — Multi-frame QR encoding with erasure recovery.
 *
 * Splits arbitrary data into multiple QR codes (frames) so that large
 * payloads can be distributed across several scannable codes. Includes
 * XOR parity frames so that a missing or damaged frame can be reconstructed.
 *
 * Frame format (v1, per frame):
 *   [magic: 4 bytes] "OMQM"
 *   [version: 1 byte] 0x01
 *   [frameType: 1 byte] 0x00 = data, 0x01 = parity
 *   [frameIndex: 4 bytes] uint32 BE — index within data or parity set
 *   [totalFrames: 4 bytes] uint32 BE — total number of frames (data + parity)
 *   [payloadLength: 4 bytes] uint32 BE — length of payload bytes
 *   [payload: payloadLength bytes] raw data chunk
 *   [crc32: 4 bytes] CRC32 of payload
 *
 * Encoding:
 *   1. Split data into N equal data chunks
 *   2. Compute P parity chunks via XOR (parity[j] = XOR of data[k] where k % P == j)
 *   3. With P parity frames, up to P missing frames can be recovered
 *
 * Decoding:
 *   1. Collect all frames, group by type (data vs parity)
 *   2. Verify CRC32 of each frame
 *   3. If data frames are missing, XOR parity frames to reconstruct them
 *   4. Concatenate data frames in order to recover original data
 */

import { createClassicQr, type ErrorCorrectionLevel, type QrMatrix } from './classic';
import { QR_BYTE_CAPACITIES } from './capacity';
import { crc32 } from './crc32';

const MAGIC = new Uint8Array([0x4f, 0x4d, 0x51, 0x4d]); // "OMQM"
const FRAME_VERSION = 1;
const FRAME_TYPE_DATA = 0;
const FRAME_TYPE_PARITY = 1;

export interface MultiFrameOptions {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly maxChunkSize: number;
  readonly parityFrames: number;
}

export const DEFAULT_MULTI_FRAME_OPTIONS: MultiFrameOptions = {
  errorCorrectionLevel: 'M',
  maxChunkSize: 2200, // further limited by the selected QR level
  parityFrames: 1,
};

export interface MultiFrameResult {
  readonly matrices: readonly QrMatrix[];
  readonly frameCount: number;
  readonly dataFrameCount: number;
  readonly parityFrameCount: number;
  readonly totalPayloadBytes: number;
}

/**
 * Serialize a single frame into bytes ready for QR encoding.
 */
export function serializeFrame(frame: {
  readonly frameType: number;
  readonly frameIndex: number;
  readonly totalFrames: number;
  readonly payload: Uint8Array;
}): Uint8Array {
  const { frameType, frameIndex, totalFrames, payload } = frame;
  const headerLen = 4 + 1 + 1 + 4 + 4 + 4; // magic + version + type + 3x uint32
  const crcLen = 4;
  const totalLen = headerLen + payload.length + crcLen;
  const out = new Uint8Array(totalLen);
  let offset = 0;

  out.set(MAGIC, offset);
  offset += MAGIC.length;
  out[offset] = FRAME_VERSION;
  offset += 1;
  out[offset] = frameType;
  offset += 1;
  out[offset] = (frameIndex >>> 24) & 0xff;
  offset += 1;
  out[offset] = (frameIndex >>> 16) & 0xff;
  offset += 1;
  out[offset] = (frameIndex >>> 8) & 0xff;
  offset += 1;
  out[offset] = frameIndex & 0xff;
  offset += 1;
  out[offset] = (totalFrames >>> 24) & 0xff;
  offset += 1;
  out[offset] = (totalFrames >>> 16) & 0xff;
  offset += 1;
  out[offset] = (totalFrames >>> 8) & 0xff;
  offset += 1;
  out[offset] = totalFrames & 0xff;
  offset += 1;
  out[offset] = (payload.length >>> 24) & 0xff;
  offset += 1;
  out[offset] = (payload.length >>> 16) & 0xff;
  offset += 1;
  out[offset] = (payload.length >>> 8) & 0xff;
  offset += 1;
  out[offset] = payload.length & 0xff;
  offset += 1;
  out.set(payload, offset);
  offset += payload.length;

  // CRC32 of payload
  const crc = crc32(payload);
  out[offset] = (crc >>> 24) & 0xff;
  offset += 1;
  out[offset] = (crc >>> 16) & 0xff;
  offset += 1;
  out[offset] = (crc >>> 8) & 0xff;
  offset += 1;
  out[offset] = crc & 0xff;

  return out;
}

/**
 * Parse a serialized frame byte array back into frame components.
 * Throws MultiFrameError on malformed input or CRC mismatch.
 */
export function deserializeFrame(data: Uint8Array): {
  readonly frameType: number;
  readonly frameIndex: number;
  readonly totalFrames: number;
  readonly payload: Uint8Array;
} {
  const minLen = 4 + 1 + 1 + 4 + 4 + 4 + 4; // magic + version + type + 3x uint32 + crc
  if (data.length < minLen) {
    throw new MultiFrameError('Frame data too short.');
  }

  let offset = 0;
  const magic = data.slice(offset, offset + 4);
  offset += 4;
  if (magic[0] !== 0x4f || magic[1] !== 0x4d || magic[2] !== 0x51 || magic[3] !== 0x4d) {
    throw new MultiFrameError('Invalid frame magic.');
  }

  const version = data[offset++]!;
  if (version !== FRAME_VERSION) {
    throw new MultiFrameError(`Unsupported frame version: ${version}.`);
  }

  const frameType = data[offset++]!;
  if (frameType !== FRAME_TYPE_DATA && frameType !== FRAME_TYPE_PARITY) {
    throw new MultiFrameError(`Invalid frame type: ${frameType}.`);
  }

  const frameIndex =
    (data[offset++]! << 24) | (data[offset++]! << 16) | (data[offset++]! << 8) | data[offset++]!;
  const totalFrames =
    (data[offset++]! << 24) | (data[offset++]! << 16) | (data[offset++]! << 8) | data[offset++]!;
  const payloadLength =
    (data[offset++]! << 24) | (data[offset++]! << 16) | (data[offset++]! << 8) | data[offset++]!;

  const payloadStart = offset;
  const payloadEnd = payloadStart + payloadLength;
  if (payloadEnd + 4 > data.length) {
    throw new MultiFrameError('Frame payload length exceeds available data.');
  }

  const payload = data.slice(payloadStart, payloadEnd);

  // Verify CRC32
  const storedCrc =
    ((data[payloadEnd]! << 24) |
      (data[payloadEnd + 1]! << 16) |
      (data[payloadEnd + 2]! << 8) |
      data[payloadEnd + 3]!) >>>
    0;
  const computedCrc = crc32(payload);
  if (storedCrc !== computedCrc) {
    throw new MultiFrameError(
      `Frame CRC mismatch: stored 0x${storedCrc.toString(16)}, computed 0x${computedCrc.toString(16)}.`,
    );
  }

  return { frameType, frameIndex, totalFrames, payload };
}

export interface MultiFrameDecodeOptions {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
}

export interface MultiFrameDecodeResult {
  readonly data: Uint8Array;
  readonly frameCount: number;
  readonly recoveredFrames: number; // number of frames recovered via parity
}

export class MultiFrameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MultiFrameError';
  }
}

// crc32 is shared with the ZIP writer (see ./crc32.ts).

/**
 * Split data into chunks of maxChunkSize bytes.
 */
function chunkData(data: Uint8Array, maxChunkSize: number): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < data.length; offset += maxChunkSize) {
    chunks.push(data.slice(offset, offset + maxChunkSize));
  }
  return chunks;
}

/**
 * Compute XOR parity chunks. parity[j] = XOR of data[k] for all k where k % P == j.
 * All chunks must be the same length (padded with zeros if needed).
 */
function computeParityChunks(dataChunks: Uint8Array[], parityCount: number): Uint8Array[] {
  if (dataChunks.length === 0) {
    return [];
  }

  const maxChunkSize = Math.max(...dataChunks.map((c) => c.length));
  const parityChunks: Uint8Array[] = [];

  for (let p = 0; p < parityCount; p++) {
    const parity = new Uint8Array(maxChunkSize).fill(0);
    for (let k = p; k < dataChunks.length; k += parityCount) {
      const chunk = dataChunks[k]!;
      for (let i = 0; i < chunk.length; i++) {
        parity[i]! ^= chunk[i]!;
      }
    }
    parityChunks.push(parity);
  }

  return parityChunks;
}

/**
 * Recover missing data chunks using XOR parity.
 * Returns the recovered data chunks in order, or null if recovery is impossible.
 */
function recoverMissingChunks(
  dataChunks: (Uint8Array | undefined)[],
  parityChunks: Uint8Array[],
  maxChunkSize: number,
): Uint8Array[] | null {
  const parityCount = parityChunks.length;
  const dataCount = dataChunks.length;

  // Count missing chunks
  const missingIndices: number[] = [];
  for (let i = 0; i < dataCount; i++) {
    if (dataChunks[i] === undefined) {
      missingIndices.push(i);
    }
  }

  if (missingIndices.length === 0) {
    return dataChunks as Uint8Array[];
  }

  if (missingIndices.length > parityCount) {
    return null; // Too many missing frames to recover
  }

  // For each missing chunk, XOR all available data chunks and parity chunks
  // that map to the same parity group
  const recovered = [...dataChunks];

  for (const missingIndex of missingIndices) {
    const parityGroup = missingIndex % parityCount;
    if (missingIndices.some((i) => i !== missingIndex && i % parityCount === parityGroup))
      return null;
    const parityChunk = parityChunks[parityGroup]!;

    // Start with the parity chunk
    const recoveredChunk = new Uint8Array(maxChunkSize).fill(0);
    for (let i = 0; i < maxChunkSize; i++) {
      recoveredChunk[i] = parityChunk[i]!;
    }

    // XOR out all available data chunks in the same parity group
    for (let k = parityGroup; k < dataCount; k += parityCount) {
      if (k === missingIndex) continue;
      const chunk = dataChunks[k]!;
      if (!chunk) continue;
      const chunkArr = chunk as Uint8Array;
      const len = chunkArr.length;
      for (let i = 0; i < len; i++) {
        const byte = chunkArr[i] as number;
        recoveredChunk[i] = (recoveredChunk[i] as number) ^ byte;
      }
    }

    recovered[missingIndex] = recoveredChunk;
  }

  return recovered as Uint8Array[];
}

export interface MultiFrameStringsResult {
  /** Base64url-encoded frame strings: data frames first, then parity frames. */
  readonly frameStrings: readonly string[];
  readonly dataFrameCount: number;
  readonly parityFrameCount: number;
  readonly frameCount: number;
  readonly totalPayloadBytes: number;
}

/**
 * Compute the QR text payload for every frame (base64url of serialized frame
 * bytes), data frames first, then parity frames. Shared by
 * {@link encodeDataToQrMatrices} and UI layers that need the raw frame text.
 */
export async function encodeDataToFrameStrings(
  data: Uint8Array,
  options: MultiFrameOptions = DEFAULT_MULTI_FRAME_OPTIONS,
): Promise<MultiFrameStringsResult> {
  if (data.length === 0) {
    throw new MultiFrameError('Data is empty.');
  }

  // The 18-byte header and four-byte CRC are encoded along with the payload.
  const capacity = QR_BYTE_CAPACITIES[options.errorCorrectionLevel][39]!;
  const maxChunkSize = Math.min(options.maxChunkSize, Math.floor((capacity * 3) / 4) - 22);
  if (
    !Number.isSafeInteger(maxChunkSize) ||
    maxChunkSize < 1 ||
    !Number.isSafeInteger(options.parityFrames) ||
    options.parityFrames < 0
  ) {
    throw new MultiFrameError('Invalid frame size or parity count.');
  }
  const dataChunks = chunkData(data, maxChunkSize);
  const dataFrameCount = dataChunks.length;
  const parityChunks = computeParityChunks(dataChunks, options.parityFrames);
  const parityFrameCount = parityChunks.length;
  const totalFrames = dataFrameCount + parityFrameCount;

  const frameStrings: string[] = [];

  // Encode data frames
  for (let i = 0; i < dataChunks.length; i++) {
    const frame = serializeFrame({
      frameType: FRAME_TYPE_DATA,
      frameIndex: i,
      totalFrames,
      payload: dataChunks[i]!,
    });
    frameStrings.push(base64urlEncode(frame));
  }

  // Encode parity frames
  for (let p = 0; p < parityChunks.length; p++) {
    const frame = serializeFrame({
      frameType: FRAME_TYPE_PARITY,
      frameIndex: p,
      totalFrames,
      payload: parityChunks[p]!,
    });
    frameStrings.push(base64urlEncode(frame));
  }

  return {
    frameStrings,
    dataFrameCount,
    parityFrameCount,
    frameCount: totalFrames,
    totalPayloadBytes: data.length,
  };
}

/**
 * Encode arbitrary data into an array of QR matrices, one per frame.
 * Includes parity frames for erasure recovery.
 */
export async function encodeDataToQrMatrices(
  data: Uint8Array,
  options: MultiFrameOptions = DEFAULT_MULTI_FRAME_OPTIONS,
): Promise<MultiFrameResult> {
  const { frameStrings, dataFrameCount, parityFrameCount, frameCount, totalPayloadBytes } =
    await encodeDataToFrameStrings(data, options);

  const matrices: QrMatrix[] = frameStrings.map((text) =>
    createClassicQr(text, {
      errorCorrectionLevel: options.errorCorrectionLevel,
    }),
  );

  return {
    matrices,
    frameCount,
    dataFrameCount,
    parityFrameCount,
    totalPayloadBytes,
  };
}

/**
 * Decode an array of QR-decoded frame strings back into original data.
 * Each string is expected to be base64url-encoded frame bytes.
 * Missing frames are recovered using parity frames if possible.
 */
export async function decodeFramesToData(
  _frameStrings: readonly string[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _options: MultiFrameDecodeOptions = {
    errorCorrectionLevel: 'M',
  },
): Promise<MultiFrameDecodeResult> {
  if (_frameStrings.length === 0) {
    throw new MultiFrameError('No frames to decode.');
  }

  // Parse all frames
  const frames: Array<{
    frameType: number;
    frameIndex: number;
    totalFrames: number;
    payload: Uint8Array;
  }> = [];

  for (const frameString of _frameStrings) {
    const frameBytes = base64urlDecode(frameString);
    const frame = deserializeFrame(frameBytes);
    frames.push(frame);
  }

  // Determine total frames from first frame
  const totalFrames = frames[0]!.totalFrames;
  for (const frame of frames) {
    if (frame.totalFrames !== totalFrames) {
      throw new MultiFrameError('Frames have inconsistent total frame counts.');
    }
  }

  if (
    totalFrames < 1 ||
    totalFrames > frames.length * 2 ||
    frames.some(
      (f) =>
        f.frameIndex < 0 || f.frameIndex >= totalFrames || (f.frameType !== 0 && f.frameType !== 1),
    )
  ) {
    throw new MultiFrameError('Invalid or incomplete frame sequence.');
  }
  frames.sort((a, b) => a.frameIndex - b.frameIndex);
  // Separate data and parity frames, find max data frame index
  let maxDataFrameIndex = -1;
  const parityChunks: Uint8Array[] = [];
  for (const frame of frames) {
    if (frame.frameType === FRAME_TYPE_DATA) {
      if (frame.frameIndex > maxDataFrameIndex) {
        maxDataFrameIndex = frame.frameIndex;
      }
    } else if (frame.frameType === FRAME_TYPE_PARITY) {
      if (frame.frameIndex !== parityChunks.length)
        throw new MultiFrameError('Missing or duplicate parity index.');
      parityChunks.push(frame.payload);
    }
  }

  // V1 parity is zero-padded and cannot tell us the final chunk's true length.
  if (maxDataFrameIndex + 1 + parityChunks.length !== totalFrames) {
    throw new MultiFrameError(
      'Incomplete sequence. Include the final data frame and all parity frames.',
    );
  }
  // Create dataChunks array sized to max index + 1
  const dataChunks: (Uint8Array | undefined)[] = new Array(maxDataFrameIndex + 1).fill(undefined);

  for (const frame of frames) {
    if (frame.frameType === FRAME_TYPE_DATA) {
      if (frame.frameIndex > maxDataFrameIndex) {
        throw new MultiFrameError(
          `Data frame index ${frame.frameIndex} exceeds max data frame index ${maxDataFrameIndex}.`,
        );
      }
      if (dataChunks[frame.frameIndex] !== undefined) {
        throw new MultiFrameError(`Duplicate data frame index ${frame.frameIndex}.`);
      }
      dataChunks[frame.frameIndex] = frame.payload;
    }
  }

  // Count missing data frames
  const missingIndices: number[] = [];
  for (let i = 0; i < dataChunks.length; i++) {
    if (dataChunks[i] === undefined) {
      missingIndices.push(i);
    }
  }

  let recoveredCount = 0;

  // Recover missing chunks using parity
  if (missingIndices.length > 0) {
    if (missingIndices.length > parityChunks.length) {
      throw new MultiFrameError(
        `Missing ${missingIndices.length} frames but only ${parityChunks.length} parity frames available. Cannot recover.`,
      );
    }

    const maxChunkSize = Math.max(
      ...dataChunks.filter((c) => c !== undefined).map((c) => c!.length),
      ...parityChunks.map((c) => c.length),
    );

    const recovered = recoverMissingChunks(dataChunks, parityChunks, maxChunkSize);

    if (recovered === null) {
      throw new MultiFrameError('Unable to recover missing frames with available parity.');
    }

    recoveredCount = missingIndices.length;

    // Update dataChunks with recovered values
    for (let i = 0; i < dataChunks.length; i++) {
      if (dataChunks[i] === undefined && recovered[i] !== undefined) {
        dataChunks[i] = recovered[i];
      }
    }
  }

  // Verify all data chunks are present
  for (let i = 0; i < dataChunks.length; i++) {
    if (dataChunks[i] === undefined) {
      throw new MultiFrameError(
        `Missing data frame index ${i} and no parity available to recover.`,
      );
    }
  }

  // Concatenate data chunks
  const totalLength = dataChunks.reduce((sum, c) => sum + c!.length, 0);
  const assembled = new Uint8Array(totalLength);
  let writeOffset = 0;
  for (const chunk of dataChunks) {
    assembled.set(chunk!, writeOffset);
    writeOffset += chunk!.length;
  }

  return {
    data: assembled,
    frameCount: totalFrames,
    recoveredFrames: recoveredCount,
  };
}

/**
 * Base64url encode a byte array (no padding).
 */
export function base64urlEncode(data: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Base64url decode a string to a byte array.
 */
export function base64urlDecode(text: string): Uint8Array {
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
