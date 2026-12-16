import { describe, expect, it } from 'vitest';

import { decodePng, encodePng } from '../src/png';

function makeImage(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (i / 4) % 256;
    data[i + 1] = 255 - ((i / 4) % 256);
    data[i + 2] = 128;
    data[i + 3] = 255;
  }
  return data;
}

describe('png.ts', () => {
  it('round-trips RGBA pixels through PNG bytes', () => {
    const data = makeImage(17, 13);
    const png = encodePng({ width: 17, height: 13, data });
    const decoded = decodePng(png);

    expect(decoded.width).toBe(17);
    expect(decoded.height).toBe(13);
    expect(decoded.data).toEqual(data);
  });

  it('produces the PNG file signature', () => {
    const png = encodePng({ width: 4, height: 4, data: new Uint8Array(4 * 4 * 4) });
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it('rejects data that does not match the declared dimensions', () => {
    expect(() => encodePng({ width: 4, height: 4, data: new Uint8Array(4 * 4 * 4 - 4) })).toThrow(
      /does not match/i,
    );
  });

  it('rejects bytes that are not a PNG', () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3, 4, 5]))).toThrow();
  });
});
