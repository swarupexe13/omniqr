/**
 * Optional cloud authentication adapter for Supabase Auth (GoTrue REST API).
 *
 * This module is strictly opt-in: nothing here runs unless the build defines
 * `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. It uses plain `fetch` and
 * Web Crypto instead of adding an SDK dependency. No OmniQR data (history,
 * settings, profile, or vault) is ever sent to the cloud auth service; only
 * the credentials entered in the sign-in form are exchanged for a session.
 *
 * Every failure is surfaced as a typed error with a message that is safe to
 * show to the user. There are no simulated successes.
 */

export const CLOUD_SESSION_STORAGE_KEY = 'omniqr-cloud-session';
export const CLOUD_PKCE_STORAGE_KEY = 'omniqr-cloud-pkce';

const PKCE_MAX_AGE_MS = 10 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface CloudConfig {
  readonly configured: boolean;
  /** Normalised Supabase project URL without a trailing slash. */
  readonly url: string | null;
  readonly anonKey: string | null;
  /** Required environment variables that are absent. */
  readonly missing: readonly string[];
  /** Present environment variables whose values are rejected. */
  readonly invalid: readonly string[];
}

export interface CloudUser {
  readonly id: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
}

export interface CloudSession {
  readonly accessToken: string;
  readonly refreshToken: string | null;
  /** Unix epoch milliseconds, or null if the server did not state an expiry. */
  readonly expiresAt: number | null;
  readonly user: CloudUser;
}

export interface EmailOtpResult {
  readonly ok: true;
}

/** Typed authentication failure with a user-safe message. */
export class CloudAuthError extends Error {
  readonly status: number | null;
  readonly code: string | null;

  constructor(message: string, options: { status?: number | null; code?: string | null } = {}) {
    super(message);
    this.name = 'CloudAuthError';
    this.status = options.status ?? null;
    this.code = options.code ?? null;
  }
}

export type AuthCallbackResult =
  | { readonly kind: 'none' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'pkce-code'; readonly code: string };

function defaultEnv(): Record<string, unknown> {
  return {
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  };
}

function readEnvString(env: Record<string, unknown>, key: string): string | null {
  const value = env[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  );
}

/**
 * Reads and validates the cloud auth configuration. The Supabase URL must be
 * HTTPS (plain HTTP is accepted only for loopback development servers).
 */
export function getCloudConfig(env: Record<string, unknown> = defaultEnv()): CloudConfig {
  const missing: string[] = [];
  const invalid: string[] = [];

  const rawUrl = readEnvString(env, 'VITE_SUPABASE_URL');
  const rawKey = readEnvString(env, 'VITE_SUPABASE_ANON_KEY');
  let url: string | null = null;
  let anonKey: string | null = null;

  if (!rawUrl) {
    missing.push('VITE_SUPABASE_URL');
  } else {
    try {
      const parsed = new URL(rawUrl);
      const protocolOk =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname));
      if (!protocolOk) {
        invalid.push(
          'VITE_SUPABASE_URL (must be an https:// URL; http:// is allowed only on localhost)',
        );
      } else if (parsed.search || parsed.hash) {
        invalid.push('VITE_SUPABASE_URL (must not include a query string or fragment)');
      } else {
        url = rawUrl.replace(/\/+$/, '');
      }
    } catch {
      invalid.push('VITE_SUPABASE_URL (must be a valid URL)');
    }
  }

  if (!rawKey) {
    missing.push('VITE_SUPABASE_ANON_KEY');
  } else {
    anonKey = rawKey;
  }

  return {
    configured: url !== null && anonKey !== null && missing.length === 0 && invalid.length === 0,
    url,
    anonKey,
    missing,
    invalid,
  };
}

function requireConfigured(config: CloudConfig): {
  readonly url: string;
  readonly anonKey: string;
} {
  if (!config.configured || !config.url || !config.anonKey) {
    const missing = [...config.missing, ...config.invalid];
    throw new CloudAuthError(
      `Cloud sign-in is not configured in this build.${missing.length > 0 ? ` Missing or invalid: ${missing.join(', ')}.` : ''}`,
      { code: 'not_configured' },
    );
  }
  return { url: config.url, anonKey: config.anonKey };
}

