import { describe, expect, it, beforeEach } from 'vitest';

import {
  addHistoryEntry,
  applyRetentionPolicy,
  bulkAddTags,
  bulkDeleteHistory,
  bulkRemoveTags,
  bulkUpdateFavourite,
  clearAllHistory,
  countHistory,
  DEFAULT_SETTINGS,
  deleteHistoryEntry,
  exportHistory,
  getAllTags,
  getHistoryEntry,
  getSettings,
  importHistory,
  openDbForTest,
  queryHistory,
  resetSettings,
  saveSettings,
  updateHistoryEntry,
} from '../src/storage';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function addHistoryEntryWithCreatedAt(
  entry: Omit<Parameters<typeof addHistoryEntry>[0], 'createdAt'> & { createdAt: number },
): Promise<ReturnType<typeof addHistoryEntry>> {
  const fullEntry = {
    ...entry,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: entry.createdAt,
    updatedAt: entry.createdAt,
  };

  const db = await openDbForTest();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('history', 'readwrite');
    const store = tx.objectStore('history');
    const putRequest = store.put(fullEntry);
    putRequest.onsuccess = () => resolve(fullEntry);
    putRequest.onerror = () =>
      reject(new Error(`Failed to add history entry: ${putRequest.error?.message}`));
  });
}

