import { base64urlEncode } from '@omniqr/core';
import axeCore, { type AxeResults } from 'axe-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '../src/App';
import { BulkView } from '../src/components/BulkView';
import { FileTransferView } from '../src/components/FileTransferView';
import { MultiFrameView } from '../src/components/MultiFrameView';
import { ScanView } from '../src/components/ScanView';
import { UnlockPage } from '../src/components/UnlockPage';

const UNLOCK_BODY = base64urlEncode(
  Uint8Array.from({ length: 61 }, (_, index) => (index === 0 ? 1 : index)),
);
const UNLOCK_LINK = `https://example.com/unlock.html#v1.${UNLOCK_BODY}`;

/**
 * Automated accessibility audit (WCAG 2.x A/AA rules from axe-core).
 *
 * These audits complement, not replace, manual screen-reader and keyboard
 * testing. They catch regressions: missing labels, ARIA misuse, invalid
 * roles, and duplicate landmarks.
 */

async function auditAccessibility(container: HTMLElement): Promise<void> {
  const results: AxeResults = await axeCore.run(container);
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.help} — ` +
      violation.nodes.map((node) => node.html).join('; '),
  );
  expect(violations).toEqual([]);
}

describe('accessibility audit', () => {
  it('the main application has no detectable violations', async () => {
    const { container } = render(<App />);
    await auditAccessibility(container);
  });

  it('the main application stays clean after generating a code', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.type(screen.getByLabelText(/content/i), 'https://example.com/a11y');

    await auditAccessibility(container);
  });

  it('the multi-frame view has no detectable violations', async () => {
    const { container } = render(<MultiFrameView onClose={() => undefined} />);
    await auditAccessibility(container);
  });

  it('the file transfer view has no detectable violations', async () => {
    const { container } = render(<FileTransferView onClose={() => undefined} />);
    await auditAccessibility(container);
  });

  it('the bulk view has no detectable violations', async () => {
    const { container } = render(<BulkView onClose={() => undefined} />);
    await auditAccessibility(container);
  });

  it('the event form with a live calendar preview has no detectable violations', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^event$/i }));
    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Design review' } });
    fireEvent.change(screen.getByLabelText(/^starts/i), {
      target: { value: '2026-12-16T09:30' },
    });
    fireEvent.change(screen.getByLabelText(/^time zone/i), {
      target: { value: 'Asia/Kolkata' },
    });
    expect(screen.getByRole('region', { name: /calendar preview/i })).toBeTruthy();
    await auditAccessibility(container);
  });

  it('the secure form and over-capacity state have no detectable violations', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await user.click(screen.getByRole('radio', { name: /^secure$/i }));
    await user.click(screen.getByRole('radio', { name: /smartphone link/i }));
    fireEvent.change(screen.getByLabelText(/content to encrypt/i), {
      target: { value: 'Audit secret' },
    });
    fireEvent.change(screen.getByLabelText(/unlock page URL/i), {
      target: { value: 'https://example.com/unlock.html' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'pw' } });
    fireEvent.change(screen.getByLabelText(/^confirm password/i), { target: { value: 'pw' } });
    expect(screen.getByText(/Draft fits:/)).toBeTruthy();
    await auditAccessibility(container);
  });

  it('the artistic form has no detectable violations', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^artistic$/i }));
    expect(screen.getByLabelText(/image scale/i)).toBeTruthy();
    await auditAccessibility(container);
  });

  it('the settings and history dialogs have no detectable violations', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    await auditAccessibility(container);
    await user.click(screen.getByRole('button', { name: /close settings/i }));

    await user.click(screen.getByRole('button', { name: /view history/i }));
    await auditAccessibility(container);
  });

  it('the account and vault dialog has no detectable violations', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: /account and vault/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    expect(screen.getByRole('dialog', { name: /account & vault/i })).toBeTruthy();
    await auditAccessibility(container);
  });

  it('the scan view and unlock page have no detectable violations', async () => {
    const scan = render(<ScanView onPayloadDecoded={() => undefined} onClose={() => undefined} />);
    await auditAccessibility(scan.container);
    scan.unmount();

    const valid = render(<UnlockPage href={UNLOCK_LINK} />);
    expect(screen.getByLabelText('Password')).toBeTruthy();
    await auditAccessibility(valid.container);
    valid.unmount();

    const damaged = render(<UnlockPage href="https://example.com/unlock.html#v2.abc" />);
    expect(screen.getByRole('alert')).toBeTruthy();
    await auditAccessibility(damaged.container);
  });
});
