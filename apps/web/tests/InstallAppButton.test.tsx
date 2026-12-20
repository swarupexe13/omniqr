import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { InstallAppButton } from '../src/components/InstallAppButton';

describe('InstallAppButton', () => {
  it('offers the native install prompt when the browser allows it', async () => {
    const user = userEvent.setup();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const beforeInstallPrompt = Object.assign(
      new Event('beforeinstallprompt', { cancelable: true }),
      {
        prompt,
        userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
      },
    );

    render(<InstallAppButton />);
    fireEvent(window, beforeInstallPrompt);

    const button = await screen.findByRole('button', { name: /install omniqr as an app/i });
    await user.click(button);

    expect(prompt).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /install omniqr as an app/i })).toBeNull();
    });
  });

  it('does not show an install action when the browser has no install route', () => {
    render(<InstallAppButton />);
    expect(screen.queryByRole('button', { name: /install omniqr as an app/i })).toBeNull();
  });
});
