import {
  countHistory,
  DEFAULT_SETTINGS,
  deleteProfile,
  deleteVaultRecord,
  eraseAllLocalData,
  getProfile,
  getSettings,
  getVaultRecord,
  isEncryptedPayload,
  queryHistory,
  restoreVaultToLibrary,
  saveProfile,
  saveVaultFromLibrary,
  saveVaultRecord,
  unlockVaultRecord,
  type AppSettings,
  type LocalProfile,
  type VaultRecord,
  type VaultSnapshot,
} from '@omniqr/core';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';

import {
  CloudAuthError,
  clearCloudSession,
  completeGoogleSignIn,
  consumeAuthCallback,
  getCloudConfig,
  isSessionExpired,
  isValidEmail,
  loadCloudSession,
  refreshCloudSession,
  requestEmailOtp,
  signOutCloud,
  startGoogleSignIn,
  verifyEmailOtp,
  type CloudConfig,
  type CloudSession,
} from '../lib/cloudAuth';
import { cn } from '../lib/cn';
import { triggerDownload } from '../lib/download';
import { clearDraft, resetOnboarding } from '../lib/draft';
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  LockIcon,
  ShieldIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
  XIcon,
} from './icons';

interface AccountViewProps {
  readonly onClose: () => void;
  /** Called after local settings change (vault restore or full erase). */
  readonly onSettingsChange?: (settings: AppSettings) => void;
  /** Called after all local data is erased so the app can reset live state. */
  readonly onDataErased?: () => void;
}

interface Feedback {
  readonly kind: 'success' | 'error';
  readonly message: string;
}

const MIN_PASSPHRASE_LENGTH = 8;
const MAX_DISPLAY_NAME_LENGTH = 60;

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim().length > 0 ? error.message : fallback;
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'unknown time';
  try {
    return date.toLocaleString();
  } catch {
    return date.toISOString();
  }
}

function fileDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function unlockFailureMessage(reason: string): string {
  switch (reason) {
    case 'empty-passphrase':
      return 'Enter the vault passphrase to unlock.';
    case 'wrong-passphrase':
      return 'That passphrase could not unlock the vault. It may be wrong, or the encrypted data may have been altered.';
    case 'unsupported-version':
      return 'This vault was created by a newer OmniQR version and cannot be opened here.';
    default:
      return 'The saved vault is damaged or in an unrecognised format.';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates an exported encrypted vault backup. Only the ciphertext envelope
 * and its metadata are accepted; the passphrase is never part of a backup.
 */
function parseVaultBackup(text: string): VaultRecord | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    !isRecord(parsed) ||
    parsed.format !== 'omniqr-vault-backup' ||
    parsed.version !== 1 ||
    !isRecord(parsed.record)
  ) {
    return null;
  }
  const { version, envelope, createdAt, updatedAt, entryCount } = parsed.record;
  if (version !== 1) return null;
  if (typeof envelope !== 'string' || !isEncryptedPayload(envelope)) return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return null;
  if (typeof entryCount !== 'number' || !Number.isInteger(entryCount) || entryCount < 0) {
    return null;
  }
  return { version: 1, envelope, createdAt, updatedAt, entryCount };
}

function FeedbackLine({ feedback }: { readonly feedback: Feedback }) {
  if (feedback.kind === 'success') {
    return (
      <p className="account-feedback account-feedback--success" role="status">
        <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>{feedback.message}</span>
      </p>
    );
  }
  return (
    <p className="account-feedback account-feedback--error" role="alert">
      <AlertIcon className="size-4 shrink-0" aria-hidden="true" />
      <span>{feedback.message}</span>
    </p>
  );
}

interface InitialAuthCallback {
  readonly code: string | null;
  readonly error: string | null;
}

function readInitialAuthCallback(config: CloudConfig): InitialAuthCallback {
  if (!config.configured || typeof window === 'undefined') return { code: null, error: null };
  const callback = consumeAuthCallback(window.location.search, window.location.hash);
  if (callback.kind === 'pkce-code') return { code: callback.code, error: null };
  if (callback.kind === 'error') return { code: null, error: callback.message };
  return { code: null, error: null };
}

