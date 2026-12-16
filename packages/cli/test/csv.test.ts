import { describe, expect, it } from 'vitest';

import { CsvError, parseCsv } from '../src/csv';

describe('csv.ts', () => {
  it('parses simple rows', () => {
    expect(parseCsv('a,b,c\n1,2,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('handles CRLF line endings', () => {
    expect(parseCsv('a,b\r\nc,d\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('parses quoted fields with commas', () => {
    expect(parseCsv('"hello, world",plain\n')).toEqual([['hello, world', 'plain']]);
  });

  it('handles doubled quotes inside quoted fields', () => {
    expect(parseCsv('"say ""hi""",x\n')).toEqual([['say "hi"', 'x']]);
  });

  it('handles newlines inside quoted fields', () => {
    expect(parseCsv('"line1\nline2",b\n')).toEqual([['line1\nline2', 'b']]);
  });

  it('strips a leading byte-order mark', () => {
    expect(parseCsv('\uFEFFa,b\n')).toEqual([['a', 'b']]);
  });

  it('keeps ragged rows as-is (missing fields become empty)', () => {
    expect(parseCsv('a,b,c\n1\n')).toEqual([['a', 'b', 'c'], ['1']]);
  });

  it('rejects empty input', () => {
    expect(() => parseCsv('')).toThrow(CsvError);
    expect(() => parseCsv('\n\n')).toThrow(/empty/i);
  });
});
