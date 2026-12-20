import { buildUnlockUrl, encryptString, setArgon2ParamsForTest } from '@omniqr/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScanView } from '../src/components/ScanView';
import { decodeImageFile } from '../src/lib/imageScan';

const { addHistoryEntryMock } = vi.hoisted(() => ({
  addHistoryEntryMock: vi.fn(),
}));

vi.mock('@omniqr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@omniqr/core')>();
  return { ...actual, addHistoryEntry: addHistoryEntryMock };
});

vi.mock('../src/lib/imageScan', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/imageScan')>();
  return { ...actual, decodeImageFile: vi.fn() };
});

beforeAll(() => {
  setArgon2ParamsForTest();
});

beforeEach(() => {
  addHistoryEntryMock.mockReset();
  addHistoryEntryMock.mockResolvedValue(undefined);
  vi.mocked(decodeImageFile).mockReset();
});

function pickImage(
  user: ReturnType<typeof userEvent.setup>,
  file: File = new File([new Uint8Array(64)], 'code.png', { type: 'image/png' }),
): Promise<void> {
  return user.upload(screen.getByLabelText('Choose an image file'), file);
}

describe('ScanView', () => {
  it.each(['https://example.com/invite', 'https://name@example.com/', 'javascript:alert(1)'])(
    'labels a hidden message and only offers an explicit HTTPS destination without credentials for %s',
    async (text) => {
      const user = userEvent.setup();
      vi.mocked(decodeImageFile).mockImplementation(async (_file, onPhoto) => {
        onPhoto?.();
        return text;
      });
      render(<ScanView onPayloadDecoded={vi.fn()} onClose={vi.fn()} />);
      await pickImage(user);
      expect(await screen.findByText('Photo code detected')).toBeTruthy();
      const link = screen.queryByRole('link');
      if (text === 'https://example.com/invite') expect(link?.getAttribute('href')).toBe(text);
      else expect(link).toBeNull();
      expect(addHistoryEntryMock).not.toHaveBeenCalled();
    },
  );

  it('decodes an uploaded image, records scan history, and hands the payload to the generator', async () => {
    const user = userEvent.setup();
    vi.mocked(decodeImageFile).mockResolvedValue('https://example.com/scan');
    const onPayloadDecoded = vi.fn();
    const onClose = vi.fn();

    render(<ScanView onPayloadDecoded={onPayloadDecoded} onClose={onClose} />);
    await pickImage(user);

    expect(await screen.findByText('https://example.com/scan')).toBeTruthy();
    expect(screen.getByText('Web link')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /use this code/i }));

    expect(onPayloadDecoded).toHaveBeenCalledWith('https://example.com/scan');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);
    expect(addHistoryEntryMock).toHaveBeenCalledWith({
      payload: 'https://example.com/scan',
      mode: 'scanned',
      errorCorrectionLevel: 'M',
      exportSize: 1024,
      exportFormat: 'png',
      tags: [],
      favourite: false,
      source: 'scanner',
    });
  });

  it('unlocks a Mode B envelope in the scanner and records only the ciphertext', async () => {
    const user = userEvent.setup();
    const plaintext = 'Private scanner note 🚀';
    const envelope = await encryptString(plaintext, 'scanner-password');
    vi.mocked(decodeImageFile).mockResolvedValue(envelope);
    const onPayloadDecoded = vi.fn();
    const onClose = vi.fn();

    render(<ScanView onPayloadDecoded={onPayloadDecoded} onClose={onClose} />);
    await pickImage(user);

    expect(await screen.findByText('Encrypted content · OmniQR Secure')).toBeTruthy();
    expect(screen.getByText(/Ordinary cameras show this encrypted text as-is/i)).toBeTruthy();
    // Encrypted results are never handed over without the password.
    expect(screen.queryByRole('button', { name: /use this code/i })).toBeNull();

    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));
    await waitFor(
      () => {
        expect(screen.getByRole('alert').textContent).toMatch(/did not unlock/i);
      },
      { timeout: 5000 },
    );
    expect(addHistoryEntryMock).not.toHaveBeenCalled();

    const field = screen.getByLabelText('Password');
    await user.clear(field);
    await user.type(field, 'scanner-password');
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(plaintext);
      },
      { timeout: 5000 },
    );

    await user.click(screen.getByRole('button', { name: /use decrypted text/i }));

    expect(onPayloadDecoded).toHaveBeenCalledWith(plaintext);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);
    const entry = addHistoryEntryMock.mock.calls[0]?.[0] as { payload: string };
    expect(entry.payload).toBe(envelope);
    expect(entry.payload).not.toBe(plaintext);
  });

  it('recognises a Mode A unlock link and unlocks it through the shared panel', async () => {
    const user = userEvent.setup();
    const plaintext = 'Linked secret from scanner';
    const envelope = await encryptString(plaintext, 'link-password');
    const link = buildUnlockUrl(envelope, 'https://example.com/unlock.html');
    vi.mocked(decodeImageFile).mockResolvedValue(link);
    const onPayloadDecoded = vi.fn();
    const onClose = vi.fn();

    render(<ScanView onPayloadDecoded={onPayloadDecoded} onClose={onClose} />);
    await pickImage(user);

    expect(await screen.findByText('Password-protected link · OmniQR unlock page')).toBeTruthy();
    expect(
      screen.getByText(/This link carries encrypted content for an OmniQR unlock page/i),
    ).toBeTruthy();

    await user.type(screen.getByLabelText('Password'), 'link-password');
    await user.click(screen.getByRole('button', { name: /^unlock$/i }));
    await waitFor(
      () => {
        expect(screen.getByLabelText('Unlocked content').textContent).toBe(plaintext);
      },
      { timeout: 5000 },
    );

    await user.click(screen.getByRole('button', { name: /use decrypted text/i }));
    expect(onPayloadDecoded).toHaveBeenCalledWith(plaintext);
    expect(onClose).toHaveBeenCalledTimes(1);
    const entry = addHistoryEntryMock.mock.calls[0]?.[0] as { payload: string };
    expect(entry.payload).toBe(link);
  });

  it('reports unreadable images and images with no QR code without recording history', async () => {
    const user = userEvent.setup();
    const onPayloadDecoded = vi.fn();
    const onClose = vi.fn();
    vi.mocked(decodeImageFile).mockResolvedValue(null);

    render(<ScanView onPayloadDecoded={onPayloadDecoded} onClose={onClose} />);
    await pickImage(user);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/No readable QR code was found/i);
    });
    expect(screen.queryByRole('button', { name: /use this code/i })).toBeNull();

    vi.mocked(decodeImageFile).mockRejectedValue(new Error('decode failed'));
    await pickImage(user, new File([new Uint8Array(64)], 'second.png', { type: 'image/png' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/could not be read/i);
    });
    expect(addHistoryEntryMock).not.toHaveBeenCalled();
    expect(onPayloadDecoded).not.toHaveBeenCalled();
  });

  it('rejects unsupported or empty files before decoding', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<ScanView onPayloadDecoded={vi.fn()} onClose={vi.fn()} />);

    await pickImage(user, new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert').textContent).toMatch(
      /Choose a PNG, JPEG, WebP, GIF, or BMP image/i,
    );

    await pickImage(user, new File([], 'empty.png', { type: 'image/png' }));
    expect(screen.getByRole('alert').textContent).toMatch(/This image file is empty/i);

    expect(decodeImageFile).not.toHaveBeenCalled();
  });

  it('reports clipboard failures when copying a scanned result', async () => {
    const user = userEvent.setup();
    vi.mocked(decodeImageFile).mockResolvedValue('copy failure check');
    const copyText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValue(new Error('blocked'));

    render(<ScanView onPayloadDecoded={vi.fn()} onClose={vi.fn()} />);
    await pickImage(user);
    expect(await screen.findByText('copy failure check')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /copy raw content/i }));
    await waitFor(() => {
      expect(copyText).toHaveBeenCalledWith('copy failure check');
    });
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/Copy was blocked by the browser/i);
    });
  });

  it('clears the result when scanning another image', async () => {
    const user = userEvent.setup();
    vi.mocked(decodeImageFile).mockResolvedValue('first scan');
    render(<ScanView onPayloadDecoded={vi.fn()} onClose={vi.fn()} />);

    await pickImage(user);
    expect(await screen.findByText('first scan')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /scan another/i }));
    expect(screen.queryByText('first scan')).toBeNull();
    expect(screen.queryByRole('button', { name: /use this code/i })).toBeNull();
    expect(screen.getByLabelText('Choose an image file')).toBeTruthy();
  });

  it('surfaces camera permission errors as actionable messages', async () => {
    const originalMediaDevices = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError')),
      },
    });

    try {
      render(<ScanView onPayloadDecoded={vi.fn()} onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('radio', { name: /live camera/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toMatch(/Camera access was blocked/i);
      });
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: originalMediaDevices,
      });
    }
  });
});
