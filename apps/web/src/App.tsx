import {
  createClassicQr,
  ERROR_CORRECTION_LEVELS,
  ERROR_CORRECTION_RECOVERY,
  OmniQrError,
  utf8ByteLength,
  type ErrorCorrectionLevel,
  type QrMatrix,
} from '@omniqr/core';
import { useMemo, useState } from 'react';

import { BrandMark } from './components/BrandMark';
import { ThemeToggle } from './components/ThemeToggle';
import { QrArtwork } from './components/QrArtwork';
import { PreviewPlaceholder } from './components/PreviewPlaceholder';
import { StructuredEditor } from './components/StructuredEditor';
import { ScanView } from './components/ScanView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { MultiFrameView } from './components/MultiFrameView';
import { FileTransferView } from './components/FileTransferView';
import { BulkView } from './components/BulkView';
import {
  ArrowUpRightIcon,
  AlertIcon,
  DownloadIcon,
  GitHubIcon,
  ScanIcon,
  FolderIcon,
  GearIcon,
  LayersIcon,
  ListIcon,
  UploadIcon,
} from './components/icons';
import { detectInput } from './lib/classify';
import { cn } from './lib/cn';
import { downloadQrPng, downloadQrSvg, EXPORT_SIZES, type ExportSize } from './lib/download';
import { downloadQrPdf } from './lib/pdfExport';
import { countCharacters, formatNumber } from './lib/format';
import { CONTENT_MODES, MODE_STATUS, type ContentMode } from './lib/presets';

const REPOSITORY_URL = 'https://github.com/swarupexe13/omniqr';
const ROADMAP_URL = `${REPOSITORY_URL}/blob/main/ROADMAP.md`;

type QrState =
  | { readonly status: 'empty' }
  | { readonly status: 'ready'; readonly matrix: QrMatrix }
  | { readonly status: 'error'; readonly message: string };

type ExportFormat = 'png' | 'svg' | 'pdf';

const RECOVERY_LABELS: Readonly<Record<ErrorCorrectionLevel, string>> = {
  L: 'Low',
  M: 'Balanced',
  Q: 'High',
  H: 'Maximum',
};

const RECOVERY_NOTES: Readonly<Record<ErrorCorrectionLevel, string>> = {
  L: 'Smallest code. Best for clean digital use where damage is unlikely.',
  M: 'The sensible default for screens and everyday print.',
  Q: 'More resilient to wear and imperfect printing. Fits slightly less content.',
  H: 'Most resilient. Best for rough handling, but uses the most space for a payload.',
};

function buildQrState(payload: string, errorCorrectionLevel: ErrorCorrectionLevel): QrState {
  if (payload.length === 0) {
    return { status: 'empty' };
  }

  try {
    return {
      status: 'ready',
      matrix: createClassicQr(payload, { errorCorrectionLevel }),
    };
  } catch (error) {
    return {
      status: 'error',
      message:
        error instanceof OmniQrError
          ? error.message
          : 'This content could not be encoded. Check the text and try again.',
    };
  }
}

