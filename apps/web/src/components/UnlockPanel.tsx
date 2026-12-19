import { decryptStringDetailed, type DecryptFailureReason } from '@omniqr/core';
import { useId, useState, type FormEvent } from 'react';

import { AlertIcon, CheckIcon, CopyIcon } from './icons';

interface UnlockPanelProps {
  /** The encrypted envelope, raw base64url body, or Mode A unlock link. */
  readonly input: string;
  /** Optional callback when the user wants to use the decrypted plaintext. */
  readonly onUseText?: (text: string) => void;
}

const FAILURE_MESSAGES: Readonly<Record<DecryptFailureReason, string>> = {
  malformed:
    'This encrypted payload is malformed or incomplete. Check that the whole code was scanned, then try again.',
  'unsupported-version':
    'This encrypted payload uses a newer OmniQR format version that this build cannot open.',
  'empty-password': 'Enter the password to unlock this content.',
  'authentication-failed':
    'That password did not unlock this content. The password may be wrong or the code may have been altered.',
};

/**
 * Recipient-side decryption UI. It is shared by the scanner and the static
 * unlock page so both paths use the same authenticated-decryption code and the
 * same honest error messages. Passwords and plaintext stay in component state.
 */
export function UnlockPanel({ input, onUseText }: UnlockPanelProps) {
  const fieldId = useId();
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  async function handleUnlock(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setUnlocked(null);
    setCopied(false);
    setCopyError(false);

    try {
      const result = await decryptStringDetailed(input, password);
      if (result.ok) {
        setUnlocked(result.text);
        // Do not keep the password in memory after a successful unlock.
        setPassword('');
        setReveal(false);
      } else {
        setError(FAILURE_MESSAGES[result.reason]);
      }
    } catch {
      setError('The content could not be unlocked. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(): Promise<void> {
    if (unlocked === null) return;
    setCopyError(false);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(unlocked);
      setCopied(true);
    } catch {
      setCopyError(true);
    }
  }

  function handleUse(): void {
    if (unlocked !== null && onUseText) {
      onUseText(unlocked);
    }
  }

  return (
    <div className="unlock-panel">
      <form onSubmit={(event) => void handleUnlock(event)} className="unlock-form">
        <div>
          <label htmlFor={`${fieldId}-password`} className="module-label">
            Password
          </label>
          <div className="unlock-password-wrap">
            <input
              id={`${fieldId}-password`}
              type={reveal ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
              aria-describedby={`${fieldId}-hint`}
              placeholder="Enter the password for this code"
            />
            <button
              type="button"
              onClick={() => setReveal((value) => !value)}
              aria-label={reveal ? 'Hide password' : 'Show password'}
              aria-pressed={reveal}
              disabled={busy}
              className="unlock-password-toggle"
            >
              {reveal ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>
        <p id={`${fieldId}-hint`} className="field-hint !my-0">
          Decryption happens in this browser tab. The password is never sent anywhere or stored.
        </p>
        <div>
          <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary btn-lg">
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
        </div>
      </form>

      {error !== null ? (
        <p role="alert" className="field-error">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      {unlocked !== null ? (
        <div className="unlock-result">
          <p className="unlock-result-label">Unlocked content</p>
          <pre aria-label="Unlocked content">{unlocked}</pre>
          <div className="unlock-result-actions">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="btn btn-secondary btn-sm"
            >
              {copied ? (
                <CheckIcon className="size-3.5" aria-hidden="true" />
              ) : (
                <CopyIcon className="size-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy text'}
            </button>
            {onUseText ? (
              <button type="button" onClick={handleUse} className="btn btn-primary btn-sm">
                Use decrypted text
              </button>
            ) : null}
          </div>
          {copyError ? (
            <p role="alert" className="field-error">
              Copy was blocked by the browser. Select the text above and copy it manually.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
