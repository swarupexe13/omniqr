import { describe, expect, it, beforeAll } from 'vitest';

import {
  ARGON2_PARAMS_PROD,
  ARGON2_PARAMS_TEST,
  buildUnlockUrl,
  decryptString,
  decryptStringDetailed,
  ENCRYPTED_MAGIC,
  encryptString,
  ENVELOPE_VERSION,
  extractEnvelopeFromInput,
  inspectUnlockOrigin,
  isEncryptedPayload,
  isLoopbackUrl,
  isUnlockUrl,
  parseEnvelope,
  parseUnlockUrl,
  setArgon2ParamsForTest,
} from '../src/secure';

beforeAll(() => {
  setArgon2ParamsForTest();
});

describe('secure.ts — OmniQR Secure encryption', () => {
  const password = 'correct-horse-battery-staple';
  const plaintext = 'https://example.com/secret-data';

  it('encrypts and decrypts a string round-trip', async () => {
    const encrypted = await encryptString(plaintext, password);
    expect(encrypted.startsWith(ENCRYPTED_MAGIC)).toBe(true);

    const decrypted = await decryptString(encrypted, password);
    expect(decrypted).toBe(plaintext);
  });

  it('fails to decrypt with wrong password', async () => {
    const encrypted = await encryptString(plaintext, password);
    const decrypted = await decryptString(encrypted, 'wrong-password');
    expect(decrypted).toBeNull();
  });

  it('fails to decrypt tampered ciphertext', async () => {
    const encrypted = await encryptString(plaintext, password);
    // Tamper with the base64url part (flip a bit in the ciphertext)
    const prefixLen = ENCRYPTED_MAGIC.length;
    const b64 = encrypted.slice(prefixLen);
    const binary = new Uint8Array(
      atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
        .split('')
        .map((c) => c.charCodeAt(0)),
    );
    // Flip a bit in the ciphertext area (after version+salt+nonce)
    const ciphertextStart = 1 + 16 + 12;
    if (binary.length > ciphertextStart) {
      binary[ciphertextStart]! ^= 0x01;
    }
    const tamperedB64 = btoa(String.fromCharCode(...binary))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
    const tampered = ENCRYPTED_MAGIC + tamperedB64;
    const decrypted = await decryptString(tampered, password);
    expect(decrypted).toBeNull();
  });

  it('returns null for non-encrypted input', async () => {
    const decrypted = await decryptString('https://example.com', password);
    expect(decrypted).toBeNull();
  });

  it('isEncryptedPayload detects encrypted envelopes', () => {
    expect(isEncryptedPayload('omniqrsec:abc123')).toBe(true);
    expect(isEncryptedPayload('https://example.com')).toBe(false);
    expect(isEncryptedPayload('WIFI:T:WPA;S:Test;;')).toBe(false);
    expect(isEncryptedPayload('')).toBe(false);
  });

  it('parseEnvelope rejects wrong version', () => {
    // Create a fake envelope with version 0xFF
    const fake = new Uint8Array([0xff, ...new Uint8Array(16 + 12 + 16)]);
    const b64 = btoa(String.fromCharCode(...fake))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
    expect(parseEnvelope(b64)).toBeNull();
  });

  it('parseEnvelope rejects too-short input', () => {
    expect(parseEnvelope('abc')).toBeNull();
  });

  it('uses correct production Argon2id parameters', () => {
    expect(ARGON2_PARAMS_PROD.t).toBe(3);
    expect(ARGON2_PARAMS_PROD.m).toBe(64 * 1024);
    expect(ARGON2_PARAMS_PROD.p).toBe(4);
  });

  it('uses faster test Argon2id parameters', () => {
    expect(ARGON2_PARAMS_TEST.t).toBe(1);
    expect(ARGON2_PARAMS_TEST.m).toBe(16 * 1024);
    expect(ARGON2_PARAMS_TEST.p).toBe(1);
  });

  it('produces different ciphertext each time (random salt/nonce)', async () => {
    const e1 = await encryptString(plaintext, password);
    const e2 = await encryptString(plaintext, password);
    expect(e1).not.toBe(e2);
    // Both should decrypt to the same plaintext
    expect(await decryptString(e1, password)).toBe(plaintext);
    expect(await decryptString(e2, password)).toBe(plaintext);
  });

  it('handles unicode payloads', async () => {
    const unicode = '🔐 Café ☕ — 测试 🌍';
    const encrypted = await encryptString(unicode, password);
    const decrypted = await decryptString(encrypted, password);
    expect(decrypted).toBe(unicode);
  });

  it('handles empty string payload', async () => {
    const encrypted = await encryptString('', password);
    const decrypted = await decryptString(encrypted, password);
    expect(decrypted).toBe('');
  });

  it('envelope contains version, salt, nonce, ciphertext, tag', async () => {
    const encrypted = await encryptString(plaintext, password);
    const b64 = encrypted.slice(ENCRYPTED_MAGIC.length);
    const envelope = parseEnvelope(b64);
    expect(envelope).not.toBeNull();
    expect(envelope!.version).toBe(ENVELOPE_VERSION);
    expect(envelope!.salt.length).toBe(16);
    expect(envelope!.nonce.length).toBe(12);
    expect(envelope!.ciphertext.length).toBeGreaterThan(0);
    expect(envelope!.tag.length).toBe(16);
  });

  describe('Mode A smartphone unlock links', () => {
    it('builds a fragment link that carries only the encrypted envelope', async () => {
      const encrypted = await encryptString(plaintext, password);
      const link = buildUnlockUrl(encrypted, 'https://omniqr.example.com/unlock.html');
      expect(link).toBe(
        `https://omniqr.example.com/unlock.html#v1.${encrypted.slice(ENCRYPTED_MAGIC.length)}`,
      );
      expect(link).not.toContain(plaintext);
      expect(link).not.toContain(password);

      const parsed = parseUnlockUrl(link);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.version).toBe(1);
        expect(parsed.unlockPageUrl).toBe('https://omniqr.example.com/unlock.html');
        expect(parsed.envelope).toBe(encrypted);
        expect(parsed.url).toBe(link);
      }
      expect(isUnlockUrl(link)).toBe(true);
    });

    it('accepts an absolute envelope too and normalises the origin', async () => {
      const encrypted = await encryptString('secret', password);
      const link = buildUnlockUrl(encrypted, 'https://example.com/path/unlock.html?x=1#old');
      expect(link.startsWith('https://example.com/path/unlock.html?x=1#v1.')).toBe(true);
      const parsed = parseUnlockUrl(link);
      expect(parsed.ok && parsed.envelope).toBe(encrypted);
    });

    it('requires HTTPS except for loopback hosts', () => {
      expect(inspectUnlockOrigin('http://example.com/unlock.html').valid).toBe(false);
      expect(inspectUnlockOrigin('ftp://example.com/unlock.html').valid).toBe(false);
      expect(inspectUnlockOrigin('https://user:pass@example.com/unlock.html').valid).toBe(false);
      expect(inspectUnlockOrigin('not a url').valid).toBe(false);
      expect(inspectUnlockOrigin('').valid).toBe(false);

      const local = inspectUnlockOrigin('http://localhost:5173/unlock.html');
      expect(local.valid).toBe(true);
      expect(local.isLoopback).toBe(true);
      expect(inspectUnlockOrigin('http://127.0.0.1:5173/unlock.html').isLoopback).toBe(true);
      expect(inspectUnlockOrigin('http://[::1]:5173/unlock.html').isLoopback).toBe(true);
      expect(isLoopbackUrl('http://localhost:5173/unlock.html')).toBe(true);
      expect(isLoopbackUrl('https://example.com/unlock.html')).toBe(false);
    });

    it('refuses to build a link with an insecure origin or malformed envelope', async () => {
      const encrypted = await encryptString(plaintext, password);
      expect(() => buildUnlockUrl(encrypted, 'http://example.com/unlock.html')).toThrow();
      expect(() =>
        buildUnlockUrl('omniqrsec:not-valid!!', 'https://example.com/unlock.html'),
      ).toThrow();
      expect(() => buildUnlockUrl('', 'https://example.com/unlock.html')).toThrow();
    });

    it('classifies malformed, unsupported, and unrelated links', async () => {
      expect(parseUnlockUrl('https://example.com/page')).toEqual({
        ok: false,
        reason: 'not-an-unlock-link',
      });
      expect(parseUnlockUrl('https://example.com/page#v2.abc')).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
      expect(parseUnlockUrl('https://example.com/page#v1.')).toEqual({
        ok: false,
        reason: 'malformed',
      });
      expect(parseUnlockUrl('https://example.com/page#v1.not*base64')).toEqual({
        ok: false,
        reason: 'malformed',
      });
      // Valid base64url but the first byte is not envelope version 1.
      expect(parseUnlockUrl('https://example.com/page#v1.AAAA')).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });

      const encrypted = await encryptString(plaintext, password);
      const body = encrypted.slice(ENCRYPTED_MAGIC.length);
      const wrongVersion = new Uint8Array([0x02, ...new Uint8Array(16 + 12 + 16)]);
      const wrongVersionBody = btoa(String.fromCharCode(...wrongVersion))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
      expect(parseUnlockUrl(`https://example.com/unlock.html#v1.${wrongVersionBody}`)).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
      expect(wrongVersionBody).not.toBe(body);
      expect(parseUnlockUrl(`#v1.${body}`).ok).toBe(false);
    });

    it('extracts envelopes from links, prefixed strings, and raw bodies', async () => {
      const encrypted = await encryptString(plaintext, password);
      const link = buildUnlockUrl(encrypted, 'https://example.com/unlock.html');
      expect(extractEnvelopeFromInput(link)).toBe(encrypted);
      expect(extractEnvelopeFromInput(`  ${encrypted}  `)).toBe(encrypted);
      expect(extractEnvelopeFromInput(encrypted.slice(ENCRYPTED_MAGIC.length))).toBe(encrypted);
      expect(extractEnvelopeFromInput('https://example.com')).toBeNull();
      expect(extractEnvelopeFromInput('hello world')).toBeNull();
      expect(extractEnvelopeFromInput('')).toBeNull();
      expect(extractEnvelopeFromInput('omniqrsec:')).toBeNull();
    });
  });

  describe('decryptStringDetailed', () => {
    it('decrypts an envelope and a Mode A unlock link', async () => {
      const text = 'Meet at 5 — पासवर्ड 🔐';
      const encrypted = await encryptString(text, password);
      expect(await decryptStringDetailed(encrypted, password)).toEqual({ ok: true, text });
      const link = buildUnlockUrl(encrypted, 'https://example.com/unlock.html');
      expect(await decryptStringDetailed(link, password)).toEqual({ ok: true, text });
      expect(
        await decryptStringDetailed(encrypted.slice(ENCRYPTED_MAGIC.length), password),
      ).toEqual({
        ok: true,
        text,
      });
    });

    it('reports wrong passwords and tampered ciphertext as authentication failures', async () => {
      const encrypted = await encryptString(plaintext, password);
      expect(await decryptStringDetailed(encrypted, 'wrong-password')).toEqual({
        ok: false,
        reason: 'authentication-failed',
      });

      const body = encrypted.slice(ENCRYPTED_MAGIC.length);
      const binary = new Uint8Array(
        atob(body.replace(/-/g, '+').replace(/_/g, '/'))
          .split('')
          .map((char) => char.charCodeAt(0)),
      );
      binary[1 + 16 + 12]! ^= 0x01;
      const tampered =
        ENCRYPTED_MAGIC +
        btoa(String.fromCharCode(...binary))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=/g, '');
      expect(await decryptStringDetailed(tampered, password)).toEqual({
        ok: false,
        reason: 'authentication-failed',
      });

      // Tampered tag as well.
      binary[binary.length - 1]! ^= 0x80;
      const tamperedTag =
        ENCRYPTED_MAGIC +
        btoa(String.fromCharCode(...binary))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=/g, '');
      expect(await decryptStringDetailed(tamperedTag, password)).toEqual({
        ok: false,
        reason: 'authentication-failed',
      });
    });

    it('distinguishes empty passwords and malformed inputs', async () => {
      const encrypted = await encryptString(plaintext, password);
      expect(await decryptStringDetailed(encrypted, '')).toEqual({
        ok: false,
        reason: 'empty-password',
      });
      expect(await decryptStringDetailed('', password)).toEqual({ ok: false, reason: 'malformed' });
      expect(await decryptStringDetailed('omniqrsec:', password)).toEqual({
        ok: false,
        reason: 'malformed',
      });
      expect(await decryptStringDetailed('omniqrsec:abc', password)).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
      expect(await decryptStringDetailed('omniqrsec:!!!!', password)).toEqual({
        ok: false,
        reason: 'malformed',
      });
      expect(await decryptStringDetailed('not an envelope', password)).toEqual({
        ok: false,
        reason: 'malformed',
      });
      expect(
        await decryptStringDetailed('https://example.com/unlock.html#v1.AAAA', password),
      ).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
      expect(
        await decryptStringDetailed('https://example.com/unlock.html#v2.AAAA', password),
      ).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
      expect(await decryptStringDetailed('https://example.com/unlock.html', password)).toEqual({
        ok: false,
        reason: 'malformed',
      });
    });

    it('reports unsupported envelope versions', async () => {
      const fake = new Uint8Array([0x09, ...new Uint8Array(16 + 12 + 16)]);
      const body = btoa(String.fromCharCode(...fake))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
      expect(await decryptStringDetailed(`${ENCRYPTED_MAGIC}${body}`, password)).toEqual({
        ok: false,
        reason: 'unsupported-version',
      });
    });
  });
});
