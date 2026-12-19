import {
  base64urlEncode,
  buildUnlockUrl,
  encryptString,
  setArgon2ParamsForTest,
} from '@omniqr/core';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { resolveUnlockHref, UnlockPage } from '../src/components/UnlockPage';

beforeAll(() => {
  setArgon2ParamsForTest();
});

const PASSWORD = 'unlock-page-pw';
const PLAINTEXT = 'Unlocked from the static page नमस्ते';

async function makeLink(): Promise<string> {
  const envelope = await encryptString(PLAINTEXT, PASSWORD);
  return buildUnlockUrl(envelope, 'https://example.com/unlock.html');
}

describe('resolveUnlockHref', () => {
  it('treats a page without a fragment as empty', () => {
    expect(resolveUnlockHref('https://example.com/unlock.html')).toEqual({ kind: 'empty' });
    expect(resolveUnlockHref('https://example.com/unlock.html#')).toEqual({ kind: 'empty' });
    expect(resolveUnlockHref('not a url')).toEqual({ kind: 'empty' });
  });

  it('resolves a valid v1 unlock fragment without any network access', async () => {
    const href = await makeLink();
    const resolved = resolveUnlockHref(href);

    expect(resolved.kind).toBe('link');
    if (resolved.kind === 'link') {
      expect(resolved.envelope.startsWith('omniqrsec:')).toBe(true);
      expect(resolved.fragment).toBe(`#${href.split('#')[1]}`);
      expect(resolved.fragment).toMatch(/^#v1\.[A-Za-z0-9_-]+$/);
    }
  });

  it('reports unsupported versions separately from malformed fragments', () => {
    const unsupported = resolveUnlockHref('https://example.com/unlock.html#v2.abc');
    expect(unsupported.kind).toBe('error');
    if (unsupported.kind === 'error') {
      expect(unsupported.message).toMatch(/newer OmniQR format version/i);
    }

    const malformed = resolveUnlockHref('https://example.com/unlock.html#v1.%%%not-base64');
    expect(malformed.kind).toBe('error');
    if (malformed.kind === 'error') {
      expect(malformed.message).toMatch(/incomplete or damaged/i);
    }

    const wrongVersionBytes = base64urlEncode(
      Uint8Array.from({ length: 60 }, (_, index) => (index === 0 ? 9 : index)),
    );
    const unsupportedBytes = resolveUnlockHref(
      `https://example.com/unlock.html#v1.${wrongVersionBytes}`,
    );
    expect(unsupportedBytes.kind).toBe('error');
    if (unsupportedBytes.kind === 'error') {
      expect(unsupportedBytes.message).toMatch(/newer OmniQR format version/i);
    }
  });

  it('explains fragments that are not OmniQR unlock fragments', () => {
    const other = resolveUnlockHref('https://example.com/unlock.html#section-2');
    expect(other.kind).toBe('error');
    if (other.kind === 'error') {
      expect(other.message).toMatch(/does not contain encrypted OmniQR content/i);
    }
  });
});

describe('UnlockPage', () => {
  it('shows an empty-state explanation when opened without a fragment', () => {
    render(<UnlockPage href="https://example.com/unlock.html" />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Unlock encrypted content');
    expect(screen.getByText(/open a complete unlock link/i)).toBeTruthy();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('unlocks content from a valid link fragment and never shows a generic success after failure', async () => {
    const user = userEvent.setup();
    const href = await makeLink();
    render(<UnlockPage href={href} />);

    expect(screen.getByText('Encrypted content found')).toBeTruthy();
    expect(screen.getByText(/link fragment carried the encrypted payload/i)).toBeTruthy();
    expect(screen.queryByLabelText('Unlocked content')).toBeNull();

    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));
    await waitFor(
      () => {
        expect(screen.getByRole('alert').textContent).toMatch(/did not unlock/i);
      },
      { timeout: 5000 },
    );
    expect(screen.queryByLabelText('Unlocked content')).toBeNull();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));

    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(PLAINTEXT);
      },
      { timeout: 5000 },
    );
  });

  it('shows a specific error for a damaged link and still accepts a pasted envelope', async () => {
    const user = userEvent.setup();
    const envelope = await encryptString(PLAINTEXT, PASSWORD);
    render(<UnlockPage href="https://example.com/unlock.html#v1.A" />);

    expect(screen.getByRole('alert').textContent).toMatch(/incomplete or damaged/i);
    expect(screen.queryByLabelText('Password')).toBeNull();

    await user.type(screen.getByLabelText(/paste an encrypted payload/i), envelope);
    await user.click(screen.getByRole('button', { name: /open encrypted payload/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Password')).toBeTruthy();
    });
    expect(screen.getByText(/read from what you pasted/i)).toBeTruthy();

    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(PLAINTEXT);
      },
      { timeout: 5000 },
    );
  });

  it('accepts a full pasted unlock link as well as a raw envelope', async () => {
    const user = userEvent.setup();
    const href = await makeLink();
    render(<UnlockPage href="" />);

    await user.type(screen.getByLabelText(/paste an encrypted payload/i), href);
    await user.click(screen.getByRole('button', { name: /open encrypted payload/i }));
    expect(screen.getByLabelText('Password')).toBeTruthy();
  });

  it('rejects pasted text that is not an encrypted payload', async () => {
    const user = userEvent.setup();
    render(<UnlockPage href="" />);

    const paste = screen.getByLabelText(/paste an encrypted payload/i);
    await user.type(paste, 'just some plain text');
    await user.click(screen.getByRole('button', { name: /open encrypted payload/i }));

    expect(screen.getByRole('alert').textContent).toMatch(
      /not a complete OmniQR encrypted payload or unlock link/i,
    );
    expect(screen.queryByLabelText('Password')).toBeNull();
  });
});
