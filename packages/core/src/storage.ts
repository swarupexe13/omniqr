/**
 * IndexedDB-backed local history and settings storage for OmniQR.
 * Pure TypeScript with no React or DOM dependencies.
 */

export interface HistoryEntry {
  readonly id: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Optional user-assigned display name; never changes the encoded payload. */
  readonly label?: string;
  readonly payload: string;
  readonly mode:
    | 'text'
    | 'wifi'
    | 'contact'
    | 'email'
    | 'sms'
    | 'phone'
    | 'location'
    | 'event'
    | 'secure'
    | 'artistic'
    | 'scanned';
  readonly errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H';
  readonly exportSize: 512 | 1024 | 2048;
  readonly exportFormat: 'png' | 'svg' | 'pdf';
  readonly tags: readonly string[];
  readonly favourite: boolean;
  readonly source: 'generator' | 'scanner';
}

export interface AppSettings {
  readonly theme: 'light' | 'dark' | 'system';
  readonly defaultErrorCorrection: 'L' | 'M' | 'Q' | 'H';
  readonly defaultExportSize: 512 | 1024 | 2048;
  readonly defaultExportFormat: 'png' | 'svg' | 'pdf';
  readonly historyRetentionDays: number | null;
  readonly maxHistoryEntries: number | null;
  readonly showPayloadInspector: boolean;
  readonly confirmBeforeExport: boolean;
  /** HTTPS (or loopback HTTP for local testing) URL of the OmniQR unlock page. */
  readonly unlockPageUrl: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultErrorCorrection: 'M',
  defaultExportSize: 1024,
  defaultExportFormat: 'png',
  historyRetentionDays: 90,
  maxHistoryEntries: 1000,
  showPayloadInspector: true,
  confirmBeforeExport: false,
  unlockPageUrl: '',
};

/** Optional display name kept only in this browser. */
export interface LocalProfile {
  readonly displayName: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/**
 * Encrypted library snapshot stored locally. The envelope is produced with the
 * OmniQR Secure format (Argon2id + AES-256-GCM); the passphrase is never stored.
 */
export interface VaultRecord {
  readonly version: 1;
  readonly envelope: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly entryCount: number;
}

const DB_NAME = 'omniqr';
const DB_VERSION = 1;
const HISTORY_STORE = 'history';
const SETTINGS_STORE = 'settings';
const SETTINGS_KEY = 'app';
const PROFILE_KEY = 'profile';
const VAULT_KEY = 'vault';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  const factory = globalThis.indexedDB;
  if (!factory) {
    return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  }

  let request: IDBOpenDBRequest;
  try {
    request = factory.open(DB_NAME, DB_VERSION);
  } catch (error) {
    return Promise.reject(
      error instanceof Error ? error : new Error('IndexedDB could not be opened.'),
    );
  }
  dbPromise = new Promise((resolve, reject) => {
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        const historyStore = db.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
        historyStore.createIndex('createdAt', 'createdAt', { unique: false });
        historyStore.createIndex('mode', 'mode', { unique: false });
        historyStore.createIndex('favourite', 'favourite', { unique: false });
        historyStore.createIndex('tags', 'tags', { unique: false, multiEntry: true });
        historyStore.createIndex('source', 'source', { unique: false });

        db.createObjectStore(SETTINGS_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(new Error('IndexedDB could not be opened.'));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(
        new Error('IndexedDB is blocked by another tab. Close other OmniQR tabs and try again.'),
      );
    };
  });
  return dbPromise;
}

function stripKey<T extends { key?: unknown }>(obj: T | undefined): Omit<T, 'key'> | undefined {
  if (!obj) return undefined;
  const { key: _key, ...rest } = obj;
  void _key;
  return rest as Omit<T, 'key'>;
}

export async function getSettings(): Promise<AppSettings> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readonly');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.get(SETTINGS_KEY);
    request.onsuccess = () => {
      const stored = stripKey(
        request.result as (Partial<AppSettings> & { key?: string }) | undefined,
      );
      resolve({ ...DEFAULT_SETTINGS, ...stored });
    };
    request.onerror = () => reject(new Error(`Failed to read settings: ${request.error?.message}`));
  });
}

export async function saveSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  const db = await openDb();
  const current = await getSettings();
  const merged = { ...current, ...settings };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.put({ key: SETTINGS_KEY, ...merged });
    request.onsuccess = () => resolve(merged);
    request.onerror = () => reject(new Error(`Failed to save settings: ${request.error?.message}`));
  });
}

