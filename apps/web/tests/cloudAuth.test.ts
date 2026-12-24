import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CLOUD_PKCE_STORAGE_KEY,
  CLOUD_SESSION_STORAGE_KEY,
  CloudAuthError,
  buildGoogleAuthorizeUrl,
  clearCloudSession,
  completeGoogleSignIn,
  consumeAuthCallback,
  createPkcePair,
  getCloudConfig,
  isSessionExpired,
  isValidEmail,
  loadCloudSession,
  mapTokenResponse,
  refreshCloudSession,
  requestEmailOtp,
  saveCloudSession,
  signOutCloud,
  startGoogleSignIn,
  verifyEmailOtp,
  type CloudConfig,
  type CloudSession,
  type FetchLike,
} from '../src/lib/cloudAuth';

const ENV: Record<string, unknown> = {
  VITE_SUPABASE_URL: 'https://project.supabase.co/',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
};

const CONFIG: CloudConfig = getCloudConfig(ENV);

const TOKEN_PAYLOAD = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_in: 3600,
  expires_at: 1_900_000_000,
  user: {
    id: 'user-1',
    email: 'ada@example.com',
    user_metadata: { full_name: 'Ada Lovelace', avatar_url: 'https://example.com/ada.png' },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSession(overrides: Partial<CloudSession> = {}): CloudSession {
  return {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: 1_900_000_000_000,
    user: {
      id: 'user-1',
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
      avatarUrl: null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getCloudConfig', () => {
  it('reports unconfigured builds without throwing', () => {
    const config = getCloudConfig({});
    expect(config).toEqual({
      configured: false,
      url: null,
      anonKey: null,
      missing: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'],
      invalid: [],
    });
    expect(
      getCloudConfig({ VITE_SUPABASE_URL: '   ', VITE_SUPABASE_ANON_KEY: '' }).missing,
    ).toEqual(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']);
  });

  it('accepts an https project URL and strips trailing slashes', () => {
    expect(getCloudConfig(ENV)).toEqual({
      configured: true,
      url: 'https://project.supabase.co',
      anonKey: 'anon-key',
      missing: [],
      invalid: [],
    });
  });

  it('allows plain http only on loopback hosts', () => {
    expect(
      getCloudConfig({
        VITE_SUPABASE_URL: 'http://localhost:54321',
        VITE_SUPABASE_ANON_KEY: 'anon-key',
      }).configured,
    ).toBe(true);
    expect(
      getCloudConfig({
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
        VITE_SUPABASE_ANON_KEY: 'anon-key',
      }).configured,
    ).toBe(true);

    const remote = getCloudConfig({
      VITE_SUPABASE_URL: 'http://project.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon-key',
    });
    expect(remote.configured).toBe(false);
    expect(remote.url).toBeNull();
    expect(remote.invalid[0]).toMatch(/https/i);
  });

  it('rejects malformed URLs and URLs with query strings or fragments', () => {
    const malformed = getCloudConfig({
      VITE_SUPABASE_URL: 'not a url',
      VITE_SUPABASE_ANON_KEY: 'anon-key',
    });
    expect(malformed.configured).toBe(false);
    expect(malformed.invalid).toHaveLength(1);

    const withQuery = getCloudConfig({
      VITE_SUPABASE_URL: 'https://project.supabase.co?x=1',
      VITE_SUPABASE_ANON_KEY: 'anon-key',
    });
    expect(withQuery.configured).toBe(false);
    expect(withQuery.invalid[0]).toMatch(/query string/i);
  });
});

describe('unconfigured guard', () => {
  it('refuses network calls and reports what is missing', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const unconfigured = getCloudConfig({});
    await expect(
      requestEmailOtp(unconfigured, 'ada@example.com', { fetchImpl }),
    ).rejects.toMatchObject({
      name: 'CloudAuthError',
      code: 'not_configured',
    });
    await expect(requestEmailOtp(unconfigured, 'ada@example.com', { fetchImpl })).rejects.toThrow(
      /VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY/,
    );
    await expect(
      verifyEmailOtp(unconfigured, 'ada@example.com', '123456', { fetchImpl }),
    ).rejects.toBeInstanceOf(CloudAuthError);
    await expect(
      startGoogleSignIn(unconfigured, { pkceStorage: window.sessionStorage }),
    ).rejects.toMatchObject({ code: 'not_configured' });
    await expect(completeGoogleSignIn(unconfigured, 'code', { fetchImpl })).rejects.toMatchObject({
      code: 'not_configured',
    });
    await expect(
      refreshCloudSession(unconfigured, makeSession(), { fetchImpl }),
    ).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('email OTP', () => {
  it('validates email addresses locally', () => {
    expect(isValidEmail('ada@example.com')).toBe(true);
    expect(isValidEmail(' ada@example.com ')).toBe(true);
    expect(isValidEmail('ada@example')).toBe(false);
    expect(isValidEmail('ada@example.com ')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('rejects an invalid email before calling the network', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    await expect(requestEmailOtp(CONFIG, 'not-an-email', { fetchImpl })).rejects.toMatchObject({
      code: 'invalid_email',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('requests a sign-in code with the anon key header and JSON body', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(jsonResponse({}, 200));
    const result = await requestEmailOtp(CONFIG, '  ada@example.com ', {
      fetchImpl,
      redirectTo: 'https://omniqr.example/',
    });

    expect(result).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://project.supabase.co/auth/v1/otp');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      apikey: 'anon-key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      email: 'ada@example.com',
      create_user: true,
      redirect_to: 'https://omniqr.example/',
    });
  });

  it('surfaces the server message for rejected requests', async () => {
    const fetchImpl = vi
      .fn<FetchLike>()
      .mockResolvedValue(jsonResponse({ msg: 'Email signups are disabled' }, 422));
    const error = await requestEmailOtp(CONFIG, 'ada@example.com', { fetchImpl }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(CloudAuthError);
    expect((error as CloudAuthError).message).toBe('Email signups are disabled');
    expect((error as CloudAuthError).status).toBe(422);
  });

  it('maps rate limiting and network failures to clear messages', async () => {
    const limited = vi.fn<FetchLike>().mockResolvedValue(jsonResponse({ msg: 'rate limit' }, 429));
    await expect(
      requestEmailOtp(CONFIG, 'ada@example.com', { fetchImpl: limited }),
    ).rejects.toThrow(/Too many code requests/);

    const offline = vi.fn<FetchLike>().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      requestEmailOtp(CONFIG, 'ada@example.com', { fetchImpl: offline }),
    ).rejects.toMatchObject({ code: 'network_error' });
  });

  it('verifies a code, maps the session, and persists it', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(jsonResponse(TOKEN_PAYLOAD, 200));
    const session = await verifyEmailOtp(CONFIG, 'ada@example.com', ' 123456 ', {
      fetchImpl,
      storage: window.localStorage,
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://project.supabase.co/auth/v1/verify');
    expect(JSON.parse(String(init?.body))).toEqual({
      type: 'email',
      email: 'ada@example.com',
      token: '123456',
    });
    expect(session).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 1_900_000_000_000,
      user: {
        id: 'user-1',
        email: 'ada@example.com',
        displayName: 'Ada Lovelace',
        avatarUrl: 'https://example.com/ada.png',
      },
    });
    expect(loadCloudSession(window.localStorage)).toEqual(session);
    expect(window.localStorage.getItem(CLOUD_SESSION_STORAGE_KEY)).toContain('access-1');
  });

  it('rejects empty codes and maps invalid or expired code responses', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    await expect(
      verifyEmailOtp(CONFIG, 'ada@example.com', '  ', { fetchImpl }),
    ).rejects.toMatchObject({ code: 'empty_code' });
    expect(fetchImpl).not.toHaveBeenCalled();

    fetchImpl.mockResolvedValue(
      jsonResponse({ code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403),
    );
    await expect(
      verifyEmailOtp(CONFIG, 'ada@example.com', '000000', { fetchImpl }),
    ).rejects.toThrow(/invalid or has expired/i);
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('does not fabricate a session when the response is unexpected', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(jsonResponse({ ok: true }, 200));
    await expect(
      verifyEmailOtp(CONFIG, 'ada@example.com', '123456', {
        fetchImpl,
        storage: window.localStorage,
      }),
    ).rejects.toMatchObject({ code: 'unexpected_response' });
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });
});

describe('session helpers', () => {
  it('round-trips a valid session and ignores malformed stored data', () => {
    const session = makeSession();
    saveCloudSession(session, window.localStorage);
    expect(loadCloudSession(window.localStorage)).toEqual(session);

    window.localStorage.setItem(CLOUD_SESSION_STORAGE_KEY, '{not json');
    expect(loadCloudSession(window.localStorage)).toBeNull();

    window.localStorage.setItem(
      CLOUD_SESSION_STORAGE_KEY,
      JSON.stringify({ accessToken: '', user: { id: 'x' } }),
    );
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('clears sessions', () => {
    saveCloudSession(makeSession(), window.localStorage);
    clearCloudSession(window.localStorage);
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('detects expired sessions using expiresAt', () => {
    expect(isSessionExpired(makeSession({ expiresAt: 1_000 }), 1_000)).toBe(true);
    expect(isSessionExpired(makeSession({ expiresAt: 1_001 }), 1_000)).toBe(false);
    expect(isSessionExpired(makeSession({ expiresAt: null }), 9_999_999)).toBe(false);
  });

  it('maps token responses and rejects incomplete ones', () => {
    expect(mapTokenResponse(null)).toBeNull();
    expect(mapTokenResponse({ access_token: 'a' })).toBeNull();
    expect(mapTokenResponse({ access_token: 'a', user: {} })).toBeNull();

    const fromExpiresIn = mapTokenResponse(
      {
        access_token: 'a',
        expires_in: 60,
        user: { id: 'u', email: null, user_metadata: {} },
      },
      5_000,
    );
    expect(fromExpiresIn).toEqual({
      accessToken: 'a',
      refreshToken: null,
      expiresAt: 65_000,
      user: { id: 'u', email: null, displayName: null, avatarUrl: null },
    });
  });
});

describe('Google sign-in with PKCE', () => {
  function base64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  it('creates a random verifier and matching S256 challenge', async () => {
    const first = await createPkcePair();
    const second = await createPkcePair();
    expect(first.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.verifier).not.toBe(second.verifier);
    expect(first.challenge).not.toBe(second.challenge);

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(first.verifier));
    expect(first.challenge).toBe(base64Url(new Uint8Array(digest)));
  });

  it('builds the authorize URL with provider, redirect, and challenge', () => {
    const url = new URL(
      buildGoogleAuthorizeUrl(CONFIG, 'https://omniqr.example/studio?x=1', 'challenge-1'),
    );
    expect(`${url.origin}${url.pathname}`).toBe('https://project.supabase.co/auth/v1/authorize');
    expect(url.searchParams.get('provider')).toBe('google');
    expect(url.searchParams.get('redirect_to')).toBe('https://omniqr.example/studio?x=1');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-1');
    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
  });

  it('stores a verifier on start and exchanges the code exactly once', async () => {
    const pkceStorage = window.sessionStorage;
    const authorizeUrl = await startGoogleSignIn(CONFIG, {
      redirectTo: 'https://omniqr.example/',
      pkceStorage,
    });
    expect(authorizeUrl).toContain('https://project.supabase.co/auth/v1/authorize?');
    const stored = JSON.parse(pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY) ?? '{}') as {
      verifier?: string;
      createdAt?: number;
    };
    expect(stored.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(typeof stored.createdAt).toBe('number');

    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(jsonResponse(TOKEN_PAYLOAD, 200));
    const session = await completeGoogleSignIn(CONFIG, 'auth-code-1', {
      pkceStorage,
      fetchImpl,
      storage: window.localStorage,
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://project.supabase.co/auth/v1/token?grant_type=pkce');
    expect(JSON.parse(String(init?.body))).toEqual({
      auth_code: 'auth-code-1',
      code_verifier: stored.verifier,
    });
    expect(session.accessToken).toBe('access-1');
    expect(loadCloudSession(window.localStorage)).toEqual(session);
    expect(pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY)).toBeNull();

    // Replaying the same code must fail because the verifier was consumed.
    const replayFetch = vi.fn<FetchLike>();
    await expect(
      completeGoogleSignIn(CONFIG, 'auth-code-1', { pkceStorage, fetchImpl: replayFetch }),
    ).rejects.toMatchObject({ code: 'pkce_expired' });
    expect(replayFetch).not.toHaveBeenCalled();
  });

  it('rejects expired or missing PKCE attempts', async () => {
    const pkceStorage = window.sessionStorage;
    window.sessionStorage.setItem(
      CLOUD_PKCE_STORAGE_KEY,
      JSON.stringify({ verifier: 'old-verifier', createdAt: 1_000 }),
    );
    const fetchImpl = vi.fn<FetchLike>();
    await expect(
      completeGoogleSignIn(CONFIG, 'code', {
        pkceStorage,
        fetchImpl,
        now: 1_000 + 11 * 60 * 1000,
      }),
    ).rejects.toMatchObject({ code: 'pkce_expired' });
    expect(pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('keeps the verifier on network errors but clears it on server rejection', async () => {
    const pkceStorage = window.sessionStorage;
    await startGoogleSignIn(CONFIG, { redirectTo: 'https://omniqr.example/', pkceStorage });
    const before = pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY);
    expect(before).not.toBeNull();

    const offline = vi.fn<FetchLike>().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      completeGoogleSignIn(CONFIG, 'code', { pkceStorage, fetchImpl: offline }),
    ).rejects.toMatchObject({ code: 'network_error' });
    expect(pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY)).toBe(before);

    const rejected = vi
      .fn<FetchLike>()
      .mockResolvedValue(jsonResponse({ error_description: 'invalid grant' }, 400));
    await expect(
      completeGoogleSignIn(CONFIG, 'code', { pkceStorage, fetchImpl: rejected }),
    ).rejects.toThrow(/expired or was already used/i);
    expect(pkceStorage.getItem(CLOUD_PKCE_STORAGE_KEY)).toBeNull();
  });

  it('parses auth callbacks honestly', () => {
    expect(consumeAuthCallback('', '')).toEqual({ kind: 'none' });
    expect(consumeAuthCallback('?code=abc123', '')).toEqual({ kind: 'pkce-code', code: 'abc123' });
    expect(consumeAuthCallback('', '#code=hash-code')).toEqual({
      kind: 'pkce-code',
      code: 'hash-code',
    });
    expect(
      consumeAuthCallback('?error=access_denied&error_description=User+denied+access', ''),
    ).toEqual({ kind: 'error', message: 'Sign-in was not completed: User denied access' });
    expect(consumeAuthCallback('', '#error=server_error')).toEqual({
      kind: 'error',
      message: 'Sign-in was not completed: server_error',
    });
    const unsupported = consumeAuthCallback('', '#access_token=abc&refresh_token=def');
    expect(unsupported.kind).toBe('error');
    if (unsupported.kind === 'error') {
      expect(unsupported.message).toMatch(/unsupported token format/i);
    }
  });
});

describe('refresh and sign-out', () => {
  it('refreshes with the stored refresh token and persists the new session', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(
      jsonResponse(
        {
          ...TOKEN_PAYLOAD,
          access_token: 'access-2',
          refresh_token: 'refresh-2',
        },
        200,
      ),
    );
    const refreshed = await refreshCloudSession(CONFIG, makeSession(), {
      fetchImpl,
      storage: window.localStorage,
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://project.supabase.co/auth/v1/token?grant_type=refresh_token');
    expect(JSON.parse(String(init?.body))).toEqual({ refresh_token: 'refresh-1' });
    expect(refreshed.accessToken).toBe('access-2');
    expect(refreshed.refreshToken).toBe('refresh-2');
    expect(loadCloudSession(window.localStorage)).toEqual(refreshed);
  });

  it('requires a refresh token and reports expired refresh attempts', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    await expect(
      refreshCloudSession(CONFIG, makeSession({ refreshToken: null }), { fetchImpl }),
    ).rejects.toMatchObject({ code: 'no_refresh_token' });
    expect(fetchImpl).not.toHaveBeenCalled();

    fetchImpl.mockResolvedValue(jsonResponse({ error: 'invalid_grant' }, 400));
    await expect(refreshCloudSession(CONFIG, makeSession(), { fetchImpl })).rejects.toThrow(
      /expired/i,
    );
  });

  it('signs out with the bearer token and clears the local session', async () => {
    saveCloudSession(makeSession(), window.localStorage);
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(new Response(null, { status: 204 }));

    await signOutCloud(CONFIG, makeSession(), {
      fetchImpl,
      storage: window.localStorage,
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://project.supabase.co/auth/v1/logout');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      apikey: 'anon-key',
      Authorization: 'Bearer access-1',
    });
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('still clears the local session when sign-out cannot reach the server', async () => {
    saveCloudSession(makeSession(), window.localStorage);
    const fetchImpl = vi.fn<FetchLike>().mockRejectedValue(new TypeError('offline'));
    await signOutCloud(CONFIG, makeSession(), {
      fetchImpl,
      storage: window.localStorage,
    });
    expect(loadCloudSession(window.localStorage)).toBeNull();

    const unusedFetch = vi.fn<FetchLike>();
    await signOutCloud(getCloudConfig({}), makeSession(), {
      fetchImpl: unusedFetch,
      storage: window.localStorage,
    });
    expect(unusedFetch).not.toHaveBeenCalled();
  });
});
