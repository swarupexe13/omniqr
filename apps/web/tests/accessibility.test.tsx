import axeCore, { type AxeResults } from 'axe-core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '../src/App';
import { BulkView } from '../src/components/BulkView';
import { FileTransferView } from '../src/components/FileTransferView';
import { MultiFrameView } from '../src/components/MultiFrameView';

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
});
