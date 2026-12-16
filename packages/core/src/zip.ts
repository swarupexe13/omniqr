import { crc32 } from './crc32';

/**
 * Minimal ZIP archive writer (APPNOTE 6.3.x subset).
 *
 * Only the STORE method (0) is implemented: entries are written uncompressed
 * with their CRC-32 recorded. QR code bundles are small (SVG/PNG text and
 * rasters), so a deflate dependency would add weight without meaningful size
 * savings, and stored entries are trivially auditable. The output is a
 * standard .zip readable by every mainstream extractor.
 *
 * Limits: at most 65535 entries (16-bit central-directory counts) and entry
 * names must be non-empty, without drive letters or parent traversal.
 */

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export class ZipError extends Error {}

function validateEntryName(name: string): void {
  if (name.length === 0) {
    throw new ZipError('ZIP entry name must not be empty.');
  }
  if (name.includes('\\') || name.split('/').includes('..')) {
    throw new ZipError(`ZIP entry name is not safe: ${name}`);
  }
  // eslint-disable-next-line no-control-regex -- control characters are never valid in zip names
  if (/[\x00-\x1f]/.test(name)) {
    throw new ZipError(`ZIP entry name contains control characters: ${name}`);
  }
}

function dosDateTimeNow(): { time: number; date: number } {
  const now = new Date();
  const year = Math.max(1980, now.getFullYear());
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  return { time, date };
}

function writeUint16(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint32(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

export function createZipArchive(entries: readonly ZipEntry[]): Uint8Array {
  if (entries.length > 0xffff) {
    throw new ZipError('ZIP archives support at most 65535 entries.');
  }

  const encoder = new TextEncoder();
  const nameBytes = entries.map((entry) => {
    validateEntryName(entry.name);
    return encoder.encode(entry.name);
  });

  // Flag bit 11 marks UTF-8 names when any byte exceeds ASCII.
  const flags = nameBytes.map((bytes) => (bytes.some((b) => b > 0x7f) ? 0x0800 : 0));
  const checksums = entries.map((entry) => crc32(entry.bytes));
  const { time, date } = dosDateTimeNow();

  // Layout: [local headers + data] [central directory] [EOCD]
  const localParts: Uint8Array[] = [];
  const localOffsets: number[] = [];
  let localSize = 0;

  for (let i = 0; i < entries.length; i++) {
    const name = nameBytes[i]!;
    const bytes = entries[i]!.bytes;
    const crc = checksums[i]!;

    const header = new Uint8Array(30 + name.length);
    writeUint32(header, 0, 0x04034b50); // local file header signature
    writeUint16(header, 4, 20); // version needed: 2.0
    writeUint16(header, 6, flags[i]!);
    writeUint16(header, 8, 0); // method: store
    writeUint16(header, 10, time);
    writeUint16(header, 12, date);
    writeUint32(header, 14, crc);
    writeUint32(header, 18, bytes.length); // compressed size
    writeUint32(header, 22, bytes.length); // uncompressed size
    writeUint16(header, 26, name.length);
    writeUint16(header, 28, 0); // extra length
    header.set(name, 30);

    localOffsets.push(localSize);
    localParts.push(header, bytes);
    localSize += header.length + bytes.length;
  }

  const centralParts: Uint8Array[] = [];
  let centralSize = 0;

  for (let i = 0; i < entries.length; i++) {
    const name = nameBytes[i]!;
    const bytes = entries[i]!.bytes;

    const record = new Uint8Array(46 + name.length);
    writeUint32(record, 0, 0x02014b50); // central directory signature
    writeUint16(record, 4, 20); // version made by
    writeUint16(record, 6, 20); // version needed
    writeUint16(record, 8, flags[i]!);
    writeUint16(record, 10, 0); // method: store
    writeUint16(record, 12, time);
    writeUint16(record, 14, date);
    writeUint32(record, 16, checksums[i]!);
    writeUint32(record, 20, bytes.length);
    writeUint32(record, 24, bytes.length);
    writeUint16(record, 28, name.length);
    writeUint16(record, 30, 0); // extra
    writeUint16(record, 32, 0); // comment
    writeUint16(record, 34, 0); // disk number start
    writeUint16(record, 36, 0); // internal attributes
    writeUint32(record, 38, 0); // external attributes
    writeUint32(record, 42, localOffsets[i]!);
    record.set(name, 46);

    centralParts.push(record);
    centralSize += record.length;
  }

  const out = new Uint8Array(localSize + centralSize + 22);
  let offset = 0;
  for (const part of localParts) {
    out.set(part, offset);
    offset += part.length;
  }
  for (const part of centralParts) {
    out.set(part, offset);
    offset += part.length;
  }

  writeUint32(out, offset, 0x06054b50); // EOCD signature
  writeUint16(out, offset + 4, 0); // disk number
  writeUint16(out, offset + 6, 0); // disk with central directory
  writeUint16(out, offset + 8, entries.length); // entries on this disk
  writeUint16(out, offset + 10, entries.length); // total entries
  writeUint32(out, offset + 12, centralSize);
  writeUint32(out, offset + 16, localSize);
  writeUint16(out, offset + 20, 0); // comment length

  return out;
}
