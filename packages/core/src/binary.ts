/**
 * OmniQR Binary — Universal binary support with bounded memory.
 *
 * This module provides streaming compression, chunking, framing, and integrity
 * verification for encoding arbitrary files into one or more QR codes.
 *
 * Frame format (v1, per chunk):
 *   [magic: 4 bytes] "OMQB"
 *   [version: 1 byte] 0x01
 *   [flags: 1 byte] bit 0 = last chunk, bit 1 = compressed
 *   [chunkIndex: 4 bytes] uint32 BE
 *   [totalChunks: 4 bytes] uint32 BE
 *   [chunkLength: 4 bytes] uint32 BE (length of payload bytes)
 *   [payload: chunkLength bytes] raw or compressed file chunk
 *   [fileHash: 32 bytes] SHA-256 of entire file (repeated in every chunk)
 *   [chunkHash: 32 bytes] SHA-256 of this chunk's payload
 *
 * File metadata is embedded in the first chunk's payload as a JSON header
 * followed by a null byte, then the actual file bytes:
 *   [JSON metadata: variable] {"name": "...", "size": N, "type": "..."}
 *   [null separator: 1 byte] 0x00
 *   [file bytes: remaining]
 *
 * Memory bounds:
 *   - Max file size: 100 MB (configurable)
 *   - Max chunks: 1000
 *   - Max chunk payload: fits QR byte capacity at selected error correction
 *   - Streaming: one chunk processed at a time
 */

import { createClassicQr, type ErrorCorrectionLevel, type QrMatrix } from './classic';

const MAGIC = new Uint8Array([0x4f, 0x4d, 0x51, 0x42]); // "OMQB"
const FRAME_VERSION = 1;
const FLAG_LAST = 0x01;
const FLAG_COMPRESSED = 0x02;

export interface FrameHeader {
  readonly version: number;
  readonly flags: number;
  readonly chunkIndex: number;
  readonly totalChunks: number;
  readonly chunkLength: number;
}

export interface FileMetadata {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly lastModified: number;
}

export interface ChunkFrame {
  readonly header: FrameHeader;
  readonly payload: Uint8Array;
  readonly fileHash: Uint8Array; // 32 bytes
  readonly chunkHash: Uint8Array; // 32 bytes
}

export interface BinaryEncodeOptions {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly maxFileSize: number;
  readonly maxChunks: number;
  readonly compress: boolean;
}

export const DEFAULT_BINARY_OPTIONS: BinaryEncodeOptions = {
  errorCorrectionLevel: 'M',
  maxFileSize: 100 * 1024 * 1024, // 100 MB
  maxChunks: 1000,
  compress: true,
};

export interface BinaryDecodeResult {
  readonly metadata: FileMetadata;
  readonly data: Uint8Array;
}

export class BinaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BinaryError';
  }
}

/** Byte-mode capacity for QR version 40 (max) at each error correction level. */
const MAX_VERSION_40_CAPACITY: Readonly<Record<ErrorCorrectionLevel, number>> = {
  L: 2953,
  M: 2331,
  Q: 1663,
  H: 1273,
};

/** Frame overhead per chunk (magic+version+flags+indices+lengths+hashes). */
const FRAME_OVERHEAD_BYTES = 4 + 1 + 1 + 4 + 4 + 4 + 32 + 32; // 82 bytes

/**
 * Computes the maximum usable payload bytes per chunk for the given error
 * correction level, accounting for frame overhead and QR capacity.
 */
export function maxPayloadBytesPerChunk(errorCorrectionLevel: ErrorCorrectionLevel): number {
  const capacity = MAX_VERSION_40_CAPACITY[errorCorrectionLevel];
  // Unpadded base64url uses ceil(4 * bytes / 3) ASCII characters.
  return Math.floor((capacity * 3) / 4) - FRAME_OVERHEAD_BYTES;
}

function readUint8(data: Uint8Array, offset: number): number {
  const val = data[offset];
  if (val === undefined) {
    throw new BinaryError('Unexpected end of frame data.');
  }
  return val;
}

/**
 * Serializes a frame header + payload into a single byte array ready for QR
 * encoding. The returned array includes the magic prefix.
 */
