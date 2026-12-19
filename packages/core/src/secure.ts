/**
 * OmniQR Secure — versioned authenticated encryption envelope.
 *
 * This module provides offline encryption for QR payloads using AES-256-GCM
 * with Argon2id password-based key derivation. The format is designed to be
 * decoded by OmniQR-aware decoders only.
 *
 * Envelope format (v1):
 * ```
 * OMNIQRSEC1<version><salt><nonce><ciphertext><tag>
 * ```
 * - `OMNIQRSEC1` — 10-byte magic prefix identifying the format
 * - `version` — 1 byte (currently 0x01)
 * - `salt` — 16 bytes (Argon2id salt)
 * - `nonce` — 12 bytes (AES-GCM nonce)
 * - `ciphertext` — variable length (payload encrypted with AES-256-GCM)
 * - `tag` — 16 bytes (AES-GCM authentication tag, appended to ciphertext)
 *
 * All binary data is base64url-encoded (no padding) for QR compatibility.
 * The complete envelope is prefixed with `omniqrsec:` for schema detection.
 *
 * Security properties:
 * - Authenticated encryption (AES-256-GCM)
 * - Memory-hard key derivation (Argon2id, t=3, m=64MiB, p=4)
 * - Unique salt per encryption
 * - Unique nonce per encryption (random)
 * - Tamper-evident (authentication tag verified on decrypt)
 * - Wrong-password detection (auth tag fails)
 */

import { argon2id } from '@noble/hashes/argon2.js';
import { randomBytes } from '@noble/hashes/utils.js';