export function AccountView({ onClose, onSettingsChange, onDataErased }: AccountViewProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Local profile
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<Feedback | null>(null);

  // Encrypted vault
  const [vaultRecord, setVaultRecord] = useState<VaultRecord | null>(null);
  const [historyCount, setHistoryCount] = useState(0);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<Feedback | null>(null);
  const [createPassphrase, setCreatePassphrase] = useState('');
  const [createConfirm, setCreateConfirm] = useState('');
  const [removePlaintext, setRemovePlaintext] = useState(false);
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [unlocked, setUnlocked] = useState<VaultSnapshot | null>(null);

  // Data controls
  const [dataBusy, setDataBusy] = useState(false);
  const [dataFeedback, setDataFeedback] = useState<Feedback | null>(null);

  // Optional cloud auth
  const [cloudConfig] = useState<CloudConfig>(() => getCloudConfig());
  const [initialAuthCallback] = useState<InitialAuthCallback>(() =>
    readInitialAuthCallback(cloudConfig),
  );
  const [cloudSession, setCloudSession] = useState<CloudSession | null>(() => loadCloudSession());
  const [cloudBusy, setCloudBusy] = useState(initialAuthCallback.code !== null);
  const [cloudFeedback, setCloudFeedback] = useState<Feedback | null>(() =>
    initialAuthCallback.error ? { kind: 'error', message: initialAuthCallback.error } : null,
  );
  const googleCallbackStartedRef = useRef(false);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const [loadedProfile, loadedRecord, loadedCount] = await Promise.all([
          getProfile(),
          getVaultRecord(),
          countHistory(),
        ]);
        if (cancelled) return;
        setProfile(loadedProfile);
        setNameInput(loadedProfile?.displayName ?? '');
        setVaultRecord(loadedRecord);
        setHistoryCount(loadedCount);
      } catch {
        if (cancelled) return;
        setLoadError(
          'Local IndexedDB data could not be read in this browser. Vault and profile actions may not work.',
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Strips auth callback parameters synchronously during setup so a reload
  // cannot replay the code, then completes a Google PKCE exchange once (even
  // under StrictMode's double effect setup).
  useEffect(() => {
    if (!cloudConfig.configured) return;
    const callback = consumeAuthCallback(window.location.search, window.location.hash);
    if (callback.kind !== 'none') {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch {
        // The History API is unavailable; the auth code is single-use regardless.
      }
    }

    const code = initialAuthCallback.code;
    if (!code || googleCallbackStartedRef.current) return;
    googleCallbackStartedRef.current = true;
    void completeGoogleSignIn(cloudConfig, code)
      .then((session) => {
        setCloudSession(session);
        setCloudFeedback({
          kind: 'success',
          message: `Signed in with Google${session.user.email ? ` as ${session.user.email}` : ''}. Cloud sync is not enabled, so your library stays on this device.`,
        });
      })
      .catch((error: unknown) => {
        setCloudFeedback({
          kind: 'error',
          message: errorMessage(error, 'Google sign-in could not be completed. Start again.'),
        });
      })
      .finally(() => setCloudBusy(false));
  }, [cloudConfig, initialAuthCallback.code]);

  async function refreshVaultAndHistory(): Promise<void> {
    const [record, count] = await Promise.all([getVaultRecord(), countHistory()]);
    setVaultRecord(record);
    setHistoryCount(count);
  }

  // -------------------------------------------------------------------------
  // Local profile
  // -------------------------------------------------------------------------

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed.length === 0) {
      setProfileFeedback({ kind: 'error', message: 'Enter a display name first.' });
      return;
    }
    if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
      setProfileFeedback({
        kind: 'error',
        message: `Display names are limited to ${MAX_DISPLAY_NAME_LENGTH} characters.`,
      });
      return;
    }
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      const saved = await saveProfile({ displayName: trimmed });
      setProfile(saved);
      setNameInput(saved.displayName);
      setProfileFeedback({ kind: 'success', message: 'Display name saved in this browser.' });
    } catch (error) {
      setProfileFeedback({
        kind: 'error',
        message: errorMessage(error, 'The display name could not be saved in this browser.'),
      });
    } finally {
      setProfileBusy(false);
    }
  }

  async function handleRemoveProfile(): Promise<void> {
    if (!profile) return;
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      await deleteProfile();
      setProfile(null);
      setNameInput('');
      setProfileFeedback({ kind: 'success', message: 'Display name removed from this browser.' });
    } catch (error) {
      setProfileFeedback({
        kind: 'error',
        message: errorMessage(error, 'The display name could not be removed from this browser.'),
      });
    } finally {
      setProfileBusy(false);
    }
  }

  // -------------------------------------------------------------------------
  // Encrypted vault
  // -------------------------------------------------------------------------

  async function handleCreateVault(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (createPassphrase.length < MIN_PASSPHRASE_LENGTH) {
      setVaultFeedback({
        kind: 'error',
        message: `Use a vault passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      });
      return;
    }
    if (createPassphrase !== createConfirm) {
      setVaultFeedback({
        kind: 'error',
        message: 'The passphrase and confirmation do not match.',
      });
      return;
    }
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      const record = await saveVaultFromLibrary(createPassphrase, {
        removePlaintextHistory: removePlaintext,
      });
      setVaultRecord(record);
      setUnlocked(null);
      setCreatePassphrase('');
      setCreateConfirm('');
      if (removePlaintext) {
        setHistoryCount(0);
        setVaultFeedback({
          kind: 'success',
          message: `Vault saved with ${plural(record.entryCount, 'entry', 'entries')}. The plain-text history was removed; unlock the vault to restore it.`,
        });
      } else {
        await refreshVaultAndHistory();
        setVaultFeedback({
          kind: 'success',
          message: `Vault saved with ${plural(record.entryCount, 'entry', 'entries')}. Your library was left in place.`,
        });
      }
    } catch (error) {
      setVaultFeedback({
        kind: 'error',
        message: errorMessage(error, 'The encrypted vault could not be saved in this browser.'),
      });
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleUnlockVault(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!vaultRecord) return;
    if (unlockPassphrase.length === 0) {
      setVaultFeedback({ kind: 'error', message: unlockFailureMessage('empty-passphrase') });
      return;
    }
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      const result = await unlockVaultRecord(vaultRecord, unlockPassphrase);
      if (!result.ok) {
        setUnlocked(null);
        setVaultFeedback({ kind: 'error', message: unlockFailureMessage(result.reason) });
        return;
      }
      setUnlocked(result.snapshot);
      setUnlockPassphrase('');
      setVaultFeedback({
        kind: 'success',
        message: `Vault unlocked (${plural(result.snapshot.entries.length, 'entry', 'entries')}). Restore it to your library or lock it again.`,
      });
    } catch (error) {
      setVaultFeedback({
        kind: 'error',
        message: errorMessage(error, 'The vault could not be unlocked in this browser.'),
      });
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleRestoreVault(): Promise<void> {
    if (!unlocked) return;
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      const result = await restoreVaultToLibrary(unlocked);
      const [settings, restoredProfile] = await Promise.all([getSettings(), getProfile()]);
      setProfile(restoredProfile);
      setNameInput(restoredProfile?.displayName ?? '');
      await refreshVaultAndHistory();
      onSettingsChange?.(settings);
      const skippedNote =
        result.skipped > 0
          ? ` and skipped ${plural(result.skipped, 'entry', 'entries')} already in your library`
          : '';
      setVaultFeedback({
        kind: 'success',
        message: unlocked.profile
          ? `Restored ${plural(result.imported, 'entry', 'entries')}${skippedNote}. Settings and the saved display name were applied.`
          : `Restored ${plural(result.imported, 'entry', 'entries')}${skippedNote}. Settings were applied and any local display name was cleared.`,
      });
    } catch (error) {
      setVaultFeedback({
        kind: 'error',
        message: errorMessage(error, 'The vault snapshot could not be restored to your library.'),
      });
    } finally {
      setVaultBusy(false);
    }
  }

  function handleLockVault(): void {
    setUnlocked(null);
    setVaultFeedback({
      kind: 'success',
      message: 'Vault locked. The decrypted snapshot was cleared from this view.',
    });
  }

  function handleExportVault(): void {
    if (!vaultRecord) return;
    const backup = {
      format: 'omniqr-vault-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      record: vaultRecord,
    };
    triggerDownload(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      `omniqr-vault-${fileDateStamp()}.json`,
    );
    setVaultFeedback({
      kind: 'success',
      message:
        'Encrypted vault backup downloaded. It stays encrypted; keep the file and passphrase separately.',
    });
  }

  async function handleImportVault(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      const record = parseVaultBackup(await file.text());
      if (!record) {
        setVaultFeedback({
          kind: 'error',
          message: 'That file is not an OmniQR encrypted vault backup.',
        });
        return;
      }
      const saved = await saveVaultRecord(record);
      setVaultRecord(saved);
      setUnlocked(null);
      setUnlockPassphrase('');
      setVaultFeedback({
        kind: 'success',
        message: 'Encrypted vault backup loaded. Unlock it with its passphrase.',
      });
    } catch {
      setVaultFeedback({
        kind: 'error',
        message: 'The vault backup could not be read from that file.',
      });
    } finally {
      event.target.value = '';
      setVaultBusy(false);
    }
  }

  async function handleDeleteVault(): Promise<void> {
    if (!vaultRecord) return;
    const confirmed =
      typeof window.confirm === 'function' &&
      window.confirm(
        'Delete the encrypted vault from this browser? History and settings stay as they are, but anything stored only in the vault cannot be restored.',
      );
    if (!confirmed) return;
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      await deleteVaultRecord();
      setVaultRecord(null);
      setUnlocked(null);
      setUnlockPassphrase('');
      setVaultFeedback({
        kind: 'success',
        message:
          'Encrypted vault deleted from this browser. History and settings were not changed.',
      });
    } catch (error) {
      setVaultFeedback({
        kind: 'error',
        message: errorMessage(error, 'The encrypted vault could not be deleted from this browser.'),
      });
    } finally {
      setVaultBusy(false);
    }
  }

  // -------------------------------------------------------------------------
  // Data export and erase
  // -------------------------------------------------------------------------

  async function handleExportAllData(): Promise<void> {
    setDataBusy(true);
    setDataFeedback(null);
    try {
      const [history, settings, currentProfile, record] = await Promise.all([
        queryHistory({ sortBy: 'createdAt', sortOrder: 'asc' }),
        getSettings(),
        getProfile(),
        getVaultRecord(),
      ]);
      const payload = {
        format: 'omniqr-local-export',
        version: 1,
        exportedAt: new Date().toISOString(),
        profile: currentProfile,
        settings,
        history,
        vault: record,
      };
      triggerDownload(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
        `omniqr-data-${fileDateStamp()}.json`,
      );
      setDataFeedback({
        kind: 'success',
        message: `Exported ${plural(history.length, 'history entry', 'history entries')}, settings, the local display name and the vault record (if any). History and profile are plain text in this file; the vault record stays encrypted.`,
      });
    } catch (error) {
      setDataFeedback({
        kind: 'error',
        message: errorMessage(error, 'Your local data could not be exported from this browser.'),
      });
    } finally {
      setDataBusy(false);
    }
  }

  async function handleEraseAllData(): Promise<void> {
    const confirmed =
      typeof window.confirm === 'function' &&
      window.confirm(
        'Delete all local OmniQR data from this browser? This removes history, settings, display name, the encrypted vault and the saved studio draft. It cannot be undone.',
      );
    if (!confirmed) return;
    setDataBusy(true);
    setDataFeedback(null);
    const hadCloudSession = cloudSession !== null;
    try {
      await eraseAllLocalData();
      clearCloudSession();
      clearDraft();
      resetOnboarding();

      setProfile(null);
      setNameInput('');
      setVaultRecord(null);
      setUnlocked(null);
      setHistoryCount(0);
      setCreatePassphrase('');
      setCreateConfirm('');
      setUnlockPassphrase('');
      setProfileFeedback(null);
      setVaultFeedback(null);
      setCloudSession(null);
      setCloudFeedback(null);
      setOtpEmail('');
      setOtpCode('');
      setOtpSentTo(null);
      setDataFeedback({
        kind: 'success',
        message: hadCloudSession
          ? 'All local data was deleted and you were signed out on this device. This does not delete a cloud auth account.'
          : 'All local data was deleted from this browser.',
      });
      onSettingsChange?.(DEFAULT_SETTINGS);
      onDataErased?.();
    } catch (error) {
      setDataFeedback({
        kind: 'error',
        message: errorMessage(
          error,
          'Local data could not be erased. Close other OmniQR tabs and try again.',
        ),
      });
    } finally {
      setDataBusy(false);
    }
  }

  // -------------------------------------------------------------------------
  // Optional cloud auth
  // -------------------------------------------------------------------------

  async function handleSendCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const email = otpEmail.trim();
    if (!isValidEmail(email)) {
      setCloudFeedback({
        kind: 'error',
        message: 'Enter a valid email address, such as you@example.com.',
      });
      return;
    }
    setCloudBusy(true);
    setCloudFeedback(null);
    setOtpSentTo(null);
    try {
      await requestEmailOtp(cloudConfig, email);
      setOtpSentTo(email);
      setOtpCode('');
      setCloudFeedback({
        kind: 'success',
        message: `Code requested for ${email}. Enter the code from the email to finish signing in.`,
      });
    } catch (error) {
      setCloudFeedback({
        kind: 'error',
        message: errorMessage(error, 'The sign-in code could not be requested.'),
      });
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleVerifyCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const email = otpSentTo ?? otpEmail.trim();
    if (!isValidEmail(email)) {
      setCloudFeedback({
        kind: 'error',
        message: 'Request a code for a valid email address first.',
      });
      return;
    }
    if (otpCode.trim().length === 0) {
      setCloudFeedback({ kind: 'error', message: 'Enter the sign-in code from your email.' });
      return;
    }
    setCloudBusy(true);
    setCloudFeedback(null);
    try {
      const session = await verifyEmailOtp(cloudConfig, email, otpCode);
      setCloudSession(session);
      setOtpSentTo(null);
      setOtpCode('');
      setOtpEmail('');
      setCloudFeedback({
        kind: 'success',
        message: `Signed in${session.user.email ? ` as ${session.user.email}` : ''}. Cloud sync is not enabled, so your library stays on this device.`,
      });
    } catch (error) {
      setCloudFeedback({
        kind: 'error',
        message: errorMessage(error, 'That sign-in code could not be verified.'),
      });
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleGoogleSignIn(): Promise<void> {
    setCloudBusy(true);
    setCloudFeedback(null);
    try {
      const authorizeUrl = await startGoogleSignIn(cloudConfig);
      window.location.assign(authorizeUrl);
    } catch (error) {
      setCloudFeedback({
        kind: 'error',
        message: errorMessage(error, 'Google sign-in could not be started in this browser.'),
      });
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleRefreshSession(): Promise<void> {
    if (!cloudSession) return;
    setCloudBusy(true);
    setCloudFeedback(null);
    try {
      const refreshed = await refreshCloudSession(cloudConfig, cloudSession);
      setCloudSession(refreshed);
      setCloudFeedback({ kind: 'success', message: 'Cloud session refreshed.' });
    } catch (error) {
      if (
        error instanceof CloudAuthError &&
        error.status !== null &&
        (error.status === 400 || error.status === 401 || error.status === 403)
      ) {
        clearCloudSession();
        setCloudSession(null);
        setCloudFeedback({
          kind: 'error',
          message: 'The cloud session expired and was cleared. Sign in again.',
        });
      } else {
        setCloudFeedback({
          kind: 'error',
          message: errorMessage(error, 'The cloud session could not be refreshed.'),
        });
      }
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleSignOut(): Promise<void> {
    setCloudBusy(true);
    setCloudFeedback(null);
    try {
      await signOutCloud(cloudConfig, cloudSession);
      setCloudSession(null);
      setCloudFeedback({ kind: 'success', message: 'Signed out on this device.' });
    } finally {
      setCloudBusy(false);
    }
  }

  const cloudExpired = cloudSession ? isSessionExpired(cloudSession) : false;

  return (
    <div className="dialog-card dialog-card--account">
      <div className="dialog-head">
        <h2 id="account-title" className="dialog-title">
          Account &amp; vault
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn icon-btn--sm"
          aria-label="Close account and vault"
          title="Close account and vault"
        >
          <XIcon className="size-4" />
        </button>
      </div>

      {loading ? (
        <div className="dialog-body settings-body" aria-busy="true">
          <p className="field-hint !m-0">Loading local workspace…</p>
        </div>
      ) : (
        <div className="dialog-body settings-body">
          {loadError ? (
            <div className="account-feedback account-feedback--error" role="alert">
              <AlertIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
          ) : null}

          <section aria-labelledby="profile-heading" className="settings-section">
            <h3 id="profile-heading" className="account-heading">
              <UserIcon className="size-4" aria-hidden="true" />
              Local profile
            </h3>
            <p className="field-hint account-section-hint">
              This display name is stored only in this browser. It is not an online account and is
              never uploaded.
            </p>
            <form className="account-form" onSubmit={(event) => void handleSaveProfile(event)}>
              <div className="settings-field">
                <label htmlFor="account-display-name">Display name</label>
                <input
                  id="account-display-name"
                  type="text"
                  value={nameInput}
                  onChange={(event) => setNameInput(event.target.value)}
                  maxLength={MAX_DISPLAY_NAME_LENGTH}
                  autoComplete="nickname"
                  placeholder="e.g. Ada"
                  disabled={profileBusy}
                />
              </div>
              <div className="account-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={profileBusy}>
                  {profileBusy ? 'Saving…' : profile ? 'Update name' : 'Save name'}
                </button>
                {profile ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={profileBusy}
                    onClick={() => void handleRemoveProfile()}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </form>
            {profileFeedback ? <FeedbackLine feedback={profileFeedback} /> : null}
            <p className="field-hint account-meta">
              {profile
                ? `Saved locally · last updated ${formatTimestamp(profile.updatedAt)}`
                : 'No local profile saved yet — every studio feature works without one.'}
            </p>
          </section>

          <section aria-labelledby="vault-heading" className="settings-section">
            <h3 id="vault-heading" className="account-heading">
              <ShieldIcon className="size-4" aria-hidden="true" />
              Private vault
            </h3>
            <p className="field-hint account-section-hint">
              Encrypts a snapshot of your library (history, settings and local profile) with your
              passphrase using Argon2id and AES-256-GCM. The passphrase is never stored and cannot
              be recovered.
            </p>

            <div className="account-vault-status">
              <span className={cn('badge', vaultRecord ? 'badge-success' : 'badge-accent')}>
                {vaultRecord ? 'Vault saved' : 'No vault yet'}
              </span>
              <span className="account-vault-meta">
                {vaultRecord
                  ? `${plural(vaultRecord.entryCount, 'entry', 'entries')} encrypted · updated ${formatTimestamp(vaultRecord.updatedAt)}`
                  : `${plural(historyCount, 'entry', 'entries')} in the plain-text library`}
              </span>
            </div>

            <div className="account-actions account-backup-actions">
              {vaultRecord ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={vaultBusy}
                  onClick={handleExportVault}
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  Export backup
                </button>
              ) : null}
              <label className="btn btn-ghost btn-sm account-file-btn">
                <UploadIcon className="size-4" aria-hidden="true" />
                Load backup
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  aria-label="Load encrypted vault backup file"
                  disabled={vaultBusy}
                  onChange={(event) => void handleImportVault(event)}
                />
              </label>
            </div>

            {vaultRecord ? (
              <div className="account-vault-block">
                {unlocked ? (
                  <div className="account-unlocked">
                    <p className="account-unlocked-title">
                      <LockIcon className="size-4" aria-hidden="true" />
                      Vault unlocked
                    </p>
                    <p className="field-hint !m-0">
                      Snapshot: {plural(unlocked.entries.length, 'entry', 'entries')} · captured{' '}
                      {formatTimestamp(unlocked.createdAt)}
                      {unlocked.profile ? ` · profile “${unlocked.profile.displayName}”` : ''}
                    </p>
                    <div className="account-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={vaultBusy}
                        onClick={() => void handleRestoreVault()}
                      >
                        Restore to library
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={vaultBusy}
                        onClick={handleLockVault}
                      >
                        Lock
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    className="account-form"
                    onSubmit={(event) => void handleUnlockVault(event)}
                  >
                    <div className="settings-field">
                      <label htmlFor="vault-unlock-passphrase">Vault passphrase</label>
                      <input
                        id="vault-unlock-passphrase"
                        type="password"
                        value={unlockPassphrase}
                        onChange={(event) => setUnlockPassphrase(event.target.value)}
                        autoComplete="current-password"
                        placeholder="Enter the vault passphrase"
                        disabled={vaultBusy}
                      />
                    </div>
                    <div className="account-actions">
                      <button type="submit" className="btn btn-primary btn-sm" disabled={vaultBusy}>
                        {vaultBusy ? 'Working…' : 'Unlock vault'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={vaultBusy}
                        onClick={() => void handleDeleteVault()}
                      >
                        <TrashIcon className="size-4" aria-hidden="true" />
                        Delete vault
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : null}

            <form
              className="account-form account-create-form"
              onSubmit={(event) => void handleCreateVault(event)}
            >
              <p className="account-subtitle">
                {vaultRecord ? 'Update or replace vault' : 'Create vault'}
              </p>
              {vaultRecord ? (
                <p className="field-hint account-section-hint">
                  Saving again re-encrypts the current library with the new passphrase. The previous
                  passphrase will no longer unlock it.
                </p>
              ) : null}
              <div className="settings-grid settings-grid--two">
                <div className="settings-field">
                  <label htmlFor="vault-passphrase">New vault passphrase</label>
                  <input
                    id="vault-passphrase"
                    type="password"
                    value={createPassphrase}
                    onChange={(event) => setCreatePassphrase(event.target.value)}
                    autoComplete="new-password"
                    placeholder={`At least ${MIN_PASSPHRASE_LENGTH} characters`}
                    aria-describedby="vault-passphrase-hint"
                    disabled={vaultBusy}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="vault-passphrase-confirm">Confirm passphrase</label>
                  <input
                    id="vault-passphrase-confirm"
                    type="password"
                    value={createConfirm}
                    onChange={(event) => setCreateConfirm(event.target.value)}
                    autoComplete="new-password"
                    placeholder="Repeat the passphrase"
                    disabled={vaultBusy}
                  />
                </div>
              </div>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={removePlaintext}
                  onChange={(event) => setRemovePlaintext(event.target.checked)}
                  disabled={vaultBusy}
                />
                <span>
                  Remove plain-text history after saving
                  <span className="field-hint block !m-0">
                    History stays only inside the encrypted vault until you unlock and restore it.
                  </span>
                </span>
              </label>
              <div className="account-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={vaultBusy}>
                  {vaultBusy
                    ? 'Encrypting…'
                    : vaultRecord
                      ? 'Replace vault'
                      : 'Encrypt library into vault'}
                </button>
              </div>
              <p id="vault-passphrase-hint" className="field-hint account-meta">
                There is no password recovery. If you forget this passphrase, the vault cannot be
                decrypted.
              </p>
            </form>

            {vaultFeedback ? <FeedbackLine feedback={vaultFeedback} /> : null}
          </section>

          <section aria-labelledby="cloud-heading" className="settings-section">
            <h3 id="cloud-heading" className="account-heading">
              <LockIcon className="size-4" aria-hidden="true" />
              Cloud account (optional)
            </h3>

            {!cloudConfig.configured ? (
              <div className="account-cloud-unconfigured">
                <p className="account-cloud-status">
                  <span className="badge">Not configured</span>
                  <span>Supabase Auth is disabled in this build.</span>
                </p>
                <p className="field-hint account-section-hint">
                  Email-code and Google sign-in become available only when a Supabase project is
                  configured at build time. Every local feature — including the encrypted vault —
                  works without signing in. Cloud sync is not implemented yet.
                </p>
                {cloudConfig.missing.length + cloudConfig.invalid.length > 0 ? (
                  <p className="field-hint account-section-hint">
                    Missing or invalid configuration:{' '}
                    <code>{[...cloudConfig.missing, ...cloudConfig.invalid].join(', ')}</code>
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <p className="field-hint account-section-hint">
                  Signs in with Supabase Auth for this project. Cloud sync is not enabled in this
                  build: signing in does not upload, back up or sync your history, profile or vault.
                </p>

                {cloudSession ? (
                  <div className="account-cloud-session">
                    <p className="account-cloud-status">
                      <span
                        className={cn('badge', cloudExpired ? 'badge-danger' : 'badge-success')}
                      >
                        {cloudExpired ? 'Session expired' : 'Signed in'}
                      </span>
                      <span>
                        {cloudSession.user.displayName ??
                          cloudSession.user.email ??
                          'Cloud account'}
                      </span>
                    </p>
                    <p className="field-hint account-meta">
                      {cloudSession.user.email ? `${cloudSession.user.email} · ` : ''}
                      User {cloudSession.user.id}
                      {cloudSession.expiresAt !== null
                        ? ` · Access token ${cloudExpired ? 'expired' : 'expires'} ${formatTimestamp(cloudSession.expiresAt)}`
                        : ''}
                    </p>
                    <div className="account-actions">
                      {cloudSession.refreshToken ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={cloudBusy}
                          onClick={() => void handleRefreshSession()}
                        >
                          {cloudBusy ? 'Working…' : 'Refresh session'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={cloudBusy}
                        onClick={() => void handleSignOut()}
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="account-cloud-signin">
                    <form
                      className="account-form"
                      noValidate
                      onSubmit={(event) => void handleSendCode(event)}
                    >
                      <div className="settings-field">
                        <label htmlFor="cloud-email">Email for sign-in code</label>
                        <input
                          id="cloud-email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          value={otpEmail}
                          onChange={(event) => setOtpEmail(event.target.value)}
                          placeholder="you@example.com"
                          spellCheck={false}
                          disabled={cloudBusy}
                        />
                      </div>
                      <div className="account-actions">
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={cloudBusy}
                        >
                          {cloudBusy ? 'Working…' : 'Send sign-in code'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={cloudBusy}
                          onClick={() => void handleGoogleSignIn()}
                        >
                          Continue with Google
                        </button>
                      </div>
                    </form>
                    {otpSentTo ? (
                      <form
                        className="account-form account-otp-form"
                        onSubmit={(event) => void handleVerifyCode(event)}
                      >
                        <div className="settings-field">
                          <label htmlFor="cloud-otp-code">Sign-in code sent to {otpSentTo}</label>
                          <input
                            id="cloud-otp-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={otpCode}
                            onChange={(event) => setOtpCode(event.target.value)}
                            placeholder="Code from your email"
                            disabled={cloudBusy}
                          />
                        </div>
                        <div className="account-actions">
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={cloudBusy}
                          >
                            {cloudBusy ? 'Verifying…' : 'Verify code'}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                )}
                {cloudFeedback ? <FeedbackLine feedback={cloudFeedback} /> : null}
              </>
            )}
          </section>

          <section aria-labelledby="account-data-heading" className="settings-section">
            <h3 id="account-data-heading" className="account-heading">
              <DownloadIcon className="size-4" aria-hidden="true" />
              Your data
            </h3>
            <p className="field-hint account-section-hint">
              Export a JSON copy of everything stored locally, or erase it from this browser. OmniQR
              runs no server of its own.
            </p>
            <div className="account-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={dataBusy}
                onClick={() => void handleExportAllData()}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export local data
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={dataBusy}
                onClick={() => void handleEraseAllData()}
              >
                <TrashIcon className="size-4" aria-hidden="true" />
                Delete all local data
              </button>
            </div>
            {dataFeedback ? <FeedbackLine feedback={dataFeedback} /> : null}
            <p className="field-hint account-meta">
              Deleting removes IndexedDB history, settings, display name and vault, clears the saved
              studio draft and onboarding state, and signs out locally. It does not delete a cloud
              auth account.
            </p>
          </section>
        </div>
      )}

      <div className="dialog-foot">
        <p className="field-hint !m-0 w-full text-center">
          Local-first: profile, vault and history stay in this browser. No account is required.
        </p>
      </div>
    </div>
  );
}
