/**
 * Small, versioned localStorage helpers for the plain-text studio draft and
 * the one-time onboarding notice. Every function is defensive: restricted
 * webviews can throw on storage access, and stored JSON may be corrupt.
 */

export const DRAFT_STORAGE_KEY = 'omniqr-draft-v1';
export const ONBOARDING_STORAGE_KEY = 'omniqr-onboarding-dismissed';
export const ONBOARDING_DISMISSED_VALUE = '1';

export interface StudioDraft {
  readonly version: 1;
  readonly mode: 'text';
  readonly text: string;
  readonly savedAt: number;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function parseDraft(raw: string | null): StudioDraft | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== 1 || record.mode !== 'text') return null;
    if (typeof record.text !== 'string' || record.text.length === 0) return null;
    if (typeof record.savedAt !== 'number' || !Number.isFinite(record.savedAt)) return null;
    return { version: 1, mode: 'text', text: record.text, savedAt: record.savedAt };
  } catch {
    return null;
  }
}

/** Saves the plain-text draft. Returns false when storage is unavailable. */
export function saveDraft(text: string, now: number = Date.now(), storage?: Storage): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  if (text.length === 0) {
    try {
      target.removeItem(DRAFT_STORAGE_KEY);
      return true;
    } catch {
      return false;
    }
  }
  try {
    const draft: StudioDraft = { version: 1, mode: 'text', text, savedAt: now };
    target.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    // Quota exceeded or storage disabled: the draft simply is not persisted.
    return false;
  }
}

/** Loads a valid draft, or null when none exists or the data is malformed. */
export function loadDraft(storage?: Storage): StudioDraft | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return parseDraft(target.getItem(DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearDraft(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

/** True once the user has dismissed the first-run onboarding notice. */
export function isOnboardingDismissed(storage?: Storage): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    return target.getItem(ONBOARDING_STORAGE_KEY) === ONBOARDING_DISMISSED_VALUE;
  } catch {
    return false;
  }
}

export function dismissOnboarding(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(ONBOARDING_STORAGE_KEY, ONBOARDING_DISMISSED_VALUE);
  } catch {
    // The notice will simply reappear next time storage is available.
  }
}

export function resetOnboarding(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Nothing to reset when storage is unavailable.
  }
}
