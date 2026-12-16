import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '../src/App';

function getPngButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /download png/i }) as HTMLButtonElement;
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
});
