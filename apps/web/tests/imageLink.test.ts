import { base64urlEncode, chunkFile, serializeBinaryFrame } from '@omniqr/core';
import { describe, it, expect } from 'vitest';
import {
  frameTextOnly,
  looksLikeImageCode,
  readImageCode,
  viewerPrefix,
} from '../src/lib/imageLink';

const sample =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const pixel = Uint8Array.from(atob(sample), (c) => c.charCodeAt(0));

describe('Image QR handoff', () => {
  it('recognises the existing binary format and displays the same bytes via an HTTPS fragment', async () => {
    const chunks = await chunkFile(new File([pixel], 'pixel.png', { type: 'image/png' }));
    const raw = base64urlEncode(serializeBinaryFrame(chunks[0]!));
    const link = viewerPrefix('https://example.org/') + raw;
    expect(new URL(link).search).toBe('');
    expect(frameTextOnly(link)).toBe(raw);
    for (const input of [raw, link, sample, 'data:image/png;base64,' + sample]) {
      const file = await readImageCode(input);
      expect(file?.type).toBe('image/png');
      expect(new Uint8Array(await file!.arrayBuffer())).toEqual(pixel);
    }
    await expect(readImageCode(link.slice(0, -9))).rejects.toThrow();
  });
  it('ignores ordinary text, HTML, SVG and unrelated links', async () => {
    for (const input of [
      'https://example.com',
      'hello',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,PGh0bWw+',
    ]) {
      expect(await readImageCode(input)).toBeNull();
    }
    expect(looksLikeImageCode('https://example.org/#T01RQg')).toBe(false);
  });
  it('requires HTTPS for shared sites and excludes credentials and query strings', () => {
    for (const input of [
      'http://example.com',
      'https://example.org/?image=x',
      'https://a@example.com',
      'javascript:alert(1)',
      'https://example.org/other',
    ])
      expect(() => viewerPrefix(input)).toThrow();
    expect(viewerPrefix('http://localhost:5173')).toBe('http://localhost:5173/image.html#');
  });
});
