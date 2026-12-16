import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BulkView } from '../src/components/BulkView';

function stubObjectUrl(): void {
  // happy-dom lacks createObjectURL; the download path only needs it to exist.
  if (typeof URL.createObjectURL !== 'function') {
    URL.createObjectURL = vi.fn(() => 'blob:omniqr-test');
    URL.revokeObjectURL = vi.fn();
  }
}

function pickCsv(content: string, name = 'links.csv'): void {
  const file = new File([content], name, { type: 'text/csv' });
  fireEvent.change(screen.getByLabelText(/csv file/i), { target: { files: [file] } });
}

describe('BulkView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the upload state before any file', () => {
    render(<BulkView onClose={() => undefined} />);

    expect(screen.getByRole('heading', { name: /bulk generation/i })).toBeTruthy();
    expect(screen.getByLabelText(/csv file/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /generate zip/i })).toBeNull();
  });

  it('shows parsed row counts and column controls after picking a file', async () => {
    render(<BulkView onClose={() => undefined} />);
    stubObjectUrl();

    pickCsv('title,url\nMenu,https://example.com/menu\nTicket,https://example.com/ticket\n');

    await waitFor(() => {
      // 3 parsed rows (header + 2 data), 2 columns.
      const info = screen.getByText(/columns/i).textContent ?? '';
      expect(info).toMatch(/3 rows/);
      expect(info).toMatch(/2 columns/);
    });
    expect(screen.getByLabelText(/payload column/i)).toBeTruthy();
    expect(screen.getByLabelText(/name column/i)).toBeTruthy();
    expect(screen.getByLabelText(/first row is a header/i)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /generate zip/i }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('generates a ZIP and reports the result', async () => {
    const user = userEvent.setup();
    render(<BulkView onClose={() => undefined} />);
    stubObjectUrl();

    pickCsv('https://example.com/one\nhttps://example.com/two\n');
    await waitFor(() => {
      expect(screen.getByText(/2 rows/i)).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /generate zip/i }));

    await waitFor(() => {
      expect(screen.getByText(/2 codes written to omniqr-bulk-codes\.zip/i)).toBeTruthy();
    });
  });

  it('shows a parse error for unreadable files', async () => {
    render(<BulkView onClose={() => undefined} />);

    // A file whose text() rejects exercises the error branch.
    const badFile = new File(['x'], 'bad.csv', { type: 'text/csv' });
    vi.spyOn(badFile, 'text').mockRejectedValue(new Error('read failure'));
    fireEvent.change(screen.getByLabelText(/csv file/i), { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/could not be read as CSV/i);
    });
  });

  it('shows an error when the payload column holds no values', async () => {
    const user = userEvent.setup();
    render(<BulkView onClose={() => undefined} />);
    stubObjectUrl();

    // Two columns; every payload cell in column 2 is empty.
    pickCsv('a,\nb,\n');
    await waitFor(() => {
      expect(screen.getByLabelText(/payload column/i)).toBeTruthy();
    });

    await user.selectOptions(screen.getByLabelText(/payload column/i), '1');
    await user.click(screen.getByRole('button', { name: /generate zip/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/No payloads found/i);
    });
  });
});
