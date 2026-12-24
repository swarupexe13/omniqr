import {
  DEFAULT_SETTINGS,
  addHistoryEntry,
  countHistory,
  getProfile,
  getSettings,
  getVaultRecord,
  queryHistory,
  saveProfile,
  saveSettings,
  saveVaultFromLibrary,
  setArgon2ParamsForTest,
} from '@omniqr/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fakeIndexedDB from 'fake-indexeddb';
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountView } from '../src/components/AccountView';
import {
  CLOUD_PKCE_STORAGE_KEY,
  CLOUD_SESSION_STORAGE_KEY,
  getCloudConfig,
  loadCloudSession,
  saveCloudSession,
  startGoogleSignIn,
} from '../src/lib/cloudAuth';
import {
  DRAFT_STORAGE_KEY,
  dismissOnboarding,
  isOnboardingDismissed,
  loadDraft,
  saveDraft,
} from '../src/lib/draft';

globalThis.indexedDB = fakeIndexedDB;

const { triggerDownloadMock, eraseAllLocalDataMock } = vi.hoisted(() => ({
  triggerDownloadMock: vi.fn(),
  eraseAllLocalDataMock: vi.fn(),
}));

vi.mock('@omniqr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@omniqr/core')>();
  eraseAllLocalDataMock.mockImplementation(actual.eraseAllLocalData);
  return { ...actual, eraseAllLocalData: eraseAllLocalDataMock };
});

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return { ...actual, triggerDownload: triggerDownloadMock };
});

const originalConfirm = window.confirm;

function stubConfirm(value: boolean): void {
  Object.defineProperty(window, 'confirm', { configurable: true, value: vi.fn(() => value) });
}

