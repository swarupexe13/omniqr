import {
  DEFAULT_SETTINGS,
  decryptStringDetailed,
  parseUnlockUrl,
  setArgon2ParamsForTest,
  type AppSettings,
  type RgbaImage,
} from '@omniqr/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import { decodeArtisticImage } from '../src/lib/artisticImage';
import { DRAFT_STORAGE_KEY, ONBOARDING_STORAGE_KEY } from '../src/lib/draft';

const {
  addHistoryEntryMock,
  decodeArtisticImageMock,
  downloadIcsMock,
  downloadQrPdfMock,
  downloadQrPngMock,
  downloadQrSvgMock,
  exportArtisticQrMock,
  getSettingsMock,
  resetSettingsMock,
  saveSettingsMock,
} = vi.hoisted(() => ({
  addHistoryEntryMock: vi.fn(),
  decodeArtisticImageMock: vi.fn(),
  downloadIcsMock: vi.fn(),
  downloadQrPdfMock: vi.fn(),
  downloadQrPngMock: vi.fn(),
  downloadQrSvgMock: vi.fn(),
  exportArtisticQrMock: vi.fn(),
  getSettingsMock: vi.fn(),
  resetSettingsMock: vi.fn(),
  saveSettingsMock: vi.fn(),
}));

vi.mock('@omniqr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@omniqr/core')>();
  return {
    ...actual,
    addHistoryEntry: addHistoryEntryMock,
    getSettings: getSettingsMock,
    saveSettings: saveSettingsMock,
    resetSettings: resetSettingsMock,
  };
});

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return {
    ...actual,
    downloadIcs: downloadIcsMock,
    downloadQrPng: downloadQrPngMock,
    downloadQrSvg: downloadQrSvgMock,
  };
});

vi.mock('../src/lib/pdfExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/pdfExport')>();
  return { ...actual, downloadQrPdf: downloadQrPdfMock };
});

vi.mock('../src/lib/artisticExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/artisticExport')>();
  return { ...actual, exportArtisticQr: exportArtisticQrMock };
});

vi.mock('../src/lib/artisticImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/artisticImage')>();
  return { ...actual, decodeArtisticImage: decodeArtisticImageMock };
});

beforeAll(() => {
  setArgon2ParamsForTest();
});

beforeEach(() => {
  addHistoryEntryMock.mockReset();
  addHistoryEntryMock.mockResolvedValue(undefined);
  decodeArtisticImageMock.mockReset();
  downloadIcsMock.mockReset();
  downloadQrPdfMock.mockReset();
  downloadQrPdfMock.mockResolvedValue(undefined);
  downloadQrPngMock.mockReset();
  downloadQrPngMock.mockResolvedValue(undefined);
  downloadQrSvgMock.mockReset();
  exportArtisticQrMock.mockReset();
  exportArtisticQrMock.mockResolvedValue(undefined);
  getSettingsMock.mockReset();
  getSettingsMock.mockRejectedValue(new Error('IndexedDB unavailable'));
  resetSettingsMock.mockReset();
  saveSettingsMock.mockReset();
});

function getPngButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /download png/i }) as HTMLButtonElement;
}

function makeCoverImage(): RgbaImage {
  const data = new Uint8ClampedArray(4 * 4 * 4);
  for (let index = 0; index < 16; index += 1) {
    data[index * 4] = 230;
    data[index * 4 + 1] = 120;
    data[index * 4 + 2] = 60;
    data[index * 4 + 3] = 255;
  }
  return { width: 4, height: 4, data };
}