export async function resetSettings(): Promise<AppSettings> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.put({ key: SETTINGS_KEY, ...DEFAULT_SETTINGS });
    request.onsuccess = () => resolve(DEFAULT_SETTINGS);
    request.onerror = () =>
      reject(new Error(`Failed to reset settings: ${request.error?.message}`));
  });
}

/** Reads the optional local profile. Returns null when none is stored or it is malformed. */
export async function getProfile(): Promise<LocalProfile | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readonly');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.get(PROFILE_KEY);
    request.onsuccess = () => {
      const stored = stripKey(request.result as (LocalProfile & { key?: string }) | undefined) as
        Partial<LocalProfile> | undefined;
      if (
        !stored ||
        typeof stored.displayName !== 'string' ||
        stored.displayName.length === 0 ||
        typeof stored.createdAt !== 'number' ||
        !Number.isFinite(stored.createdAt)
      ) {
        resolve(null);
        return;
      }
      resolve({
        displayName: stored.displayName,
        createdAt: stored.createdAt,
        updatedAt:
          typeof stored.updatedAt === 'number' && Number.isFinite(stored.updatedAt)
            ? stored.updatedAt
            : stored.createdAt,
      });
    };
    request.onerror = () => reject(new Error(`Failed to read profile: ${request.error?.message}`));
  });
}

/** Creates or updates the local profile display name. */
export async function saveProfile(input: { readonly displayName: string }): Promise<LocalProfile> {
  const displayName = input.displayName.trim();
  if (displayName.length === 0) {
    throw new Error('Display name cannot be empty.');
  }
  if (displayName.length > 60) {
    throw new Error('Display name must be 60 characters or fewer.');
  }

  const existing = await getProfile();
  const now = Date.now();
  const profile: LocalProfile = {
    displayName,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.put({ key: PROFILE_KEY, ...profile });
    request.onsuccess = () => resolve(profile);
    request.onerror = () => reject(new Error(`Failed to save profile: ${request.error?.message}`));
  });
}

/** Removes the local profile. */
export async function deleteProfile(): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.delete(PROFILE_KEY);
    request.onsuccess = () => resolve(true);
    request.onerror = () =>
      reject(new Error(`Failed to delete profile: ${request.error?.message}`));
  });
}

/** Reads the encrypted vault record, or null when none is stored or it is malformed. */
export async function getVaultRecord(): Promise<VaultRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readonly');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.get(VAULT_KEY);
    request.onsuccess = () => {
      const stored = stripKey(request.result as (VaultRecord & { key?: string }) | undefined) as
        Partial<VaultRecord> | undefined;
      if (
        !stored ||
        stored.version !== 1 ||
        typeof stored.envelope !== 'string' ||
        stored.envelope.length === 0 ||
        typeof stored.createdAt !== 'number' ||
        !Number.isFinite(stored.createdAt) ||
        typeof stored.updatedAt !== 'number' ||
        !Number.isFinite(stored.updatedAt) ||
        typeof stored.entryCount !== 'number' ||
        !Number.isInteger(stored.entryCount) ||
        stored.entryCount < 0
      ) {
        resolve(null);
        return;
      }
      resolve({
        version: 1,
        envelope: stored.envelope,
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
        entryCount: stored.entryCount,
      });
    };
    request.onerror = () =>
      reject(new Error(`Failed to read vault record: ${request.error?.message}`));
  });
}

/** Persists the encrypted vault record. */
export async function saveVaultRecord(record: VaultRecord): Promise<VaultRecord> {
  if (
    record.version !== 1 ||
    record.envelope.length === 0 ||
    !Number.isFinite(record.createdAt) ||
    !Number.isFinite(record.updatedAt) ||
    !Number.isInteger(record.entryCount) ||
    record.entryCount < 0
  ) {
    throw new Error('The vault record is not valid.');
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.put({ key: VAULT_KEY, ...record });
    request.onsuccess = () => resolve(record);
    request.onerror = () =>
      reject(new Error(`Failed to save vault record: ${request.error?.message}`));
  });
}

/** Deletes the encrypted vault record. History and settings are not affected. */
export async function deleteVaultRecord(): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    const store = tx.objectStore(SETTINGS_STORE);
    const request = store.delete(VAULT_KEY);
    request.onsuccess = () => resolve(true);
    request.onerror = () =>
      reject(new Error(`Failed to delete vault record: ${request.error?.message}`));
  });
}