import { OmniQrError } from './errors';

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]!);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function decodeBase64Url(base64url: string): Uint8Array {
  if (!BASE64URL_PATTERN.test(base64url) || base64url.length % 4 === 1) {
    throw new Error('Invalid base64url');
  }
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padding = base64.length % 4;
  if (padding) {
    base64 += '='.repeat(4 - padding);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const ENCRYPTED_MAGIC = 'omniqrsec:';
export const ENCRYPTED_MAGIC_BYTES = new TextEncoder().encode(ENCRYPTED_MAGIC);
export const ENVELOPE_VERSION = 1;
export const SALT_LENGTH = 16;
export const NONCE_LENGTH = 12;
export const TAG_LENGTH = 16;
// Production Argon2id parameters (memory-hard)
export const ARGON2_PARAMS_PROD = {
  t: 3,
  m: 64 * 1024, // 64 MiB
  p: 4,
} as const;

// Test Argon2id parameters (fast)
export const ARGON2_PARAMS_TEST = {
  t: 1,
  m: 16 * 1024, // 16 MiB
  p: 1,
} as const;

// Active parameters (can be overridden in tests)
let activeArgon2Params: { readonly t: number; readonly m: number; readonly p: number } =
  ARGON2_PARAMS_PROD;

export function setArgon2ParamsForTest(): void {
  activeArgon2Params = ARGON2_PARAMS_TEST;
}

export function getArgon2Params(): { readonly t: number; readonly m: number; readonly p: number } {
  return activeArgon2Params;
}

export interface EncryptedEnvelope {
  readonly version: number;
  readonly salt: Uint8Array;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
  readonly tag: Uint8Array;
}

export interface EncryptOptions {
  readonly password: string;
  readonly payload: Uint8Array;
}

export interface DecryptOptions {
  readonly password: string;
  readonly envelope: EncryptedEnvelope;
}

/**
 * Derives an AES-256 key from a password using Argon2id.
 */
export async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const passwordBytes = new TextEncoder().encode(password);
  const params = getArgon2Params();
  const hash = await argon2id(passwordBytes, salt, {
    ...params,
    dkLen: 32, // 256 bits for AES-256
  });
  // hash is Uint8Array<ArrayBufferLike>, cast to Uint8Array<ArrayBuffer> for BufferSource
  return crypto.subtle.importKey(
    'raw',
    hash as Uint8Array<ArrayBuffer>,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a payload with a password using AES-256-GCM and Argon2id key derivation.
 * Returns the complete envelope as a base64url string (without the magic prefix).
 */
export async function encryptPayload(options: EncryptOptions): Promise<string> {
  const { password, payload } = options;

  // Generate random salt and nonce
  const salt = randomBytes(SALT_LENGTH) as Uint8Array<ArrayBuffer>;
  const nonce = randomBytes(NONCE_LENGTH) as Uint8Array<ArrayBuffer>;

  // Derive key and encrypt
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: TAG_LENGTH * 8 },
    key,
    payload as Uint8Array<ArrayBuffer>,
  );

  // Split ciphertext and tag (Web Crypto appends tag to ciphertext)
  const encryptedBytes = new Uint8Array(encrypted);
  const ciphertext = encryptedBytes.slice(0, -TAG_LENGTH);
  const tag = encryptedBytes.slice(-TAG_LENGTH);

  // Build envelope binary: version | salt | nonce | ciphertext | tag
  const envelope = new Uint8Array(1 + SALT_LENGTH + NONCE_LENGTH + ciphertext.length + TAG_LENGTH);
  envelope[0] = ENVELOPE_VERSION;
  envelope.set(salt, 1);
  envelope.set(nonce, 1 + SALT_LENGTH);
  envelope.set(ciphertext, 1 + SALT_LENGTH + NONCE_LENGTH);
  envelope.set(tag, 1 + SALT_LENGTH + NONCE_LENGTH + ciphertext.length);

  // Encode as base64url
  return encodeBase64Url(envelope);
}

/**
 * Parses an encrypted envelope from its base64url representation.
 * Returns null if the format is invalid.
 */
export function parseEnvelope(base64url: string): EncryptedEnvelope | null {
  try {
    const binary = decodeBase64Url(base64url);
    if (binary.length < 1 + SALT_LENGTH + NONCE_LENGTH + TAG_LENGTH) {
      return null;
    }
    if (binary[0] !== ENVELOPE_VERSION) {
      return null; // Unsupported version
    }

    const salt = binary.slice(1, 1 + SALT_LENGTH);
    const nonce = binary.slice(1 + SALT_LENGTH, 1 + SALT_LENGTH + NONCE_LENGTH);
    const ciphertextStart = 1 + SALT_LENGTH + NONCE_LENGTH;
    const ciphertextEnd = binary.length - TAG_LENGTH;
    const ciphertext = binary.slice(ciphertextStart, ciphertextEnd);
    const tag = binary.slice(ciphertextEnd);

    return { version: binary[0], salt, nonce, ciphertext, tag };
  } catch {
    return null;
  }
}

/**
 * Decrypts an envelope with a password.
 * Returns the decrypted payload or null if authentication fails (wrong password or tampered).
 */
export async function decryptPayload(options: DecryptOptions): Promise<Uint8Array | null> {
  const { password, envelope } = options;

  try {
    const key = await deriveKey(password, envelope.salt as Uint8Array<ArrayBuffer>);

    // Reconstruct ciphertext + tag for Web Crypto
    const ciphertextWithTag = new Uint8Array(envelope.ciphertext.length + TAG_LENGTH);
    ciphertextWithTag.set(envelope.ciphertext);
    ciphertextWithTag.set(envelope.tag, envelope.ciphertext.length);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: envelope.nonce as Uint8Array<ArrayBuffer>, tagLength: TAG_LENGTH * 8 },
      key,
      ciphertextWithTag as Uint8Array<ArrayBuffer>,
    );

    return new Uint8Array(decrypted);
  } catch {
    // Authentication failed (wrong password or tampered data)
    return null;
  }
}

/**
 * High-level encrypt: takes a string payload and password, returns the full
 * prefixed envelope string ready for QR encoding.
 */
export async function encryptString(payload: string, password: string): Promise<string> {
  const payloadBytes = new TextEncoder().encode(payload);
  const envelopeB64 = await encryptPayload({ password, payload: payloadBytes });
  return ENCRYPTED_MAGIC + envelopeB64;
}

/**
 * High-level decrypt: takes a full prefixed envelope string and password,
 * returns the decrypted string or null on failure.
 */
export async function decryptString(
  envelopeString: string,
  password: string,
): Promise<string | null> {
  if (!envelopeString.startsWith(ENCRYPTED_MAGIC)) {
    return null;
  }
  const base64url = envelopeString.slice(ENCRYPTED_MAGIC.length);
  const envelope = parseEnvelope(base64url);
  if (!envelope) {
    return null;
  }
  const decrypted = await decryptPayload({ password, envelope });
  if (!decrypted) {
    return null;
  }
  return new TextDecoder().decode(decrypted);
}