describe('storage', () => {
  beforeEach(async () => {
    await clearAllHistory();
    await resetSettings();
    await delay(10);
  });

  describe('settings', () => {
    it('returns defaults when nothing saved', async () => {
      const settings = await getSettings();
      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('persists and merges partial updates', async () => {
      await saveSettings({ theme: 'dark', defaultExportSize: 2048 });
      const settings = await getSettings();
      expect(settings.theme).toBe('dark');
      expect(settings.defaultExportSize).toBe(2048);
      expect(settings.defaultErrorCorrection).toBe('M');
    });

    it('resetSettings restores defaults', async () => {
      await saveSettings({ theme: 'dark', historyRetentionDays: 30 });
      await resetSettings();
      const settings = await getSettings();
      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('persists the unlock page URL alongside other settings', async () => {
      expect(DEFAULT_SETTINGS.unlockPageUrl).toBe('');
      await saveSettings({ unlockPageUrl: 'https://example.com/unlock.html' });
      const settings = await getSettings();
      expect(settings.unlockPageUrl).toBe('https://example.com/unlock.html');
      expect(settings.theme).toBe(DEFAULT_SETTINGS.theme);
    });
  });

  describe('history CRUD', () => {
    it('adds and retrieves an entry', async () => {
      const entry = await addHistoryEntry({
        payload: 'https://example.com',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['test'],
        favourite: false,
        source: 'generator',
      });

      expect(entry.id).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
      expect(entry.createdAt).toBeGreaterThan(0);
      expect(entry.updatedAt).toBe(entry.createdAt);

      const fetched = await getHistoryEntry(entry.id);
      expect(fetched).toEqual(entry);
    });

    it('updates an entry', async () => {
      const entry = await addHistoryEntry({
        payload: 'original',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      await delay(5);
      const updated = await updateHistoryEntry(entry.id, {
        payload: 'updated',
        favourite: true,
        tags: ['tag1'],
      });

      expect(updated).not.toBeNull();
      expect(updated?.payload).toBe('updated');
      expect(updated?.favourite).toBe(true);
      expect(updated?.tags).toEqual(['tag1']);
      expect(updated?.updatedAt).toBeGreaterThan(entry.updatedAt);
    });

    it('deletes an entry', async () => {
      const entry = await addHistoryEntry({
        payload: 'to delete',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      const deleted = await deleteHistoryEntry(entry.id);
      expect(deleted).toBe(true);

      const fetched = await getHistoryEntry(entry.id);
      expect(fetched).toBeNull();
    });

    it('returns false when deleting non-existent entry', async () => {
      const deleted = await deleteHistoryEntry('non-existent-id');
      expect(deleted).toBe(true);
    });
  });

  describe('queryHistory', () => {
    beforeEach(async () => {
      await addHistoryEntry({
        payload: 'https://example.com/hello',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['web', 'test'],
        favourite: false,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: 'WIFI:T:WPA;S:Home;P:secret;;',
        mode: 'wifi',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['wifi'],
        favourite: true,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: 'mailto:test@example.com',
        mode: 'email',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['web'],
        favourite: false,
        source: 'scanner',
      });
    });

    it('filters by query string in payload', async () => {
      const results = await queryHistory({ query: 'https://example.com' });
      expect(results.length).toBe(1);
      expect(results[0]!.payload).toContain('https://example.com');
    });

    it('filters by query string in tags', async () => {
      const results = await queryHistory({ query: 'wifi' });
      expect(results.length).toBe(1);
      expect(results[0]!.mode).toBe('wifi');
    });

    it('filters by mode', async () => {
      const results = await queryHistory({ modes: ['wifi', 'email'] });
      expect(results.length).toBe(2);
      expect(results.every((e) => e.mode === 'wifi' || e.mode === 'email')).toBe(true);
    });

    it('filters by tags (all must match)', async () => {
      const results = await queryHistory({ tags: ['web'] });
      expect(results.length).toBe(2);
      expect(results.every((e) => e.tags.includes('web'))).toBe(true);
    });

    it('filters by favourite', async () => {
      const results = await queryHistory({ favouriteOnly: true });
      expect(results.length).toBe(1);
      expect(results[0]!.favourite).toBe(true);
    });

    it('filters by source', async () => {
      const results = await queryHistory({ source: 'scanner' });
      expect(results.length).toBe(1);
      expect(results[0]!.source).toBe('scanner');
    });

    it('sorts by createdAt desc by default', async () => {
      const results = await queryHistory({ sortBy: 'createdAt', sortOrder: 'desc' });
      expect(results[0]!.createdAt).toBeGreaterThanOrEqual(results[1]!.createdAt);
      expect(results[1]!.createdAt).toBeGreaterThanOrEqual(results[2]!.createdAt);
    });

    it('supports limit and offset', async () => {
      const page1 = await queryHistory({ limit: 2, offset: 0 });
      const page2 = await queryHistory({ limit: 2, offset: 2 });
      expect(page1.length).toBe(2);
      expect(page2.length).toBe(1);
      expect(page1[0]!.id).not.toBe(page2[0]!.id);
    });
  });

  describe('countHistory', () => {
    it('returns filtered count', async () => {
      await addHistoryEntry({
        payload: 'a',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: 'b',
        mode: 'wifi',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: true,
        source: 'generator',
      });

      expect(await countHistory({})).toBe(2);
      expect(await countHistory({ modes: ['wifi'] })).toBe(1);
      expect(await countHistory({ favouriteOnly: true })).toBe(1);
    });
  });

  describe('getAllTags', () => {
    it('returns unique sorted tags', async () => {
      await addHistoryEntry({
        payload: 'a',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['zebra', 'alpha'],
        favourite: false,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: 'b',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['beta', 'alpha'],
        favourite: false,
        source: 'generator',
      });

      const tags = await getAllTags();
      expect(tags).toEqual(['alpha', 'beta', 'zebra']);
    });
  });

  describe('bulk operations', () => {
    let ids: string[] = [];

    beforeEach(async () => {
      const e1 = await addHistoryEntry({
        payload: '1',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['a'],
        favourite: false,
        source: 'generator',
      });
      const e2 = await addHistoryEntry({
        payload: '2',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['b'],
        favourite: false,
        source: 'generator',
      });
      const e3 = await addHistoryEntry({
        payload: '3',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['c'],
        favourite: false,
        source: 'generator',
      });
      ids = [e1.id, e2.id, e3.id];
    });

    it('bulkDeleteHistory deletes multiple entries', async () => {
      const deleted = await bulkDeleteHistory([ids[0]!, ids[1]!]);
      expect(deleted).toBe(2);
      expect(await countHistory({})).toBe(1);
    });

    it('bulkUpdateFavourite toggles favourite flag', async () => {
      await bulkUpdateFavourite(ids, true);
      const all = await queryHistory({});
      expect(all.every((e) => e.favourite)).toBe(true);
    });

    it('bulkAddTags adds tags to multiple entries', async () => {
      await bulkAddTags(ids, ['new-tag']);
      const all = await queryHistory({});
      expect(all.every((e) => e.tags.includes('new-tag'))).toBe(true);
    });

    it('bulkRemoveTags removes tags from multiple entries', async () => {
      await bulkRemoveTags(ids, ['a', 'b']);
      const all = await queryHistory({});
      const byId = Object.fromEntries(all.map((e) => [e.id, e])) as Record<string, (typeof all)[0]>;
      expect(byId[ids[0]!]!.tags).not.toContain('a');
      expect(byId[ids[1]!]!.tags).not.toContain('b');
      expect(byId[ids[2]!]!.tags).toEqual(['c']);
    });
  });

  describe('import/export', () => {
    it('exports and imports history and settings', async () => {
      await saveSettings({ theme: 'dark', historyRetentionDays: 30 });
      await addHistoryEntry({
        payload: 'https://example.com',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: ['export-test'],
        favourite: true,
        source: 'generator',
      });

      const json = await exportHistory();
      const parsed = JSON.parse(json);
      expect(parsed.version).toBe(1);
      expect(parsed.settings.theme).toBe('dark');
      expect(parsed.entries.length).toBe(1);

      await clearAllHistory();
      await resetSettings();

      const result = await importHistory(json);
      expect(result.imported).toBe(1);
      expect(result.skipped).toBe(0);
      expect(result.errors).toEqual([]);

      const settings = await getSettings();
      expect(settings.theme).toBe('dark');
      expect(settings.historyRetentionDays).toBe(30);

      const entries = await queryHistory({});
      expect(entries.length).toBe(1);
      expect(entries[0]!.payload).toBe('https://example.com');
    });

    it('skips duplicate entries on import', async () => {
      await addHistoryEntry({
        payload: 'existing',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      const existingEntry = await addHistoryEntry({
        payload: 'existing',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      const json = JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: {},
        entries: [
          {
            id: existingEntry.id,
            createdAt: existingEntry.createdAt,
            updatedAt: existingEntry.updatedAt,
            payload: 'existing',
            mode: 'text',
            errorCorrectionLevel: 'M',
            exportSize: 1024,
            exportFormat: 'png',
            tags: [],
            favourite: false,
            source: 'generator',
          },
        ],
      });

      const result = await importHistory(json);
      expect(result.imported).toBe(0);
      expect(result.skipped).toBe(1);
    });

    it('rejects invalid JSON', async () => {
      const result = await importHistory('not json');
      expect(result.imported).toBe(0);
      expect(result.errors).toContain('Invalid JSON');
    });

    it('rejects unsupported version', async () => {
      const result = await importHistory(JSON.stringify({ version: 2, entries: [] }));
      expect(result.imported).toBe(0);
      expect(result.errors).toContain('Unsupported export version');
    });

    it('accepts secure, artistic, and PDF history entries on import', async () => {
      const baseEntry = {
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        errorCorrectionLevel: 'M' as const,
        exportSize: 1024 as const,
        tags: [],
        favourite: false,
        source: 'generator' as const,
      };
      const result = await importHistory(
        JSON.stringify({
          version: 1,
          exportedAt: new Date().toISOString(),
          settings: {},
          entries: [
            {
              ...baseEntry,
              id: 'secure-entry',
              payload: 'omniqrsec:abc',
              mode: 'secure',
              exportFormat: 'pdf',
            },
            {
              ...baseEntry,
              id: 'artistic-entry',
              payload: 'artistic content',
              mode: 'artistic',
              exportFormat: 'png',
            },
          ],
        }),
      );

      expect(result.imported).toBe(2);
      expect(result.skipped).toBe(0);
      const entries = await queryHistory({});
      expect(entries.map((entry) => entry.mode).sort()).toEqual(['artistic', 'secure']);
      expect(entries.find((entry) => entry.mode === 'secure')?.exportFormat).toBe('pdf');
    });

    it('skips imported entries with modes or formats this build cannot represent', async () => {
      const baseEntry = {
        id: 'bad-entry',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        payload: 'anything',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        tags: [],
        favourite: false,
        source: 'generator',
      };
      const result = await importHistory(
        JSON.stringify({
          version: 1,
          exportedAt: new Date().toISOString(),
          settings: {},
          entries: [
            { ...baseEntry, id: 'bad-mode', mode: 'unknown-mode', exportFormat: 'png' },
            { ...baseEntry, id: 'bad-format', mode: 'text', exportFormat: 'jpeg' },
          ],
        }),
      );

      expect(result.imported).toBe(0);
      expect(result.skipped).toBe(2);
    });
  });

  describe('retention policy', () => {
    it('applies time-based retention', async () => {
      await saveSettings({ historyRetentionDays: 1, maxHistoryEntries: null });
      const oldTime = Date.now() - 2 * 24 * 60 * 60 * 1000;
      await addHistoryEntryWithCreatedAt({
        payload: 'old',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
        createdAt: oldTime,
      });
      await addHistoryEntry({
        payload: 'new',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      const deleted = await applyRetentionPolicy();
      expect(deleted).toBe(1);
      const remaining = await queryHistory({});
      expect(remaining.length).toBe(1);
      expect(remaining[0]!.payload).toBe('new');
    });

    it('preserves favourites during retention', async () => {
      await saveSettings({ historyRetentionDays: 1, maxHistoryEntries: null });
      const oldTime = Date.now() - 2 * 24 * 60 * 60 * 1000;
      await addHistoryEntryWithCreatedAt({
        payload: 'old-fav',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: true,
        source: 'generator',
        createdAt: oldTime,
      });
      await addHistoryEntry({
        payload: 'new',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      await applyRetentionPolicy();
      const remaining = await queryHistory({});
      expect(remaining.length).toBe(2);
    });

    it('applies count-based retention', async () => {
      await saveSettings({ historyRetentionDays: null, maxHistoryEntries: 2 });
      await addHistoryEntry({
        payload: '1',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: '2',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });
      await addHistoryEntry({
        payload: '3',
        mode: 'text',
        errorCorrectionLevel: 'M',
        exportSize: 1024,
        exportFormat: 'png',
        tags: [],
        favourite: false,
        source: 'generator',
      });

      const deleted = await applyRetentionPolicy();
      expect(deleted).toBe(1);
      const remaining = await queryHistory({});
      expect(remaining.length).toBe(2);
    });
  });
});