/**
 * Restores entries into the library, preserving their ids and timestamps so a
 * repeated restore skips entries that are already present.
 */
export async function restoreHistoryEntries(
  entries: readonly HistoryEntry[],
): Promise<{ readonly imported: number; readonly skipped: number }> {
  if (entries.length === 0) {
    return { imported: 0, skipped: 0 };
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    let imported = 0;
    let skipped = 0;

    for (const entry of entries) {
      if (!isValidHistoryEntry(entry)) {
        skipped++;
        continue;
      }
      const getRequest = store.get(entry.id);
      getRequest.onsuccess = () => {
        if (getRequest.result) {
          skipped++;
        } else {
          store.put(entry);
          imported++;
        }
      };
      getRequest.onerror = () => {
        skipped++;
      };
    }

    tx.oncomplete = () => resolve({ imported, skipped });
    tx.onerror = () => reject(new Error(`Failed to restore history entries: ${tx.error?.message}`));
    tx.onabort = () =>
      reject(new Error(`Failed to restore history entries: ${tx.error?.message ?? 'aborted'}`));
  });
}

/**
 * Removes all local OmniQR data from IndexedDB: history, settings, local
 * profile, and the encrypted vault record. Cloud sessions in localStorage are
 * cleared separately by the caller.
 */
export async function eraseAllLocalData(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([HISTORY_STORE, SETTINGS_STORE], 'readwrite');
    tx.objectStore(HISTORY_STORE).clear();
    tx.objectStore(SETTINGS_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error(`Failed to erase local data: ${tx.error?.message}`));
    tx.onabort = () =>
      reject(new Error(`Failed to erase local data: ${tx.error?.message ?? 'aborted'}`));
  });
}

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function addHistoryEntry(
  entry: Omit<HistoryEntry, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<HistoryEntry> {
  const now = Date.now();
  const fullEntry: HistoryEntry = {
    ...entry,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.put(fullEntry);
    request.onsuccess = () => resolve(fullEntry);
    request.onerror = () =>
      reject(new Error(`Failed to add history entry: ${request.error?.message}`));
  });
}

export async function updateHistoryEntry(
  id: string,
  patch: Partial<Omit<HistoryEntry, 'id' | 'createdAt'>>,
): Promise<HistoryEntry | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    const getRequest = store.get(id);
    getRequest.onsuccess = () => {
      const existing = getRequest.result as HistoryEntry | undefined;
      if (!existing) {
        resolve(null);
        return;
      }
      const updated: HistoryEntry = {
        ...existing,
        ...patch,
        updatedAt: Date.now(),
      };
      const putRequest = store.put(updated);
      putRequest.onsuccess = () => resolve(updated);
      putRequest.onerror = () =>
        reject(new Error(`Failed to update history entry: ${putRequest.error?.message}`));
    };
    getRequest.onerror = () =>
      reject(new Error(`Failed to read history entry: ${getRequest.error?.message}`));
  });
}

export async function deleteHistoryEntry(id: string): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.delete(id);
    request.onsuccess = () => resolve(true);
    request.onerror = () =>
      reject(new Error(`Failed to delete history entry: ${request.error?.message}`));
  });
}

export async function getHistoryEntry(id: string): Promise<HistoryEntry | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readonly');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.get(id);
    request.onsuccess = () => resolve((request.result as HistoryEntry | undefined) ?? null);
    request.onerror = () =>
      reject(new Error(`Failed to get history entry: ${request.error?.message}`));
  });
}

export interface HistoryQuery {
  readonly query?: string;
  readonly modes?: readonly HistoryEntry['mode'][];
  readonly tags?: readonly string[];
  readonly favouriteOnly?: boolean;
  readonly source?: HistoryEntry['source'];
  readonly sortBy?: 'createdAt' | 'updatedAt' | 'payload';
  readonly sortOrder?: 'asc' | 'desc';
  readonly limit?: number;
  readonly offset?: number;
}

function matchesQuery(entry: HistoryEntry, query: HistoryQuery): boolean {
  if (query.query) {
    const q = query.query.toLowerCase();
    const payload = entry.payload.toLowerCase();
    const label = (entry.label ?? '').toLowerCase();
    const tagMatch = entry.tags.some((t) => t.toLowerCase().includes(q));
    if (!payload.includes(q) && !label.includes(q) && !tagMatch) return false;
  }
  if (query.modes && query.modes.length > 0 && !query.modes.includes(entry.mode)) return false;
  if (query.tags && query.tags.length > 0 && !query.tags.every((t) => entry.tags.includes(t)))
    return false;
  if (query.favouriteOnly && !entry.favourite) return false;
  if (query.source && entry.source !== query.source) return false;
  return true;
}

