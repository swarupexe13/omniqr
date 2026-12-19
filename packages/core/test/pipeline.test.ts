import { describe, expect, it } from 'vitest';

import {
  buildEventPayload,
  buildUnlockUrl,
  buildWifiPayload,
  classifyPayload,
  createClassicQr,
  decryptStringDetailed,
  encodeQr,
  encryptString,
  generateQrPipeline,
  OmniQrError,
  setArgon2ParamsForTest,
  type RgbaImage,
} from '../src';

const image: RgbaImage = (() => {
  const size = 96;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      data[offset] = (x * 9) % 256;
      data[offset + 1] = (y * 11) % 256;
      data[offset + 2] = (x * 5 + y * 7) % 256;
      data[offset + 3] = 255;
    }
  }
  return { width: size, height: size, data };
})();

describe('classifyPayload', () => {
  it('classifies standard payload types as scanner-compatible', () => {
    const cases: readonly [string, string, string][] = [
      ['https://example.com/path', 'link', 'standard'],
      [buildWifiPayload({ ssid: 'Home', password: 'pw' }), 'wifi', 'standard'],
      ['BEGIN:VCARD\nVERSION:3.0\nFN:Jane\nEND:VCARD', 'contact', 'standard'],
      [
        buildEventPayload({ title: 'Meeting', start: '2027-01-01T09:00', timeZone: 'UTC' }),
        'event',
        'standard',
      ],
      ['BEGIN:VEVENT\r\nSUMMARY:Legacy\r\nEND:VEVENT', 'event', 'standard'],
      ['mailto:test@example.com', 'email', 'standard'],
      ['smsto:+15550100:Hello', 'sms', 'standard'],
      ['tel:+15550100', 'phone', 'standard'],
      ['geo:51.5,-0.12', 'location', 'standard'],
      ['just some text', 'text', 'standard'],
    ];
    for (const [payload, kind, compatibility] of cases) {
      const result = classifyPayload(payload);
      expect(result.kind, payload).toBe(kind);
      expect(result.compatibility).toBe(compatibility);
      expect(result.requiresOmniQr).toBe(false);
      expect(result.compatibilityLabel.length).toBeGreaterThan(10);
    }
  });

  it('labels encrypted envelopes as OmniQR-only and unlock links as smartphone links', async () => {
    const envelope = await encryptString('secret', 'pw');
    const secure = classifyPayload(envelope);
    expect(secure.kind).toBe('secure');
    expect(secure.compatibility).toBe('omniqr-only');
    expect(secure.requiresOmniQr).toBe(true);
    expect(secure.compatibilityLabel).toContain('ciphertext');

    const link = buildUnlockUrl(envelope, 'https://example.com/unlock.html');
    const unlock = classifyPayload(link);
    expect(unlock.kind).toBe('secure-link');
    expect(unlock.compatibility).toBe('unlock-link');
    expect(unlock.requiresOmniQr).toBe(false);
    expect(unlock.compatibilityLabel).toContain('unlock page');
    // A plain link with a fragment that is not an envelope stays a normal link.
    expect(classifyPayload('https://example.com/page#section').kind).toBe('link');
    expect(classifyPayload('https://example.com/unlock.html#v2.abc').kind).toBe('link');
  });

  it('does not trust payload case or whitespace to smuggle other kinds', () => {
    expect(classifyPayload('  omniqrsec:AAAA').kind).toBe('secure');
    expect(classifyPayload('  BEGIN:VCALENDAR\r\nVERSION:2.0').kind).toBe('event');
    expect(classifyPayload('HTTPS://EXAMPLE.COM').kind).toBe('link');
    expect(classifyPayload('WIFI:T:WPA;S:x;P:y;;').kind).toBe('wifi');
  });
});

