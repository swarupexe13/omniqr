import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseCsv } from '@omniqr/core';

import { generateBulkFromRows, sanitizeFileName } from '../src/bulk';

describe('bulk.ts', () => {
  let workDir: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'omniqr-bulk-'));
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it('generates one code per row with default names', async () => {
    const rows = [
      ['https://example.com/one'],
      ['https://example.com/two'],
      ['WIFI:T:WPA;S:Cafe;P:x;;'],
    ];

    const result = await generateBulkFromRows(rows, workDir);

    expect(result.files).toEqual(['code-001.svg', 'code-002.svg', 'code-003.svg']);
    const svg = await readFile(join(workDir, 'code-001.svg'), 'utf8');
    expect(svg).toContain('<svg');
  });

  it('uses the name column when provided and sanitises it', async () => {
    const rows = [
      ['https://example.com/a', 'menu card'],
      ['https://example.com/b', '../../etc/passwd'],
    ];

    const result = await generateBulkFromRows(rows, workDir, {
      errorCorrectionLevel: 'M',
      format: 'svg',
      size: 512,
      payloadColumn: 0,
      nameColumn: 1,
      skipHeader: false,
      maxCodes: 100,
    });

    // The traversal path collapses to its last segment, then sanitises.
    expect(result.files).toEqual(['menu card.svg', 'passwd.svg']);
  });

  it('deduplicates repeated names', async () => {
    const rows = [
      ['payload-one', 'same'],
      ['payload-two', 'same'],
      ['payload-three', 'same'],
    ];

    const result = await generateBulkFromRows(rows, workDir, {
      errorCorrectionLevel: 'M',
      format: 'svg',
      size: 512,
      payloadColumn: 0,
      nameColumn: 1,
      skipHeader: false,
      maxCodes: 100,
    });

    expect(new Set(result.files).size).toBe(3);
    expect(result.files).toContain('same.svg');
    expect(result.files).toContain('same-2.svg');
    expect(result.files).toContain('same-3.svg');
  });

  it('skips the header row when asked and skips empty payload rows', async () => {
    const rows = [
      ['name', 'payload'],
      ['a', 'https://example.com/a'],
      ['b', ''],
      ['c', 'https://example.com/c'],
    ];

    const result = await generateBulkFromRows(rows, workDir, {
      errorCorrectionLevel: 'M',
      format: 'svg',
      size: 512,
      payloadColumn: 1,
      nameColumn: 0,
      skipHeader: true,
      maxCodes: 100,
    });

    expect(result.files).toEqual(['a.svg', 'c.svg']);
    expect(result.skipped).toEqual([2]);
  });

  it('fails when no payloads are present', async () => {
    await expect(
      generateBulkFromRows(
        [
          ['', ''],
          ['', ''],
        ],
        workDir,
      ),
    ).rejects.toThrow(/No payloads found/i);
  });

  it('enforces the max-codes bound', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => [`payload-${i}`]);
    await expect(
      generateBulkFromRows(rows, workDir, {
        errorCorrectionLevel: 'M',
        format: 'svg',
        size: 512,
        payloadColumn: 0,
        nameColumn: null,
        skipHeader: false,
        maxCodes: 3,
      }),
    ).rejects.toThrow(/exceed the maximum of 3/i);
  });

  it('works end to end from parsed CSV text', async () => {
    const csv = 'https://example.com/csv-one\nhttps://example.com/csv-two\n';
    const result = await generateBulkFromRows(parseCsv(csv), workDir);
    expect(result.files).toHaveLength(2);
  });

  it('sanitizeFileName strips traversal and control characters', () => {
    // Path separators collapse to the final segment before sanitising.
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('a\\b\\c.svg')).toBe('c.svg');
    expect(sanitizeFileName('a\u0000b')).toBe('a_b');
    expect(sanitizeFileName('   ')).toBe('code');
  });
});