/**
 * Checks if a string appears to be an OmniQR Secure encrypted payload.
 */
export function isEncryptedPayload(value: string): boolean {
  return value.startsWith(ENCRYPTED_MAGIC);
}

/** Version prefix for the fragment carried by Mode A smartphone unlock links. */
export const UNLOCK_FRAGMENT_PREFIX = 'v1.';
export const DEFAULT_UNLOCK_PATH = '/unlock.html';

export interface UnlockOriginInfo {
  readonly valid: boolean;
  readonly normalizedUrl: string;
  readonly isLoopback: boolean;
  readonly error?: string;
}

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' || host === '::1' || host === '127.0.0.1' || host.endsWith('.localhost')
  );
}

/**
 * Validates and normalises a configured unlock-page URL. HTTPS is required for
 * remote hosts; plain HTTP is accepted only for loopback hosts (where the
 * browser itself is the decoder) and is reported as loopback so the UI can warn
 * that other devices cannot reach it.
 */
export function inspectUnlockOrigin(urlString: string): UnlockOriginInfo {
  const trimmed = urlString.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      error: 'Enter the HTTPS address where the OmniQR unlock page is hosted.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      error: 'Enter a complete unlock page URL, for example https://example.com/unlock.html.',
    };
  }

  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      error: 'The unlock page URL must not contain a username or password.',
    };
  }

  const loopback = isLoopbackHostname(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: loopback,
      error:
        'The unlock page URL must use HTTPS (plain HTTP is allowed only on this device for testing).',
    };
  }

  parsed.hash = '';
  return { valid: true, normalizedUrl: parsed.toString(), isLoopback: loopback };
}

export function isLoopbackUrl(urlString: string): boolean {
  return inspectUnlockOrigin(urlString).isLoopback;
}

function envelopeBody(envelopeString: string): string | null {
  const value = envelopeString.trim();
  const body = value.startsWith(ENCRYPTED_MAGIC) ? value.slice(ENCRYPTED_MAGIC.length) : value;
  if (body.length === 0 || !BASE64URL_PATTERN.test(body)) return null;
  return parseEnvelope(body) ? body : null;
}

/**
 * Builds a Mode A smartphone unlock link:
 * `${unlockPageUrl}#v1.<base64url envelope body>`.
 * The fragment never contains the plaintext or password, and browsers do not
 * send URL fragments to servers.
 */
export function buildUnlockUrl(envelopeString: string, unlockPageUrl: string): string {
  const origin = inspectUnlockOrigin(unlockPageUrl);
  if (!origin.valid) {
    throw new OmniQrError('INVALID_URL', origin.error ?? 'The unlock page URL is invalid.');
  }
  const body = envelopeBody(envelopeString);
  if (body === null) {
    throw new OmniQrError('INVALID_OPTIONS', 'The encrypted envelope is malformed.');
  }
  return `${origin.normalizedUrl}#${UNLOCK_FRAGMENT_PREFIX}${body}`;
}

export type UnlockUrlParseResult =
  | {
      readonly ok: true;
      readonly unlockPageUrl: string;
      readonly envelope: string;
      readonly body: string;
      readonly version: 1;
      readonly url: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'not-an-unlock-link' | 'unsupported-version' | 'malformed' | 'invalid-url';
    };

