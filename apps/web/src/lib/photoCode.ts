import { crc32, MAX_SINGLE_QR_BYTES } from '@omniqr/core';

export type PhotoMode = 'subtle' | 'resilient';
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

// OMP1 | UTF-8 byte length (uint16 BE) | CRC32 (uint32 BE) | UTF-8
const MAGIC = [79, 77, 80, 49];
const HEADER = 10;
const COPIES = 3;
const STEP = 32;
const clampCapacity = (bits: number) =>
  Math.max(0, Math.min(MAX_SINGLE_QR_BYTES, Math.floor(bits / 8) - HEADER));

function blockCount({ width, height }: Pixels) {
  return Math.floor(width / 8) * Math.floor(height / 8);
}
export function photoCapacity(image: Pixels, mode: PhotoMode) {
  if (mode === 'resilient') return clampCapacity(blockCount(image) / COPIES);
  let bits = 0;
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] === 255) bits += 3;
    if (bits >= (MAX_SINGLE_QR_BYTES + HEADER) * 8) return MAX_SINGLE_QR_BYTES;
  }
  return clampCapacity(bits);
}

// Spread changes across the picture. Only fully opaque pixels survive canvas
// alpha premultiplication exactly. Use the same order on import and export.
function* channels(image: Pixels) {
  const n = image.width * image.height;
  for (let column = 0; column < 64; column++) {
    for (let pixel = column; pixel < n; pixel += 64) {
      const i = pixel * 4;
      if (image.data[i + 3] === 255) {
        yield i;
        yield i + 1;
        yield i + 2;
      }
    }
  }
}

// Unit-length 8x8 cosine basis (2,1). Modify one luminance coefficient per
// block. Repetition in three separate regions tolerates isolated bit errors.
const basis = Float64Array.from(
  { length: 64 },
  (_, i) =>
    (Math.cos(((2 * (i % 8) + 1) * Math.PI) / 8) *
      Math.cos(((2 * Math.floor(i / 8) + 1) * Math.PI) / 16)) /
    4,
);
function project(image: Pixels, block: number, shift = 0) {
  const cols = Math.floor(image.width / 8);
  const start = 32 * (Math.floor(block / cols) * image.width + (block % cols));
  const data = image.data;
  let sum = 0;
  for (let j = 0; j < 64; j++) {
    const i = start + 4 * (Math.floor(j / 8) * image.width + (j % 8));
    const weight = basis[j]!;
    if (shift) {
      const amount = Math.round(weight * shift);
      for (let c = i; c < i + 3; c++) data[c] = data[c]! + amount;
    }
    sum += weight * (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
  }
  return sum;
}
function blockBit(image: Pixels, bit: number, write?: number) {
  const stride = Math.floor(blockCount(image) / COPIES);
  let ones = 0;
  for (let copy = 0; copy < COPIES; copy++) {
    const block = bit + copy * stride;
    let value = project(image, block);
    if (write !== undefined) {
      const target = (2 * Math.round((value / STEP - write) / 2) + write) * STEP;
      // Saturated colours clip the first adjustment. Refine the remaining error.
      for (let pass = 0; pass < 4 && Math.abs(value - target) > 3; pass++) {
        value = project(image, block, target - value);
      }
    }
    ones += Math.round(value / STEP) & 1;
  }
  return ones >= 2 ? 1 : 0;
}

export function embedPhotoCode(image: Pixels, text: string, mode: PhotoMode) {
  const bytes = new TextEncoder().encode(text);
  if (!text.trim() || bytes.length > photoCapacity(image, mode))
    throw new Error('The message does not fit this image.');
  const frame = new Uint8Array(HEADER + bytes.length);
  frame.set(MAGIC);
  const view = new DataView(frame.buffer);
  view.setUint16(4, bytes.length);
  view.setUint32(6, crc32(bytes));
  frame.set(bytes, HEADER);
  const positions = channels(image);
  for (let bit = 0; bit < frame.length * 8; bit++) {
    const value = (frame[bit >> 3]! >> (7 - (bit & 7))) & 1;
    if (mode === 'resilient') blockBit(image, bit, value);
    else {
      const next = positions.next();
      if (next.done) throw new Error('Insufficient opaque pixels.');
      image.data[next.value] = (image.data[next.value]! & 254) | value;
    }
  }
}

function readMode(image: Pixels, mode: PhotoMode): string | null {
  if (mode === 'resilient' && blockCount(image) < HEADER * 8 * COPIES) return null;
  const positions = channels(image);
  const frame = new Uint8Array(HEADER + MAX_SINGLE_QR_BYTES);
  const view = new DataView(frame.buffer);
  let end = HEADER;
  for (let index = 0; index < end; index++) {
    let value = 0;
    for (let j = 0; j < 8; j++) {
      let bit: number;
      if (mode === 'resilient') bit = blockBit(image, index * 8 + j);
      else {
        const next = positions.next();
        if (next.done) return null;
        bit = image.data[next.value]! & 1;
      }
      value = (value << 1) | bit;
    }
    if (index < MAGIC.length && value !== MAGIC[index]) return null;
    frame[index] = value;
    if (index === 5) {
      const length = view.getUint16(4);
      if (!length || length > photoCapacity(image, mode)) return null;
      end += length;
    }
  }
  const bytes = frame.subarray(HEADER, end);
  if (crc32(bytes) !== view.getUint32(6)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function readPhotoCode(image: Pixels) {
  return readMode(image, 'subtle') ?? readMode(image, 'resilient');
}
