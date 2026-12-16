import { useEffect, useState } from 'react';

import {
  getSettings,
  saveSettings,
  resetSettings,
  DEFAULT_SETTINGS,
  type AppSettings,
} from '@omniqr/core';

import { CopyIcon, DownloadIcon, UploadIcon, CheckIcon } from './icons';

interface SettingsViewProps {
  readonly onClose: () => void;
}

// Mutable version of AppSettings for component state
type MutableSettings = {
  -readonly [K in keyof AppSettings]: AppSettings[K];
};

const THEME_OPTIONS = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const;

const EC_OPTIONS = [
  { value: 'L', label: 'L — Low (~7%)' },
  { value: 'M', label: 'M — Balanced (~15%)' },
  { value: 'Q', label: 'Q — High (~25%)' },
  { value: 'H', label: 'H — Maximum (~30%)' },
] as const;

const SIZE_OPTIONS = [
  { value: 512, label: '512 px' },
  { value: 1024, label: '1024 px' },
  { value: 2048, label: '2048 px' },
] as const;

const FORMAT_OPTIONS = [
  { value: 'png', label: 'PNG' },
  { value: 'svg', label: 'SVG' },
] as const;

const RETENTION_OPTIONS = [
  { value: null, label: 'Never (keep forever)' },
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 180, label: '180 days' },
  { value: 365, label: '1 year' },
] as const;

const MAX_ENTRIES_OPTIONS = [
  { value: null, label: 'No limit' },
  { value: 100, label: '100 entries' },
  { value: 500, label: '500 entries' },
  { value: 1000, label: '1,000 entries' },
  { value: 5000, label: '5,000 entries' },
  { value: 10000, label: '10,000 entries' },
] as const;

function settingsToMutable(settings: AppSettings): MutableSettings {
  return {
    theme: settings.theme,
    defaultErrorCorrection: settings.defaultErrorCorrection,
    defaultExportSize: settings.defaultExportSize,
    defaultExportFormat: settings.defaultExportFormat,
    historyRetentionDays: settings.historyRetentionDays,
    maxHistoryEntries: settings.maxHistoryEntries,
    showPayloadInspector: settings.showPayloadInspector,
    confirmBeforeExport: settings.confirmBeforeExport,
  };
}

