import { describe, expect, it } from 'vitest';
import { embedPhotoCode, readPhotoCode, photoCapacity, type Pixels } from '../src/lib/photoCode';

function fixture(width: number, height: number, solid?: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i++)
    data[i] = i % 4 === 3 ? 255 : (solid ?? (i * 37 + (i >> 6)) % 256);
  return { width, height, data };
}

describe('Photo code', () => {
  it.each(['subtle', 'resilient'] as const)(
    'round-trips Unicode and exact capacity with %s',
    (mode) => {
      const image = fixture(407, 359);
      expect(readPhotoCode(image)).toBeNull();
      const text = '\uFEFFनमस्ते 🌍 · مرحبا';
      embedPhotoCode(image, text, mode);
      expect(readPhotoCode(image)).toBe(text);
      const full = 'z'.repeat(photoCapacity(image, mode));
      embedPhotoCode(image, full, mode);
      expect(readPhotoCode(image)).toBe(full);
      expect(() => embedPhotoCode(image, full + '!', mode)).toThrow();
    },
  );
  it('limits changes to one level and skips nonopaque pixels', () => {
    const image = fixture(101, 103);
    for (let i = 3; i < image.data.length; i += 12) image.data[i] = 128;
    const before = image.data.slice();
    embedPhotoCode(image, 'a'.repeat(photoCapacity(image, 'subtle')), 'subtle');
    expect(
      image.data.every(
        (v, i) =>
          Math.abs(v - before[i]!) <= (i % 4 !== 3 && before[i - (i % 4) + 3] === 255 ? 1 : 0),
      ),
    ).toBe(true);
    expect(readPhotoCode(image)).toBe('a'.repeat(photoCapacity(image, 'subtle')));
  });
  it('rejects altered payloads and tiny images', () => {
    const image = fixture(64, 64);
    embedPhotoCode(image, 'message', 'subtle');
    image.data[28 * 64 * 4]! ^= 1;
    expect(readPhotoCode(image)).toBeNull();
    for (const mode of ['subtle', 'resilient'] as const) {
      expect(photoCapacity(fixture(1, 1), mode)).toBe(0);
      expect(() => embedPhotoCode(fixture(1, 1), 'A', mode)).toThrow();
      expect(readPhotoCode(fixture(1, 1))).toBeNull();
    }
  });
  it.each([0, 255, 128])(
    'survives loss of the first block region on flat %i backgrounds',
    (color) => {
      const image = fixture(384, 384, color);
      embedPhotoCode(image, 'https://example.org', 'resilient');
      image.data.fill(255, 0, 384 * 128 * 4);
      expect(readPhotoCode(image)).toBe('https://example.org');
    },
  );
});
