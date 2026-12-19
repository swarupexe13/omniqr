import { decryptStringDetailed, parseUnlockUrl, setArgon2ParamsForTest } from '@omniqr/core';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  buildSecurePayload,
  INITIAL_SECURE,
  securePayloadSizes,
  type SecureValues,
} from '../src/lib/presets';

beforeAll(() => {
  setArgon2ParamsForTest();
});

const PASSWORD = 'correct horse battery staple';
const SECRET = 'Meet at 9pm — पासवर्ड 🚀';

function draft(overrides: Partial<SecureValues> = {}): SecureValues {
  return {
    ...INITIAL_SECURE,
    content: SECRET,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    ...overrides,
  };
}

describe('buildSecurePayload', () => {
  it('Mode B produces an omniqrsec: envelope that decrypts with the password only', async () => {
    const result = await buildSecurePayload(draft({ mode: 'offline' }), 'M');

    expect(result.error).toBeNull();
    expect(result.payload.startsWith('omniqrsec:')).toBe(true);
    expect(result.payload).not.toContain(SECRET);
    expect(result.payload).not.toContain(PASSWORD);

    const ok = await decryptStringDetailed(result.payload, PASSWORD);
    expect(ok).toEqual({ ok: true, text: SECRET });

    const wrong = await decryptStringDetailed(result.payload, 'wrong password');
    expect(wrong).toEqual({ ok: false, reason: 'authentication-failed' });

    const empty = await decryptStringDetailed(result.payload, '');
    expect(empty).toEqual({ ok: false, reason: 'empty-password' });
  });

  it('uses a fresh random salt for every encryption', async () => {
    const first = await buildSecurePayload(draft(), 'M');
    const second = await buildSecurePayload(draft(), 'M');

    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(first.payload).not.toBe(second.payload);
    expect(await decryptStringDetailed(first.payload, PASSWORD)).toEqual({
      ok: true,
      text: SECRET,
    });
    expect(await decryptStringDetailed(second.payload, PASSWORD)).toEqual({
      ok: true,
      text: SECRET,
    });
  });

  it('Mode A wraps the envelope in an HTTPS unlock link with the ciphertext only in the fragment', async () => {
    const unlockPageUrl = 'https://example.com/unlock.html';
    const result = await buildSecurePayload(draft({ mode: 'link', unlockPageUrl }), 'M');

    expect(result.error).toBeNull();
    expect(result.payload.startsWith('https://example.com/unlock.html#v1.')).toBe(true);
    const [origin, fragment] = result.payload.split('#');
    expect(origin).toBe(unlockPageUrl);
    expect(fragment).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    // The plaintext and password never appear anywhere in the QR payload.
    expect(result.payload).not.toContain(SECRET);
    expect(result.payload).not.toContain(PASSWORD);
    expect(result.payload).not.toContain('omniqrsec%3A');

    const parsed = parseUnlockUrl(result.payload);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.unlockPageUrl).toBe(unlockPageUrl);
      expect(parsed.envelope.startsWith('omniqrsec:')).toBe(true);
      expect(await decryptStringDetailed(result.payload, PASSWORD)).toEqual({
        ok: true,
        text: SECRET,
      });
      expect(await decryptStringDetailed(parsed.envelope, PASSWORD)).toEqual({
        ok: true,
        text: SECRET,
      });
    }
  });

  it('accepts loopback HTTP only for local Mode A testing', async () => {
    const result = await buildSecurePayload(
      draft({ mode: 'link', unlockPageUrl: 'http://localhost:5173/unlock.html' }),
      'M',
    );

    expect(result.error).toBeNull();
    expect(result.payload.startsWith('http://localhost:5173/unlock.html#v1.')).toBe(true);
  });

  it('refuses invalid, insecure, or credential-bearing unlock URLs without encrypting', async () => {
    for (const unlockPageUrl of [
      'http://example.com/unlock.html',
      'https://user:secret@example.com/unlock.html',
      'javascript:alert(1)',
    ]) {
      const result = await buildSecurePayload(draft({ mode: 'link', unlockPageUrl }), 'M');
      expect(result.payload).toBe('');
      expect(result.error).toMatch(/unlock page URL|HTTPS/i);
      expect(result.error).not.toContain('secret');
    }
  });

  it('rejects mismatched or missing passwords before running Argon2id', async () => {
    const mismatch = await buildSecurePayload(
      draft({ password: 'one', confirmPassword: 'two' }),
      'M',
    );
    expect(mismatch).toEqual({ payload: '', error: 'Passwords do not match.' });

    const empty = await buildSecurePayload(draft({ password: '', confirmPassword: '' }), 'M');
    expect(empty.payload).toBe('');
    expect(empty.error).toBeNull();
  });

  it('refuses over-capacity content instead of truncating it', async () => {
    const huge = await buildSecurePayload(draft({ content: 'z'.repeat(3000) }), 'M');
    expect(huge.payload).toBe('');
    expect(huge.error).toMatch(/too long/i);
    expect(huge.error).toMatch(/No single QR code can hold more than 2,953 bytes/i);
  });

  it('Mode A payload byte count matches the exact produced QR payload', async () => {
    const values = draft({ mode: 'link', unlockPageUrl: 'https://example.com/unlock.html' });
    const sizes = securePayloadSizes(values);
    expect(sizes.unlockOriginError).toBeNull();

    const result = await buildSecurePayload(values, 'M');
    expect(result.error).toBeNull();
    expect(new TextEncoder().encode(result.payload).byteLength).toBe(
      sizes.unlockOrigin!.length + 4 + (sizes.envelopeBytes - 10),
    );
  });
});
