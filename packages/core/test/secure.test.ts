import { describe, expect, it, beforeAll } from 'vitest';

import {
  encryptString,
  decryptString,
  parseEnvelope,
  isEncryptedPayload,
  setArgon2ParamsForTest,
  ENCRYPTED_MAGIC,
  ENVELOPE_VERSION,
  ARGON2_PARAMS_PROD,
  ARGON2_PARAMS_TEST,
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
});
