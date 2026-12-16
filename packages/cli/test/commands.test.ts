import { describe, expect, it } from 'vitest';

import { decodeImage, encodePayload } from '../src/commands';
import { encodePng } from '../src/png';

describe('commands.ts', () => {
  it('encodes an SVG document for the svg format', () => {
    const result = encodePayload('https://example.com/cli', {
      format: 'svg',
      errorCorrectionLevel: 'M',
      size: 1024,
    });

    const svg = new TextDecoder().decode(result.bytes);
    expect(result.format).toBe('svg');
    expect(svg).toMatch(/^<\?xml/);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });

  it('encodes PNG bytes for the png format', () => {
    const result = encodePayload('png output check', {
      format: 'png',
      errorCorrectionLevel: 'M',
      size: 512,
    });

    expect(result.format).toBe('png');
    // PNG signature
    expect(Array.from(result.bytes.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
  });

  it('round-trips payloads through PNG encoding and independent decoding', () => {
    const payloads = [
      'https://example.com/cli-round-trip',
      'Plain text with spaces, punctuation: yes!',
      'WIFI:T:WPA;S:TestNetwork;P:secret123;;',
    ];

    for (const payload of payloads) {
      const encoded = encodePayload(payload, {
        format: 'png',
        errorCorrectionLevel: 'M',
        size: 512,
      });
      const decoded = decodeImage(encoded.bytes);
      expect(decoded).not.toBeNull();
      expect(decoded?.text).toBe(payload);
    }
  });

  it('round-trips at every error correction level', () => {
    for (const level of ['L', 'M', 'Q', 'H'] as const) {
      const encoded = encodePayload(`ec-level-${level}`, {
        format: 'png',
        errorCorrectionLevel: level,
        size: 512,
      });
      const decoded = decodeImage(encoded.bytes);
      expect(decoded?.text).toBe(`ec-level-${level}`);
    }
  });

  it('returns null for an image without a QR code', () => {
    // Solid mid-grey image: valid PNG, no code.
    const solid = encodePng({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(128) });
    expect(decodeImage(solid)).toBeNull();
  });

  it('rejects an empty payload', () => {
    expect(() =>
      encodePayload('', { format: 'svg', errorCorrectionLevel: 'M', size: 1024 }),
    ).toThrow(/empty/i);
  });
});