// ---------------------------------------------------------------------------
// Session storage
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseStoredSession(value: unknown): CloudSession | null {
  if (!isRecord(value) || !isRecord(value.user)) return null;
  const { accessToken, refreshToken, expiresAt, user } = value;
  if (typeof accessToken !== 'string' || accessToken.length === 0) return null;
  if (!isNullableString(refreshToken)) return null;
  if (expiresAt !== null && (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt))) {
    return null;
  }
  if (typeof user.id !== 'string' || user.id.length === 0) return null;
  if (!isNullableString(user.email) || !isNullableString(user.displayName)) return null;
  if (!isNullableString(user.avatarUrl)) return null;
  return {
    accessToken,
    refreshToken,
    expiresAt,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
    },
  };
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function resolveSessionStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Loads the persisted cloud session, or null if absent or malformed. */
export function loadCloudSession(storage?: Storage): CloudSession | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(CLOUD_SESSION_STORAGE_KEY);
    if (!raw) return null;
    return parseStoredSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCloudSession(session: CloudSession, storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  target.setItem(CLOUD_SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearCloudSession(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(CLOUD_SESSION_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in restricted webviews; nothing to clear.
  }
}

/** True when the session has a known expiry in the past. */
export function isSessionExpired(session: CloudSession, now: number = Date.now()): boolean {
  return session.expiresAt !== null && session.expiresAt <= now;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

type JsonRecord = Record<string, unknown>;

async function readBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

function errorField(body: unknown, keys: readonly string[]): string | null {
  if (!isRecord(body)) return null;
  for (const key of keys) {
    const value = body[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return null;
}

interface RequestOptions {
  readonly method?: 'GET' | 'POST';
  readonly body?: unknown;
  readonly accessToken?: string;
  readonly fetchImpl?: FetchLike;
  readonly networkMessage: string;
  readonly fallbackMessage: string;
  readonly failureStatuses?: Readonly<Record<number, string>>;
}

async function requestJson(
  config: CloudConfig,
  path: string,
  options: RequestOptions,
): Promise<unknown> {
  const { url, anonKey } = requireConfigured(config);
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const headers: Record<string, string> = {
    apikey: anonKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  let response: Response;
  try {
    response = await fetchImpl(`${url}${path}`, {
      method: options.method ?? 'POST',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new CloudAuthError(options.networkMessage, { code: 'network_error' });
  }

  const payload = await readBody(response);
  if (!response.ok) {
    const serverMessage = errorField(payload, ['msg', 'error_description', 'message', 'error']);
    const code = errorField(payload, ['error_code', 'code']);
    const mapped = options.failureStatuses?.[response.status];
    throw new CloudAuthError(mapped ?? serverMessage ?? options.fallbackMessage, {
      status: response.status,
      code,
    });
  }
  return payload;
}

// ---------------------------------------------------------------------------
// Response mapping
// ---------------------------------------------------------------------------

function firstString(record: JsonRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return null;
}

/** Maps a GoTrue token response into the app's CloudSession shape. */
export function mapTokenResponse(payload: unknown, now: number = Date.now()): CloudSession | null {
  if (!isRecord(payload)) return null;
  const accessToken = payload.access_token;
  const user = payload.user;
  if (typeof accessToken !== 'string' || accessToken.length === 0) return null;
  if (!isRecord(user) || typeof user.id !== 'string' || user.id.length === 0) return null;

  const metadata = isRecord(user.user_metadata) ? user.user_metadata : {};
  const expiresAtSeconds = payload.expires_at;
  const expiresIn = payload.expires_in;
  let expiresAt: number | null = null;
  if (typeof expiresAtSeconds === 'number' && Number.isFinite(expiresAtSeconds)) {
    expiresAt = expiresAtSeconds * 1000;
  } else if (typeof expiresIn === 'number' && Number.isFinite(expiresIn)) {
    expiresAt = now + expiresIn * 1000;
  }

  return {
    accessToken,
    refreshToken:
      typeof payload.refresh_token === 'string' && payload.refresh_token.length > 0
        ? payload.refresh_token
        : null,
    expiresAt,
    user: {
      id: user.id,
      email: typeof user.email === 'string' && user.email.length > 0 ? user.email : null,
      displayName: firstString(metadata, ['full_name', 'name']),
      avatarUrl: firstString(metadata, ['avatar_url', 'picture']),
    },
  };
}

function mapSessionOrThrow(payload: unknown): CloudSession {
  const session = mapTokenResponse(payload);
  if (!session) {
    throw new CloudAuthError(
      'The cloud auth service returned an unexpected response. No session was created.',
      { code: 'unexpected_response' },
    );
  }
  return session;
}

// ---------------------------------------------------------------------------
// Email OTP
// ---------------------------------------------------------------------------

/** Basic client-side check; the server remains the authority on deliverability. */
export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

/**
 * Requests a one-time sign-in code by email. Resolves only when the auth
 * service accepts the request; delivery depends on the project's SMTP setup.
 */
export async function requestEmailOtp(
  config: CloudConfig,
  email: string,
  options: { readonly redirectTo?: string; readonly fetchImpl?: FetchLike } = {},
): Promise<EmailOtpResult> {
  requireConfigured(config);
  const trimmed = email.trim();
  if (!isValidEmail(trimmed)) {
    throw new CloudAuthError('Enter a valid email address, such as you@example.com.', {
      code: 'invalid_email',
    });
  }
  const body: Record<string, unknown> = { email: trimmed, create_user: true };
  if (options.redirectTo) body.redirect_to = options.redirectTo;

  await requestJson(config, '/auth/v1/otp', {
    body,
    fetchImpl: options.fetchImpl,
    networkMessage:
      'Could not reach the cloud auth service to request a code. Check your connection and try again.',
    fallbackMessage: 'The cloud auth service did not accept the sign-in code request.',
    failureStatuses: {
      429: 'Too many code requests. Wait a minute before trying again.',
    },
  });
  return { ok: true };
}

/**
 * Verifies an emailed sign-in code and persists the resulting session.
 * Wrong or expired codes surface the server's message or a clear fallback.
 */
export async function verifyEmailOtp(
  config: CloudConfig,
  email: string,
  token: string,
  options: { readonly fetchImpl?: FetchLike; readonly storage?: Storage } = {},
): Promise<CloudSession> {
  requireConfigured(config);
  const trimmedEmail = email.trim();
  const trimmedToken = token.trim();
  if (!isValidEmail(trimmedEmail)) {
    throw new CloudAuthError('Enter the email address that received the code.', {
      code: 'invalid_email',
    });
  }
  if (trimmedToken.length === 0) {
    throw new CloudAuthError('Enter the sign-in code from your email.', { code: 'empty_code' });
  }

  const payload = await requestJson(config, '/auth/v1/verify', {
    body: { type: 'email', email: trimmedEmail, token: trimmedToken },
    fetchImpl: options.fetchImpl,
    networkMessage:
      'Could not reach the cloud auth service to verify the code. Check your connection and try again.',
    fallbackMessage: 'That sign-in code could not be verified. Check the code and try again.',
    failureStatuses: {
      400: 'That sign-in code is invalid or has expired. Request a new code and try again.',
      401: 'That sign-in code is invalid or has expired. Request a new code and try again.',
      403: 'That sign-in code is invalid or has expired. Request a new code and try again.',
      429: 'Too many verification attempts. Wait a minute before trying again.',
    },
  });

  const session = mapSessionOrThrow(payload);
  saveCloudSession(session, options.storage);
  return session;
}

// ---------------------------------------------------------------------------
// Google OAuth (authorization code flow with PKCE)
// ---------------------------------------------------------------------------

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface PkcePair {
  readonly verifier: string;
  readonly challenge: string;
}

/** Generates a random PKCE verifier and its S256 challenge using Web Crypto. */
export async function createPkcePair(): Promise<PkcePair> {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!cryptoObj?.getRandomValues || !cryptoObj.subtle) {
    throw new CloudAuthError(
      'Secure sign-in is not available in this browser because Web Crypto is missing.',
      { code: 'crypto_unavailable' },
    );
  }
  const random = new Uint8Array(32);
  cryptoObj.getRandomValues(random);
  const verifier = base64UrlEncode(random);
  const digest = await cryptoObj.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) };
}

/** Builds the Supabase authorize URL. Exported for tests. */
export function buildGoogleAuthorizeUrl(
  config: CloudConfig,
  redirectTo: string,
  challenge: string,
): string {
  const { url } = requireConfigured(config);
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: redirectTo,
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  return `${url}/auth/v1/authorize?${params.toString()}`;
}

function defaultRedirectTo(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Starts Google sign-in: stores a PKCE verifier in session storage and returns
 * the authorize URL to navigate to. The redirect returns to the current page
 * with a `?code=...` parameter consumed by `consumeAuthCallback`.
 */
export async function startGoogleSignIn(
  config: CloudConfig,
  options: { readonly redirectTo?: string; readonly pkceStorage?: Storage } = {},
): Promise<string> {
  requireConfigured(config);
  const redirectTo = options.redirectTo ?? defaultRedirectTo();
  if (!redirectTo) {
    throw new CloudAuthError('Google sign-in needs a page URL to return to.', {
      code: 'missing_redirect',
    });
  }
  const storage = resolveSessionStorage(options.pkceStorage);
  if (!storage) {
    throw new CloudAuthError(
      'Google sign-in needs session storage, which is unavailable in this browser.',
      { code: 'storage_unavailable' },
    );
  }
  const { verifier, challenge } = await createPkcePair();
  storage.setItem(CLOUD_PKCE_STORAGE_KEY, JSON.stringify({ verifier, createdAt: Date.now() }));
  return buildGoogleAuthorizeUrl(config, redirectTo, challenge);
}

/**
 * Inspects a navigation callback URL for Supabase auth results. Returns the
 * PKCE authorization code or an honest error message.
 */
export function consumeAuthCallback(search: string, hash: string): AuthCallbackResult {
  const query = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const fragment = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);

  const error =
    query.get('error_description') ??
    fragment.get('error_description') ??
    query.get('error') ??
    fragment.get('error');
  if (error) {
    return { kind: 'error', message: `Sign-in was not completed: ${error}` };
  }

  const code = query.get('code') ?? fragment.get('code');
  if (code) return { kind: 'pkce-code', code };

  if (fragment.get('access_token')) {
    return {
      kind: 'error',
      message:
        'The auth service returned an unsupported token format. Start Google sign-in again from this page.',
    };
  }
  return { kind: 'none' };
}

interface PkceEntry {
  readonly verifier: string;
  readonly createdAt: number;
}

function readPkceEntry(storage: Storage, now: number): PkceEntry | null {
  try {
    const raw = storage.getItem(CLOUD_PKCE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const { verifier, createdAt } = parsed;
    if (typeof verifier !== 'string' || verifier.length === 0) return null;
    if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
    if (now - createdAt > PKCE_MAX_AGE_MS || createdAt > now + 60_000) return null;
    return { verifier, createdAt };
  } catch {
    return null;
  }
}

function clearPkceEntry(storage: Storage): void {
  try {
    storage.removeItem(CLOUD_PKCE_STORAGE_KEY);
  } catch {
    // Ignore storage failures; the entry will simply expire.
  }
}

/**
 * Completes Google sign-in by exchanging the PKCE code and stored verifier for
 * a session. The verifier is single-use and expires after ten minutes.
 */
export async function completeGoogleSignIn(
  config: CloudConfig,
  code: string,
  options: {
    readonly pkceStorage?: Storage;
    readonly storage?: Storage;
    readonly fetchImpl?: FetchLike;
    readonly now?: number;
  } = {},
): Promise<CloudSession> {
  requireConfigured(config);
  const trimmedCode = code.trim();
  if (trimmedCode.length === 0) {
    throw new CloudAuthError('The sign-in callback did not include an authorization code.', {
      code: 'missing_code',
    });
  }
  const storage = resolveSessionStorage(options.pkceStorage);
  const now = options.now ?? Date.now();
  const entry = storage ? readPkceEntry(storage, now) : null;
  if (!storage || !entry) {
    if (storage) clearPkceEntry(storage);
    throw new CloudAuthError(
      'The Google sign-in attempt expired or was started in another tab. Start Google sign-in again.',
      { code: 'pkce_expired' },
    );
  }

  let payload: unknown;
  try {
    payload = await requestJson(config, '/auth/v1/token?grant_type=pkce', {
      body: { auth_code: trimmedCode, code_verifier: entry.verifier },
      fetchImpl: options.fetchImpl,
      networkMessage:
        'Could not reach the cloud auth service to finish Google sign-in. Check your connection and try again.',
      fallbackMessage: 'Google sign-in could not be completed. Start the sign-in again.',
      failureStatuses: {
        400: 'The Google sign-in response expired or was already used. Start Google sign-in again.',
        401: 'The Google sign-in response could not be verified. Start Google sign-in again.',
        403: 'The Google sign-in response could not be verified. Start Google sign-in again.',
        429: 'Too many sign-in attempts. Wait a minute before trying again.',
      },
    });
  } catch (error) {
    // A network error is retryable with the same verifier; definitive server
    // rejections are not, so drop the stored verifier in that case.
    if (error instanceof CloudAuthError && error.code !== 'network_error') {
      clearPkceEntry(storage);
    }
    throw error;
  }

  clearPkceEntry(storage);
  const session = mapSessionOrThrow(payload);
  saveCloudSession(session, options.storage);
  return session;
}

// ---------------------------------------------------------------------------
// Session refresh and sign-out
// ---------------------------------------------------------------------------

/** Exchanges a refresh token for a fresh session and persists it. */
export async function refreshCloudSession(
  config: CloudConfig,
  session: CloudSession,
  options: { readonly fetchImpl?: FetchLike; readonly storage?: Storage } = {},
): Promise<CloudSession> {
  requireConfigured(config);
  if (!session.refreshToken) {
    throw new CloudAuthError('This cloud session cannot be refreshed. Sign in again.', {
      code: 'no_refresh_token',
      status: 401,
    });
  }
  const payload = await requestJson(config, '/auth/v1/token?grant_type=refresh_token', {
    body: { refresh_token: session.refreshToken },
    fetchImpl: options.fetchImpl,
    networkMessage:
      'Could not reach the cloud auth service to refresh the session. Check your connection and try again.',
    fallbackMessage: 'The cloud session could not be refreshed. Sign in again.',
    failureStatuses: {
      400: 'The cloud session expired. Sign in again.',
      401: 'The cloud session expired. Sign in again.',
      403: 'The cloud session expired. Sign in again.',
    },
  });
  const refreshed = mapSessionOrThrow(payload);
  saveCloudSession(refreshed, options.storage);
  return refreshed;
}

/**
 * Signs out locally and asks the auth service to revoke the session. The
 * local session is always cleared, even when the network request fails.
 */
export async function signOutCloud(
  config: CloudConfig,
  session: CloudSession | null,
  options: { readonly fetchImpl?: FetchLike; readonly storage?: Storage } = {},
): Promise<void> {
  try {
    if (config.configured && config.url && config.anonKey && session) {
      const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
      await fetchImpl(`${config.url}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
      });
    }
  } catch {
    // Signing out must still clear the local session when offline.
  } finally {
    clearCloudSession(options.storage);
  }
}