describe('App', () => {
  it('starts with a clear empty state and disabled exports', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Type it\.\s*Scan it\./);
    expect(screen.getByRole('img', { name: /no qr code generated yet/i })).toBeTruthy();
    expect(getPngButton().disabled).toBe(true);
    expect(screen.getByText('0 chars · 0 bytes')).toBeTruthy();
  });

  it('generates a live preview and enables exports after input', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText(/content/i), 'https://example.com/hello');

    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
    expect(screen.getByText('HTTPS', { exact: true })).toBeTruthy();
    expect(screen.getByText('25 chars · 25 bytes')).toBeTruthy();
    expect(getPngButton().disabled).toBe(false);
    expect(screen.getByRole('button', { name: /^svg$/i })).toBeTruthy();
  });

  it('updates recovery guidance and QR metadata when the level changes', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText(/content/i), 'Recovery test');
    const maximum = screen.getByRole('radio', { name: /H 30% maximum/i });

    await user.click(maximum);

    expect((maximum as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Most resilient/i)).toBeTruthy();
    expect(screen.getAllByText('H · 30%').length).toBeGreaterThan(0);
  });

  it('shows an accessible error next to the input when content is too large', () => {
    render(<App />);

    const input = screen.getByLabelText(/content/i);
    fireEvent.change(input, { target: { value: 'a'.repeat(2400) } });

    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toMatch(/too long/i);
    expect(screen.getByRole('img', { name: /qr preview unavailable/i })).toBeTruthy();
    expect(getPngButton().disabled).toBe(true);
  });

  it('offers PNG, SVG, and PDF export controls with correct enabled states', async () => {
    const user = userEvent.setup();
    render(<App />);

    const pdfButton = screen.getByRole('button', { name: /^pdf$/i }) as HTMLButtonElement;
    const svgButton = screen.getByRole('button', { name: /^svg$/i }) as HTMLButtonElement;
    expect(pdfButton.disabled).toBe(true);
    expect(svgButton.disabled).toBe(true);

    await user.type(screen.getByLabelText(/content/i), 'export controls check');

    expect(pdfButton.disabled).toBe(false);
    expect(svgButton.disabled).toBe(false);
    expect(getPngButton().disabled).toBe(false);
  });

  it('fills an example without submitting or navigating', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^a link$/i }));

    expect((screen.getByLabelText(/content/i) as HTMLTextAreaElement).value).toBe(
      'https://example.com',
    );
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
  });

  it('offers an accessible theme toggle', async () => {
    const user = userEvent.setup();
    render(<App />);

    const toggle = screen.getByRole('button', { name: /switch to dark mode/i });
    await user.click(toggle);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeTruthy();
  });

  it('builds a standard Wi-Fi code from the preset form', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('radio', { name: /^wi-fi$/i }));
    expect(screen.getByText('Waiting for details')).toBeTruthy();

    await user.type(screen.getByLabelText(/network name/i), 'Cafe Guest');
    await user.type(screen.getByLabelText(/password/i), 'secret123');

    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
    expect(screen.getByText(/Wi-Fi join code/)).toBeTruthy();
    expect(getPngButton().disabled).toBe(false);

    await user.click(screen.getByText(/view encoded payload/i));
    expect(screen.getByText('WIFI:T:WPA;S:Cafe Guest;P:secret123;;')).toBeTruthy();
  });

  it('shows a safe validation message for an invalid contact email', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('radio', { name: /^contact$/i }));
    await user.type(screen.getByLabelText(/first name/i), 'Ada');
    await user.type(screen.getByRole('textbox', { name: /^email$/i }), 'not-an-email');

    expect(screen.getByRole('alert').textContent).toMatch(/valid email address/i);
    expect(screen.getByRole('alert').textContent).not.toContain('not-an-email');
    expect(screen.getByText('Needs attention')).toBeTruthy();
    expect(screen.getByRole('img', { name: /qr preview unavailable/i })).toBeTruthy();
    expect(getPngButton().disabled).toBe(true);
  });

  it('rejects an event that ends before it starts', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('radio', { name: /^event$/i }));
    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Review' } });
    fireEvent.change(screen.getByLabelText(/^starts/i), {
      target: { value: '2026-12-16T10:00' },
    });
    fireEvent.change(screen.getByLabelText(/^ends/i), {
      target: { value: '2026-12-16T09:00' },
    });

    expect(screen.getByRole('alert').textContent).toMatch(/after the start/i);
    expect(getPngButton().disabled).toBe(true);
  });

  it('keeps a text draft when switching content types', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText(/content/i), 'Draft message');
    await user.click(screen.getByRole('radio', { name: /^wi-fi$/i }));
    expect(screen.queryByLabelText(/content/i)).toBeNull();

    await user.click(screen.getByRole('radio', { name: /^text$/i }));
    expect((screen.getByLabelText(/content/i) as HTMLTextAreaElement).value).toBe('Draft message');
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
  });

  it('shows live byte capacity and exact UTF-8 accounting for Unicode text', () => {
    render(<App />);
    const text = 'नमस्ते 🚀';
    fireEvent.change(screen.getByLabelText(/content/i), { target: { value: text } });

    const bytes = new TextEncoder().encode(text).length;
    const percent = Math.round((bytes / 2331) * 100);
    expect(screen.getByText(`${Array.from(text).length} chars · ${bytes} bytes`)).toBeTruthy();

    const progress = screen.getByRole('progressbar', { name: /QR byte capacity used/i });
    expect(progress.getAttribute('aria-valuenow')).toBe(String(percent));
    expect(progress.parentElement?.textContent).toMatch(
      new RegExp(`${bytes.toLocaleString('en-US')} / 2,331 bytes · ${percent}%`),
    );
    expect(
      screen.getByText(
        new RegExp(
          `${(2331 - bytes).toLocaleString('en-US')} bytes left at recovery level M · version \\d+\\.`,
        ),
      ),
    ).toBeTruthy();
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
    expect(screen.getByText(/^Standard QR · readable by ordinary scanners\.$/)).toBeTruthy();
  });

  it('explains over-capacity content and offers lower recovery or multi-frame remedies', async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByLabelText(/content/i) as HTMLTextAreaElement;

    fireEvent.change(input, { target: { value: 'a'.repeat(2400) } });
    expect(screen.getByRole('alert').textContent).toMatch(/too long/i);
    expect(screen.getByText(/Over capacity by 69 bytes/i)).toBeTruthy();
    expect(screen.getByText(/Nothing was truncated or generated/i)).toBeTruthy();
    expect(getPngButton().disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /Level L · 2,953 bytes/i }));
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getPngButton().disabled).toBe(false);
    const progress = screen.getByRole('progressbar', { name: /QR byte capacity used/i });
    expect(progress.parentElement?.textContent).toMatch(/2,400 \/ 2,953 bytes · 81%/);

    const words = 'word '.repeat(1000);
    fireEvent.change(input, { target: { value: words } });
    expect(screen.getByRole('alert').textContent).toMatch(/exceeds the 2,953-byte limit/i);
    expect(screen.getByRole('alert').textContent).toMatch(
      /No single QR code can hold more than 2,953 bytes/i,
    );
    expect(screen.queryByRole('button', { name: /^Level / })).toBeNull();
    expect(getPngButton().disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /Or split it across multi-frame codes/i }));
    expect(screen.getByRole('dialog', { name: /Multi-frame codes/i })).toBeTruthy();
    expect(
      (
        screen.getByPlaceholderText(
          /Paste or type the text you want to spread/i,
        ) as HTMLTextAreaElement
      ).value,
    ).toBe(words);
  });

  it('builds an RFC 5545 event, previews it, and downloads the exact encoded .ics', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('radio', { name: /^event$/i }));

    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Design review' } });
    fireEvent.change(screen.getByLabelText(/^starts/i), {
      target: { value: '2026-12-16T09:30' },
    });
    fireEvent.change(screen.getByLabelText(/^ends/i), {
      target: { value: '2026-12-16T10:30' },
    });
    fireEvent.change(screen.getByLabelText(/^time zone/i), {
      target: { value: 'Asia/Kolkata' },
    });
    fireEvent.change(screen.getByLabelText(/^location/i), {
      target: { value: 'Studio, Floor 2' },
    });
    fireEvent.change(screen.getByLabelText(/^description/i), {
      target: { value: 'Line one\nLine two; with, punctuation' },
    });
    fireEvent.change(screen.getByLabelText(/^organizer name/i), {
      target: { value: 'Events Team' },
    });
    fireEvent.change(screen.getByLabelText(/^organizer email/i), {
      target: { value: 'events@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^event url/i), {
      target: { value: 'https://example.com/events/design-review' },
    });

    const preview = screen.getByRole('region', { name: /calendar preview/i });
    expect(preview.textContent).toMatch(/Design review/);
    expect(preview.textContent).toMatch(/09:30/);
    expect(preview.textContent).toMatch(/16 Dec 2026/);
    expect(preview.textContent).toMatch(/Studio, Floor 2/);
    expect(preview.textContent).toMatch(/Events Team \(events@example\.com\)/);
    expect(
      screen.getByText(/phone cameras do not automatically create calendar events/i),
    ).toBeTruthy();
    expect(getPngButton().disabled).toBe(false);

    await user.click(screen.getByText(/view encoded payload/i));
    const encoded = screen.getByText(/BEGIN:VCALENDAR/).textContent ?? '';
    expect(encoded.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0')).toBe(true);
    expect(encoded).toContain('DTSTART:20261216T040000Z');
    expect(encoded).toContain('DTEND:20261216T050000Z');
    expect(encoded).toContain('SUMMARY:Design review');
    expect(encoded).toContain('ORGANIZER;CN=Events Team:mailto:events@example.com');

    await user.click(screen.getByRole('button', { name: /download \.ics/i }));
    expect(downloadIcsMock).toHaveBeenCalledTimes(1);
    expect(downloadIcsMock.mock.calls[0]?.[0]).toBe(encoded);
  });

  it('switches the event form to all-day dates and keeps the exclusive end date in sync', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('radio', { name: /^event$/i }));
    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Company offsite' } });

    await user.click(screen.getByLabelText(/all-day event/i));
    const starts = screen.getByLabelText(/^starts/i) as HTMLInputElement;
    expect(starts.type).toBe('date');
    fireEvent.change(starts, { target: { value: '2026-12-24' } });
    fireEvent.change(screen.getByLabelText(/^ends/i), { target: { value: '2026-12-25' } });

    const preview = screen.getByRole('region', { name: /calendar preview/i });
    expect(preview.textContent).toMatch(/24 Dec 2026/);
    expect(preview.textContent).toMatch(/Ends .*26 Dec 2026.*end date exclusive/i);

    await user.click(screen.getByText(/view encoded payload/i));
    const encoded = screen.getByText(/BEGIN:VCALENDAR/).textContent ?? '';
    expect(encoded).toContain('DTSTART;VALUE=DATE:20261224');
    expect(encoded).toContain('DTEND;VALUE=DATE:20261226');
  });

  it('encrypts offline Mode B content and decrypts only with the right password', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('radio', { name: /^secure$/i }));
    expect(screen.getByText(/Mode B — Offline encrypted/i)).toBeTruthy();

    await user.type(screen.getByLabelText(/content to encrypt/i), 'Secret lunch at 1pm 🚀');
    await user.type(screen.getByLabelText(/^password/i), 'strong-pw');
    const password = screen.getByLabelText(/^password/i) as HTMLInputElement;
    expect(password.type).toBe('password');
    await user.click(screen.getByRole('button', { name: /^show password$/i }));
    expect(password.type).toBe('text');
    expect(
      screen.getByRole('button', { name: /^hide password$/i }).getAttribute('aria-pressed'),
    ).toBe('true');

    await user.type(screen.getByLabelText(/^confirm password/i), 'strong');
    expect(screen.getByRole('alert').textContent).toBe('Passwords do not match.');
    expect(getPngButton().disabled).toBe(true);

    await user.type(screen.getByLabelText(/^confirm password/i), '-pw');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/Draft fits:/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /no qr code generated yet/i })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /encrypt & generate/i }));
    await waitFor(
      () => {
        expect(screen.getByText(/Encrypted payload ready/i)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getAllByText(/OmniQR-only · encrypted envelope/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();
    expect(getPngButton().disabled).toBe(false);

    await user.click(screen.getByText(/view encoded payload/i));
    const encoded = screen.getByText(/^omniqrsec:/).textContent ?? '';
    expect(encoded).not.toContain('Secret lunch');
    expect(encoded).not.toContain('strong-pw');
    expect(await decryptStringDetailed(encoded, 'strong-pw')).toEqual({
      ok: true,
      text: 'Secret lunch at 1pm 🚀',
    });
    expect(await decryptStringDetailed(encoded, 'wrong-password')).toEqual({
      ok: false,
      reason: 'authentication-failed',
    });
  });

  it('builds a Mode A smartphone link, rejects insecure origins, and warns about loopback URLs', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('radio', { name: /^secure$/i }));
    await user.click(screen.getByRole('radio', { name: /smartphone link/i }));
    expect(screen.getByText(/Mode A — Smartphone link/i)).toBeTruthy();

    await user.type(screen.getByLabelText(/content to encrypt/i), 'Linked secret');
    await user.type(screen.getByLabelText(/^password/i), 'pw-123');
    await user.type(screen.getByLabelText(/^confirm password/i), 'pw-123');

    const urlInput = screen.getByLabelText(/unlock page URL/i) as HTMLInputElement;
    await user.type(urlInput, 'http://example.com/unlock.html');
    expect(screen.getByRole('alert').textContent).toMatch(/must use HTTPS/i);
    await user.click(screen.getByRole('button', { name: /encrypt & generate/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/must use HTTPS/i);
    expect(getPngButton().disabled).toBe(true);
    expect(screen.queryByText(/Encrypted payload ready/i)).toBeNull();

    await user.clear(urlInput);
    await user.type(urlInput, 'http://localhost:5173/unlock.html');
    expect(screen.getByRole('status').textContent).toMatch(/only this device can open the link/i);

    await user.click(screen.getByRole('button', { name: /encrypt & generate/i }));
    await waitFor(
      () => {
        expect(screen.getByText(/Encrypted payload ready/i)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(
      screen.getAllByText(/Smartphone link · opens the OmniQR unlock page/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();

    await user.click(screen.getByText(/view encoded payload/i));
    const encoded =
      screen.getByText(/^http:\/\/localhost:5173\/unlock\.html#v1\./).textContent ?? '';
    const parsed = parseUnlockUrl(encoded);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.unlockPageUrl).toBe('http://localhost:5173/unlock.html');
    }
    expect(encoded).not.toContain('Linked secret');
    expect(await decryptStringDetailed(encoded, 'pw-123')).toEqual({
      ok: true,
      text: 'Linked secret',
    });
  });

  it('embeds an uploaded cover image, verifies the artistic QR, and exports only verified artifacts', async () => {
    const user = userEvent.setup();
    decodeArtisticImageMock.mockResolvedValue(makeCoverImage());
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('data:image/png;base64,AAAA');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const { unmount } = render(<App />);

    try {
      await user.click(screen.getByRole('radio', { name: /^artistic$/i }));
      expect(screen.getByLabelText(/image scale/i)).toBeTruthy();
      expect(screen.getByLabelText(/corner radius/i)).toBeTruthy();
      expect(screen.getByLabelText(/image opacity/i)).toBeTruthy();

      // Validation: content and image are both required before rendering.
      await user.click(screen.getByRole('button', { name: /generate artistic qr/i }));
      expect(screen.getByRole('alert').textContent).toMatch(/Enter the content to encode/i);

      const content = 'Artistic pipeline check';
      await user.type(screen.getByLabelText(/content to encode/i), content);
      await user.click(screen.getByRole('button', { name: /generate artistic qr/i }));
      expect(screen.getByRole('alert').textContent).toMatch(
        /Choose a PNG, JPEG, or WebP cover image/i,
      );

      const file = new File([new Uint8Array(64)], 'cover.png', { type: 'image/png' });
      await user.upload(screen.getByLabelText(/cover image/i), file);
      await waitFor(() => {
        expect(screen.getByText(/4 × 4 px decoded/)).toBeTruthy();
      });
      expect(screen.getByAltText('Cover image preview')).toBeTruthy();
      expect(decodeArtisticImage).toHaveBeenCalledWith(file);

      await user.type(screen.getByLabelText(/password \(optional\)/i), 'art-pw');
      await user.type(screen.getByLabelText(/^confirm password/i), 'different');
      await user.click(screen.getByRole('button', { name: /generate artistic qr/i }));
      expect(screen.getByRole('alert').textContent).toBe('Passwords do not match.');

      const confirm = screen.getByLabelText(/^confirm password/i);
      await user.clear(confirm);
      await user.type(confirm, 'art-pw');
      expect(screen.queryByRole('alert')).toBeNull();

      await user.click(screen.getByRole('button', { name: /generate artistic qr/i }));
      await waitFor(
        () => {
          expect(screen.getByText(/Verified artistic QR/i)).toBeTruthy();
        },
        { timeout: 8000 },
      );
      expect(screen.getByText(/decoded to the exact payload in the rendered pixels/i)).toBeTruthy();
      expect(screen.getAllByText(/OmniQR-only · encrypted envelope/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Password-protected content — unlock it in OmniQR/i)).toBeTruthy();
      expect(screen.getByRole('img', { name: 'Generated QR code preview' }).tagName).toBe('CANVAS');
      expect(screen.getByText(/Artistic QR keeps protected function patterns clear/i)).toBeTruthy();
      expect(getPngButton().disabled).toBe(false);

      await user.click(screen.getByText(/view encoded payload/i));
      const encrypted = screen.getByText(/^omniqrsec:/).textContent ?? '';
      expect(encrypted).not.toContain(content);
      expect(await decryptStringDetailed(encrypted, 'art-pw')).toEqual({
        ok: true,
        text: content,
      });

      await user.click(getPngButton());
      await waitFor(() => {
        expect(exportArtisticQrMock).toHaveBeenCalledTimes(1);
      });
      expect(exportArtisticQrMock).toHaveBeenCalledWith(
        expect.objectContaining({ payload: encrypted, encrypted: true, preset: 'clean' }),
        'png',
        1024,
      );
      await waitFor(() => {
        expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);
      });
      expect(addHistoryEntryMock).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: encrypted,
          mode: 'artistic',
          exportFormat: 'png',
          source: 'generator',
        }),
      );

      // A failed export surfaces the message and does not record a success.
      exportArtisticQrMock.mockRejectedValueOnce(new Error('SVG export failed verification.'));
      await user.click(screen.getByRole('button', { name: /^svg$/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('SVG export failed verification.');
      });
      expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);

      // Editing the content invalidates the verified artifact.
      fireEvent.change(screen.getByLabelText(/content to encode/i), {
        target: { value: 'Changed content' },
      });
      expect(screen.queryByText(/Verified artistic QR/i)).toBeNull();
      expect(screen.getByRole('img', { name: /no qr code generated yet/i })).toBeTruthy();
      expect(getPngButton().disabled).toBe(true);
    } finally {
      unmount();
      createObjectURL.mockRestore();
      revokeObjectURL.mockRestore();
    }
  });

  it('loads settings, applies changed defaults live, and prefills the unlock page URL', async () => {
    const stored: AppSettings = {
      ...DEFAULT_SETTINGS,
      theme: 'light',
      unlockPageUrl: 'https://unlock.example.com/unlock.html',
      defaultErrorCorrection: 'Q',
      defaultExportSize: 512,
    };
    getSettingsMock.mockResolvedValue(stored);
    saveSettingsMock.mockImplementation(async (next: AppSettings) => next);
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect((screen.getByLabelText('Output size') as HTMLSelectElement).value).toBe('512');
    });
    expect((screen.getByRole('radio', { name: /Q.*25%/i }) as HTMLInputElement).checked).toBe(true);

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const formatSelect = screen.getByLabelText('Export format') as HTMLSelectElement;
    expect(Array.from(formatSelect.options).map((option) => option.value)).toEqual([
      'png',
      'svg',
      'pdf',
    ]);

    await waitFor(() => {
      expect((screen.getByLabelText('Error correction') as HTMLSelectElement).value).toBe('Q');
    });
    await user.selectOptions(screen.getByLabelText('Error correction'), 'H');
    await waitFor(() => {
      expect(
        (screen.getByRole('radio', { name: /H 30% maximum/i }) as HTMLInputElement).checked,
      ).toBe(true);
    });
    expect(saveSettingsMock).toHaveBeenCalledWith(
      expect.objectContaining({ defaultErrorCorrection: 'H' }),
    );

    await user.selectOptions(formatSelect, 'pdf');
    expect(saveSettingsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultExportFormat: 'pdf', defaultErrorCorrection: 'H' }),
    );

    const unlockInput = screen.getByLabelText(/unlock page URL/i) as HTMLInputElement;
    expect(unlockInput.value).toBe('https://unlock.example.com/unlock.html');
    await user.clear(unlockInput);
    await user.type(unlockInput, 'https://vault.example.com/unlock.html');

    await user.selectOptions(screen.getByLabelText('Theme'), 'dark');
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /close settings/i }));
    await user.click(screen.getByRole('radio', { name: /^secure$/i }));
    await user.click(screen.getByRole('radio', { name: /smartphone link/i }));
    expect((screen.getByLabelText(/unlock page URL/i) as HTMLInputElement).value).toBe(
      'https://vault.example.com/unlock.html',
    );
  });

  it('shows an actionable storage message when settings cannot be loaded', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(
        /could not be loaded.*Defaults are shown/i,
      );
    });
  });

  it('verifies and exports a QR code, then records the export in history', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText(/content/i), 'History export check');
    await user.selectOptions(screen.getByLabelText('Output size'), '512');

    await user.click(getPngButton());
    await waitFor(() => {
      expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);
    });
    expect(downloadQrPngMock).toHaveBeenCalledTimes(1);
    expect(addHistoryEntryMock).toHaveBeenCalledWith({
      payload: 'History export check',
      mode: 'text',
      errorCorrectionLevel: 'M',
      exportSize: 512,
      exportFormat: 'png',
      tags: [],
      favourite: false,
      source: 'generator',
    });
  });

  it('reports export failures without recording a successful history entry', async () => {
    downloadQrPngMock.mockRejectedValue(new Error('PNG export is not available in this browser.'));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText(/content/i), 'Export failure check');
    await user.selectOptions(screen.getByLabelText('Output size'), '512');

    await user.click(getPngButton());
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'PNG export is not available in this browser.',
      );
    });
    expect(addHistoryEntryMock).not.toHaveBeenCalled();
  });

  it('asks for confirmation before exporting when the setting is enabled', async () => {
    getSettingsMock.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      confirmBeforeExport: true,
      defaultExportSize: 512,
    });
    const confirmMock = vi.fn().mockReturnValue(false);
    const originalConfirm = window.confirm;
    Object.defineProperty(window, 'confirm', { configurable: true, value: confirmMock });
    const user = userEvent.setup();
    render(<App />);

    try {
      await waitFor(() => {
        expect((screen.getByLabelText('Output size') as HTMLSelectElement).value).toBe('512');
      });
      await user.type(screen.getByLabelText(/content/i), 'Confirm export check');

      await user.click(getPngButton());
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(confirmMock.mock.calls[0]?.[0]).toMatch(/Download this QR code as PNG/i);
      expect(downloadQrPngMock).not.toHaveBeenCalled();
      expect(addHistoryEntryMock).not.toHaveBeenCalled();

      confirmMock.mockReturnValue(true);
      await user.click(getPngButton());
      await waitFor(() => {
        expect(addHistoryEntryMock).toHaveBeenCalledTimes(1);
      });
      expect(downloadQrPngMock).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'confirm', { configurable: true, value: originalConfirm });
    }
  });

  it('opens each workspace tool with Alt shortcuts and closes dialogs with Escape', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', altKey: true });
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).toBeNull();

    const shortcuts: readonly [string, RegExp][] = [
      ['s', /Scan a QR code/i],
      ['m', /Multi-frame codes/i],
      ['f', /File transfer codes/i],
      ['b', /Bulk generation/i],
      ['g', /^Settings$/i],
      ['h', /^History$/i],
      ['a', /^Account & vault$/i],
    ];
    for (const [key, name] of shortcuts) {
      fireEvent.keyDown(window, { key, altKey: true });
      expect(screen.getByRole('dialog', { name })).toBeTruthy();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name })).toBeNull();
    }
  });

  it('ignores other tool shortcuts while a dialog is open and keeps Alt+K available', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 's', altKey: true });
    expect(screen.getByRole('dialog', { name: /Scan a QR code/i })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'm', altKey: true });
    expect(screen.queryByRole('dialog', { name: /Multi-frame codes/i })).toBeNull();

    fireEvent.keyDown(window, { key: 'k', altKey: true });
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy();
  });

  it('keeps every navigation action reachable with an accessible name', () => {
    render(<App />);
    const header = screen.getByRole('banner');
    for (const name of [
      /scan a qr code/i,
      /multi-frame codes/i,
      /file transfer codes/i,
      /bulk generation from csv/i,
      /view history/i,
      /account and vault/i,
      /^settings$/i,
      /switch to dark mode/i,
    ]) {
      expect(within(header).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(header).getByRole('link', { name: /source on github/i })).toBeTruthy();
  });

  it('shows a one-time local onboarding notice that opens account setup or can be dismissed', async () => {
    const user = userEvent.setup();
    const first = render(<App />);

    expect(
      screen.getByRole('region', { name: /your qr studio, kept on this device/i }),
    ).toBeTruthy();
    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Set up your workspace' }));
    expect(screen.getByRole('dialog', { name: 'Account & vault' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: /your qr studio/i })).toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Close account and vault' }));
    first.unmount();

    const second = render(<App />);
    expect(screen.queryByRole('region', { name: /your qr studio/i })).toBeNull();
    second.unmount();

    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    const third = render(<App />);
    await user.click(screen.getByRole('button', { name: 'Start creating' }));
    expect(screen.queryByRole('region', { name: /your qr studio/i })).toBeNull();
    third.unmount();
    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe('1');
  });

  it('restores an autosaved plain-text draft after a reload and lets the user discard it', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(screen.getByRole('button', { name: 'Start creating' }));

    await user.type(screen.getByLabelText(/content/i), 'Unsent draft message');
    expect(JSON.parse(window.localStorage.getItem(DRAFT_STORAGE_KEY) ?? '{}')).toMatchObject({
      version: 1,
      mode: 'text',
      text: 'Unsent draft message',
    });
    expect(screen.queryByText('Draft restored from this browser.')).toBeNull();
    first.unmount();

    render(<App />);
    expect((screen.getByLabelText(/content/i) as HTMLTextAreaElement).value).toBe(
      'Unsent draft message',
    );
    expect(screen.getByText('Draft restored from this browser.')).toBeTruthy();
    expect(screen.getByRole('img', { name: /generated qr code preview/i })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect((screen.getByLabelText(/content/i) as HTMLTextAreaElement).value).toBe('');
    expect(screen.queryByText('Draft restored from this browser.')).toBeNull();
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('img', { name: /no qr code generated yet/i })).toBeTruthy();
  });
});