export async function queryHistory(query: HistoryQuery = {}): Promise<readonly HistoryEntry[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readonly');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const all = (request.result as HistoryEntry[]).filter((e) => matchesQuery(e, query));
      all.sort((a, b) => {
        const field = query.sortBy ?? 'createdAt';
        const order = query.sortOrder === 'asc' ? 1 : -1;
        if (field === 'payload') {
          return order * a.payload.localeCompare(b.payload);
        }
        return order * (a[field] - b[field]);
      });
      const offset = query.offset ?? 0;
      const limit = query.limit ?? all.length;
      resolve(all.slice(offset, offset + limit));
    };
    request.onerror = () => reject(new Error(`Failed to query history: ${request.error?.message}`));
  });
}

export async function countHistory(query: HistoryQuery = {}): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readonly');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const all = (request.result as HistoryEntry[]).filter((e) => matchesQuery(e, query));
      resolve(all.length);
    };
    request.onerror = () => reject(new Error(`Failed to count history: ${request.error?.message}`));
  });
}

export async function getAllTags(): Promise<readonly string[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readonly');
    const store = tx.objectStore(HISTORY_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const all = request.result as HistoryEntry[];
      const tagSet = new Set<string>();
      for (const entry of all) {
        for (const tag of entry.tags) tagSet.add(tag);
      }
      resolve(Array.from(tagSet).sort());
    };
    request.onerror = () => reject(new Error(`Failed to get tags: ${request.error?.message}`));
  });
}

export async function bulkDeleteHistory(ids: readonly string[]): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, _reject) => {
    void _reject;
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    let deleted = 0;
    let completed = 0;

    for (const id of ids) {
      const request = store.delete(id);
      request.onsuccess = () => {
        deleted++;
        completed++;
        if (completed === ids.length) resolve(deleted);
      };
      request.onerror = () => {
        completed++;
        if (completed === ids.length) resolve(deleted);
      };
    }
  });
}

export async function bulkUpdateFavourite(
  ids: readonly string[],
  favourite: boolean,
): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, _reject) => {
    void _reject;
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    let updated = 0;
    let completed = 0;

    for (const id of ids) {
      const getRequest = store.get(id);
      getRequest.onsuccess = () => {
        const entry = getRequest.result as HistoryEntry | undefined;
        if (entry) {
          const putRequest = store.put({ ...entry, favourite, updatedAt: Date.now() });
          putRequest.onsuccess = () => updated++;
        }
        completed++;
        if (completed === ids.length) resolve(updated);
      };
      getRequest.onerror = () => {
        completed++;
        if (completed === ids.length) resolve(updated);
      };
    }
  });
}

export async function bulkAddTags(
  ids: readonly string[],
  tags: readonly string[],
): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, _reject) => {
    void _reject;
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    let updated = 0;
    let completed = 0;

    for (const id of ids) {
      const getRequest = store.get(id);
      getRequest.onsuccess = () => {
        const entry = getRequest.result as HistoryEntry | undefined;
        if (entry) {
          const newTags = Array.from(new Set([...entry.tags, ...tags]));
          const putRequest = store.put({ ...entry, tags: newTags, updatedAt: Date.now() });
          putRequest.onsuccess = () => updated++;
        }
        completed++;
        if (completed === ids.length) resolve(updated);
      };
      getRequest.onerror = () => {
        completed++;
        if (completed === ids.length) resolve(updated);
      };
    }
  });
}

export async function bulkRemoveTags(
  ids: readonly string[],
  tags: readonly string[],
): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, _reject) => {
    void _reject;
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    let updated = 0;
    let completed = 0;

    for (const id of ids) {
      const getRequest = store.get(id);
      getRequest.onsuccess = () => {
        const entry = getRequest.result as HistoryEntry | undefined;
        if (entry) {
          const tagSet = new Set(tags);
          const newTags = entry.tags.filter((t) => !tagSet.has(t));
          const putRequest = store.put({ ...entry, tags: newTags, updatedAt: Date.now() });
          putRequest.onsuccess = () => updated++;
        }
        completed++;
        if (completed === ids.length) resolve(updated);
      };
      getRequest.onerror = () => {
        completed++;
        if (completed === ids.length) resolve(updated);
      };
    }
  });
}

