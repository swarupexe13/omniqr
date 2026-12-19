import {
  base64urlEncode,
  buildUnlockUrl,
  encryptString,
  setArgon2ParamsForTest,
} from '@omniqr/core';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { UnlockPanel } from '../src/components/UnlockPanel';

beforeAll(() => {
  setArgon2ParamsForTest();
});

const PASSWORD = 'pässwörd-🔑';
const PLAINTEXT = 'Secret note: नमस्ते दुनिया 🚀';

async function unlockWith(
  user: ReturnType<typeof userEvent.setup>,
  password: string,
): Promise<void> {
  const field = screen.getByLabelText('Password');
  if (password.length > 0) {
    await user.type(field, password);
  }
  await user.click(screen.getByRole('button', { name: /^unlock$/i }));
}

describe('UnlockPanel', () => {
  it('reveals and hides the password field with an accessible toggle', async () => {
    const user = userEvent.setup();
    render(<UnlockPanel input="omniqrsec:bad" />);

    const field = screen.getByLabelText('Password') as HTMLInputElement;
    expect(field.type).toBe('password');

    const show = screen.getByRole('button', { name: /show password/i });
    expect(show.getAttribute('aria-pressed')).toBe('false');
    await user.click(show);

    expect(field.type).toBe('text');
    const hide = screen.getByRole('button', { name: /hide password/i });
    expect(hide.getAttribute('aria-pressed')).toBe('true');

    await user.click(hide);
    expect(field.type).toBe('password');
  });

  it('asks for a password before attempting decryption', async () => {
    const envelope = await encryptString('note', 'some-password');
    const user = userEvent.setup();
    render(<UnlockPanel input={envelope} />);
    await unlockWith(user, '');

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/enter the password/i);
    });
    expect(screen.queryByLabelText('Unlocked content')).toBeNull();
  });

  it('explains malformed and unsupported payloads without attempting decryption', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<UnlockPanel input="omniqrsec:not-valid-base64url!!" />);
    await unlockWith(user, 'pw');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/malformed or incomplete/i);
    });
    unmount();

    const unsupportedVersion = base64urlEncode(
      Uint8Array.from({ length: 60 }, (_, index) => (index === 0 ? 2 : index)),
    );
    render(<UnlockPanel input={`omniqrsec:${unsupportedVersion}`} />);
    await unlockWith(user, 'pw');
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/newer OmniQR format version/i);
    });
  });

  it('unlocks a real Mode B envelope, clears the password, and offers copy and use actions', async () => {
    const envelope = await encryptString(PLAINTEXT, PASSWORD);
    const user = userEvent.setup();
    const copyText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const onUseText = vi.fn();

    render(<UnlockPanel input={envelope} onUseText={onUseText} />);

    await unlockWith(user, 'definitely-wrong');
    await waitFor(
      () => {
        expect(screen.getByRole('alert').textContent).toMatch(/did not unlock/i);
      },
      { timeout: 5000 },
    );
    expect(screen.queryByLabelText('Unlocked content')).toBeNull();

    const field = screen.getByLabelText('Password') as HTMLInputElement;
    await user.clear(field);
    await unlockWith(user, PASSWORD);

    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(PLAINTEXT);
      },
      { timeout: 5000 },
    );
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(screen.getByRole('button', { name: /copy text/i }));
    await waitFor(() => {
      expect(copyText).toHaveBeenCalledWith(PLAINTEXT);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /copied/i })).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /use decrypted text/i }));
    expect(onUseText).toHaveBeenCalledWith(PLAINTEXT);
  });

  it('unlocks a Mode A unlock link through the same panel', async () => {
    const envelope = await encryptString(PLAINTEXT, PASSWORD);
    const link = buildUnlockUrl(envelope, 'https://example.com/unlock.html');
    const user = userEvent.setup();
    render(<UnlockPanel input={link} />);

    await unlockWith(user, PASSWORD);
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(PLAINTEXT);
      },
      { timeout: 5000 },
    );
  });

  it('reports clipboard failures instead of pretending the copy succeeded', async () => {
    const envelope = await encryptString(PLAINTEXT, PASSWORD);
    const user = userEvent.setup();
    const copyText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('blocked'));

    render(<UnlockPanel input={envelope} />);
    await unlockWith(user, PASSWORD);
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content')).toBeTruthy();
      },
      { timeout: 5000 },
    );

    await user.click(screen.getByRole('button', { name: /copy text/i }));
    await waitFor(() => {
      expect(copyText).toHaveBeenCalledWith(PLAINTEXT);
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/copy was blocked/i);
    });
    // The button never claims success after a failed copy.
    expect(screen.getByRole('button', { name: /copy text/i })).toBeTruthy();
  });

  it('does not show the use action when no onUseText handler is supplied', async () => {
    const envelope = await encryptString(PLAINTEXT, PASSWORD);
    const user = userEvent.setup();
    render(<UnlockPanel input={envelope} />);
    await unlockWith(user, PASSWORD);
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content')).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.queryByRole('button', { name: /use decrypted text/i })).toBeNull();
  });
});