async function readBlob(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function lastDownload(): Promise<{ readonly blob: Blob; readonly filename: string }> {
  const call = triggerDownloadMock.mock.calls.at(-1);
  expect(call).toBeDefined();
  const [blob, filename] = call as [Blob, string];
  return { blob, filename };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const TOKEN_PAYLOAD = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_in: 3600,
  expires_at: 4_000_000_000,
  user: {
    id: 'user-1',
    email: 'ada@example.com',
    user_metadata: { full_name: 'Ada Lovelace' },
  },
};

function makeEntry(
  overrides: Partial<Parameters<typeof addHistoryEntry>[0]> = {},
): Parameters<typeof addHistoryEntry>[0] {
  return {
    payload: 'first-payload',
    mode: 'text',
    errorCorrectionLevel: 'M',
    exportSize: 1024,
    exportFormat: 'png',
    tags: [],
    favourite: false,
    source: 'generator',
    ...overrides,
  };
}

async function renderAccount() {
  const onClose = vi.fn();
  const onSettingsChange = vi.fn();
  const onDataErased = vi.fn();
  const view = render(
    <AccountView
      onClose={onClose}
      onSettingsChange={onSettingsChange}
      onDataErased={onDataErased}
    />,
  );
  await screen.findByLabelText('Display name');
  return { ...view, onClose, onSettingsChange, onDataErased };
}

function section(name: RegExp): HTMLElement {
  return screen.getByRole('region', { name });
}

async function expectAlert(pattern: RegExp, scope: HTMLElement = document.body): Promise<void> {
  await waitFor(() => {
    const alerts = within(scope).queryAllByRole('alert');
    expect(alerts.some((alert) => pattern.test(alert.textContent ?? ''))).toBe(true);
  });
}

async function expectStatus(pattern: RegExp, scope: HTMLElement = document.body): Promise<void> {
  await waitFor(() => {
    const statuses = within(scope).queryAllByRole('status');
    expect(statuses.some((status) => pattern.test(status.textContent ?? ''))).toBe(true);
  });
}

beforeAll(() => {
  setArgon2ParamsForTest();
});

beforeEach(async () => {
  stubConfirm(true);
  triggerDownloadMock.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  await eraseAllLocalDataMock();
});

afterEach(() => {
  Object.defineProperty(window, 'confirm', { configurable: true, value: originalConfirm });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('AccountView local profile', () => {
  it('renders the local workspace sections and honestly reports unconfigured cloud auth', async () => {
    const { onClose } = await renderAccount();

    expect(screen.getByRole('heading', { name: 'Account & vault' })).toBeTruthy();
    expect(section(/local profile/i)).toBeTruthy();
    expect(section(/private vault/i)).toBeTruthy();
    expect(section(/cloud account/i)).toBeTruthy();
    expect(section(/your data/i)).toBeTruthy();

    const vault = section(/private vault/i);
    expect(within(vault).getByText('No vault yet')).toBeTruthy();
    expect(within(vault).getByText(/0 entries in the plain-text library/)).toBeTruthy();

    const cloud = section(/cloud account/i);
    expect(within(cloud).getByText('Not configured')).toBeTruthy();
    expect(within(cloud).getByText(/VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY/)).toBeTruthy();
    expect(within(cloud).queryByRole('button', { name: /send sign-in code/i })).toBeNull();
    expect(within(cloud).queryByRole('button', { name: /continue with google/i })).toBeNull();
    expect(within(cloud).getByText(/Cloud sync is not implemented yet/i)).toBeTruthy();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Close account and vault' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('saves, updates, and removes a display name in local storage', async () => {
    const user = userEvent.setup();
    await renderAccount();
    const profileSection = section(/local profile/i);

    await user.type(within(profileSection).getByLabelText('Display name'), '  Ada Lovelace  ');
    await user.click(within(profileSection).getByRole('button', { name: 'Save name' }));
    await expectStatus(/Display name saved in this browser/i, profileSection);

    const saved = await getProfile();
    expect(saved?.displayName).toBe('Ada Lovelace');
    expect((within(profileSection).getByLabelText('Display name') as HTMLInputElement).value).toBe(
      'Ada Lovelace',
    );
    expect(within(profileSection).getByRole('button', { name: 'Update name' })).toBeTruthy();

    const input = within(profileSection).getByLabelText('Display name');
    await user.clear(input);
    await user.type(input, 'Grace Hopper');
    await user.click(within(profileSection).getByRole('button', { name: 'Update name' }));
    await expectStatus(/Display name saved in this browser/i, profileSection);
    const updated = await getProfile();
    expect(updated?.displayName).toBe('Grace Hopper');
    expect(updated?.createdAt).toBe(saved?.createdAt);

    await user.click(within(profileSection).getByRole('button', { name: 'Remove' }));
    await expectStatus(/Display name removed from this browser/i, profileSection);
    expect(await getProfile()).toBeNull();
    expect((within(profileSection).getByLabelText('Display name') as HTMLInputElement).value).toBe(
      '',
    );
    expect(within(profileSection).getByRole('button', { name: 'Save name' })).toBeTruthy();
  });

  it('rejects an empty display name locally', async () => {
    const user = userEvent.setup();
    await renderAccount();
    const profileSection = section(/local profile/i);

    await user.click(within(profileSection).getByRole('button', { name: 'Save name' }));
    await expectAlert(/Enter a display name first/i, profileSection);
    expect(await getProfile()).toBeNull();
  });
});

describe('AccountView private vault', () => {
  it('validates passphrase length and confirmation before saving', async () => {
    const user = userEvent.setup();
    await renderAccount();
    const vault = section(/private vault/i);

    await user.type(within(vault).getByLabelText('New vault passphrase'), 'short');
    await user.type(within(vault).getByLabelText('Confirm passphrase'), 'short');
    await user.click(within(vault).getByRole('button', { name: 'Encrypt library into vault' }));
    await expectAlert(/at least 8 characters/i, vault);
    expect(await getVaultRecord()).toBeNull();

    await user.clear(within(vault).getByLabelText('New vault passphrase'));
    await user.clear(within(vault).getByLabelText('Confirm passphrase'));
    await user.type(within(vault).getByLabelText('New vault passphrase'), 'long-enough-pass');
    await user.type(within(vault).getByLabelText('Confirm passphrase'), 'different-pass');
    await user.click(within(vault).getByRole('button', { name: 'Encrypt library into vault' }));
    await expectAlert(/do not match/i, vault);
    expect(await getVaultRecord()).toBeNull();
  });

  it('encrypts the library in place, unlocks with the right passphrase, and locks again', async () => {
    await addHistoryEntry(makeEntry({ payload: 'top-secret-payload' }));
    await saveSettings({ theme: 'dark' });
    await saveProfile({ displayName: 'Ada' });
    const user = userEvent.setup();
    await renderAccount();
    const vault = section(/private vault/i);

    expect(within(vault).getByText(/1 entry in the plain-text library/)).toBeTruthy();
    await user.type(within(vault).getByLabelText('New vault passphrase'), 'vault-pass-123');
    await user.type(within(vault).getByLabelText('Confirm passphrase'), 'vault-pass-123');
    await user.click(within(vault).getByRole('button', { name: 'Encrypt library into vault' }));

    await expectStatus(/Vault saved with 1 entry\. Your library was left in place/i, vault);
    const record = await getVaultRecord();
    expect(record).not.toBeNull();
    expect(record?.entryCount).toBe(1);
    expect(record?.envelope).not.toContain('top-secret-payload');
    expect(await countHistory()).toBe(1);
    expect(within(vault).getByText('Vault saved')).toBeTruthy();
    expect(within(vault).getByText(/1 entry encrypted/)).toBeTruthy();
    expect(within(vault).getByLabelText('Load encrypted vault backup file')).toBeTruthy();

    // Wrong passphrase is rejected without unlocking.
    await user.type(within(vault).getByLabelText('Vault passphrase'), 'wrong-pass-999');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectAlert(/could not unlock the vault/i, vault);
    expect(within(vault).queryByRole('button', { name: 'Restore to library' })).toBeNull();

    // Right passphrase unlocks and exposes the snapshot summary.
    await user.clear(within(vault).getByLabelText('Vault passphrase'));
    await user.type(within(vault).getByLabelText('Vault passphrase'), 'vault-pass-123');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectStatus(/Vault unlocked \(1 entry\)/i, vault);
    expect(within(vault).getByText('Vault unlocked')).toBeTruthy();
    expect(within(vault).getByText(/profile “Ada”/)).toBeTruthy();
    expect(within(vault).getByRole('button', { name: 'Restore to library' })).toBeTruthy();

    // Locking clears the decrypted snapshot from the view.
    await user.click(within(vault).getByRole('button', { name: 'Lock' }));
    await expectStatus(/Vault locked/i, vault);
    expect(within(vault).queryByText('Vault unlocked')).toBeNull();
    expect((within(vault).getByLabelText('Vault passphrase') as HTMLInputElement).value).toBe('');
  });

  it('migrates plain-text history into the vault and restores it idempotently', async () => {
    const first = await addHistoryEntry(
      makeEntry({ payload: 'first-secret', label: 'First', tags: ['work'] }),
    );
    const second = await addHistoryEntry(
      makeEntry({ payload: 'second-secret', favourite: true, source: 'scanner' }),
    );
    await saveSettings({ theme: 'dark', confirmBeforeExport: true });
    await saveProfile({ displayName: 'Ada' });
    const user = userEvent.setup();
    const { onSettingsChange } = await renderAccount();
    const vault = section(/private vault/i);

    await user.click(
      within(vault).getByRole('checkbox', { name: /remove plain-text history after saving/i }),
    );
    await user.type(within(vault).getByLabelText('New vault passphrase'), 'migrate-pass-1');
    await user.type(within(vault).getByLabelText('Confirm passphrase'), 'migrate-pass-1');
    await user.click(within(vault).getByRole('button', { name: 'Encrypt library into vault' }));

    await expectStatus(/Vault saved with 2 entries\. The plain-text history was removed/i, vault);
    expect(await countHistory()).toBe(0);
    expect((await getVaultRecord())?.entryCount).toBe(2);
    expect(within(vault).getByText(/2 entries encrypted/)).toBeTruthy();
    expect(await getProfile()).not.toBeNull();

    // Settings changed after vault creation should be overwritten by restore.
    await saveSettings({ confirmBeforeExport: false, theme: 'light' });

    await user.type(within(vault).getByLabelText('Vault passphrase'), 'migrate-pass-1');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectStatus(/Vault unlocked \(2 entries\)/i, vault);

    await user.click(within(vault).getByRole('button', { name: 'Restore to library' }));
    await expectStatus(
      /Restored 2 entries\. Settings and the saved display name were applied/i,
      vault,
    );

    expect(await countHistory()).toBe(2);
    const restored = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
    expect(restored.map((entry) => entry.id)).toEqual([first.id, second.id]);
    expect(restored.map((entry) => entry.payload)).toEqual(['first-secret', 'second-secret']);
    expect(restored[1]?.favourite).toBe(true);
    expect(restored[1]?.source).toBe('scanner');
    expect((await getSettings()).confirmBeforeExport).toBe(true);
    expect((await getSettings()).theme).toBe('dark');
    expect((await getProfile())?.displayName).toBe('Ada');
    expect(onSettingsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ confirmBeforeExport: true, theme: 'dark' }),
    );

    // Restoring again skips entries that are already present.
    await user.click(within(vault).getByRole('button', { name: 'Restore to library' }));
    await expectStatus(/skipped 2 entries already in your library/i, vault);
    expect(await countHistory()).toBe(2);
  });

  it('re-encrypts an existing vault when replacing it with a new passphrase', async () => {
    await addHistoryEntry(makeEntry({ payload: 'replace-me' }));
    const firstRecord = await saveVaultFromLibrary('first-pass-123');
    const user = userEvent.setup();
    await renderAccount();
    const vault = section(/private vault/i);

    expect(within(vault).getByRole('button', { name: 'Replace vault' })).toBeTruthy();
    expect(within(vault).getByText(/Saving again re-encrypts the current library/i)).toBeTruthy();
    await user.type(within(vault).getByLabelText('New vault passphrase'), 'second-pass-456');
    await user.type(within(vault).getByLabelText('Confirm passphrase'), 'second-pass-456');
    await user.click(within(vault).getByRole('button', { name: 'Replace vault' }));
    await expectStatus(/Vault saved with 1 entry\. Your library was left in place/i, vault);

    const replaced = await getVaultRecord();
    expect(replaced?.envelope).not.toBe(firstRecord.envelope);
    expect(replaced?.createdAt).toBe(firstRecord.createdAt);

    // Old passphrase no longer works; new passphrase unlocks.
    await user.type(within(vault).getByLabelText('Vault passphrase'), 'first-pass-123');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectAlert(/could not unlock the vault/i, vault);

    await user.clear(within(vault).getByLabelText('Vault passphrase'));
    await user.type(within(vault).getByLabelText('Vault passphrase'), 'second-pass-456');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectStatus(/Vault unlocked \(1 entry\)/i, vault);
  });

  it('exports an encrypted backup, deletes the vault, and loads the backup back', async () => {
    await addHistoryEntry(makeEntry({ payload: 'backup-secret-payload' }));
    await saveVaultFromLibrary('backup-pass-1');
    const user = userEvent.setup();
    await renderAccount();
    const vault = section(/private vault/i);

    await user.click(within(vault).getByRole('button', { name: 'Export backup' }));
    await expectStatus(/Encrypted vault backup downloaded/i, vault);
    const { blob, filename } = await lastDownload();
    expect(filename).toMatch(/^omniqr-vault-\d{4}-\d{2}-\d{2}\.json$/);
    const backupText = await readBlob(blob);
    expect(backupText).not.toContain('backup-secret-payload');
    const backup = JSON.parse(backupText) as {
      format: string;
      version: number;
      record: { envelope: string; entryCount: number };
    };
    expect(backup.format).toBe('omniqr-vault-backup');
    expect(backup.version).toBe(1);
    expect(backup.record.entryCount).toBe(1);

    // Deleting requires confirmation.
    stubConfirm(false);
    await user.click(within(vault).getByRole('button', { name: 'Delete vault' }));
    expect(await getVaultRecord()).not.toBeNull();

    stubConfirm(true);
    await user.click(within(vault).getByRole('button', { name: 'Delete vault' }));
    await expectStatus(/Encrypted vault deleted from this browser/i, vault);
    expect(await getVaultRecord()).toBeNull();
    expect(within(vault).getByText('No vault yet')).toBeTruthy();
    expect(await countHistory()).toBe(1);

    // Invalid backup files are rejected honestly.
    const badFile = new File([JSON.stringify({ format: 'not-a-vault', version: 1 })], 'bad.json', {
      type: 'application/json',
    });
    fireEvent.change(within(vault).getByLabelText('Load encrypted vault backup file'), {
      target: { files: [badFile] },
    });
    await expectAlert(/not an OmniQR encrypted vault backup/i, vault);
    expect(await getVaultRecord()).toBeNull();

    // Loading the exported backup restores the encrypted record and unlocks.
    const goodFile = new File([backupText], 'omniqr-vault.json', { type: 'application/json' });
    fireEvent.change(within(vault).getByLabelText('Load encrypted vault backup file'), {
      target: { files: [goodFile] },
    });
    await expectStatus(/Encrypted vault backup loaded/i, vault);
    expect((await getVaultRecord())?.envelope).toBe(backup.record.envelope);

    await user.type(within(vault).getByLabelText('Vault passphrase'), 'backup-pass-1');
    await user.click(within(vault).getByRole('button', { name: 'Unlock vault' }));
    await expectStatus(/Vault unlocked \(1 entry\)/i, vault);
    expect(within(vault).getByRole('button', { name: 'Restore to library' })).toBeTruthy();
  });
});

describe('AccountView data controls', () => {
  it('exports all local data as JSON, including the encrypted vault only as ciphertext', async () => {
    await addHistoryEntry(makeEntry({ payload: 'exported-payload-1' }));
    await addHistoryEntry(makeEntry({ payload: 'exported-payload-2', mode: 'wifi' }));
    await saveSettings({ theme: 'dark' });
    await saveProfile({ displayName: 'Ada' });
    await saveVaultFromLibrary('export-vault-pass');
    const user = userEvent.setup();
    await renderAccount();
    const data = section(/your data/i);

    await user.click(within(data).getByRole('button', { name: 'Export local data' }));
    await expectStatus(/Exported 2 history entries/i, data);
    const { blob, filename } = await lastDownload();
    expect(filename).toMatch(/^omniqr-data-\d{4}-\d{2}-\d{2}\.json$/);

    const exported = JSON.parse(await readBlob(blob)) as {
      format: string;
      version: number;
      profile: { displayName: string } | null;
      settings: { theme: string };
      history: { payload: string }[];
      vault: { envelope: string } | null;
    };
    expect(exported.format).toBe('omniqr-local-export');
    expect(exported.version).toBe(1);
    expect(exported.profile?.displayName).toBe('Ada');
    expect(exported.settings.theme).toBe('dark');
    expect(exported.history.map((entry) => entry.payload).sort()).toEqual([
      'exported-payload-1',
      'exported-payload-2',
    ]);
    expect(exported.vault?.envelope.startsWith('omniqrsec:')).toBe(true);
    expect(exported.vault?.envelope).not.toContain('exported-payload-1');
  });

  it('erases history, settings, profile, vault, draft, and onboarding state after confirmation', async () => {
    await addHistoryEntry(makeEntry({ payload: 'erase-me' }));
    await saveSettings({ theme: 'dark' });
    await saveProfile({ displayName: 'Ada' });
    await saveVaultFromLibrary('erase-vault-pass');
    saveDraft('draft to erase', 123);
    dismissOnboarding();
    saveCloudSession(
      {
        accessToken: 'old-token',
        refreshToken: 'old-refresh',
        expiresAt: null,
        user: { id: 'u1', email: 'ada@example.com', displayName: 'Ada', avatarUrl: null },
      },
      window.localStorage,
    );
    const user = userEvent.setup();
    const { onSettingsChange, onDataErased } = await renderAccount();
    const data = section(/your data/i);

    stubConfirm(false);
    await user.click(within(data).getByRole('button', { name: 'Delete all local data' }));
    expect(await countHistory()).toBe(1);
    expect(onDataErased).not.toHaveBeenCalled();

    stubConfirm(true);
    await user.click(within(data).getByRole('button', { name: 'Delete all local data' }));
    await expectStatus(/All local data was deleted and you were signed out on this device/i, data);

    expect(await countHistory()).toBe(0);
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await getProfile()).toBeNull();
    expect(await getVaultRecord()).toBeNull();
    expect(loadDraft()).toBeNull();
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(isOnboardingDismissed()).toBe(false);
    expect(loadCloudSession(window.localStorage)).toBeNull();
    expect(window.localStorage.getItem(CLOUD_SESSION_STORAGE_KEY)).toBeNull();
    expect(onSettingsChange).toHaveBeenCalledWith(DEFAULT_SETTINGS);
    expect(onDataErased).toHaveBeenCalledTimes(1);
    expect(within(section(/private vault/i)).getByText('No vault yet')).toBeTruthy();
    expect(
      (within(section(/local profile/i)).getByLabelText('Display name') as HTMLInputElement).value,
    ).toBe('');
  });

  it('reports when erasing local data fails instead of faking success', async () => {
    await addHistoryEntry(makeEntry({ payload: 'still-here' }));
    const user = userEvent.setup();
    const { onDataErased } = await renderAccount();
    const data = section(/your data/i);

    eraseAllLocalDataMock.mockRejectedValueOnce(new Error('Local storage is blocked.'));

    await user.click(within(data).getByRole('button', { name: 'Delete all local data' }));
    await expectAlert(/Local storage is blocked/i, data);
    expect(within(data).queryByText(/All local data was deleted/)).toBeNull();
    expect(await countHistory()).toBe(1);
    expect(onDataErased).not.toHaveBeenCalled();
  });
});

