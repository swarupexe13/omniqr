import { beforeEach, describe, expect, it } from 'vitest';

import {
  DRAFT_STORAGE_KEY,
  ONBOARDING_DISMISSED_VALUE,
  ONBOARDING_STORAGE_KEY,
  clearDraft,
  dismissOnboarding,
  isOnboardingDismissed,
  loadDraft,
  resetOnboarding,
  saveDraft,
} from '../src/lib/draft';

beforeEach(() => {
  window.localStorage.clear();
});

describe('studio draft storage', () => {
  it('returns null when no draft is stored', () => {
    expect(loadDraft()).toBeNull();
  });

  it('saves and restores the plain-text draft', () => {
    expect(saveDraft('hello draft', 1234)).toBe(true);
    expect(loadDraft()).toEqual({ version: 1, mode: 'text', text: 'hello draft', savedAt: 1234 });

    expect(saveDraft('updated', 5678)).toBe(true);
    expect(loadDraft()?.text).toBe('updated');
  });

  it('removes the draft when saving empty text', () => {
    saveDraft('something', 1);
    expect(saveDraft('', 2)).toBe(true);
    expect(loadDraft()).toBeNull();
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('clears the draft', () => {
    saveDraft('something', 1);
    clearDraft();
    expect(loadDraft()).toBeNull();
  });

  it('ignores malformed, stale-version, empty, and partial drafts', () => {
    const invalidValues = [
      '{not json',
      '[]',
      JSON.stringify({ version: 2, mode: 'text', text: 'old', savedAt: 1 }),
      JSON.stringify({ version: 1, mode: 'wifi', text: 'wrong mode', savedAt: 1 }),
      JSON.stringify({ version: 1, mode: 'text', text: '', savedAt: 1 }),
      JSON.stringify({ version: 1, mode: 'text', text: 'no timestamp' }),
      JSON.stringify({ version: 1, mode: 'text', text: 'bad timestamp', savedAt: 'later' }),
      JSON.stringify({ version: 1, mode: 'text', text: 42, savedAt: 1 }),
    ];
    for (const value of invalidValues) {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, value);
      expect(loadDraft(), value).toBeNull();
    }
  });

  it('survives unavailable storage without throwing', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;

    expect(loadDraft(broken)).toBeNull();
    expect(saveDraft('text', 1, broken)).toBe(false);
    expect(() => clearDraft(broken)).not.toThrow();
  });
});

describe('onboarding notice state', () => {
  it('starts visible and stays dismissed once dismissed', () => {
    expect(isOnboardingDismissed()).toBe(false);
    dismissOnboarding();
    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe(ONBOARDING_DISMISSED_VALUE);
    expect(isOnboardingDismissed()).toBe(true);
  });

  it('resets so the notice appears again after data is erased', () => {
    dismissOnboarding();
    resetOnboarding();
    expect(isOnboardingDismissed()).toBe(false);
  });
});
