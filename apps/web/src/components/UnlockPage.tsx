import { extractEnvelopeFromInput, parseUnlockUrl } from '@omniqr/core';
import { useState, type FormEvent } from 'react';

import { BrandMark } from './BrandMark';
import { UnlockPanel } from './UnlockPanel';
import { AlertIcon } from './icons';

export type UnlockLinkState =
  | { readonly kind: 'link'; readonly envelope: string; readonly fragment: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly message: string };

/**
 * Pure resolver for the page URL. Fragment parsing never performs network I/O
 * and never reads or writes the password.
 */
// eslint-disable-next-line react-refresh/only-export-components -- pure URL resolver is unit-tested alongside the page
export function resolveUnlockHref(href: string): UnlockLinkState {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'empty' };
  }

  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  if (hash.length === 0) return { kind: 'empty' };

  const parsed = parseUnlockUrl(href);
  if (parsed.ok) {
    return { kind: 'link', envelope: parsed.envelope, fragment: `#v1.${parsed.body}` };
  }

  switch (parsed.reason) {
    case 'unsupported-version':
      return {
        kind: 'error',
        message:
          'This unlock link uses a newer OmniQR format version that this build cannot open. Update the unlock page or ask for a fresh link.',
      };
    case 'malformed':
      return {
        kind: 'error',
        message:
          'This unlock link is incomplete or damaged. Ask for a fresh link, or paste the encrypted payload below.',
      };
    default:
      return {
        kind: 'error',
        message:
          'This link does not contain encrypted OmniQR content. Open a full unlock link, or paste the encrypted payload below.',
      };
  }
}

interface UnlockPageProps {
  /** Defaults to the current page URL; injectable for tests. */
  readonly href?: string;
}

export function UnlockPage({ href }: UnlockPageProps) {
  const [resolved] = useState<UnlockLinkState>(() =>
    resolveUnlockHref(href ?? window.location.href),
  );
  const [envelope, setEnvelope] = useState<string | null>(
    resolved.kind === 'link' ? resolved.envelope : null,
  );
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  function handleOpenPasted(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const extracted = extractEnvelopeFromInput(pasted);
    if (!extracted) {
      setPasteError(
        'That is not a complete OmniQR encrypted payload or unlock link. Check that the whole value was pasted.',
      );
      return;
    }
    setPasteError(null);
    setEnvelope(extracted);
  }

  return (
    <div className="unlock-shell">
      <header className="unlock-topbar">
        <div className="unlock-topbar-inner">
          <a href="/" className="brand-lockup" aria-label="OmniQR home">
            <span className="brand-mark-shell" aria-hidden="true">
              <BrandMark className="size-6" />
            </span>
            <span className="brand-text">
              <span className="brand-name">OmniQR</span>
              <span className="brand-tag">Secure unlock</span>
            </span>
          </a>
          <span className="unlock-section-title !m-0">Unlock page</span>
        </div>
      </header>

      <main className="unlock-main">
        <div className="unlock-hero">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Encrypted content · OmniQR Secure
          </p>
          <h1 className="unlock-title">Unlock encrypted content</h1>
          <p className="unlock-lede">
            The content behind this link is encrypted with AES-256-GCM. Enter the password you
            received separately to decrypt it. The password, the decrypted text, and the key never
            leave this browser tab.
          </p>
        </div>

        {resolved.kind === 'error' ? (
          <div role="alert" className="callout callout--danger mt-4">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{resolved.message}</span>
          </div>
        ) : null}

        {envelope !== null ? (
          <section aria-labelledby="unlock-heading" className="unlock-section">
            <h2 id="unlock-heading" className="unlock-section-title">
              Encrypted content found
            </h2>
            <p className="field-hint">
              {resolved.kind === 'link'
                ? 'The link fragment carried the encrypted payload. Browsers do not send fragments to the web server.'
                : 'The encrypted payload was read from what you pasted.'}
            </p>
            <div className="mt-4">
              <UnlockPanel key={envelope} input={envelope} />
            </div>
          </section>
        ) : (
          <section className="unlock-section">
            <p className="field-hint !m-0">
              {resolved.kind === 'empty'
                ? 'This page unlocks password-protected OmniQR links. Open a complete unlock link (it ends with #v1.…), or paste the encrypted payload below.'
                : 'Paste the encrypted payload or the full unlock link below instead.'}
            </p>
          </section>
        )}

        <section aria-labelledby="paste-heading" className="unlock-section">
          <h2 id="paste-heading" className="unlock-section-title">
            Have an encrypted payload instead?
          </h2>
          <form onSubmit={handleOpenPasted} className="mt-3 flex flex-col gap-2.5">
            <label htmlFor="unlock-paste" className="text-[0.8rem] leading-5 text-[var(--ink)]">
              Paste an encrypted payload (<code className="mono">omniqrsec:…</code>) or an unlock
              link
            </label>
            <textarea
              id="unlock-paste"
              value={pasted}
              onChange={(event) => {
                setPasted(event.target.value);
                setPasteError(null);
              }}
              rows={3}
              spellCheck={false}
              autoComplete="off"
              placeholder="omniqrsec:… or https://…/unlock.html#v1.…"
              className="module-code block w-full resize-y"
            />
            <div className="module-actions">
              <button
                type="submit"
                disabled={pasted.trim().length === 0}
                className="btn btn-secondary"
              >
                Open encrypted payload
              </button>
              {pasteError !== null ? (
                <p role="alert" className="field-error !mt-0">
                  {pasteError}
                </p>
              ) : null}
            </div>
          </form>
        </section>
      </main>

      <footer className="unlock-footer">
        <div className="unlock-footer-inner">
          OmniQR Secure uses AES-256-GCM with Argon2id password derivation. The password is never
          included in the QR code, this link, or any server request.
        </div>
      </footer>
    </div>
  );
}