describe('AccountView optional cloud auth', () => {
  it('keeps cloud auth unconfigured without env vars even after opening the page', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    await renderAccount();
    const cloud = section(/cloud account/i);
    expect(within(cloud).getByText('Not configured')).toBeTruthy();
    expect(within(cloud).getByText(/Cloud sync is not implemented yet/i)).toBeTruthy();
  });

  it('signs in with an email code and signs out again when configured', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/v1/otp')) return jsonResponse({}, 200);
      if (url.endsWith('/auth/v1/verify')) return jsonResponse(TOKEN_PAYLOAD, 200);
      if (url.endsWith('/auth/v1/logout')) return new Response(null, { status: 204 });
      throw new Error(`Unexpected fetch ${url}`);
    });

    const user = userEvent.setup();
    await renderAccount();
    const cloud = section(/cloud account/i);

    expect(within(cloud).queryByText('Not configured')).toBeNull();
    expect(within(cloud).getByText(/Cloud sync is not enabled in this build/i)).toBeTruthy();

    // Invalid email is rejected before any network request.
    const emailInput = within(cloud).getByLabelText('Email for sign-in code');
    await user.type(emailInput, 'not-an-email');
    await user.click(within(cloud).getByRole('button', { name: 'Send sign-in code' }));
    await expectAlert(/valid email address/i, cloud);
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(emailInput);
    await user.type(emailInput, 'ada@example.com');
    await user.click(within(cloud).getByRole('button', { name: 'Send sign-in code' }));
    await expectStatus(/Code requested for ada@example.com/i, cloud);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [otpUrl, otpInit] = fetchMock.mock.calls[0] ?? [];
    expect(String(otpUrl)).toBe('https://demo.supabase.co/auth/v1/otp');
    expect(JSON.parse(String(otpInit?.body))).toEqual({
      email: 'ada@example.com',
      create_user: true,
    });

    const codeInput = within(cloud).getByLabelText('Sign-in code sent to ada@example.com');
    await user.type(codeInput, '123456');
    await user.click(within(cloud).getByRole('button', { name: 'Verify code' }));
    await expectStatus(/Signed in as ada@example.com\. Cloud sync is not enabled/i, cloud);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://demo.supabase.co/auth/v1/verify');
    expect(loadCloudSession(window.localStorage)?.accessToken).toBe('access-1');

    expect(within(cloud).getByText('Signed in')).toBeTruthy();
    expect(within(cloud).getByText(/User user-1/)).toBeTruthy();

    await user.click(within(cloud).getByRole('button', { name: 'Sign out' }));
    await expectStatus(/Signed out on this device/i, cloud);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [logoutUrl, logoutInit] = fetchMock.mock.calls[2] ?? [];
    expect(String(logoutUrl)).toBe('https://demo.supabase.co/auth/v1/logout');
    expect((logoutInit?.headers as Record<string, string>).Authorization).toBe('Bearer access-1');
    expect(loadCloudSession(window.localStorage)).toBeNull();
    expect(within(cloud).getByLabelText('Email for sign-in code')).toBeTruthy();
  });

  it('surfaces server errors from the cloud auth service', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ msg: 'Email rate limit exceeded' }, 429),
    );

    const user = userEvent.setup();
    await renderAccount();
    const cloud = section(/cloud account/i);
    await user.type(within(cloud).getByLabelText('Email for sign-in code'), 'ada@example.com');
    await user.click(within(cloud).getByRole('button', { name: 'Send sign-in code' }));
    await expectAlert(/Too many code requests/i, cloud);
    expect(within(cloud).queryByText(/Sign-in code sent to/)).toBeNull();
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('refreshes an expired session and clears it when refresh is rejected', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveCloudSession({
      accessToken: 'expired-token',
      refreshToken: 'refresh-old',
      expiresAt: Date.now() - 60_000,
      user: { id: 'user-1', email: 'ada@example.com', displayName: 'Ada', avatarUrl: null },
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ ...TOKEN_PAYLOAD, access_token: 'fresh-token' }, 200));
    const user = userEvent.setup();
    await renderAccount();
    const cloud = section(/cloud account/i);
    expect(within(cloud).getByText('Session expired')).toBeTruthy();

    await user.click(within(cloud).getByRole('button', { name: 'Refresh session' }));
    await expectStatus(/Cloud session refreshed/i, cloud);
    expect(loadCloudSession(window.localStorage)?.accessToken).toBe('fresh-token');
    expect(within(cloud).getByText('Signed in')).toBeTruthy();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://demo.supabase.co/auth/v1/token?grant_type=refresh_token',
    );

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'invalid_grant' }, 400));
    await user.click(within(cloud).getByRole('button', { name: 'Refresh session' }));
    await expectAlert(/expired and was cleared/i, cloud);
    expect(loadCloudSession(window.localStorage)).toBeNull();
    expect(within(cloud).getByLabelText('Email for sign-in code')).toBeTruthy();
  });

  it('completes a Google PKCE callback, strips the URL code, and reports callback errors', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    const config = getCloudConfig();
    expect(config.configured).toBe(true);

    await startGoogleSignIn(config, { pkceStorage: window.sessionStorage });
    const stored = JSON.parse(window.sessionStorage.getItem(CLOUD_PKCE_STORAGE_KEY) ?? '{}') as {
      verifier?: string;
    };
    expect(stored.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    window.history.replaceState(null, '', '/?code=oauth-code-1');

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse(TOKEN_PAYLOAD, 200));
    const user = userEvent.setup();
    await renderAccount();
    const cloud = section(/cloud account/i);

    await expectStatus(/Signed in with Google as ada@example.com/i, cloud);
    expect(window.location.search).toBe('');
    expect(window.sessionStorage.getItem(CLOUD_PKCE_STORAGE_KEY)).toBeNull();
    expect(loadCloudSession(window.localStorage)?.accessToken).toBe('access-1');

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] ?? [];
    expect(String(tokenUrl)).toBe('https://demo.supabase.co/auth/v1/token?grant_type=pkce');
    expect(JSON.parse(String(tokenInit?.body))).toEqual({
      auth_code: 'oauth-code-1',
      code_verifier: stored.verifier,
    });
    expect(within(cloud).getByText('Signed in')).toBeTruthy();

    await user.click(within(cloud).getByRole('button', { name: 'Sign out' }));
    await expectStatus(/Signed out on this device/i, cloud);

    // A callback error message is shown instead of a fake session.
    window.history.replaceState(
      null,
      '',
      '/?error=access_denied&error_description=User+denied+access',
    );
    const second = await renderAccount();
    expect(window.location.search).toBe('');
    await expectAlert(/Sign-in was not completed: User denied access/i, second.container);
    expect(loadCloudSession(window.localStorage)).toBeNull();
  });

  it('completes a Google callback only once under StrictMode', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    const config = getCloudConfig();
    await startGoogleSignIn(config, { pkceStorage: window.sessionStorage });
    window.history.replaceState(null, '', '/?code=strict-code');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse(TOKEN_PAYLOAD, 200));

    render(
      <StrictMode>
        <AccountView onClose={() => undefined} />
      </StrictMode>,
    );
    await screen.findByLabelText('Display name');
    const cloud = section(/cloud account/i);
    await expectStatus(/Signed in with Google as ada@example.com/i, cloud);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
    expect(loadCloudSession(window.localStorage)?.accessToken).toBe('access-1');
  });
});
