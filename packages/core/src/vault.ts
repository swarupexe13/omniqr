/**
 * Encrypted local vault for OmniQR.
 *
 * A vault is a snapshot of the local library (history entries, settings, and
 * the optional local profile) serialised to JSON and encrypted with the OmniQR
 * Secure envelope: Argon2id key derivation + AES-256-GCM authenticated
 * encryption. The passphrase is never stored; losing it means the snapshot
 * cannot be recovered.
 */

import { decryptStringDetailed, encryptString, isEncryptedPayload } from './secure';
import {
  DEFAULT_SETTINGS,
  clearAllHistory,
  deleteProfile,
  getProfile,
  getSettings,
  getVaultRecord,
  isValidHistoryEntry,
  queryHistory,
  restoreHistoryEntries,
  saveProfile,
  saveSettings,
  saveVaultRecord,
  type AppSettings,
  type HistoryEntry,
  type LocalProfile,
  type VaultRecord,
} from './storage';

export const VAULT_SNAPSHOT_VERSION = 1;

export interface VaultSnapshot {
  readonly version: 1;
  readonly createdAt: number;
  readonly entries: readonly HistoryEntry[];
  readonly settings: AppSettings;
  readonly profile: LocalProfile | null;
}

export interface VaultSnapshotInput {
  readonly entries: readonly HistoryEntry[];
  readonly settings: AppSettings;
  readonly profile: LocalProfile | null;
  readonly createdAt?: number;
}

export type VaultUnlockResult =
  | { readonly ok: true; readonly snapshot: VaultSnapshot }
  | {
      readonly ok: false;
      readonly reason:
        'empty-passphrase' | 'wrong-passphrase' | 'malformed' | 'unsupported-version';
    };

export interface SaveVaultOptions {
  /** Remove plain-text history from the library after the vault is saved. */
  readonly removePlaintextHistory?: boolean;
  readonly now?: number;
}

export interface RestoreVaultResult {
  readonly imported: number;
  readonly skipped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Builds a versioned snapshot from library data (no encryption yet). */
export function createVaultSnapshot(input: VaultSnapshotInput): VaultSnapshot {
  return {
    version: VAULT_SNAPSHOT_VERSION,
    createdAt: input.createdAt ?? Date.now(),
    entries: [...input.entries],
    settings: { ...input.settings },
    profile: input.profile ? { ...input.profile } : null,
  };
}

/** Validates a decoded vault snapshot. Returns null when anything is off. */
export function parseVaultSnapshot(value: unknown): VaultSnapshot | null {
  if (!isRecord(value) || value.version !== VAULT_SNAPSHOT_VERSION) return null;
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)) return null;
  if (!Array.isArray(value.entries) || !value.entries.every(isValidHistoryEntry)) return null;
  if (!isRecord(value.settings)) return null;

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(value.settings as Partial<AppSettings>),
  };

  let profile: LocalProfile | null = null;
  if (value.profile !== null && value.profile !== undefined) {
    if (!isRecord(value.profile)) return null;
    const { displayName, createdAt, updatedAt } = value.profile;
    if (
      typeof displayName !== 'string' ||
      displayName.trim().length === 0 ||
      displayName.trim().length > 60 ||
      typeof createdAt !== 'number' ||
      !Number.isFinite(createdAt) ||
      typeof updatedAt !== 'number' ||
      !Number.isFinite(updatedAt)
    ) {
      return null;
    }
    profile = { displayName: displayName.trim(), createdAt, updatedAt };
  }

  return {
    version: VAULT_SNAPSHOT_VERSION,
    createdAt: value.createdAt,
    entries: value.entries,
    settings,
    profile,
  };
}

/**
 * Encrypts a vault snapshot into a stored record. Uses a fresh random salt and
 * nonce via the OmniQR Secure envelope.
 */
export async function createVaultRecord(
  snapshot: VaultSnapshot,
  passphrase: string,
  now: number = Date.now(),
): Promise<VaultRecord> {
  if (passphrase.length === 0) {
    throw new Error('A vault passphrase is required.');
  }
  const envelope = await encryptString(JSON.stringify(snapshot), passphrase);
  return {
    version: 1,
    envelope,
    createdAt: now,
    updatedAt: now,
    entryCount: snapshot.entries.length,
  };
}

/**
 * Decrypts a vault record. Wrong passphrase and tampered ciphertext both fail
 * authentication and are reported as `wrong-passphrase`.
 */
export async function unlockVaultRecord(
  record: VaultRecord,
  passphrase: string,
): Promise<VaultUnlockResult> {
  if (record.version !== 1) {
    return { ok: false, reason: 'unsupported-version' };
  }
  if (passphrase.length === 0) {
    return { ok: false, reason: 'empty-passphrase' };
  }
  if (!isEncryptedPayload(record.envelope)) {
    return { ok: false, reason: 'malformed' };
  }

  let decrypted;
  try {
    decrypted = await decryptStringDetailed(record.envelope, passphrase);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (!decrypted.ok) {
    if (decrypted.reason === 'empty-password') return { ok: false, reason: 'empty-passphrase' };
    if (decrypted.reason === 'unsupported-version') {
      return { ok: false, reason: 'unsupported-version' };
    }
    if (decrypted.reason === 'authentication-failed') {
      return { ok: false, reason: 'wrong-passphrase' };
    }
    return { ok: false, reason: 'malformed' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decrypted.text);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  const snapshot = parseVaultSnapshot(parsed);
  if (!snapshot) {
    return { ok: false, reason: 'malformed' };
  }
  return { ok: true, snapshot };
}

/**
 * Encrypts the current local library into the vault record and stores it.
 * Optionally removes the plain-text history entries after the vault is saved.
 */
export async function saveVaultFromLibrary(
  passphrase: string,
  options: SaveVaultOptions = {},
): Promise<VaultRecord> {
  if (passphrase.length === 0) {
    throw new Error('A vault passphrase is required.');
  }

  const [entries, settings, profile, existing] = await Promise.all([
    queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' }),
    getSettings(),
    getProfile(),
    getVaultRecord(),
  ]);

  const now = options.now ?? Date.now();
  const snapshot = createVaultSnapshot({ entries, settings, profile, createdAt: now });
  const record = await createVaultRecord(snapshot, passphrase, now);
  const saved: VaultRecord = {
    ...record,
    createdAt: existing?.createdAt ?? record.createdAt,
    updatedAt: now,
  };
  await saveVaultRecord(saved);

  if (options.removePlaintextHistory) {
    await clearAllHistory();
  }
  return saved;
}

/**
 * Restores a decrypted snapshot into the local library. Settings and the local
 * profile (including removing it when the snapshot had none) are applied, and
 * entries are inserted with their original ids so repeated restores skip
 * entries that already exist.
 */
export async function restoreVaultToLibrary(snapshot: VaultSnapshot): Promise<RestoreVaultResult> {
  await saveSettings(snapshot.settings);
  if (snapshot.profile) {
    await saveProfile({ displayName: snapshot.profile.displayName });
  } else {
    await deleteProfile();
  }
  return restoreHistoryEntries(snapshot.entries);
}
