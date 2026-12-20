import {
  chunkFile,
  DEFAULT_BINARY_OPTIONS,
  base64urlEncode,
  serializeBinaryFrame,
} from '@omniqr/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { FileTransferView } from '../src/components/FileTransferView';

async function frameTextsForFile(content: Uint8Array, name = 'payload.bin'): Promise<string[]> {
  // Copy so the FilePart is a Uint8Array<ArrayBuffer> (Blob/File reject the
  // ArrayBufferLike view type statically, even though the bytes are safe).
  const bytes = new Uint8Array(content);
  const file = new File([bytes], name, { type: 'application/octet-stream' });
  const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS);
  return chunks.map((chunk) => base64urlEncode(serializeBinaryFrame(chunk)));
}

describe('FileTransferView', () => {
  it('renders encode and reassemble tabs', () => {
    render(<FileTransferView onClose={() => undefined} />);

    expect(screen.getByRole('heading', { name: /file transfer codes/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /encode/i }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /reassemble/i }).getAttribute('aria-selected')).toBe(
      'false',
    );
  });

  it('keeps the generate button disabled until a file is picked', () => {
    render(<FileTransferView onClose={() => undefined} />);

    const button = screen.getByRole('button', { name: /generate codes/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('rejects files above the UI size limit with a clear error', async () => {
    render(<FileTransferView onClose={() => undefined} />);

    // 1 MiB + 1 byte exceeds the documented UI limit.
    const oversized = new Uint8Array(1024 * 1024 + 1);
    const file = new File([oversized], 'huge.bin', { type: 'application/octet-stream' });
    fireEvent.change(screen.getByLabelText(/file \(max/i), { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(
        /larger than the 1,048,576-byte limit/i,
      );
    });
    expect(
      (screen.getByRole('button', { name: /generate codes/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('generates one preview per code for a small file', async () => {
    const user = userEvent.setup();
    render(<FileTransferView onClose={() => undefined} />);

    const content = new TextEncoder().encode('small file for qr transfer');
    const file = new File([content], 'note.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(/file \(max/i), { target: { files: [file] } });

    await user.click(screen.getByRole('button', { name: /generate codes/i }));

    await waitFor(() => {
      expect(screen.getByText(/1 code .* 26 bytes/i)).toBeTruthy();
    });
    expect(screen.getAllByRole('img', { name: /generated qr code preview/i }).length).toBe(1);
  });

  it('reports derived completion, coverage, and integrity metrics for an encoded file', async () => {
    const user = userEvent.setup();
    render(<FileTransferView onClose={() => undefined} />);

    const content = new TextEncoder().encode('small file for qr transfer');
    const file = new File([content], 'note.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(/file \(max/i), { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: /generate codes/i }));

    expect(await screen.findByText('Encode complete')).toBeTruthy();
    expect(screen.getByText('1 / 1 codes · 100%')).toBeTruthy();
    expect(screen.getByText('Codes encoded')).toBeTruthy();
    expect(screen.getByText('1 / 1')).toBeTruthy();
    expect(screen.getByText('Payload covered')).toBeTruthy();
    expect(screen.getByText('26 / 26 B')).toBeTruthy();
    expect(screen.getByText('Integrity')).toBeTruthy();
    expect(screen.getByText('SHA-256 / frame')).toBeTruthy();
    const progress = screen.getByRole('progressbar', { name: 'Encode completion' });
    expect(progress.getAttribute('aria-valuenow')).toBe('100');
    expect(progress.getAttribute('aria-valuemax')).toBe('100');
    // Only derived facts are shown: no fabricated transfer speed or ETA.
    expect(document.body.textContent).not.toMatch(/KB\/s|Mbps|ETA|seconds? remaining/i);
  });

  it('reassembles a file from pasted frame texts', async () => {
    const user = userEvent.setup();
    const content = new TextEncoder().encode('file rebuilt byte for byte');
    const frameText = (await frameTextsForFile(content, 'rebuilt.txt')).join('\n');

    render(<FileTransferView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    fireEvent.change(screen.getByLabelText(/frame texts/i), { target: { value: frameText } });
    await user.click(screen.getByRole('button', { name: /reassemble file/i }));

    await waitFor(() => {
      expect(screen.getByText(/rebuilt\.txt .* 26 bytes verified/i)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /download file/i })).toBeTruthy();
  });

  it('rejects tampered frame text', async () => {
    const user = userEvent.setup();
    const content = new TextEncoder().encode('integrity matters');
    const texts = await frameTextsForFile(content);
    // Flip a character inside the base64 payload so the chunk hash fails.
    const tampered = `${texts[0]!.slice(0, 30)}${texts[0]![30] === 'A' ? 'B' : 'A'}${texts[0]!.slice(31)}`;

    render(<FileTransferView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    fireEvent.change(screen.getByLabelText(/frame texts/i), { target: { value: tampered } });
    await user.click(screen.getByRole('button', { name: /reassemble file/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('shows an error for text that is not a frame at all', async () => {
    const user = userEvent.setup();
    render(<FileTransferView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    fireEvent.change(screen.getByLabelText(/frame texts/i), {
      target: { value: 'not-a-frame-text' },
    });
    await user.click(screen.getByRole('button', { name: /reassemble file/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });
});
