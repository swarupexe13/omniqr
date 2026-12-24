import { useEffect, useState } from 'react';

import { ThemeSyncEvent, type ThemeSyncDetail } from '../lib/themeSync';
import { MoonIcon, SunIcon } from './icons';

type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'omniqr-theme';

function getInitialTheme(): Theme {
  if (typeof document === 'undefined') {
    return 'light';
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    const onThemeSync = (event: Event) => {
      const detail = (event as CustomEvent<ThemeSyncDetail>).detail;
      if (typeof detail === 'string' && detail.length > 0) {
        setTheme(detail === 'dark' ? 'dark' : 'light');
      }
    };
    window.addEventListener(ThemeSyncEvent, onThemeSync);
    return () => window.removeEventListener(ThemeSyncEvent, onThemeSync);
  }, []);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable in private or restricted browser contexts.
    }
  }, [theme]);

  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
      aria-pressed={theme === 'dark'}
      onClick={() => setTheme(nextTheme)}
      className="theme-toggle"
    >
      {theme === 'dark' ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
    </button>
  );
}