export function App() {
  const [mode, setMode] = useState<ContentMode>('text');
  const [text, setText] = useState('');
  const [structuredPayload, setStructuredPayload] = useState('');
  const [structuredError, setStructuredError] = useState<string | null>(null);
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<ErrorCorrectionLevel>('M');
  const [exportSize, setExportSize] = useState<ExportSize>(1024);
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [multiFrameOpen, setMultiFrameOpen] = useState(false);
  const [fileTransferOpen, setFileTransferOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const payload = mode === 'text' ? text : structuredPayload;

  const qr = useMemo(
    () => buildQrState(payload, errorCorrectionLevel),
    [payload, errorCorrectionLevel],
  );
  const detected = useMemo(() => detectInput(payload), [payload]);
  const characters = useMemo(() => countCharacters(payload), [payload]);
  const bytes = useMemo(() => utf8ByteLength(payload), [payload]);
  const recovery = ERROR_CORRECTION_RECOVERY[errorCorrectionLevel];

  const status =
    qr.status === 'ready'
      ? { label: 'Ready to scan', dot: 'bg-[#9dbb9f]', text: 'text-panel-ink/75' }
      : qr.status === 'error' || (mode !== 'text' && structuredError !== null)
        ? { label: 'Needs attention', dot: 'bg-[#e6a58f]', text: 'text-[#e6a58f]' }
        : { label: 'Waiting for input', dot: 'bg-panel-muted/50', text: 'text-panel-muted' };

  const metadata =
    qr.status === 'ready'
      ? [
          { label: 'Version', value: String(qr.matrix.version).padStart(2, '0') },
          { label: 'Grid', value: `${qr.matrix.size} × ${qr.matrix.size}` },
          { label: 'Recovery', value: `${errorCorrectionLevel} · ${recovery}%` },
          { label: 'Output', value: `${exportSize} px` },
        ]
      : [
          { label: 'Version', value: '—' },
          { label: 'Grid', value: '—' },
          { label: 'Recovery', value: `${errorCorrectionLevel} · ${recovery}%` },
          { label: 'Output', value: `${exportSize} px` },
        ];

  async function handleExport(format: ExportFormat) {
    if (qr.status !== 'ready' || exportFormat !== null) return;

    setExportError(null);
    setExportFormat(format);

    try {
      if (format === 'png') {
        await downloadQrPng(qr.matrix, exportSize);
      } else if (format === 'svg') {
        downloadQrSvg(qr.matrix, exportSize);
      } else {
        await downloadQrPdf(qr.matrix);
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'The download could not be created.');
    } finally {
      setExportFormat(null);
    }
  }

  const canExport = qr.status === 'ready' && exportFormat === null;

  function handleModeChange(nextMode: ContentMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setStructuredPayload('');
    setStructuredError(null);
    setExportError(null);
  }

  function handleTextChange(value: string) {
    setText(value);
    setExportError(null);
  }

  function handleStructuredChange(value: string, nextError: string | null) {
    setStructuredPayload(value);
    setStructuredError(nextError);
    setExportError(null);
  }

  function handleScanResult(scannedText: string) {
    setText(scannedText);
    setMode('text');
    setScanOpen(false);
    setExportError(null);
  }

  function handleHistoryUse(entry: import('@omniqr/core').HistoryEntry) {
    setText(entry.payload);
    setMode('text');
    setHistoryOpen(false);
    setExportError(null);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex h-19 w-full max-w-[1280px] items-center justify-between px-5 sm:px-8 lg:px-10">
          <a href="/" className="flex items-center gap-3" aria-label="OmniQR home">
            <BrandMark className="size-7 text-ink" />
            <span className="font-display text-[1.35rem] font-semibold leading-none">OmniQR</span>
            <span className="hidden h-5 w-px bg-line md:block" aria-hidden="true" />
            <span className="hidden text-[12px] text-ink-muted md:block">
              Any data. One visual language.
            </span>
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="Scan a QR code"
            >
              <ScanIcon className="size-3.5" />
              <span className="font-mono text-[10.5px] uppercase">Scan</span>
            </button>
            <button
              type="button"
              onClick={() => setMultiFrameOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="Multi-frame codes"
            >
              <LayersIcon className="size-3.5" />
              <span className="font-mono text-[10.5px] uppercase">Frames</span>
            </button>
            <button
              type="button"
              onClick={() => setFileTransferOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="File transfer codes"
            >
              <UploadIcon className="size-3.5" />
              <span className="font-mono text-[10.5px] uppercase">Files</span>
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="Bulk generation from CSV"
            >
              <ListIcon className="size-3.5" />
              <span className="font-mono text-[10.5px] uppercase">Bulk</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="View history"
            >
              <FolderIcon className="size-3.5" />
              <span className="font-mono text-[10.5px] uppercase">History</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink hover:bg-surface sm:inline-flex"
              aria-label="Settings"
            >
              <GearIcon className="size-3.5" />
            </button>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden h-9 items-center gap-2 border border-line px-3 text-[12px] text-ink-muted hover:border-ink/40 hover:text-ink sm:inline-flex"
            >
              <GitHubIcon className="size-3.5" />
              Source
              <ArrowUpRightIcon className="size-3" />
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 pb-20 pt-10 sm:px-8 sm:pt-14 lg:px-10 lg:pb-28 lg:pt-16">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16 xl:gap-24">
          <section aria-labelledby="create-heading" className="min-w-0">
            <p className="flex items-center gap-2.5 font-mono text-[10.5px] uppercase text-ink-muted">
              <span className="size-1.5 bg-clay" aria-hidden="true" />
              Classic QR / Local generation
            </p>

            <h1
              id="create-heading"
              className="mt-5 font-display text-[clamp(2.8rem,6vw,4.8rem)] font-semibold leading-[0.94] text-balance"
            >
              Type it.
              <br />
              <span className="font-light italic">Scan it.</span>
            </h1>

            <p className="mt-6 max-w-[39ch] text-pretty text-[1.0625rem] leading-7 text-ink-muted">
              Turn text, links, or everyday details into a standard QR code. Everything is generated
              in this browser tab — no upload, no account, no tracking.
            </p>

            <div className="mt-10">
              <div className="border-t border-line pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  {mode === 'text' ? (
                    <label
                      htmlFor="content"
                      className="font-mono text-[10.5px] uppercase text-ink-muted"
                    >
                      01 / Content
                    </label>
                  ) : (
                    <span className="font-mono text-[10.5px] uppercase text-ink-muted">
                      01 / Content
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {formatNumber(characters)} chars · {formatNumber(bytes)} bytes
                  </span>
                </div>

                <fieldset className="mt-3">
                  <legend className="sr-only">Content type</legend>
                  <div className="grid grid-cols-4 border border-line">
                    {CONTENT_MODES.map((definition, index) => {
                      const selected = mode === definition.id;
                      return (
                        <label
                          key={definition.id}
                          className={cn(
                            'relative flex cursor-pointer items-center justify-center px-2 py-2 text-center focus-within:z-10 focus-within:ring-2 focus-within:ring-clay focus-within:ring-inset',
                            index % 4 !== 3 && 'border-r border-line',
                            index < 4 && 'border-b border-line',
                            selected
                              ? 'bg-accent text-accent-ink'
                              : 'bg-field text-ink hover:bg-surface',
                          )}
                        >
                          <input
                            type="radio"
                            name="content-mode"
                            value={definition.id}
                            checked={selected}
                            onChange={() => handleModeChange(definition.id)}
                            className="sr-only"
                          />
                          <span className="font-mono text-[10.5px] uppercase">
                            {definition.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="mt-3 border border-line bg-field focus-within:border-ink/45 focus-within:ring-1 focus-within:ring-ink/15">
                  {mode === 'text' ? (
                    <textarea
                      id="content"
                      value={text}
                      onChange={(event) => handleTextChange(event.target.value)}
                      rows={5}
                      spellCheck
                      autoComplete="off"
                      placeholder="Paste a link or write a message…"
                      aria-describedby={
                        qr.status === 'error' ? 'content-status content-error' : 'content-status'
                      }
                      aria-invalid={qr.status === 'error'}
                      className="block min-h-[148px] w-full resize-y bg-transparent px-4 py-4 text-[16px] leading-6 text-ink outline-none placeholder:text-ink-muted/55 sm:text-[17px]"
                    />
                  ) : (
                    <div className="p-4">
                      <StructuredEditor
                        key={mode}
                        mode={mode}
                        onPayloadChange={handleStructuredChange}
                      />
                    </div>
                  )}
                  <div className="flex min-h-9 items-center justify-between gap-4 border-t border-line/80 px-4 py-2">
                    <p id="content-status" className="text-[12px] text-ink-muted">
                      {mode === 'text' ? (
                        detected.kind === 'link' ? (
                          <>
                            <span className="font-medium text-ink">Link</span>
                            <span aria-hidden="true"> · </span>
                            {detected.hostname}
                            <span aria-hidden="true"> · </span>
                            <span>{detected.secure ? 'HTTPS' : 'HTTP'}</span>
                          </>
                        ) : detected.kind === 'text' ? (
                          'Plain text'
                        ) : (
                          'Text or link'
                        )
                      ) : structuredError ? (
                        'Review the details'
                      ) : payload.length > 0 ? (
                        <>
                          <span className="font-medium text-ink">{MODE_STATUS[mode]}</span>
                          <span aria-hidden="true"> · </span>
                          Standard QR content
                        </>
                      ) : (
                        'Waiting for details'
                      )}
                    </p>
                    <span className="font-mono text-[9.5px] uppercase text-ink-muted/70">
                      UTF-8
                    </span>
                  </div>
                </div>

                {qr.status === 'error' ? (
                  <p
                    id="content-error"
                    role="alert"
                    className="mt-2.5 flex items-start gap-2 text-[13px] leading-5 text-danger"
                  >
                    <AlertIcon className="mt-0.5 size-4 shrink-0" />
                    <span>{qr.message}</span>
                  </p>
                ) : null}

                {mode === 'text' ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-muted">
                    <span>Try:</span>
                    <button
                      type="button"
                      onClick={() => handleTextChange('https://example.com')}
                      className="underline decoration-line underline-offset-4 hover:text-ink"
                    >
                      a link
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTextChange('Meet me at the library at six.')}
                      className="underline decoration-line underline-offset-4 hover:text-ink"
                    >
                      a short message
                    </button>
                  </div>
                ) : null}
              </div>

              <fieldset className="mt-9 border-t border-line pt-4">
                <legend className="sr-only">Error correction level</legend>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-mono text-[10.5px] uppercase text-ink-muted">
                    02 / Recovery
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {RECOVERY_LABELS[errorCorrectionLevel]} · {recovery}%
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-4 border border-line">
                  {ERROR_CORRECTION_LEVELS.map((level, index) => {
                    const selected = level === errorCorrectionLevel;
                    return (
                      <label
                        key={level}
                        className={cn(
                          'relative flex cursor-pointer flex-col px-3 py-2.5 focus-within:z-10 focus-within:ring-2 focus-within:ring-clay focus-within:ring-inset',
                          index < ERROR_CORRECTION_LEVELS.length - 1 && 'border-r border-line',
                          selected
                            ? 'bg-accent text-accent-ink'
                            : 'bg-field text-ink hover:bg-surface',
                        )}
                      >
                        <input
                          type="radio"
                          name="recovery"
                          value={level}
                          checked={selected}
                          onChange={() => setErrorCorrectionLevel(level)}
                          className="sr-only"
                        />
                        <span className="font-mono text-[12px] font-medium">{level}</span>
                        <span
                          className={cn(
                            'mt-0.5 font-mono text-[10px] tabular-nums',
                            selected ? 'text-accent-ink/70' : 'text-ink-muted',
                          )}
                        >
                          {ERROR_CORRECTION_RECOVERY[level]}%
                        </span>
                        <span className="sr-only">{RECOVERY_LABELS[level]}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-2.5 max-w-[44ch] text-[12.5px] leading-5 text-ink-muted">
                  {RECOVERY_NOTES[errorCorrectionLevel]}
                </p>
              </fieldset>
            </div>
          </section>

          <section aria-labelledby="preview-heading" className="min-w-0 lg:sticky lg:top-6">
            <div className="border border-panel-strong bg-panel">
              <div className="flex items-center justify-between gap-4 border-b border-white/12 px-5 py-3.5 sm:px-6">
                <h2
                  id="preview-heading"
                  className="font-mono text-[10.5px] uppercase text-panel-ink"
                >
                  Live proof
                </h2>
                <span
                  className={cn(
                    'flex items-center gap-2 font-mono text-[9.5px] uppercase',
                    status.text,
                  )}
                  aria-live="polite"
                >
                  <span className={cn('size-1.5 rounded-full', status.dot)} aria-hidden="true" />
                  {status.label}
                </span>
              </div>

              <div className="px-5 py-6 sm:px-8 sm:py-8">
                <div className="mx-auto w-full max-w-[400px] bg-white p-3 sm:p-4">
                  {qr.status === 'ready' ? (
                    <QrArtwork matrix={qr.matrix} />
                  ) : (
                    <PreviewPlaceholder
                      state={
                        qr.status === 'error' || (mode !== 'text' && structuredError !== null)
                          ? 'error'
                          : 'empty'
                      }
                    />
                  )}
                </div>

                <dl className="mx-auto mt-5 grid max-w-[400px] grid-cols-2 gap-x-5 gap-y-4 border-b border-white/12 pb-5 sm:grid-cols-4">
                  {metadata.map((item) => (
                    <div key={item.label}>
                      <dt className="font-mono text-[9px] uppercase text-panel-muted">
                        {item.label}
                      </dt>
                      <dd className="mt-1 font-mono text-[11.5px] text-panel-ink tabular-nums">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="mx-auto mt-5 max-w-[400px]">
                  <div className="flex items-center justify-between gap-4">
                    <label
                      htmlFor="export-size"
                      className="font-mono text-[9.5px] uppercase text-panel-muted"
                    >
                      Output size
                    </label>
                    <select
                      id="export-size"
                      value={exportSize}
                      onChange={(event) => setExportSize(Number(event.target.value) as ExportSize)}
                      className="h-8 border border-white/20 bg-panel-strong px-2 font-mono text-[11px] text-panel-ink outline-none focus-visible:border-panel-ink"
                    >
                      {EXPORT_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size} px
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
                    <button
                      type="button"
                      onClick={() => void handleExport('png')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'png'}
                      className="inline-flex h-11 items-center justify-center gap-2 bg-panel-ink px-4 text-[13px] font-medium text-panel-strong hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <DownloadIcon className="size-4" />
                      {exportFormat === 'png' ? 'Preparing PNG…' : 'Download PNG'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('svg')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'svg'}
                      className="inline-flex h-11 items-center justify-center border border-white/25 px-4 text-[13px] text-panel-ink hover:border-white/50 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {exportFormat === 'svg' ? 'Preparing…' : 'SVG'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('pdf')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'pdf'}
                      className="inline-flex h-11 items-center justify-center border border-white/25 px-4 text-[13px] text-panel-ink hover:border-white/50 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {exportFormat === 'pdf' ? 'Preparing…' : 'PDF'}
                    </button>
                  </div>

                  <p
                    className={cn(
                      'mt-3 min-h-4 text-[11px] leading-4',
                      exportError ? 'text-[#e6a58f]' : 'text-panel-muted',
                    )}
                    role={exportError ? 'alert' : undefined}
                  >
                    {exportError ??
                      'PNG for screens, SVG and vector PDF for print. Every export keeps a four-module quiet zone.'}
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-4 max-w-[52ch] px-1 text-pretty text-[12px] leading-5 text-ink-muted">
              Classic QR uses the open ISO/IEC 18004 standard. Before publishing, scan the exported
              code with the device your audience will use.
            </p>
          </section>
        </div>

        <section
          aria-labelledby="notes-heading"
          className="mt-16 border-t border-line pt-6 lg:mt-24"
        >
          <h2 id="notes-heading" className="font-mono text-[10.5px] uppercase text-ink-muted">
            Field notes
          </h2>
          <div className="mt-5 grid gap-8 sm:grid-cols-3 sm:gap-6">
            <div>
              <p className="font-mono text-[10px] text-ink-muted/70">01</p>
              <h3 className="mt-1 font-display text-xl font-medium">Open standard</h3>
              <p className="mt-2 max-w-[34ch] text-[13px] leading-6 text-ink-muted">
                Classic codes use ISO/IEC 18004. Wi-Fi, contact, and event presets produce ordinary
                QR content, not a private format.
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] text-ink-muted/70">02</p>
              <h3 className="mt-1 font-display text-xl font-medium">Local by default</h3>
              <p className="mt-2 max-w-[34ch] text-[13px] leading-6 text-ink-muted">
                This build has no accounts, analytics, or content uploads. Encoding happens in your
                browser tab.
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] text-ink-muted/70">03</p>
              <h3 className="mt-1 font-display text-xl font-medium">Built to verify</h3>
              <p className="mt-2 max-w-[34ch] text-[13px] leading-6 text-ink-muted">
                Automated tests decode generated codes with an independent library before release.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-5 py-6 text-[12px] text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <p>
            OmniQR <span aria-hidden="true">·</span> v0.12.0 <span aria-hidden="true">·</span>{' '}
            Apache-2.0
          </p>
          <div className="flex items-center gap-4">
            <a href={ROADMAP_URL} target="_blank" rel="noreferrer" className="hover:text-ink">
              Roadmap
            </a>
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer" className="hover:text-ink">
              Source
            </a>
          </div>
        </div>
      </footer>

      {scanOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-title"
        >
          <ScanView onPayloadDecoded={handleScanResult} onClose={() => setScanOpen(false)} />
        </div>
      )}

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-title"
        >
          <HistoryView onClose={() => setHistoryOpen(false)} onUseEntry={handleHistoryUse} />
        </div>
      )}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
        >
          <SettingsView onClose={() => setSettingsOpen(false)} />
        </div>
      )}

      {multiFrameOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="multiframe-title"
        >
          <MultiFrameView onClose={() => setMultiFrameOpen(false)} />
        </div>
      )}

      {fileTransferOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="filetransfer-title"
        >
          <FileTransferView onClose={() => setFileTransferOpen(false)} />
        </div>
      )}

      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-title"
        >
          <BulkView onClose={() => setBulkOpen(false)} />
        </div>
      )}
    </div>
  );
}
