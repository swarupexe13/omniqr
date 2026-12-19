import type { HistoryEntry, HistoryQuery } from '@omniqr/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axeCore from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HistoryView } from '../src/components/HistoryView';

const originalConfirm = Object.getOwnPropertyDescriptor(window, 'confirm');
const originalPrompt = Object.getOwnPropertyDescriptor(window, 'prompt');

function stubConfirm(implementation: (message?: string) => boolean) {
  const fn = vi.fn(implementation);
  Object.defineProperty(window, 'confirm', { configurable: true, value: fn });
  return fn;
}

function stubPrompt(implementation: (message?: string, defaultText?: string) => string | null) {
  const fn = vi.fn(implementation);
  Object.defineProperty(window, 'prompt', { configurable: true, value: fn });
  return fn;
}

afterEach(() => {
  if (originalConfirm) Object.defineProperty(window, 'confirm', originalConfirm);
  else Reflect.deleteProperty(window, 'confirm');
  if (originalPrompt) Object.defineProperty(window, 'prompt', originalPrompt);
  else Reflect.deleteProperty(window, 'prompt');
});

const mocks = vi.hoisted(() => ({
  queryHistory: vi.fn(),
  countHistory: vi.fn(),
  updateHistoryEntry: vi.fn(),
  deleteHistoryEntry: vi.fn(),
  bulkDeleteHistory: vi.fn(),
  bulkUpdateFavourite: vi.fn(),
  bulkAddTags: vi.fn(),
  bulkRemoveTags: vi.fn(),
  exportHistory: vi.fn(),
  importHistory: vi.fn(),
  downloadQrPng: vi.fn(),
  downloadQrSvg: vi.fn(),
  downloadQrPdf: vi.fn(),
}));

vi.mock('@omniqr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@omniqr/core')>();
  return {
    ...actual,
    queryHistory: mocks.queryHistory,
    countHistory: mocks.countHistory,
    updateHistoryEntry: mocks.updateHistoryEntry,
    deleteHistoryEntry: mocks.deleteHistoryEntry,
    bulkDeleteHistory: mocks.bulkDeleteHistory,
    bulkUpdateFavourite: mocks.bulkUpdateFavourite,
    bulkAddTags: mocks.bulkAddTags,
    bulkRemoveTags: mocks.bulkRemoveTags,
    exportHistory: mocks.exportHistory,
    importHistory: mocks.importHistory,
  };
});

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return {
    ...actual,
    downloadQrPng: mocks.downloadQrPng,
    downloadQrSvg: mocks.downloadQrSvg,
  };
});

vi.mock('../src/lib/pdfExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/pdfExport')>();
  return { ...actual, downloadQrPdf: mocks.downloadQrPdf };
});

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

const ENTRIES: readonly HistoryEntry[] = [
  {
    id: 'entry-1',
    createdAt: NOW,
    updatedAt: NOW,
    label: 'Launch link',
    payload: 'https://omniqr.studio/launch',
    mode: 'text',
    errorCorrectionLevel: 'M',
    exportSize: 1024,
    exportFormat: 'png',
    tags: ['launch', 'website'],
    favourite: true,
    source: 'generator',
  },
  {
    id: 'entry-2',
    createdAt: NOW - 60_000,
    updatedAt: NOW - 60_000,
    payload: 'WIFI:T:WPA;S:Studio-5G;P:secret;;',
    mode: 'wifi',
    errorCorrectionLevel: 'M',
    exportSize: 512,
    exportFormat: 'svg',
    tags: ['guest'],
    favourite: false,
    source: 'generator',
  },
  {
    id: 'entry-3',
    createdAt: NOW - 120_000,
    updatedAt: NOW - 120_000,
    label: 'Encrypted brief',
    payload: 'omniqrsec:v1.demo-ciphertext',
    mode: 'secure',
    errorCorrectionLevel: 'H',
    exportSize: 1024,
    exportFormat: 'pdf',
    tags: ['private'],
    favourite: false,
    source: 'generator',
  },
  {
    id: 'entry-4',
    createdAt: NOW - 180_000,
    updatedAt: NOW - 180_000,
    payload: 'Scanned field note',
    mode: 'scanned',
    errorCorrectionLevel: 'M',
    exportSize: 512,
    exportFormat: 'png',
    tags: ['field'],
    favourite: false,
    source: 'scanner',
  },
];

