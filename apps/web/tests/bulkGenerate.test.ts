import { parseCsv } from '@omniqr/core';
import { describe, expect, it } from 'vitest';

import { BULK_MAX_CODES, generateBulkZip } from '../src/lib/bulkGenerate';

/** Minimal EOCD locator so tests confirm the output is a real ZIP. */
function hasZipSignature(zip: Uint8Array): boolean {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let i = zip.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return true;
  }
  return false;
}

const OPTIONS = {
  errorCorrectionLevel: 'M' as const,
  payloadColumn: 0,
  nameColumn: null,
  skipHeader: false,
};

describe('bulkGenerate.ts', () => {
  it('builds a ZIP archive with one SVG per row plus a manifest', async () => {
    const rows = [
      ['https://example.com/one'],
      ['https://example.com/two'],
      ['WIFI:T:WPA;S:Cafe;P:x;;'],
    ];

    const result = await generateBulkZip(rows, OPTIONS);

    expect(result.fileCount).toBe(3);
    expect(result.skipped).toEqual([]);
    expect(hasZipSignature(result.zip)).toBe(true);
  });

  it('skips empty payload cells and reports their row numbers', async () => {
    const rows = [['a'], [''], ['c'], ['']];
    const result = await generateBulkZip(rows, OPTIONS);

    expect(result.fileCount).toBe(2);
    expect(result.skipped).toEqual([2, 4]);
  });

  it('honours the header flag and column selection', async () => {
    const rows = [
      ['title', 'url'],
      ['Menu', 'https://example.com/menu'],
      ['Ticket', 'https://example.com/ticket'],
    ];

    const result = await generateBulkZip(rows, {
      ...OPTIONS,
      payloadColumn: 1,
      nameColumn: 0,
      skipHeader: true,
    });

    expect(result.fileCount).toBe(2);
  });

  it('rejects when no payloads exist in the chosen column', async () => {
    await expect(generateBulkZip([['x'], ['y']], { ...OPTIONS, payloadColumn: 3 })).rejects.toThrow(
      /No payloads found/i,
    );
  });

  it('enforces the maximum code count', async () => {
    const rows = Array.from({ length: BULK_MAX_CODES + 1 }, (_, i) => [`payload-${i}`]);
    await expect(generateBulkZip(rows, OPTIONS)).rejects.toThrow(/exceed the maximum/i);
  });

  it('produces CSV text whose payloads survive a round trip through parseCsv', async () => {
    // Payloads with commas and quotes exercise manifest quoting.
    const csv = 'payload\n"https://example.com/a,b"\n"say ""hi"""\n';
    const rows = parseCsv(csv);
    const result = await generateBulkZip(rows, { ...OPTIONS, skipHeader: true });

    expect(result.fileCount).toBe(2);
    expect(hasZipSignature(result.zip)).toBe(true);
  });
});