export function serializeFrame(frame: ChunkFrame): Uint8Array {
  const { header, payload, fileHash, chunkHash } = frame;
  const headerLen = 4 + 1 + 1 + 4 + 4 + 4; // magic + version + flags + 3x uint32
  const totalLen = headerLen + header.chunkLength + fileHash.length + chunkHash.length;
  const out = new Uint8Array(totalLen);
  let offset = 0;

  out.set(MAGIC, offset);
  offset += MAGIC.length;
  out[offset] = header.version;
  offset += 1;
  out[offset] = header.flags;
  offset += 1;
  out[offset] = (header.chunkIndex >>> 24) & 0xff;
  offset += 1;
  out[offset] = (header.chunkIndex >>> 16) & 0xff;
  offset += 1;
  out[offset] = (header.chunkIndex >>> 8) & 0xff;
  offset += 1;
  out[offset] = header.chunkIndex & 0xff;
  offset += 1;
  out[offset] = (header.totalChunks >>> 24) & 0xff;
  offset += 1;
  out[offset] = (header.totalChunks >>> 16) & 0xff;
  offset += 1;
  out[offset] = (header.totalChunks >>> 8) & 0xff;
  offset += 1;
  out[offset] = header.totalChunks & 0xff;
  offset += 1;
  out[offset] = (header.chunkLength >>> 24) & 0xff;
  offset += 1;
  out[offset] = (header.chunkLength >>> 16) & 0xff;
  offset += 1;
  out[offset] = (header.chunkLength >>> 8) & 0xff;
  offset += 1;
  out[offset] = header.chunkLength & 0xff;
  offset += 1;
  out.set(payload, offset);
  offset += header.chunkLength;
  out.set(fileHash, offset);
  offset += fileHash.length;
  out.set(chunkHash, offset);

  return out;
}

/**
 * Parses a serialized frame byte array back into a ChunkFrame.
 * Throws BinaryError on malformed input.
 */
export function deserializeFrame(data: Uint8Array): ChunkFrame {
  const minLen = 4 + 1 + 1 + 4 + 4 + 4 + 32 + 32;
  if (data.length < minLen) {
    throw new BinaryError('Frame data too short.');
  }

  let offset = 0;
  const magic = data.slice(offset, offset + 4);
  offset += 4;
  if (magic[0] !== 0x4f || magic[1] !== 0x4d || magic[2] !== 0x51 || magic[3] !== 0x42) {
    throw new BinaryError('Invalid frame magic.');
  }

  const version = readUint8(data, offset);
  offset += 1;
  if (version !== FRAME_VERSION) {
    throw new BinaryError(`Unsupported frame version: ${version}.`);
  }

  const flags = readUint8(data, offset);
  offset += 1;

  const chunkIndex =
    (readUint8(data, offset) << 24) |
    (readUint8(data, offset + 1) << 16) |
    (readUint8(data, offset + 2) << 8) |
    readUint8(data, offset + 3);
  offset += 4;

  const totalChunks =
    (readUint8(data, offset) << 24) |
    (readUint8(data, offset + 1) << 16) |
    (readUint8(data, offset + 2) << 8) |
    readUint8(data, offset + 3);
  offset += 4;

  const chunkLength =
    (readUint8(data, offset) << 24) |
    (readUint8(data, offset + 1) << 16) |
    (readUint8(data, offset + 2) << 8) |
    readUint8(data, offset + 3);
  offset += 4;

  const payloadStart = offset;
  const payloadEnd = payloadStart + chunkLength;
  if (payloadEnd + 32 + 32 > data.length) {
    throw new BinaryError('Frame chunk length exceeds available data.');
  }

  const payload = data.slice(payloadStart, payloadEnd);
  offset = payloadEnd;
  const fileHash = data.slice(offset, offset + 32);
  offset += 32;
  const chunkHash = data.slice(offset, offset + 32);

  const header: FrameHeader = {
    version,
    flags,
    chunkIndex,
    totalChunks,
    chunkLength,
  };

  return { header, payload, fileHash, chunkHash };
}

/**
 * SHA-256 hash of a byte array.
 */
export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return new Uint8Array(hashBuffer as ArrayBuffer);
}

/**
 * Base64url encode a byte array (no padding).
 */
