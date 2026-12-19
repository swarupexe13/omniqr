import { useEffect, useRef, useState, type ChangeEvent } from 'react';

import {
  getSettings,
  saveSettings,
  resetSettings,
  DEFAULT_SETTINGS,
  type AppSettings,
} from '@omniqr/core';

import { AlertIcon, CopyIcon, DownloadIcon, UploadIcon, CheckIcon, XIcon } from './icons';

interface SettingsViewProps {
  readonly onClose: () => void;
  /** Notifies the app after a settings change is persisted so it can apply defaults live. */
  readonly onSettingsChange?: (settings: AppSettings) => void;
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
  { value: 'pdf', label: 'PDF' },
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
    unlockPageUrl: settings.unlockPageUrl,
  };
}

/** Keeps only recognised, correctly typed settings from an imported JSON file. */
function sanitizeImportedSettings(input: unknown): Partial<MutableSettings> | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const result: Partial<MutableSettings> = {};

  if (THEME_OPTIONS.some((option) => option.value === record.theme)) {
    result.theme = record.theme as MutableSettings['theme'];
  }
  if (EC_OPTIONS.some((option) => option.value === record.defaultErrorCorrection)) {
    result.defaultErrorCorrection =
      record.defaultErrorCorrection as MutableSettings['defaultErrorCorrection'];
  }
  if (SIZE_OPTIONS.some((option) => option.value === record.defaultExportSize)) {
    result.defaultExportSize = record.defaultExportSize as MutableSettings['defaultExportSize'];
  }
  if (FORMAT_OPTIONS.some((option) => option.value === record.defaultExportFormat)) {
    result.defaultExportFormat =
      record.defaultExportFormat as MutableSettings['defaultExportFormat'];
  }
  if (
    record.historyRetentionDays === null ||
    (typeof record.historyRetentionDays === 'number' &&
      Number.isFinite(record.historyRetentionDays) &&
      record.historyRetentionDays > 0)
  ) {
    result.historyRetentionDays = record.historyRetentionDays as number | null;
  }
  if (
    record.maxHistoryEntries === null ||
    (typeof record.maxHistoryEntries === 'number' &&
      Number.isInteger(record.maxHistoryEntries) &&
      record.maxHistoryEntries > 0)
  ) {
    result.maxHistoryEntries = record.maxHistoryEntries as number | null;
  }
  if (typeof record.showPayloadInspector === 'boolean') {
    result.showPayloadInspector = record.showPayloadInspector;
  }
  if (typeof record.confirmBeforeExport === 'boolean') {
    result.confirmBeforeExport = record.confirmBeforeExport;
  }
  if (typeof record.unlockPageUrl === 'string') {
    result.unlockPageUrl = record.unlockPageUrl;
  }

  return Object.keys(result).length > 0 ? result : null;
}

