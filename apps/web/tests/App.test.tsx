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
});