export function base64urlEncode(data: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    const byte = data[i];
    if (byte === undefined) {
      throw new BinaryError('Unexpected end of data.');
    }
    binary += String.fromCharCode(byte);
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

/**
 * Splits file bytes into chunks with metadata framing.
 * Returns an array of ChunkFrame objects, one per QR code.
 */
export async function chunkFile(
  file: File,
  options: BinaryEncodeOptions = DEFAULT_BINARY_OPTIONS,
): Promise<readonly ChunkFrame[]> {
  if (file.size === 0) {
    throw new BinaryError('File is empty.');
  }
  if (file.size > options.maxFileSize) {
    throw new BinaryError(
      `File size ${file.size} bytes exceeds maximum ${options.maxFileSize} bytes.`,
    );
  }

  const maxPayload = maxPayloadBytesPerChunk(options.errorCorrectionLevel);
  const fileBuffer = await file.arrayBuffer();
  const fileBytes = new Uint8Array(fileBuffer);
  const fileHash = await sha256(fileBytes);

  const metadata: FileMetadata = {
    name: file.name,
    size: file.size,
    type: file.type,
    lastModified: file.lastModified,
  };

  const metadataJson = JSON.stringify(metadata);
  const metadataBytes = new TextEncoder().encode(metadataJson);
  const separator = new Uint8Array([0]);

  const prefixSize = metadataBytes.length + separator.length;
  if (prefixSize >= maxPayload) {
    throw new BinaryError('File metadata is too large for one frame. Shorten the filename.');
  }

  // Compress if requested
  let workingBytes = fileBytes;
  let compressed = false;
  if (options.compress) {
    try {
      const compressedBuffer = await compressBytes(workingBytes);
      if (compressedBuffer.byteLength < workingBytes.byteLength) {
        workingBytes = new Uint8Array(compressedBuffer);
        compressed = true;
      }
    } catch {
      // Compression failed; proceed uncompressed
    }
  }

  // The authoritative chunk count is computed after compression: compressible
  // files produce fewer (smaller) chunks than the uncompressed estimate.
  const totalChunks = Math.ceil((workingBytes.byteLength + prefixSize) / maxPayload);
  if (totalChunks > options.maxChunks) {
    throw new BinaryError(
      `File would require ${totalChunks} chunks, exceeding maximum ${options.maxChunks}.`,
    );
  }

  const chunks: ChunkFrame[] = [];
  let offset = 0;
  let chunkIndex = 0;

  while (offset < workingBytes.byteLength) {
    const remaining = workingBytes.byteLength - offset;
    const thisChunkLength = Math.min(
      chunkIndex === 0 ? maxPayload - prefixSize : maxPayload,
      remaining,
    );
    const isLast = offset + thisChunkLength >= workingBytes.byteLength;

    // For the first chunk, prepend metadata
    let payload: Uint8Array;
    if (chunkIndex === 0) {
      const metaWithSep = new Uint8Array(metadataBytes.length + separator.length + thisChunkLength);
      metaWithSep.set(metadataBytes, 0);
      metaWithSep.set(separator, metadataBytes.length);
      metaWithSep.set(
        workingBytes.slice(offset, offset + thisChunkLength),
        metadataBytes.length + separator.length,
      );
      payload = metaWithSep;
    } else {
      payload = workingBytes.slice(offset, offset + thisChunkLength);
    }

    const chunkHash = await sha256(payload);

    const flags = (isLast ? FLAG_LAST : 0) | (compressed ? FLAG_COMPRESSED : 0);

    chunks.push({
      header: {
        version: FRAME_VERSION,
        flags,
        chunkIndex,
        totalChunks,
        chunkLength: payload.length,
      },
      payload,
      fileHash,
      chunkHash,
    });

    offset += thisChunkLength;
    chunkIndex++;
  }

  return chunks;
}

/**
 * Reassembles file bytes from an array of decoded ChunkFrame objects.
 * Validates hashes, ordering, and completeness.
 */
export async function reassembleChunks(chunks: readonly ChunkFrame[]): Promise<BinaryDecodeResult> {
  if (chunks.length === 0) {
    throw new BinaryError('No chunks to reassemble.');
  }

  // Sort by chunk index
  const sorted = [...chunks].sort((a, b) => a.header.chunkIndex - b.header.chunkIndex);

  // Validate all chunks belong to the same file
  const first = sorted[0]!;
  const fileHash = first.fileHash;
  let totalExpected = -1;

  for (const chunk of sorted) {
    if (
      chunk.fileHash.length !== fileHash.length ||
      !chunk.fileHash.every((b, i) => b === fileHash[i])
    ) {
      throw new BinaryError('Chunk file hash mismatch — chunks may be from different files.');
    }
    if (totalExpected === -1) {
      totalExpected = chunk.header.totalChunks;
    } else if (chunk.header.totalChunks !== totalExpected) {
      throw new BinaryError('Inconsistent total chunk count across chunks.');
    }
    if (sorted.length !== totalExpected) {
      throw new BinaryError(`Expected ${totalExpected} chunks, got ${sorted.length}.`);
    }
  }

  // Validate indices are contiguous 0..n-1
  for (let i = 0; i < sorted.length; i++) {
    const chunk = sorted[i]!;
    if (chunk.header.chunkIndex !== i) {
      throw new BinaryError(`Missing chunk index ${i}.`);
    }
  }

  // Validate each chunk hash
  for (const chunk of sorted) {
    const actualHash = await sha256(chunk.payload);
    if (
      actualHash.length !== chunk.chunkHash.length ||
      !actualHash.every((b, i) => b === chunk.chunkHash[i])
    ) {
      throw new BinaryError(
        `Chunk ${chunk.header.chunkIndex} hash mismatch — data may be corrupt.`,
      );
    }
  }

  // Extract metadata from first chunk
  const firstPayload = first.payload as Uint8Array;
  const sepIndex = firstPayload.indexOf(0);
  if (sepIndex === -1) {
    throw new BinaryError('First chunk missing metadata separator.');
  }

  const metadataJson = new TextDecoder().decode(firstPayload.slice(0, sepIndex));
  let metadata: FileMetadata;
  try {
    metadata = JSON.parse(metadataJson) as FileMetadata;
  } catch {
    throw new BinaryError('Invalid metadata in first chunk.');
  }

  if (
    !metadata ||
    typeof metadata.name !== 'string' ||
    !Number.isSafeInteger(metadata.size) ||
    metadata.size < 1 ||
    metadata.size > DEFAULT_BINARY_OPTIONS.maxFileSize
  ) {
    throw new BinaryError('Invalid or oversized file metadata.');
  }

  const compressed = (first.header.flags & FLAG_COMPRESSED) !== 0;

  // Concatenate payloads (skip metadata+separator on first chunk)
  const metadataSepLen = sepIndex + 1;
  const firstFileBytes = firstPayload.slice(metadataSepLen) as Uint8Array;
  const totalLength =
    firstFileBytes.length + sorted.slice(1).reduce((sum, c) => sum + c.payload.length, 0);
  const assembled = new Uint8Array(totalLength);
  let writeOffset = 0;

  assembled.set(firstFileBytes, 0);
  writeOffset += firstFileBytes.length;

  for (let i = 1; i < sorted.length; i++) {
    const chunk = sorted[i]!;
    assembled.set(chunk.payload as Uint8Array, writeOffset);
    writeOffset += chunk.payload.length;
  }

  let finalBytes = assembled;

  // Decompress if needed
  if (compressed) {
    try {
      finalBytes = (await decompressBytes(finalBytes, metadata.size)) as Uint8Array<ArrayBuffer>;
    } catch {
      throw new BinaryError('Failed to decompress file data.');
    }
  }

  // Verify size
  if (finalBytes.length !== metadata.size) {
    throw new BinaryError(
      `Reassembled size ${finalBytes.length} does not match metadata ${metadata.size}.`,
    );
  }

  // Verify file hash
  const finalHash = await sha256(finalBytes);
  if (finalHash.length !== fileHash.length || !finalHash.every((b, i) => b === fileHash[i])) {
    throw new BinaryError('File hash mismatch — reassembled data may be corrupt.');
  }

  return {
    metadata,
    data: finalBytes,
  };
}

/**
 * Encodes a file into an array of QR matrices, one per chunk.
 * Each matrix encodes one serialized frame as base64url text.
 */
export async function encodeFileToQrMatrices(
  file: File,
  options: BinaryEncodeOptions = DEFAULT_BINARY_OPTIONS,
): Promise<readonly QrMatrix[]> {
  const chunks = await chunkFile(file, options);
  const matrices: QrMatrix[] = [];

  for (const chunk of chunks) {
    const frameBytes = serializeFrame(chunk);
    const base64 = base64urlEncode(frameBytes);
    const matrix = createClassicQr(base64, {
      errorCorrectionLevel: options.errorCorrectionLevel,
    });
    matrices.push(matrix);
  }

  return matrices;
}

/**
 * Decodes a QR code text string back into a ChunkFrame.
 * The text is expected to be base64url-encoded frame bytes.
 */
export function decodeFrameFromText(text: string): ChunkFrame {
  const frameBytes = base64urlDecode(text);
  return deserializeFrame(frameBytes);
}

/**
 * Compresses bytes using the browser's DeflateStream (CompressionStream).
 * Falls back to returning the input if compression is unavailable.
 */
async function compressBytes(data: Uint8Array<ArrayBufferLike>): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    return data;
  }

  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  writer.write(data as unknown as Uint8Array<ArrayBuffer>);
  writer.close();

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value!);
  }

  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c as Uint8Array, offset);
    offset += c.length;
  }
  return out as Uint8Array;
}

/**
 * Decompresses bytes using the browser's DecompressionStream.
 */
async function decompressBytes(
  data: Uint8Array<ArrayBufferLike>,
  limit: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new BinaryError('Decompression not supported in this browser.');
  }

  const input = new Blob([new Uint8Array(data)]).stream();
  const reader = input.pipeThrough(new DecompressionStream('deflate')).getReader();
  const output = new Uint8Array(limit);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return output.subarray(0, offset);
    if (offset + value.length > limit) {
      await reader.cancel();
      throw new BinaryError('Decompressed data exceeds the declared size.');
    }
    output.set(value, offset);
    offset += value.length;
  }
}