export function SettingsView({ onClose, onSettingsChange }: SettingsViewProps) {
  const [settings, setSettings] = useState<MutableSettings>(() =>
    settingsToMutable(DEFAULT_SETTINGS),
  );
  const settingsRef = useRef(settings);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [exportJson, setExportJson] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  function applySettings(next: AppSettings): void {
    const mutable = settingsToMutable(next);
    settingsRef.current = mutable;
    setSettings(mutable);
  }

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const s = await getSettings();
        if (cancelled) return;
        applySettings(s);
      } catch {
        if (cancelled) return;
        setSaveError(
          'Saved settings could not be loaded in this browser. Defaults are shown; changes may not persist.',
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleChange<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ): Promise<void> {
    // Build from the ref so rapid successive edits never overwrite each other
    // with a stale render's snapshot.
    const next = { ...settingsRef.current, [key]: value };
    settingsRef.current = next;
    setSettings(next);
    setSaveError(null);
    try {
      const persisted = await saveSettings(next);
      onSettingsChange?.(persisted);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setSaveError(
        'Settings could not be saved in this browser. Check that local storage is available.',
      );
    }
  }

  async function handleReset(): Promise<void> {
    if (!confirm('Reset all settings to defaults? This cannot be undone.')) return;
    setSaveError(null);
    try {
      const s = await resetSettings();
      applySettings(s);
      onSettingsChange?.(s);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setSaveError(
        'Settings could not be reset in this browser. Check that local storage is available.',
      );
    }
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
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      setSaveError('Clipboard copy is not available. Select and copy the JSON manually.');
      return;
    }
    void clipboard.writeText(exportJson).catch(() => {
      setSaveError('Clipboard copy was blocked. Select and copy the JSON manually.');
    });
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const filtered = sanitizeImportedSettings(parsed);
      if (filtered === null) {
        setSaveError(
          'That file does not contain valid OmniQR settings. Choose a JSON file exported from OmniQR.',
        );
        return;
      }
      await saveSettings(filtered);
      const s = await getSettings();
      applySettings(s);
      onSettingsChange?.(s);
      setSaveError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setSaveError(
        'That settings file could not be imported. Choose a valid JSON file exported from OmniQR.',
      );
    } finally {
      e.target.value = '';
    }
  }

  if (loading) {
    return (
      <div className="dialog-card dialog-card--settings">
        <div className="dialog-head">
          <h2 id="settings-title" className="dialog-title">
            Settings
          </h2>
          <div className="history-head-actions">
            <button
              type="button"
              onClick={onClose}
              className="icon-btn icon-btn--sm"
              aria-label="Close settings"
              title="Close settings"
            >
              <XIcon className="size-4" />
            </button>
          </div>
        </div>
        <div className="dialog-body settings-body" aria-busy="true">
          <p className="field-hint !m-0">Loading…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dialog-card dialog-card--settings">
      <div className="dialog-head">
        <h2 id="settings-title" className="dialog-title">
          Settings
        </h2>
        <div className="history-head-actions">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="icon-btn icon-btn--sm"
            aria-label="Export settings"
            title="Export settings"
          >
            <DownloadIcon className="size-4" />
          </button>
          <label
            className="icon-btn icon-btn--sm"
            aria-label="Import settings"
            title="Import settings"
          >
            <UploadIcon className="size-4" />
            <input
              type="file"
              accept=".json"
              onChange={(e) => void handleImport(e)}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            className="icon-btn icon-btn--sm"
            aria-label="Close settings"
            title="Close settings"
          >
            <XIcon className="size-4" />
          </button>
        </div>
      </div>

      {saved ? (
        <div className="settings-toast" role="status">
          <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
          Saved
        </div>
      ) : null}

      {saveError ? (
        <div className="settings-toast settings-toast--error" role="alert">
          <AlertIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      ) : null}

      <div className="dialog-body settings-body">
        <section aria-labelledby="appearance-heading" className="settings-section">
          <h3 id="appearance-heading">Appearance</h3>
          <div className="settings-grid">
            <div className="settings-field">
              <label htmlFor="theme">Theme</label>
              <select
                id="theme"
                value={settings.theme}
                onChange={(e) => void handleChange('theme', e.target.value as AppSettings['theme'])}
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

        <section aria-labelledby="generation-heading" className="settings-section">
          <h3 id="generation-heading">Default generation</h3>
          <div className="settings-grid settings-grid--two">
            <div className="settings-field">
              <label htmlFor="default-ec">Error correction</label>
              <select
                id="default-ec"
                value={settings.defaultErrorCorrection}
                onChange={(e) =>
                  void handleChange(
                    'defaultErrorCorrection',
                    e.target.value as AppSettings['defaultErrorCorrection'],
                  )
                }
              >
                {EC_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="settings-field">
              <label htmlFor="default-size">Export size</label>
              <select
                id="default-size"
                value={settings.defaultExportSize}
                onChange={(e) =>
                  void handleChange(
                    'defaultExportSize',
                    Number(e.target.value) as AppSettings['defaultExportSize'],
                  )
                }
              >
                {SIZE_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="settings-field">
              <label htmlFor="default-format">Export format</label>
              <select
                id="default-format"
                value={settings.defaultExportFormat}
                onChange={(e) =>
                  void handleChange(
                    'defaultExportFormat',
                    e.target.value as AppSettings['defaultExportFormat'],
                  )
                }
              >
                {FORMAT_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="settings-grid mt-3">
            <label className="settings-check">
              <input
                type="checkbox"
                checked={settings.showPayloadInspector}
                onChange={(e) => void handleChange('showPayloadInspector', e.target.checked)}
              />
              <span>
                Show payload inspector
                <span className="field-hint block !m-0">Display encoded payload before export</span>
              </span>
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={settings.confirmBeforeExport}
                onChange={(e) => void handleChange('confirmBeforeExport', e.target.checked)}
              />
              <span>
                Confirm before export
                <span className="field-hint block !m-0">
                  Require confirmation for each download
                </span>
              </span>
            </label>
          </div>
        </section>

        <section aria-labelledby="secure-unlock-heading" className="settings-section">
          <h3 id="secure-unlock-heading">Secure unlock page</h3>
          <div className="settings-grid">
            <div className="settings-field">
              <label htmlFor="unlock-page-url">Unlock page URL</label>
              <input
                id="unlock-page-url"
                type="url"
                inputMode="url"
                value={settings.unlockPageUrl}
                onChange={(e) => void handleChange('unlockPageUrl', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="https://your-site.example/unlock.html"
                aria-describedby="unlock-page-url-hint"
              />
              <p id="unlock-page-url-hint" className="field-hint">
                Prefills the Smartphone link secure mode. It must be an HTTPS address that serves
                OmniQR’s unlock.html page. Plain http://localhost is accepted only for local testing
                and will not open on other devices. Nothing is deployed or uploaded by OmniQR.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="retention-heading" className="settings-section">
          <h3 id="retention-heading">History retention</h3>
          <div className="settings-grid settings-grid--two">
            <div className="settings-field">
              <label htmlFor="retention-days">Auto-delete after</label>
              <select
                id="retention-days"
                value={settings.historyRetentionDays ?? ''}
                onChange={(e) =>
                  void handleChange(
                    'historyRetentionDays',
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              >
                {RETENTION_OPTIONS.map(({ value, label }) => (
                  <option key={String(value)} value={value ?? ''}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="settings-field">
              <label htmlFor="max-entries">Max entries</label>
              <select
                id="max-entries"
                value={settings.maxHistoryEntries ?? ''}
                onChange={(e) =>
                  void handleChange(
                    'maxHistoryEntries',
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              >
                {MAX_ENTRIES_OPTIONS.map(({ value, label }) => (
                  <option key={String(value)} value={value ?? ''}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="field-hint">
            Favourite entries are never auto-deleted. Run &quot;Apply retention policy&quot; in
            History to enforce now.
          </p>
        </section>

        <section aria-labelledby="danger-heading" className="settings-section">
          <h3 id="danger-heading">Danger zone</h3>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="btn btn-danger w-full"
          >
            Reset all settings to defaults
          </button>
          <p className="field-hint">
            This will restore all settings to their factory values. History is not affected.
          </p>
        </section>

        {exportJson ? (
          <details className="settings-section" open>
            <summary className="cursor-pointer font-mono text-[0.66rem] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Exported JSON ({exportJson.length} chars)
            </summary>
            <pre className="module-code mt-3 max-h-40 overflow-auto">{exportJson}</pre>
            <div className="module-actions mt-3">
              <button type="button" onClick={copyExport} className="btn btn-secondary btn-sm">
                <CopyIcon className="size-4" aria-hidden="true" />
                Copy
              </button>
              <button
                type="button"
                onClick={() => setExportJson('')}
                className="btn btn-ghost btn-sm"
              >
                Close
              </button>
            </div>
          </details>
        ) : null}
      </div>

      <div className="dialog-foot">
        <p className="field-hint !m-0 w-full text-center">
          Settings are stored locally in your browser. No data is sent to any server.
        </p>
      </div>
    </div>
  );
}