describe('encodeQr', () => {
  it('returns a verified artifact whose raster decodes to the exact payload', () => {
    const payload = 'Hello OmniQR 👋 — नमस्ते — exact round-trip';
    const artifact = encodeQr(payload, { errorCorrectionLevel: 'M', targetSize: 640 });
    expect(artifact.payload).toBe(payload);
    expect(artifact.verification.verified).toBe(true);
    expect(artifact.verification.decoder).toBe('jsqr');
    expect(artifact.verification.version).toBe(artifact.matrix.version);
    expect(artifact.raster.width).toBe(640);
    expect(artifact.capacity.fits).toBe(true);
    expect(artifact.compatibility.kind).toBe('text');
  });

  it('matches the deterministic matrix produced by the classic encoder', () => {
    const payload = 'deterministic-preview-and-export';
    const artifact = encodeQr(payload, { errorCorrectionLevel: 'Q', targetSize: 512 });
    const direct = createClassicQr(payload, { errorCorrectionLevel: 'Q' });
    expect(artifact.matrix.modules).toEqual(direct.modules);
    expect(artifact.matrix.version).toBe(direct.version);
    expect(artifact.raster.data).toEqual(
      encodeQr(payload, { errorCorrectionLevel: 'Q', targetSize: 512 }).raster.data,
    );
  });

  it('fails without returning an artifact for empty or oversized payloads', () => {
    expect(() => encodeQr('')).toThrowError(expect.objectContaining({ code: 'EMPTY_INPUT' }));
    expect(() => encodeQr('a'.repeat(2332), { errorCorrectionLevel: 'M' })).toThrowError(
      expect.objectContaining({ code: 'TOO_LONG' }),
    );

    try {
      encodeQr('secret-content-'.repeat(200), { errorCorrectionLevel: 'M' });
      throw new Error('expected encodeQr to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(OmniQrError);
      expect((error as OmniQrError).message).not.toContain('secret-content');
      expect((error as OmniQrError).message).toMatch(/too long/i);
    }
  });
});

describe('generateQrPipeline', () => {
  it('generates and verifies a classic QR artifact', async () => {
    const payload = 'Shared pipeline payload — 共有パイプライン';
    const result = await generateQrPipeline({
      payload,
      errorCorrectionLevel: 'H',
      targetSize: 512,
    });
    expect(result.payload).toBe(payload);
    expect(result.encrypted).toBe(false);
    expect(result.verification.verified).toBe(true);
    expect(result.classic?.payload).toBe(payload);
    expect(result.artistic).toBeUndefined();
    expect(result.compatibility.kind).toBe('text');
    expect(result.capacity.errorCorrectionLevel).toBe('H');
  });

  it('encrypts the payload before encoding when a password is supplied', async () => {
    setArgon2ParamsForTest();
    const secret = 'The launch code is 4815-2210.';
    const result = await generateQrPipeline({
      payload: secret,
      password: 'correct horse battery staple',
      errorCorrectionLevel: 'M',
      targetSize: 640,
    });

    expect(result.encrypted).toBe(true);
    expect(result.payload.startsWith('omniqrsec:')).toBe(true);
    expect(result.payload).not.toContain(secret);
    expect(result.compatibility.kind).toBe('secure');
    expect(result.compatibility.compatibility).toBe('omniqr-only');
    expect(result.classic?.payload).toBe(result.payload);
    expect(await decryptStringDetailed(result.payload, 'correct horse battery staple')).toEqual({
      ok: true,
      text: secret,
    });
    expect(await decryptStringDetailed(result.payload, 'wrong')).toEqual({
      ok: false,
      reason: 'authentication-failed',
    });
  });

  it('supports Mode A unlock links as an explicit payload', async () => {
    setArgon2ParamsForTest();
    const envelope = await encryptString('Unlock me', 'pw');
    const link = buildUnlockUrl(envelope, 'https://example.com/unlock.html');
    const result = await generateQrPipeline({
      payload: link,
      errorCorrectionLevel: 'M',
      targetSize: 512,
    });
    expect(result.encrypted).toBe(false);
    expect(result.compatibility.kind).toBe('secure-link');
    expect(result.classic?.payload).toBe(link);
  });

  it('produces verified artistic output through the same pipeline', async () => {
    const payload = 'https://example.com/artistic-pipeline';
    const result = await generateQrPipeline({
      payload,
      errorCorrectionLevel: 'H',
      targetSize: 640,
      artistic: {
        image,
        config: {
          scale: 0.2,
          offsetX: 0,
          offsetY: 0,
          cornerRadius: 0.1,
          opacity: 1,
          protectQuietZone: true,
        },
        preset: 'clean',
      },
    });

    expect(result.classic).toBeUndefined();
    expect(result.artistic?.verified).toBe(true);
    expect(result.payload).toBe(payload);
    expect(result.verification.decoder).toBe('jsqr');
    expect(result.verification.verified).toBe(true);
    const decoded = encodeQr(payload, { errorCorrectionLevel: 'H' });
    expect(decoded.verification.verified).toBe(true);
  });

  it('encrypts before artistic rendering when both options are present', async () => {
    setArgon2ParamsForTest();
    const result = await generateQrPipeline({
      payload: 'Artistic secret',
      password: 'pw',
      errorCorrectionLevel: 'H',
      targetSize: 640,
      artistic: {
        image,
        config: {
          scale: 0.25,
          offsetX: 0,
          offsetY: 0,
          cornerRadius: 0.2,
          opacity: 1,
          protectQuietZone: true,
        },
        preset: 'badge',
      },
    });
    expect(result.encrypted).toBe(true);
    expect(result.compatibility.kind).toBe('secure');
    expect(result.artistic?.payload).toBe(result.payload);
    expect(result.artistic?.verified).toBe(true);
    expect(await decryptStringDetailed(result.payload, 'pw')).toEqual({
      ok: true,
      text: 'Artistic secret',
    });
  });

  it('rejects empty input, empty passwords, and over-capacity content', async () => {
    await expect(
      generateQrPipeline({ payload: '', errorCorrectionLevel: 'M' }),
    ).rejects.toMatchObject({ code: 'EMPTY_INPUT' });
    await expect(
      generateQrPipeline({ payload: 'hello', password: '', errorCorrectionLevel: 'M' }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(
      generateQrPipeline({ payload: 'x'.repeat(2332), errorCorrectionLevel: 'M' }),
    ).rejects.toMatchObject({ code: 'TOO_LONG' });
  });
});