export function SettingsView({ onClose }: SettingsViewProps) {
  const [settings, setSettings] = useState<MutableSettings>(() =>
    settingsToMutable(DEFAULT_SETTINGS),
  );
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [exportJson, setExportJson] = useState('');

  useEffect(() => {
    async function load(): Promise<void> {
      const s = await getSettings();
      setSettings(settingsToMutable(s));
      setLoading(false);
    }
    load();
  }, []);

  async function handleChange<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ): Promise<void> {
    const next = { ...settings, [key]: value };
    setSettings(next);
    await saveSettings(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function handleReset(): Promise<void> {
    if (!confirm('Reset all settings to defaults? This cannot be undone.')) return;
    const s = await resetSettings();
    setSettings(settingsToMutable(s));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function handleExport(): Promise<void> {
    const json = JSON.stringify(settings, null, 2);
    setExportJson(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniqr-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyExport(): void {
    navigator.clipboard.writeText(exportJson);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const parsed = JSON.parse(text);
      const validKeys = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[];
      const filtered: Partial<MutableSettings> = {};
      for (const key of validKeys) {
        if (key in parsed) {
          filtered[key] = parsed[key];
        }
      }
      await saveSettings(filtered);
      const s = await getSettings();
      setSettings(settingsToMutable(s));
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      alert('Invalid settings file.');
    }
    e.target.value = '';
  }

  if (loading) {
    return (
      <div className="flex flex-col h-full max-h-[85vh] w-full max-w-[480px] mx-auto">
        <header className="flex items-center justify-between gap-4 border-b border-line p-4">
          <h2 className="font-display text-xl font-medium">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
            aria-label="Close settings"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="size-5"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div className="flex-1 flex items-center justify-center text-ink-muted">Loading…</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full max-h-[85vh] w-full max-w-[480px] mx-auto">
      <header className="flex items-center justify-between gap-4 border-b border-line p-4">
        <h2 className="font-display text-xl font-medium">Settings</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
            aria-label="Export settings"
          >
            <DownloadIcon className="size-4" />
          </button>
          <label
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field cursor-pointer"
            aria-label="Import settings"
          >
            <UploadIcon className="size-4" />
            <input type="file" accept=".json" onChange={handleImport} className="sr-only" />
          </label>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
            aria-label="Close settings"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="size-5"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      {saved && (
        <div
          className="mx-4 mt-3 flex items-center gap-2 px-3 py-2 text-[11px] text-clay bg-[color-mix(in_oklab,var(--clay)_8%,var(--field))] border border-clay/40 rounded-[6px]"
          role="status"
        >
          <CheckIcon className="size-3.5 shrink-0" />
          Saved
        </div>
      )}

      <main className="flex-1 overflow-auto p-4 space-y-6">
        <section aria-labelledby="appearance-heading">
          <h3
            id="appearance-heading"
            className="font-mono text-[10.5px] uppercase text-ink-muted mb-3"
          >
            Appearance
          </h3>
          <div className="space-y-3">
            <div>
              <label htmlFor="theme" className="block text-[12px] text-ink-muted mb-1">
                Theme
              </label>
              <select
                id="theme"
                value={settings.theme}
                onChange={(e) => handleChange('theme', e.target.value as AppSettings['theme'])}
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {THEME_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section aria-labelledby="generation-heading">
          <h3
            id="generation-heading"
            className="font-mono text-[10.5px] uppercase text-ink-muted mb-3"
          >
            Default generation
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="default-ec" className="block text-[12px] text-ink-muted mb-1">
                Error correction
              </label>
              <select
                id="default-ec"
                value={settings.defaultErrorCorrection}
                onChange={(e) =>
                  handleChange(
                    'defaultErrorCorrection',
                    e.target.value as AppSettings['defaultErrorCorrection'],
                  )
                }
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {EC_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="default-size" className="block text-[12px] text-ink-muted mb-1">
                Export size
              </label>
              <select
                id="default-size"
                value={settings.defaultExportSize}
                onChange={(e) =>
                  handleChange(
                    'defaultExportSize',
                    Number(e.target.value) as AppSettings['defaultExportSize'],
                  )
                }
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {SIZE_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="default-format" className="block text-[12px] text-ink-muted mb-1">
                Export format
              </label>
              <select
                id="default-format"
                value={settings.defaultExportFormat}
                onChange={(e) =>
                  handleChange(
                    'defaultExportFormat',
                    e.target.value as AppSettings['defaultExportFormat'],
                  )
                }
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {FORMAT_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] text-ink-muted mb-1">
                Show payload inspector
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showPayloadInspector}
                  onChange={(e) => handleChange('showPayloadInspector', e.target.checked)}
                  className="size-4 accent-clay"
                />
                <span className="text-[13px] text-ink">Display encoded payload before export</span>
              </label>
            </div>
            <div>
              <label className="block text-[12px] text-ink-muted mb-1">Confirm before export</label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.confirmBeforeExport}
                  onChange={(e) => handleChange('confirmBeforeExport', e.target.checked)}
                  className="size-4 accent-clay"
                />
                <span className="text-[13px] text-ink">Require confirmation for each download</span>
              </label>
            </div>
          </div>
        </section>

        <section aria-labelledby="retention-heading">
          <h3
            id="retention-heading"
            className="font-mono text-[10.5px] uppercase text-ink-muted mb-3"
          >
            History retention
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="retention-days" className="block text-[12px] text-ink-muted mb-1">
                Auto-delete after
              </label>
              <select
                id="retention-days"
                value={settings.historyRetentionDays ?? ''}
                onChange={(e) =>
                  handleChange(
                    'historyRetentionDays',
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {RETENTION_OPTIONS.map(({ value, label }) => (
                  <option key={String(value)} value={value ?? ''}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="max-entries" className="block text-[12px] text-ink-muted mb-1">
                Max entries
              </label>
              <select
                id="max-entries"
                value={settings.maxHistoryEntries ?? ''}
                onChange={(e) =>
                  handleChange('maxHistoryEntries', e.target.value ? Number(e.target.value) : null)
                }
                className="w-full h-9 border border-line bg-field text-ink px-3 outline-none focus:border-clay"
              >
                {MAX_ENTRIES_OPTIONS.map(({ value, label }) => (
                  <option key={String(value)} value={value ?? ''}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-[11px] text-ink-muted">
            Favourite entries are never auto-deleted. Run "Apply retention policy" in History to
            enforce now.
          </p>
        </section>

        <section aria-labelledby="danger-heading">
          <h3 id="danger-heading" className="font-mono text-[10.5px] uppercase text-ink-muted mb-3">
            Danger zone
          </h3>
          <div className="border border-danger/30 bg-danger/5 rounded-[6px] p-3">
            <button
              type="button"
              onClick={handleReset}
              className="w-full h-9 border border-danger bg-surface text-danger font-mono text-[11px] hover:bg-danger/10"
            >
              Reset all settings to defaults
            </button>
            <p className="mt-2 text-[11px] text-danger/80">
              This will restore all settings to their factory values. History is not affected.
            </p>
          </div>
        </section>

        {exportJson && (
          <details className="border border-line bg-surface rounded-[6px] overflow-hidden">
            <summary className="cursor-pointer p-3 font-mono text-[10px] uppercase text-ink-muted">
              Exported JSON ({exportJson.length} chars)
            </summary>
            <pre className="mx-3 mb-3 max-h-40 overflow-auto text-[10px] text-ink-muted p-2 rounded-[4px] bg-field">
              {exportJson}
            </pre>
            <div className="mx-3 mb-3 flex gap-2">
              <button
                type="button"
                onClick={copyExport}
                className="flex-1 h-9 border border-line bg-surface text-ink hover:bg-field"
              >
                <CopyIcon className="size-4" />
                Copy
              </button>
              <button
                type="button"
                onClick={() => setExportJson('')}
                className="h-9 px-3 border border-line bg-surface text-ink-muted hover:bg-field"
              >
                Close
              </button>
            </div>
          </details>
        )}
      </main>

      <footer className="border-t border-line p-4">
        <p className="font-mono text-[10px] text-ink-muted text-center">
          Settings are stored locally in your browser. No data is sent to any server.
        </p>
      </footer>
    </div>
  );
}