/** Parses and validates a Mode A smartphone unlock link without any network access. */
export function parseUnlockUrl(input: string): UnlockUrlParseResult {
  const trimmed = input.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'invalid-url' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'not-an-unlock-link' };
  }

  const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  if (hash.length === 0) return { ok: false, reason: 'not-an-unlock-link' };

  const versionMatch = /^(v\d+)\.(.*)$/.exec(hash);
  if (!versionMatch) return { ok: false, reason: 'not-an-unlock-link' };
  if (versionMatch[1] !== 'v1') return { ok: false, reason: 'unsupported-version' };

  const body = versionMatch[2] ?? '';
  if (body.length === 0 || !BASE64URL_PATTERN.test(body)) {
    return { ok: false, reason: 'malformed' };
  }

  let binary: Uint8Array;
  try {
    binary = decodeBase64Url(body);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (binary.length === 0) return { ok: false, reason: 'malformed' };
  if (binary[0] !== ENVELOPE_VERSION) return { ok: false, reason: 'unsupported-version' };
  if (parseEnvelope(body) === null) return { ok: false, reason: 'malformed' };

  const pageUrl = new URL(trimmed);
  pageUrl.hash = '';
  return {
    ok: true,
    unlockPageUrl: pageUrl.toString(),
    envelope: `${ENCRYPTED_MAGIC}${body}`,
    body,
    version: 1,
    url: trimmed,
  };
}

export function isUnlockUrl(value: string): boolean {
  return parseUnlockUrl(value).ok;
}

/**
 * Extracts an `omniqrsec:` envelope from a prefixed envelope, a raw base64url
 * envelope body, or a Mode A unlock link. Returns null when none is found.
 */
export function extractEnvelopeFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.startsWith(ENCRYPTED_MAGIC)) {
    const body = trimmed.slice(ENCRYPTED_MAGIC.length);
    return parseEnvelope(body) ? `${ENCRYPTED_MAGIC}${body}` : null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = parseUnlockUrl(trimmed);
    return parsed.ok ? parsed.envelope : null;
  }

  const body = envelopeBody(trimmed);
  return body ? `${ENCRYPTED_MAGIC}${body}` : null;
}

export type DecryptFailureReason =
  'malformed' | 'unsupported-version' | 'empty-password' | 'authentication-failed';

export type DecryptResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: DecryptFailureReason };

/**
 * Decrypts an envelope or Mode A unlock link and explains failures without
 * distinguishing a wrong password from tampered ciphertext (the GCM tag cannot
 * tell them apart, and saying so is honest).
 */
export async function decryptStringDetailed(
  input: string,
  password: string,
): Promise<DecryptResult> {
  const trimmed = input.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'malformed' };

  let envelopeString: string;

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = parseUnlockUrl(trimmed);
    if (!parsed.ok) {
      return {
        ok: false,
        reason: parsed.reason === 'unsupported-version' ? 'unsupported-version' : 'malformed',
      };
    }
    envelopeString = parsed.envelope;
  } else if (trimmed.startsWith(ENCRYPTED_MAGIC)) {
    const body = trimmed.slice(ENCRYPTED_MAGIC.length);
    if (body.length === 0 || !BASE64URL_PATTERN.test(body)) {
      return { ok: false, reason: 'malformed' };
    }
    let binary: Uint8Array;
    try {
      binary = decodeBase64Url(body);
    } catch {
      return { ok: false, reason: 'malformed' };
    }
    if (binary.length === 0) return { ok: false, reason: 'malformed' };
    if (binary[0] !== ENVELOPE_VERSION) return { ok: false, reason: 'unsupported-version' };
    envelopeString = trimmed;
  } else if (BASE64URL_PATTERN.test(trimmed)) {
    let binary: Uint8Array;
    try {
      binary = decodeBase64Url(trimmed);
    } catch {
      return { ok: false, reason: 'malformed' };
    }
    if (binary.length === 0) return { ok: false, reason: 'malformed' };
    if (binary[0] !== ENVELOPE_VERSION) return { ok: false, reason: 'unsupported-version' };
    envelopeString = `${ENCRYPTED_MAGIC}${trimmed}`;
  } else {
    return { ok: false, reason: 'malformed' };
  }

  if (parseEnvelope(envelopeString.slice(ENCRYPTED_MAGIC.length)) === null) {
    return { ok: false, reason: 'malformed' };
  }
  if (password.length === 0) {
    return { ok: false, reason: 'empty-password' };
  }

  const envelope = parseEnvelope(envelopeString.slice(ENCRYPTED_MAGIC.length));
  if (!envelope) return { ok: false, reason: 'malformed' };

  const decrypted = await decryptPayload({ password, envelope });
  if (!decrypted) return { ok: false, reason: 'authentication-failed' };

  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(decrypted) };
  } catch {
    return { ok: false, reason: 'malformed' };
  }
}
