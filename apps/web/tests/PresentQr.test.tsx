import { encodeQr } from '@omniqr/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PresentQr } from '../src/components/PresentQr';
import { rasterToPngBlob } from '../src/lib/artisticExport';
import { triggerDownload } from '../src/lib/download';

vi.mock('../src/lib/download', () => ({ triggerDownload: vi.fn() }));
vi.mock('../src/lib/artisticExport', () => ({ rasterToPngBlob: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('shows only the code and confirms before saving a fresh preview', async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal('confirm', confirm);
  vi.mocked(rasterToPngBlob).mockResolvedValue(new Blob(['test'], { type: 'image/png' }));
  const first = encodeQr('private message').raster;
  const second = encodeQr('updated').raster;
  const view = render(<PresentQr raster={first} confirmExport />);
  fireEvent.click(screen.getByText('Show QR'));
  await screen.findByText(/verified preview/i);
  expect(screen.getByRole('dialog').textContent).not.toContain('private message');
  fireEvent.click(screen.getByText('Save PNG'));
  expect(confirm).toHaveBeenCalledOnce();
  expect(triggerDownload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('Close QR preview'));
  view.rerender(<PresentQr raster={second} confirmExport />);
  fireEvent.click(screen.getByText('Show QR'));
  await screen.findByText(/verified preview/i);
  expect(rasterToPngBlob).toHaveBeenLastCalledWith(second);
  fireEvent.click(screen.getByText('Save PNG'));
  expect(triggerDownload).toHaveBeenCalledWith(expect.any(File), 'omniqr.png');
});

it('explains when PNG creation fails', async () => {
  vi.mocked(rasterToPngBlob).mockRejectedValueOnce(new Error());
  render(<PresentQr raster={encodeQr('example').raster} confirmExport={false} />);
  fireEvent.click(screen.getByText('Show QR'));
  await screen.findByText(/PNG unavailable/);
  expect(screen.getByText('Save PNG').hasAttribute('disabled')).toBe(true);
});
