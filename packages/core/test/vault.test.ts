import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS,
  ENCRYPTED_MAGIC,
  addHistoryEntry,
  countHistory,
  createVaultRecord,
  createVaultSnapshot,
  deleteProfile,
  deleteVaultRecord,
  encryptString,
  eraseAllLocalData,
  getProfile,
  getSettings,
  getVaultRecord,
  openDbForTest,
  parseVaultSnapshot,
  queryHistory,
  restoreVaultToLibrary,
  saveProfile,
  saveSettings,
  saveVaultFromLibrary,
  saveVaultRecord,
  setArgon2ParamsForTest,
  unlockVaultRecord,
  type HistoryEntry,
} from '../src/index';

beforeAll(() => {
  setArgon2ParamsForTest();
});

beforeEach(async () => {
  await eraseAllLocalData();
});

function makeEntry(overrides: Partial<Omit<HistoryEntry, 'id' | 'createdAt' | 'updatedAt'>> = {}) {
  return {
    payload: 'https://example.com/vault-entry',
    mode: 'text' as const,
    errorCorrectionLevel: 'M' as const,
    exportSize: 1024 as const,
    exportFormat: 'png' as const,
    tags: ['work'],
    favourite: false,
    source: 'generator' as const,
    ...overrides,
  };
}

function makeStoredEntry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: 'entry-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    payload: 'hello',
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

describe('local profile', () => {
  it('returns null until a profile is saved', async () => {
    expect(await getProfile()).toBeNull();
  });

  it('saves a trimmed display name and updates it while keeping createdAt', async () => {
    const created = await saveProfile({ displayName: '  Ada Lovelace  ' });
    expect(created.displayName).toBe('Ada Lovelace');
    expect(created.createdAt).toBe(created.updatedAt);

    const updated = await saveProfile({ displayName: 'Grace Hopper' });
    expect(updated.displayName).toBe('Grace Hopper');
    expect(updated.createdAt).toBe(created.createdAt);
    expect(updated.updatedAt).toBeGreaterThanOrEqual(created.updatedAt);
    expect(await getProfile()).toEqual(updated);
  });

  it('rejects empty and overly long display names without overwriting an existing profile', async () => {
    const saved = await saveProfile({ displayName: 'Ada' });
    await expect(saveProfile({ displayName: '   ' })).rejects.toThrow(/empty/i);
    await expect(saveProfile({ displayName: 'x'.repeat(61) })).rejects.toThrow(/60/);
    expect(await getProfile()).toEqual(saved);
  });

  it('deletes the profile without touching settings', async () => {
    await saveProfile({ displayName: 'Ada' });
    await saveSettings({ theme: 'dark' });
    expect(await deleteProfile()).toBe(true);
    expect(await getProfile()).toBeNull();
    expect((await getSettings()).theme).toBe('dark');
  });
});