function filterEntries(list: readonly HistoryEntry[], query?: HistoryQuery): HistoryEntry[] {
  let result = [...list];
  const text = query?.query?.toLowerCase();
  if (text) {
    result = result.filter(
      (entry) =>
        entry.label?.toLowerCase().includes(text) ||
        entry.payload.toLowerCase().includes(text) ||
        entry.tags.some((tag) => tag.toLowerCase().includes(text)),
    );
  }
  const modes = query?.modes;
  if (modes && modes.length > 0) {
    result = result.filter((entry) => modes.includes(entry.mode));
  }
  const tags = query?.tags;
  if (tags && tags.length > 0) {
    result = result.filter((entry) => tags.some((tag) => entry.tags.includes(tag)));
  }
  if (query?.favouriteOnly) {
    result = result.filter((entry) => entry.favourite);
  }
  const source = query?.source;
  if (source) {
    result = result.filter((entry) => entry.source === source);
  }
  return result;
}

function renderHistory(
  overrides: { onClose?: () => void; onUseEntry?: (entry: HistoryEntry) => void } = {},
) {
  const onClose = overrides.onClose ?? vi.fn();
  const onUseEntry = overrides.onUseEntry ?? vi.fn();
  const view = render(<HistoryView onClose={onClose} onUseEntry={onUseEntry} />);
  return { ...view, onClose, onUseEntry };
}

async function waitForEntries(): Promise<void> {
  await screen.findByText('Launch link');
}

beforeEach(() => {
  mocks.queryHistory.mockReset();
  mocks.queryHistory.mockImplementation(async (query?: HistoryQuery) =>
    filterEntries(ENTRIES, query),
  );
  mocks.countHistory.mockReset();
  mocks.countHistory.mockImplementation(
    async (query?: HistoryQuery) => filterEntries(ENTRIES, query).length,
  );
  mocks.updateHistoryEntry.mockReset();
  mocks.updateHistoryEntry.mockResolvedValue(undefined);
  mocks.deleteHistoryEntry.mockReset();
  mocks.deleteHistoryEntry.mockResolvedValue(undefined);
  mocks.bulkDeleteHistory.mockReset();
  mocks.bulkDeleteHistory.mockResolvedValue(undefined);
  mocks.bulkUpdateFavourite.mockReset();
  mocks.bulkUpdateFavourite.mockResolvedValue(undefined);
  mocks.bulkAddTags.mockReset();
  mocks.bulkAddTags.mockResolvedValue(undefined);
  mocks.bulkRemoveTags.mockReset();
  mocks.bulkRemoveTags.mockResolvedValue(undefined);
  mocks.exportHistory.mockReset();
  mocks.exportHistory.mockResolvedValue('{"version":1,"entries":[]}');
  mocks.importHistory.mockReset();
  mocks.importHistory.mockResolvedValue({
    imported: 2,
    skipped: 1,
    errors: ['Skipped unsupported mode.'],
  });
  mocks.downloadQrPng.mockReset();
  mocks.downloadQrPng.mockResolvedValue(undefined);
  mocks.downloadQrSvg.mockReset();
  mocks.downloadQrSvg.mockResolvedValue(undefined);
  mocks.downloadQrPdf.mockReset();
  mocks.downloadQrPdf.mockResolvedValue(undefined);
});