export async function exportHistory(): Promise<string> {
  const entries = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
  const settings = await getSettings();
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    entries,
  };
  return JSON.stringify(data, null, 2);
}

export interface ImportResult {
  readonly imported: number;
  readonly skipped: number;
  readonly errors: string[];
}

export async function importHistory(json: string): Promise<ImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { imported: 0, skipped: 0, errors: ['Invalid JSON'] };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { imported: 0, skipped: 0, errors: ['Root must be an object'] };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.version !== 'number' || obj.version !== 1) {
    return { imported: 0, skipped: 0, errors: ['Unsupported export version'] };
  }

  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  if (obj.settings && typeof obj.settings === 'object') {
    try {
      await saveSettings(obj.settings as Partial<AppSettings>);
    } catch (e) {
      errors.push(`Settings import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (Array.isArray(obj.entries)) {
    for (const entry of obj.entries) {
      if (isValidHistoryEntry(entry)) {
        try {
          const existing = await getHistoryEntry(entry.id);
          if (!existing) {
            await addHistoryEntry(entry);
            imported++;
          } else {
            skipped++;
          }
        } catch (e) {
          errors.push(`Entry ${entry.id} failed: ${e instanceof Error ? e.message : String(e)}`);
        }
      } else {
        skipped++;
      }
    }
  }

  return { imported, skipped, errors };
}

export function isValidHistoryEntry(entry: unknown): entry is Omit<
  HistoryEntry,
  'id' | 'createdAt' | 'updatedAt'
> & {
  id: string;
  createdAt: number;
  updatedAt: number;
} {
  if (typeof entry !== 'object' || entry === null) return false;
  const e = entry as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.createdAt === 'number' &&
    typeof e.updatedAt === 'number' &&
    typeof e.payload === 'string' &&
    typeof e.mode === 'string' &&
    [
      'text',
      'wifi',
      'contact',
      'email',
      'sms',
      'phone',
      'location',
      'event',
      'secure',
      'artistic',
      'scanned',
    ].includes(e.mode) &&
    typeof e.errorCorrectionLevel === 'string' &&
    ['L', 'M', 'Q', 'H'].includes(e.errorCorrectionLevel) &&
    typeof e.exportSize === 'number' &&
    [512, 1024, 2048].includes(e.exportSize) &&
    typeof e.exportFormat === 'string' &&
    ['png', 'svg', 'pdf'].includes(e.exportFormat) &&
    Array.isArray(e.tags) &&
    e.tags.every((t) => typeof t === 'string') &&
    ('label' in e ? e.label === undefined || typeof e.label === 'string' : true) &&
    typeof e.favourite === 'boolean' &&
    typeof e.source === 'string' &&
    ['generator', 'scanner'].includes(e.source)
  );
}

export async function applyRetentionPolicy(): Promise<number> {
  const settings = await getSettings();
  if (!settings.historyRetentionDays && !settings.maxHistoryEntries) {
    return 0;
  }

  const entries = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
  let deleted = 0;

  if (settings.historyRetentionDays) {
    const cutoff = Date.now() - settings.historyRetentionDays * 24 * 60 * 60 * 1000;
    for (const entry of entries) {
      if (entry.createdAt < cutoff && !entry.favourite) {
        await deleteHistoryEntry(entry.id);
        deleted++;
      }
    }
  }

  if (settings.maxHistoryEntries) {
    const remaining = await queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' });
    const toDelete = remaining.length - settings.maxHistoryEntries;
    if (toDelete > 0) {
      for (let i = 0; i < toDelete; i++) {
        const entry = remaining[i];
        if (entry && !entry.favourite) {
          await deleteHistoryEntry(entry.id);
          deleted++;
        }
      }
    }
  }

  return deleted;
}

export async function clearAllHistory(): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(HISTORY_STORE);
    const countRequest = store.count();
    countRequest.onsuccess = () => {
      const total = countRequest.result;
      const clearRequest = store.clear();
      clearRequest.onsuccess = () => resolve(total);
      clearRequest.onerror = () =>
        reject(new Error(`Failed to clear history: ${clearRequest.error?.message}`));
    };
    countRequest.onerror = () =>
      reject(new Error(`Failed to count history: ${countRequest.error?.message}`));
  });
}

/** Test-only helper: opens the database directly. */
export async function openDbForTest(): Promise<IDBDatabase> {
  return openDb();
}