describe('vault snapshots', () => {
  it('creates and parses a versioned snapshot', () => {
    const entry = makeStoredEntry();
    const snapshot = createVaultSnapshot({
      entries: [entry],
      settings: { ...DEFAULT_SETTINGS, theme: 'dark' },
      profile: { displayName: 'Ada', createdAt: 1, updatedAt: 2 },
      createdAt: 42,
    });
    expect(snapshot.version).toBe(1);
    expect(snapshot.createdAt).toBe(42);
    expect(parseVaultSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  it('rejects malformed snapshots', () => {
    expect(parseVaultSnapshot(null)).toBeNull();
    expect(parseVaultSnapshot({ version: 2, createdAt: 1, entries: [], settings: {} })).toBeNull();
    expect(
      parseVaultSnapshot({ version: 1, createdAt: 'now', entries: [], settings: {} }),
    ).toBeNull();
    expect(
      parseVaultSnapshot({ version: 1, createdAt: 1, entries: [{}], settings: {} }),
    ).toBeNull();
    expect(parseVaultSnapshot({ version: 1, createdAt: 1, entries: [], settings: [] })).toBeNull();
    expect(
      parseVaultSnapshot({
        version: 1,
        createdAt: 1,
        entries: [],
        settings: {},
        profile: { displayName: 5, createdAt: 1, updatedAt: 1 },
      }),
    ).toBeNull();
    expect(
      parseVaultSnapshot({
        version: 1,
        createdAt: 1,
        entries: [],
        settings: {},
        profile: { displayName: '   ', createdAt: 1, updatedAt: 1 },
      }),
    ).toBeNull();
    expect(
      parseVaultSnapshot({
        version: 1,
        createdAt: 1,
        entries: [],
        settings: {},
        profile: { displayName: 'x'.repeat(61), createdAt: 1, updatedAt: 1 },
      }),
    ).toBeNull();
  });

  it('fills missing settings with defaults when parsing', () => {
    const snapshot = parseVaultSnapshot({
      version: 1,
      createdAt: 1,
      entries: [],
      settings: { theme: 'light' },
      profile: null,
    });
    expect(snapshot?.settings).toEqual({ ...DEFAULT_SETTINGS, theme: 'light' });
    expect(snapshot?.profile).toBeNull();
  });
});

describe('encrypted vault records', () => {
  const passphrase = 'correct-horse-battery-staple';

  function makeSnapshot() {
    return createVaultSnapshot({
      entries: [makeStoredEntry({ payload: 'top secret payload' })],
      settings: { ...DEFAULT_SETTINGS, theme: 'dark' },
      profile: { displayName: 'Ada', createdAt: 1, updatedAt: 2 },
      createdAt: 100,
    });
  }

  it('encrypts a snapshot and decrypts it with the same passphrase', async () => {
    const snapshot = makeSnapshot();
    const record = await createVaultRecord(snapshot, passphrase, 500);
    expect(record.version).toBe(1);
    expect(record.entryCount).toBe(1);
    expect(record.envelope.startsWith(ENCRYPTED_MAGIC)).toBe(true);
    expect(record.envelope).not.toContain('top secret payload');
    expect(JSON.stringify(record)).not.toContain(passphrase);

    const result = await unlockVaultRecord(record, passphrase);
    expect(result).toEqual({ ok: true, snapshot });
  });

  it('uses a fresh salt and nonce for each encryption', async () => {
    const snapshot = makeSnapshot();
    const first = await createVaultRecord(snapshot, passphrase, 1);
    const second = await createVaultRecord(snapshot, passphrase, 1);
    expect(first.envelope).not.toBe(second.envelope);
  });

  it('reports wrong, empty, missing, and unsupported passphrases distinctly', async () => {
    const record = await createVaultRecord(makeSnapshot(), passphrase, 1);
    expect(await unlockVaultRecord(record, 'wrong-passphrase')).toEqual({
      ok: false,
      reason: 'wrong-passphrase',
    });
    expect(await unlockVaultRecord(record, '')).toEqual({
      ok: false,
      reason: 'empty-passphrase',
    });
    expect(await unlockVaultRecord({ ...record, version: 2 as unknown as 1 }, passphrase)).toEqual({
      ok: false,
      reason: 'unsupported-version',
    });
    expect(await unlockVaultRecord({ ...record, envelope: 'not-a-vault' }, passphrase)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('rejects tampered ciphertext as a failed unlock', async () => {
    const record = await createVaultRecord(makeSnapshot(), passphrase, 1);
    // Flip a base64url character inside the envelope body. Changing the final
    // character can be a no-op because its trailing bits may be padding.
    const index = Math.floor(record.envelope.length * 0.75);
    const original = record.envelope.charAt(index);
    const replacement = original === 'A' ? 'B' : 'A';
    const tampered = `${record.envelope.slice(0, index)}${replacement}${record.envelope.slice(index + 1)}`;
    expect(tampered).not.toBe(record.envelope);
    const result = await unlockVaultRecord({ ...record, envelope: tampered }, passphrase);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(['wrong-passphrase', 'malformed']).toContain(result.reason);
    }
  });

  it('reports a non-JSON or invalid snapshot payload as malformed', async () => {
    const notJson = await encryptString('definitely not json', passphrase);
    expect(
      await unlockVaultRecord(
        { version: 1, envelope: notJson, createdAt: 1, updatedAt: 1, entryCount: 0 },
        passphrase,
      ),
    ).toEqual({ ok: false, reason: 'malformed' });

    const wrongShape = await encryptString(JSON.stringify({ version: 9 }), passphrase);
    expect(
      await unlockVaultRecord(
        { version: 1, envelope: wrongShape, createdAt: 1, updatedAt: 1, entryCount: 0 },
        passphrase,
      ),
    ).toEqual({ ok: false, reason: 'malformed' });
  });

  it('requires a passphrase to create or save a vault', async () => {
    await expect(createVaultRecord(makeSnapshot(), '')).rejects.toThrow(/passphrase/i);
    await expect(saveVaultFromLibrary('')).rejects.toThrow(/passphrase/i);
  });
});

describe('vault storage and library migration', () => {
  const passphrase = 'vault-passphrase';

  async function seedLibrary() {
    await addHistoryEntry(makeEntry({ payload: 'first', label: 'First', tags: ['a'] }));
    await addHistoryEntry(
      makeEntry({ payload: 'second', mode: 'wifi', source: 'scanner', favourite: true }),
    );
    await saveSettings({ theme: 'dark', confirmBeforeExport: false });
    await saveProfile({ displayName: 'Ada' });
  }

  it('manages the stored vault record and deletes it independently', async () => {
    expect(await getVaultRecord()).toBeNull();
    const record = await createVaultRecord(
      createVaultSnapshot({
        entries: [],
        settings: DEFAULT_SETTINGS,
        profile: null,
      }),
      passphrase,
      10,
    );
    await saveVaultRecord(record);
    expect(await getVaultRecord()).toEqual(record);
    expect(await deleteVaultRecord()).toBe(true);
    expect(await getVaultRecord()).toBeNull();
  });

  it('saves the local library encrypted in place and unlocks to the same snapshot', async () => {
    await seedLibrary();
    const entries = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
    const record = await saveVaultFromLibrary(passphrase, { now: 1234 });

    expect(record.version).toBe(1);
    expect(record.entryCount).toBe(2);
    expect(record.createdAt).toBe(1234);
    expect(record.envelope.startsWith(ENCRYPTED_MAGIC)).toBe(true);
    expect(record.envelope).not.toContain('first');
    expect(record.envelope).not.toContain('Ada');

    const stored = await getVaultRecord();
    expect(stored).toEqual(record);

    // Without removePlaintextHistory the library stays as it was.
    expect(await countHistory()).toBe(2);

    const unlocked = await unlockVaultRecord(record, passphrase);
    expect(unlocked.ok).toBe(true);
    if (unlocked.ok) {
      expect(unlocked.snapshot.entries).toHaveLength(2);
      expect(unlocked.snapshot.entries.map((entry) => entry.id)).toEqual(
        entries.map((entry) => entry.id),
      );
      expect(unlocked.snapshot.settings.theme).toBe('dark');
      expect(unlocked.snapshot.profile?.displayName).toBe('Ada');
    }
  });

  it('can remove the plain-text history after the vault is saved', async () => {
    await seedLibrary();
    const record = await saveVaultFromLibrary(passphrase, {
      removePlaintextHistory: true,
      now: 2000,
    });

    expect(record.entryCount).toBe(2);
    expect(await countHistory()).toBe(0);
    expect(await getVaultRecord()).not.toBeNull();

    const unlocked = await unlockVaultRecord(record, passphrase);
    expect(unlocked.ok).toBe(true);
    if (unlocked.ok) {
      const restored = await restoreVaultToLibrary(unlocked.snapshot);
      expect(restored).toEqual({ imported: 2, skipped: 0 });
    }
    expect(await countHistory()).toBe(2);
  });

  it('restores entries with original ids and skips duplicates on repeat', async () => {
    await seedLibrary();
    const entries = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
    const record = await saveVaultFromLibrary(passphrase, { removePlaintextHistory: true });
    await eraseAllLocalData();
    expect(await getVaultRecord()).toBeNull();
    expect(await countHistory()).toBe(0);

    const unlocked = await unlockVaultRecord(record, passphrase);
    expect(unlocked.ok).toBe(true);
    if (!unlocked.ok) return;

    expect(await restoreVaultToLibrary(unlocked.snapshot)).toEqual({ imported: 2, skipped: 0 });
    const restored = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
    expect(restored).toEqual(entries);
    expect((await getSettings()).theme).toBe('dark');
    expect((await getProfile())?.displayName).toBe('Ada');

    expect(await restoreVaultToLibrary(unlocked.snapshot)).toEqual({ imported: 0, skipped: 2 });
    expect(await countHistory()).toBe(2);
  });

  it('adds only missing entries when restoring over an existing library', async () => {
    const added = await addHistoryEntry(makeEntry({ payload: 'already here' }));
    await saveProfile({ displayName: 'Later name' });
    const snapshot = createVaultSnapshot({
      entries: [
        added,
        makeStoredEntry({ id: 'missing', payload: 'new one', createdAt: 5, updatedAt: 5 }),
      ],
      settings: DEFAULT_SETTINGS,
      profile: null,
    });

    expect(await restoreVaultToLibrary(snapshot)).toEqual({ imported: 1, skipped: 1 });
    const payloads = (await queryHistory()).map((entry) => entry.payload).sort();
    expect(payloads).toEqual(['already here', 'new one']);
    // A snapshot without a profile restores that absence too.
    expect(await getProfile()).toBeNull();
  });

  it('keeps the original vault createdAt when updating an existing vault', async () => {
    await seedLibrary();
    const first = await saveVaultFromLibrary(passphrase, { now: 100 });
    const second = await saveVaultFromLibrary(passphrase, { now: 200 });
    expect(second.createdAt).toBe(100);
    expect(second.updatedAt).toBe(200);
    expect(first.envelope).not.toBe(second.envelope);
  });

  it('eraseAllLocalData clears history, settings, profile, and the vault record', async () => {
    await seedLibrary();
    await saveVaultFromLibrary(passphrase);
    await eraseAllLocalData();

    expect(await countHistory()).toBe(0);
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await getProfile()).toBeNull();
    expect(await getVaultRecord()).toBeNull();
  });

  it('ignores malformed stored profile and vault records', async () => {
    const db = await openDbForTest();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('settings', 'readwrite');
      const store = tx.objectStore('settings');
      store.put({
        key: 'vault',
        version: 1,
        envelope: '',
        createdAt: 1,
        updatedAt: 1,
        entryCount: 0,
      });
      store.put({ key: 'profile', displayName: '', createdAt: 'bad' });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    expect(await getVaultRecord()).toBeNull();
    expect(await getProfile()).toBeNull();
  });
});