describe('HistoryView', () => {
  it('renders a library grid with real QR thumbnails, payloads, and status indicators', async () => {
    const { container } = renderHistory();
    await waitForEntries();

    expect(screen.getByText('4 entries')).toBeTruthy();
    expect(screen.getByText('https://omniqr.studio/launch')).toBeTruthy();
    expect(screen.getByText('M · 1024px · PNG')).toBeTruthy();
    expect(screen.getByText('H · 1024px · PDF')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: 'QR code thumbnail' })).toHaveLength(4);
    expect(screen.getAllByRole('img', { name: 'Favourite' })).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: 'Scanned' })).toHaveLength(1);
    expect(screen.getByText('Encrypted')).toBeTruthy();
    expect(container.querySelectorAll('.history-card')).toHaveLength(4);
    expect(screen.getByText('4 entries')).toBeTruthy();
  });

  it('switches between grid and list layouts', async () => {
    const user = userEvent.setup();
    const { container } = renderHistory();
    await waitForEntries();

    const gridButton = screen.getByRole('button', { name: 'Grid view' });
    const listButton = screen.getByRole('button', { name: 'List view' });
    expect(gridButton.getAttribute('aria-pressed')).toBe('true');

    await user.click(listButton);

    expect(listButton.getAttribute('aria-pressed')).toBe('true');
    expect(gridButton.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.history-row')).toHaveLength(4);
    expect(container.querySelectorAll('.history-card')).toHaveLength(0);

    await user.click(gridButton);
    expect(container.querySelectorAll('.history-card')).toHaveLength(4);
  });

  it('searches payloads and labels and shows the singular entry count', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    await user.type(screen.getByLabelText('Search history'), 'launch');

    await waitFor(() => {
      expect(screen.queryByText('Studio-5G')).toBeNull();
    });
    expect(screen.queryByText('WIFI:T:WPA;S:Studio-5G;P:secret;;')).toBeNull();
    expect(screen.getByText('1 entry')).toBeTruthy();
    expect(mocks.queryHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: 'launch' }),
    );
    expect(screen.getAllByRole('img', { name: 'QR code thumbnail' })).toHaveLength(1);
  });

  it('filters by mode chip and clears the filter', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    const filterGroup = screen.getByRole('group', { name: 'Filter by mode' });
    const secureChip = within(filterGroup).getByRole('button', { name: 'Secure' });
    await user.click(secureChip);

    expect(secureChip.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => {
      expect(screen.queryByText('Launch link')).toBeNull();
    });
    expect(screen.getByText('Encrypted brief')).toBeTruthy();
    expect(mocks.queryHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({ modes: ['secure'] }),
    );

    const clearButton = screen.getByRole('button', { name: 'Clear mode filter' });
    expect((clearButton as HTMLButtonElement).disabled).toBe(false);
    await user.click(clearButton);

    await waitFor(() => {
      expect(screen.getByText('Launch link')).toBeTruthy();
    });
    expect(secureChip.getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the bulk actions menu open on first click and applies bulk favourites', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    const checkboxes = screen.getAllByLabelText('Select entry');
    await user.click(checkboxes[0]!);
    await user.click(checkboxes[1]!);
    expect(screen.getByText('2 selected')).toBeTruthy();

    const trigger = screen.getByRole('button', { name: 'Bulk actions' });
    await user.click(trigger);

    const menu = screen.getByRole('menu', { name: 'Bulk actions' });
    expect(menu).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Clicking outside dismisses the menu.
    fireEvent.click(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: 'Bulk actions' })).toBeNull();
    });

    await user.click(trigger);
    await user.click(
      within(screen.getByRole('menu', { name: 'Bulk actions' })).getByRole('menuitem', {
        name: 'Mark as favourite',
      }),
    );

    await waitFor(() => {
      expect(mocks.bulkUpdateFavourite).toHaveBeenCalledWith(['entry-1', 'entry-2'], true);
    });
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: 'Bulk actions' })).toBeNull();
    });
  });

  it('runs bulk delete and add-tag actions only after confirmation and prompt input', async () => {
    const user = userEvent.setup();
    const confirmSpy = stubConfirm(() => true);
    const promptSpy = stubPrompt(() => 'campaign');
    renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByLabelText('Select entry')[2]!);
    await user.click(screen.getByRole('button', { name: 'Bulk actions' }));
    await user.click(
      within(screen.getByRole('menu', { name: 'Bulk actions' })).getByRole('menuitem', {
        name: 'Add tag…',
      }),
    );

    await waitFor(() => {
      expect(promptSpy).toHaveBeenCalledWith('Enter tag to add:');
      expect(mocks.bulkAddTags).toHaveBeenCalledWith(['entry-3'], ['campaign']);
    });
    await waitFor(() => {
      expect(screen.queryByText('1 selected')).toBeNull();
    });

    await user.click(screen.getAllByLabelText('Select entry')[2]!);
    await user.click(screen.getByRole('button', { name: 'Bulk actions' }));
    await user.click(
      within(screen.getByRole('menu', { name: 'Bulk actions' })).getByRole('menuitem', {
        name: 'Delete selected',
      }),
    );

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith('Delete 1 selected entries?');
      expect(mocks.bulkDeleteHistory).toHaveBeenCalledWith(['entry-3']);
    });
  });

  it('renames an entry without touching its payload', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByRole('button', { name: 'Rename entry' })[0]!);
    const nameInput = screen.getByLabelText('Entry name') as HTMLInputElement;
    expect(nameInput.value).toBe('Launch link');

    await user.clear(nameInput);
    await user.type(nameInput, 'Campaign brief');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mocks.updateHistoryEntry).toHaveBeenCalledWith('entry-1', {
        label: 'Campaign brief',
      });
    });
    expect(mocks.updateHistoryEntry).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ payload: expect.anything() }),
    );
  });

  it('clears a rename back to an empty label and cancels edits', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByRole('button', { name: 'Rename entry' })[0]!);
    expect((screen.getByLabelText('Entry name') as HTMLInputElement).value).toBe('Launch link');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Entry name')).toBeNull();
    expect(mocks.updateHistoryEntry).not.toHaveBeenCalled();

    await user.click(screen.getAllByRole('button', { name: 'Rename entry' })[0]!);
    await user.clear(screen.getByLabelText('Entry name'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(mocks.updateHistoryEntry).toHaveBeenCalledWith('entry-1', { label: undefined });
    });
  });

  it('downloads entries in their stored format', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    const downloadButtons = screen.getAllByRole('button', { name: 'Download entry' });
    await user.click(downloadButtons[0]!);
    await waitFor(() => {
      expect(mocks.downloadQrPng).toHaveBeenCalledWith(
        expect.objectContaining({ size: expect.any(Number) }),
        1024,
        'omniqr-text-entry-1.png',
      );
    });

    await user.click(downloadButtons[1]!);
    await waitFor(() => {
      expect(mocks.downloadQrSvg).toHaveBeenCalledWith(
        expect.objectContaining({ size: expect.any(Number) }),
        512,
        'omniqr-wifi-entry-2.svg',
      );
    });

    await user.click(downloadButtons[2]!);
    await waitFor(() => {
      expect(mocks.downloadQrPdf).toHaveBeenCalledWith(
        expect.objectContaining({ size: expect.any(Number) }),
        'omniqr-secure-entry-3.pdf',
      );
    });
  });

  it('surfaces download errors as an alert', async () => {
    const user = userEvent.setup();
    mocks.downloadQrPng.mockRejectedValue(new Error('PNG rendering is unavailable.'));
    renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByRole('button', { name: 'Download entry' })[0]!);

    expect((await screen.findByRole('alert')).textContent).toMatch(/PNG rendering is unavailable/);
  });

  it('deletes a single entry only after confirmation', async () => {
    const user = userEvent.setup();
    const confirmSpy = stubConfirm(() => false);
    renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByRole('button', { name: 'Delete entry' })[0]!);
    expect(confirmSpy).toHaveBeenCalledWith('Delete this history entry?');
    expect(mocks.deleteHistoryEntry).not.toHaveBeenCalled();

    confirmSpy.mockReturnValueOnce(true);
    await user.click(screen.getAllByRole('button', { name: 'Delete entry' })[0]!);
    await waitFor(() => {
      expect(mocks.deleteHistoryEntry).toHaveBeenCalledWith('entry-1');
    });
  });

  it('hands an entry to the generator and closes the library', async () => {
    const user = userEvent.setup();
    const { onClose, onUseEntry } = renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByRole('button', { name: 'Use' })[0]!);

    expect(onUseEntry).toHaveBeenCalledWith(ENTRIES[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exports history JSON and imports pasted JSON with a result summary', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitForEntries();

    await user.click(screen.getByRole('button', { name: 'Import/Export' }));

    const heading = await screen.findByRole('heading', { name: 'Import / Export History' });
    const dialog = heading.closest('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText(/Preview \(\d+ chars\)/)).toBeTruthy();
    expect(mocks.exportHistory).toHaveBeenCalledTimes(1);

    fireEvent.change(within(dialog).getByLabelText('History JSON to import'), {
      target: { value: '{"version":1,"entries":[{"bad":true}]}' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Import' }));

    await waitFor(() => {
      expect(mocks.importHistory).toHaveBeenCalledWith('{"version":1,"entries":[{"bad":true}]}');
    });
    expect(within(dialog).getByText('Imported: 2, Skipped: 1')).toBeTruthy();
    expect(within(dialog).getByText('Skipped unsupported mode.')).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Import / Export History' })).toBeNull();
    });
  });

  it('passes an automated accessibility audit with entries and the bulk menu open', async () => {
    const user = userEvent.setup();
    const { container } = renderHistory();
    await waitForEntries();

    await user.click(screen.getAllByLabelText('Select entry')[0]!);
    await user.click(screen.getByRole('button', { name: 'Bulk actions' }));
    expect(screen.getByRole('menu', { name: 'Bulk actions' })).toBeTruthy();

    const results = await axeCore.run(container);
    const violations = results.violations.map(
      (violation) => `${violation.id}: ${violation.help} — ${violation.nodes.length} node(s)`,
    );
    expect(violations).toEqual([]);
  });

  it('shows an honest empty state when there are no entries', async () => {
    mocks.queryHistory.mockResolvedValue([]);
    mocks.countHistory.mockResolvedValue(0);
    renderHistory();

    expect(await screen.findByText('No history entries yet')).toBeTruthy();
    expect(screen.getByText('Generate or scan QR codes to build your history')).toBeTruthy();
  });

  it('shows a placeholder thumbnail when a payload cannot fit a standard QR code', async () => {
    const oversized: HistoryEntry = {
      ...ENTRIES[0]!,
      id: 'entry-huge',
      label: 'Oversized scanned blob',
      payload: 'x'.repeat(5000),
      mode: 'scanned',
      errorCorrectionLevel: 'L',
      source: 'scanner',
      favourite: false,
    };
    mocks.queryHistory.mockResolvedValue([oversized]);
    mocks.countHistory.mockResolvedValue(1);
    renderHistory();

    expect(await screen.findByRole('img', { name: 'QR thumbnail unavailable' })).toBeTruthy();
    expect(screen.getByText('Oversized scanned blob')).toBeTruthy();
  });
});
