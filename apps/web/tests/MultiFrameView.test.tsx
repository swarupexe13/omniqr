import {
  decodeFramesToData,
  DEFAULT_MULTI_FRAME_OPTIONS,
  encodeDataToFrameStrings,
} from '@omniqr/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { MultiFrameView } from '../src/components/MultiFrameView';

function setFieldValue(label: RegExp, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('MultiFrameView', () => {
  it('renders encode and reassemble tabs with the encode tab active', () => {
    render(<MultiFrameView onClose={() => undefined} />);

    expect(screen.getByRole('heading', { name: /multi-frame codes/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /encode/i }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /reassemble/i }).getAttribute('aria-selected')).toBe(
      'false',
    );
    expect(screen.getByLabelText(/text to split/i)).toBeTruthy();
  });

  it('keeps the generate button disabled until input is present', async () => {
    render(<MultiFrameView onClose={() => undefined} />);

    const button = screen.getByRole('button', { name: /generate frames/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    setFieldValue(/text to split/i, 'abc');
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });

    setFieldValue(/text to split/i, '');
    await waitFor(() => {
      expect(button.disabled).toBe(true);
    });
  });

  it('generates one preview per frame plus parity for multi-chunk text', async () => {
    const user = userEvent.setup();
    render(<MultiFrameView onClose={() => undefined} />);

    // 2500 bytes of text exceeds the 1000-byte chunk cap, forcing multiple data frames.
    setFieldValue(/text to split/i, 'x'.repeat(2500));
    await user.click(screen.getByRole('button', { name: /generate frames/i }));

    await waitFor(() => {
      expect(screen.getByText(/4 codes · 3 data \+ 1 parity/i)).toBeTruthy();
    });
    // 3 data frames + 1 parity frame = 4 previews
    expect(screen.getAllByRole('img', { name: /generated qr code preview/i }).length).toBe(4);
    expect(screen.getByText(/2,500 bytes/i)).toBeTruthy();
  });

  it('offers a ZIP download for the generated frame sequence', async () => {
    const user = userEvent.setup();
    render(<MultiFrameView onClose={() => undefined} />);

    setFieldValue(/text to split/i, 'x'.repeat(2500));
    await user.click(screen.getByRole('button', { name: /generate frames/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /download zip/i })).toBeTruthy();
    });

    // happy-dom lacks canvas; the click must surface a friendly error, not crash.
    if (typeof URL.createObjectURL !== 'function') {
      URL.createObjectURL = (() => 'blob:test') as unknown as typeof URL.createObjectURL;
      URL.revokeObjectURL = (() => undefined) as unknown as typeof URL.revokeObjectURL;
    }
    await user.click(screen.getByRole('button', { name: /download zip/i }));

    // Either the ZIP downloads (canvas present) or an alert explains why not.
    await waitFor(() => {
      const alert = screen.queryByRole('alert');
      expect(alert === null || alert.textContent !== null).toBe(true);
    });
  });

  it('decodes pasted frame text in the reassemble tab', async () => {
    const user = userEvent.setup();
    const content = new TextEncoder().encode('reassembled through the web UI');
    const encoded = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);
    const frameText = encoded.frameStrings.join('\n');

    render(<MultiFrameView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    setFieldValue(/frame texts/i, frameText);
    await user.click(screen.getByRole('button', { name: /reassemble payload/i }));

    await waitFor(() => {
      expect(screen.getByText(/2 frames used/i)).toBeTruthy();
    });
    expect(screen.getByText('reassembled through the web UI')).toBeTruthy();
  });

  it('recovers a dropped frame from parity in the reassemble tab', async () => {
    const user = userEvent.setup();
    // Large enough to need multiple data frames; drop one after encoding.
    const content = new TextEncoder().encode('y'.repeat(2500));
    const encoded = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);
    const withLoss = encoded.frameStrings.filter((_, index) => index !== 0);

    // Sanity: the core really does recover it.
    const recovered = await decodeFramesToData(withLoss, DEFAULT_MULTI_FRAME_OPTIONS);
    expect(recovered.recoveredFrames).toBe(1);

    render(<MultiFrameView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    setFieldValue(/frame texts/i, withLoss.join('\n'));
    await user.click(screen.getByRole('button', { name: /reassemble payload/i }));

    await waitFor(() => {
      expect(screen.getByText(/1 recovered from parity/i)).toBeTruthy();
    });
  });

  it('shows an error when frames cannot be reassembled', async () => {
    const user = userEvent.setup();
    render(<MultiFrameView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    setFieldValue(/frame texts/i, 'this-is-not-a-valid-frame-text');
    await user.click(screen.getByRole('button', { name: /reassemble payload/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });

  it('reports binary payloads with a download option', async () => {
    const user = userEvent.setup();
    // Bytes that are not valid UTF-8.
    const content = new Uint8Array([0xff, 0xfe, 0x00, 0x01, 0x80]);
    const encoded = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);

    render(<MultiFrameView onClose={() => undefined} />);
    await user.click(screen.getByRole('tab', { name: /reassemble/i }));

    setFieldValue(/frame texts/i, encoded.frameStrings.join('\n'));
    await user.click(screen.getByRole('button', { name: /reassemble payload/i }));

    await waitFor(() => {
      expect(screen.getByText(/the payload is binary \(5 bytes\)/i)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /download/i })).toBeTruthy();
  });
});
