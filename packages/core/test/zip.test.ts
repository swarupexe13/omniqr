import { describe, expect, it } from 'vitest';

import { createZipArchive, crc32, ZipError, type ZipEntry } from '../src';

/**
 * Independent structural reader used only by tests: walks local file headers
 * and the end-of-central-directory record without trusting the writer.
 */
function readZip(bytes: Uint8Array): {
  entries: Array<{ name: string; data: Uint8Array; crc: number }>;
  eocd: { entries: number; centralSize: number; centralOffset: number };
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: Array<{ name: string; data: Uint8Array; crc: number }> = [];

  let offset = 0;
  while (offset < bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const flags = view.getUint16(offset + 6, true);
    const crc = view.getUint32(offset + 14, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const dataStart = offset + 30 + nameLength + extraLength;
    const data = bytes.slice(dataStart, dataStart + size);
    entries.push({ name, data, crc });
    // Flag bit 11 (UTF-8) does not change the layout; store method means
    // compressed size equals uncompressed size.
    expect(flags & 0x08).toBe(0);
    offset = dataStart + size;
  }

  // Walk backwards for the EOCD signature.
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThan(-1);

  return {
    entries,
    eocd: {
      entries: view.getUint16(eocdOffset + 10, true),
      centralSize: view.getUint32(eocdOffset + 12, true),
      centralOffset: view.getUint32(eocdOffset + 16, true),
    },
  };
}

describe('zip.ts', () => {
  it('produces an archive an independent reader can walk', () => {
    const entries: ZipEntry[] = [
      { name: 'a.txt', bytes: new TextEncoder().encode('hello') },
      { name: 'dir/b.bin', bytes: new Uint8Array([1, 2, 3, 250]) },
    ];

    const zip = createZipArchive(entries);
    const read = readZip(zip);

    expect(read.entries).toHaveLength(2);
    expect(read.entries[0]!.name).toBe('a.txt');
    expect(new TextDecoder().decode(read.entries[0]!.data)).toBe('hello');
    expect(Array.from(read.entries[1]!.data)).toEqual([1, 2, 3, 250]);
    expect(read.eocd.entries).toBe(2);
  });

  it('records correct CRC-32 values for every entry', () => {
    const entries: ZipEntry[] = [
      { name: 'one', bytes: new TextEncoder().encode('the quick brown fox') },
      { name: 'two', bytes: new Uint8Array(0) },
    ];

    const read = readZip(createZipArchive(entries));
    expect(read.entries[0]!.crc).toBe(crc32(entries[0]!.bytes));
    expect(read.entries[1]!.crc).toBe(crc32(entries[1]!.bytes));
  });

  it('central directory offsets point at the local headers', () => {
    const entries: ZipEntry[] = [
      { name: 'first', bytes: new Uint8Array([9]) },
      { name: 'second-with-a-longer-name', bytes: new Uint8Array([8, 7]) },
    ];

    const zip = createZipArchive(entries);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    // EOCD gives the central directory offset; walk its records.
    let eocd = -1;
    for (let i = zip.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    let cursor = view.getUint32(eocd + 16, true);
    const count = view.getUint16(eocd + 10, true);
    expect(count).toBe(2);

    for (let i = 0; i < count; i++) {
      expect(view.getUint32(cursor, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(cursor + 28, true);
      const localOffset = view.getUint32(cursor + 42, true);
      expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
      cursor += 46 + nameLength;
    }
  });

  it('marks non-ASCII names with the UTF-8 flag', () => {
    const zip = createZipArchive([{ name: 'café.svg', bytes: new Uint8Array([1]) }]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint16(6, true) & 0x0800).toBe(0x0800);
  });

  it('writes a valid empty archive', () => {
    const zip = createZipArchive([]);
    const read = readZip(zip);
    expect(read.entries).toHaveLength(0);
    expect(read.eocd.entries).toBe(0);
  });

  it('rejects unsafe entry names', () => {
    expect(() => createZipArchive([{ name: '', bytes: new Uint8Array() }])).toThrow(ZipError);
    expect(() => createZipArchive([{ name: '../escape.txt', bytes: new Uint8Array() }])).toThrow(
      ZipError,
    );
    expect(() =>
      createZipArchive([{ name: 'C:\\windows\\x.txt', bytes: new Uint8Array() }]),
    ).toThrow(ZipError);
    expect(() => createZipArchive([{ name: 'bad\u0000name', bytes: new Uint8Array() }])).toThrow(
      ZipError,
    );
  });

  it('crc32 matches known test vectors', () => {
    // Standard CRC-32 check value for "123456789" is 0xCBF43926.
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});
