import {
  addHistoryEntry,
  analyzeQrCapacity,
  classifyPayload,
  decodeClassicQr,
  DEFAULT_SETTINGS,
  encodeQr,
  ERROR_CORRECTION_LEVELS,
  ERROR_CORRECTION_RECOVERY,
  getSettings,
  OmniQrError,
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  utf8ByteLength,
  type AppSettings,
  type ErrorCorrectionLevel,
  type HistoryEntry,
  type QrEncodeArtifact,
  type QrMatrix,
  type QrRaster,
} from '@omniqr/core';
import { useEffect, useMemo, useRef, useState } from 'react';

import { BrandMark } from './components/BrandMark';
import { THEME_STORAGE_KEY, ThemeToggle } from './components/ThemeToggle';
import { InstallAppButton } from './components/InstallAppButton';
import { PresentQr } from './components/PresentQr';
import { QrArtwork } from './components/QrArtwork';
import { RasterArtwork } from './components/RasterArtwork';
import { PreviewPlaceholder } from './components/PreviewPlaceholder';
import { QrStage, StagePlaceholder } from './components/QrStage';
import { StructuredEditor } from './components/StructuredEditor';
import { AccountView } from './components/AccountView';
import { ScanView } from './components/ScanView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { MultiFrameView } from './components/MultiFrameView';
import { PhotoCodeView } from './components/PhotoCodeView';
import { FileTransferView } from './components/FileTransferView';
import { BulkView } from './components/BulkView';
import {
  AlertIcon,
  LinkIcon,
  WifiIcon,
  UserIcon,
  MailIcon,
  MessageIcon,
  PhoneIcon,
  MapPinIcon,
  CalendarIcon,
  LockIcon,
  ImageIcon,
  ArrowUpRightIcon,
  CubeIcon,
  DownloadIcon,
  FolderIcon,
  GearIcon,
  GitHubIcon,
  KeyboardIcon,
  LayersIcon,
  ListIcon,
  ScanIcon,
  UploadIcon,
  XIcon,
} from './components/icons';
import { exportArtisticQr, type ArtisticArtifact } from './lib/artisticExport';
import { detectInput } from './lib/classify';
import { cn } from './lib/cn';
import {
  clearDraft,
  dismissOnboarding,
  isOnboardingDismissed,
  loadDraft,
  saveDraft,
} from './lib/draft';
import { downloadQrPng, downloadQrSvg, EXPORT_SIZES, type ExportSize } from './lib/download';
import { countCharacters, formatNumber } from './lib/format';
import { CONTENT_MODES, MODE_STATUS, type ContentMode } from './lib/presets';
import { downloadQrPdf } from './lib/pdfExport';
import { ThemeSyncEvent, type ThemeSyncDetail } from './lib/themeSync';

const MODE_ICONS = {
  text: LinkIcon,
  wifi: WifiIcon,
  contact: UserIcon,
  email: MailIcon,
  sms: MessageIcon,
  phone: PhoneIcon,
  location: MapPinIcon,
  event: CalendarIcon,
  secure: LockIcon,
  artistic: ImageIcon,
};
const REPOSITORY_URL = 'https://github.com/swarupexe13/omniqr';
const ROADMAP_URL = `${REPOSITORY_URL}/blob/main/ROADMAP.md`;

type QrState =
  | { readonly status: 'empty' }
  | { readonly status: 'ready'; readonly artifact: QrEncodeArtifact }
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

const SHORTCUTS: readonly { readonly keys: string; readonly label: string }[] = [
  { keys: 'Alt + S', label: 'Open the QR scanner' },
  { keys: 'Alt + M', label: 'Multi-frame codes' },
  { keys: 'Alt + F', label: 'File transfer codes' },
  { keys: 'Alt + B', label: 'Bulk generation from CSV' },
  { keys: 'Alt + H', label: 'History library' },
  { keys: 'Alt + A', label: 'Account, vault and data' },
  { keys: 'Alt + G', label: 'Settings' },
  { keys: 'Alt + K', label: 'Keyboard shortcuts' },
  { keys: 'Esc', label: 'Close the open dialog' },
  { keys: 'Arrows', label: 'Tilt the 3D stage when focused' },
  { keys: 'Home / 0', label: 'Reset the stage angle' },
];

/** Applies a stored theme choice to the document and notifies the header toggle. */
function applyTheme(theme: AppSettings['theme']): void {
  if (typeof document === 'undefined') return;
  let dark = theme === 'dark';
  if (theme === 'system') {
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    dark = media?.matches ?? false;
  }
  document.documentElement.classList.toggle('dark', dark);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    const detail: ThemeSyncDetail = dark ? 'dark' : 'light';
    window.dispatchEvent(new CustomEvent<ThemeSyncDetail>(ThemeSyncEvent, { detail }));
  }
}

/**
 * Shared standard pipeline: byte-capacity analysis → encoding → rasterisation
 * → independent decode verification. `encodeQr` throws before returning any
 * artifact whose rendered pixels do not decode back to the exact payload.
 */
function buildQrState(payload: string, errorCorrectionLevel: ErrorCorrectionLevel): QrState {
  if (payload.length === 0) {
    return { status: 'empty' };
  }

  try {
    return {
      status: 'ready',
      artifact: encodeQr(payload, { errorCorrectionLevel }),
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

/**
 * Re-renders the exact matrix at the chosen export size and confirms the
 * independent decoder reads the exact payload before any bytes are saved.
 */
function verifyClassicRaster(payload: string, matrix: QrMatrix, targetSize: ExportSize): void {
  const raster = rasterizeQr(matrix, {
    targetSize,
    margin: 4,
    foreground: QR_FOREGROUND,
    background: QR_BACKGROUND,
  });
  const decoded = decodeClassicQr(raster.data, raster.width, raster.height);
  if (!decoded || decoded.text !== payload) {
    throw new OmniQrError(
      'VERIFICATION_FAILED',
      'The export did not pass independent verification, so nothing was downloaded. Try a larger output size.',
    );
  }
}

export function App() {
  const [initialDraft] = useState(() => loadDraft());
  const [mode, setMode] = useState<ContentMode>('text');
  const [text, setText] = useState(initialDraft?.text ?? '');
  const [draftRestored, setDraftRestored] = useState(initialDraft !== null);
  const [showOnboarding, setShowOnboarding] = useState(() => !isOnboardingDismissed());
  const [structuredPayload, setStructuredPayload] = useState('');
  const [structuredError, setStructuredError] = useState<string | null>(null);
  const [artisticArtifact, setArtisticArtifact] = useState<ArtisticArtifact | null>(null);
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<ErrorCorrectionLevel>('M');
  const [exportSize, setExportSize] = useState<ExportSize>(1024);
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showPayloadInspector, setShowPayloadInspector] = useState(true);
  const [confirmBeforeExport, setConfirmBeforeExport] = useState(false);
  const [unlockPageUrl, setUnlockPageUrl] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [multiFrameOpen, setMultiFrameOpen] = useState(false);
  const [multiFrameText, setMultiFrameText] = useState('');
  const [photoOpen, setPhotoOpen] = useState(false);
  const [fileTransferOpen, setFileTransferOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const appliedSettingsRef = useRef<AppSettings | null>(null);

  // Plain-text drafts are saved on every edit so a reload or closed tab does
  // not lose typed content. Structured modes keep their own encoder state.
  useEffect(() => {
    if (mode !== 'text') return;
    if (text.length > 0) {
      saveDraft(text);
    } else {
      clearDraft();
    }
  }, [mode, text]);

  useEffect(() => {
    let cancelled = false;
    void getSettings()
      .then((loaded) => {
        if (cancelled) return;
        appliedSettingsRef.current = loaded;
        setShowPayloadInspector(loaded.showPayloadInspector);
        setConfirmBeforeExport(loaded.confirmBeforeExport);
        setUnlockPageUrl(loaded.unlockPageUrl);
        setErrorCorrectionLevel(loaded.defaultErrorCorrection);
        setExportSize(loaded.defaultExportSize);
        applyTheme(loaded.theme);
      })
      .catch(() => {
        // Local storage may be unavailable (private mode, restricted webview);
        // the app keeps working with in-memory defaults.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSettingsChange(next: AppSettings): void {
    const previous = appliedSettingsRef.current;
    appliedSettingsRef.current = next;
    setShowPayloadInspector(next.showPayloadInspector);
    setConfirmBeforeExport(next.confirmBeforeExport);
    setUnlockPageUrl(next.unlockPageUrl);
    applyTheme(next.theme);
    if (!previous || previous.defaultErrorCorrection !== next.defaultErrorCorrection) {
      setErrorCorrectionLevel(next.defaultErrorCorrection);
    }
    if (!previous || previous.defaultExportSize !== next.defaultExportSize) {
      setExportSize(next.defaultExportSize);
    }
  }

  const payload = mode === 'text' ? text : structuredPayload;
  const hasStructuredError = mode !== 'text' && structuredError !== null;
  const effectiveLevel: ErrorCorrectionLevel =
    mode === 'artistic' && artisticArtifact !== null
      ? artisticArtifact.result.errorCorrectionLevel
      : errorCorrectionLevel;

  const qr = useMemo(() => buildQrState(payload, effectiveLevel), [payload, effectiveLevel]);
  const capacity = useMemo(
    () => analyzeQrCapacity(payload, effectiveLevel),
    [payload, effectiveLevel],
  );
  const compatibility = useMemo(() => classifyPayload(payload), [payload]);
  const detected = useMemo(() => detectInput(payload), [payload]);
  const characters = useMemo(() => countCharacters(payload), [payload]);
  const bytes = useMemo(() => utf8ByteLength(payload), [payload]);
  const recovery = ERROR_CORRECTION_RECOVERY[effectiveLevel];

  const isArtisticReady =
    mode === 'artistic' &&
    artisticArtifact !== null &&
    qr.status !== 'error' &&
    !hasStructuredError;
  const showScanProof = (qr.status === 'ready' || isArtisticReady) && !hasStructuredError;

  const readyMatrix: QrMatrix | null = isArtisticReady
    ? artisticArtifact.result.matrix
    : qr.status === 'ready'
      ? qr.artifact.matrix
      : null;

  const stageMatrix = mode === 'artistic' ? null : readyMatrix;
  const stageRaster: QrRaster | null = isArtisticReady ? artisticArtifact.result.raster : null;
  const stageCompare =
    isArtisticReady && artisticArtifact
      ? { cover: artisticArtifact.image, raster: artisticArtifact.result.raster }
      : null;
  const hasStageContent = Boolean(stageMatrix || stageRaster);

  const statusTone =
    qr.status === 'error' || hasStructuredError
      ? 'error'
      : qr.status === 'ready'
        ? 'ready'
        : 'idle';
  const statusLabel =
    statusTone === 'error'
      ? 'Needs attention'
      : statusTone === 'ready'
        ? 'Ready to scan'
        : 'Waiting for input';

  const metadata = [
    { label: 'Version', value: readyMatrix ? String(readyMatrix.version).padStart(2, '0') : '—' },
    { label: 'Grid', value: readyMatrix ? `${readyMatrix.size} × ${readyMatrix.size}` : '—' },
    { label: 'Recovery', value: `${effectiveLevel} · ${recovery}%` },
    { label: 'Output', value: `${exportSize} px` },
  ];

  function confirmDownload(formatLabel: string): boolean {
    if (!confirmBeforeExport) return true;
    if (typeof window.confirm !== 'function') return true;
    return window.confirm(
      `Download this QR code as ${formatLabel}? The exact encoded payload will be saved to your device.`,
    );
  }

  function recordHistory(entryPayload: string, format: ExportFormat): void {
    const entryMode = mode as HistoryEntry['mode'];
    void addHistoryEntry({
      payload: entryPayload,
      mode: entryMode,
      errorCorrectionLevel: effectiveLevel,
      exportSize,
      exportFormat: format,
      tags: [],
      favourite: false,
      source: 'generator',
    }).catch(() => undefined);
  }

  async function handleExport(format: ExportFormat) {
    if (exportFormat !== null) return;

    if (mode === 'artistic' && artisticArtifact !== null) {
      if (!confirmDownload(format.toUpperCase())) return;
      setExportError(null);
      setExportFormat(format);
      try {
        // exportArtisticQr re-renders at the chosen size and re-verifies the
        // exact composited pixels before producing PNG/SVG/PDF bytes.
        await exportArtisticQr(artisticArtifact, format, exportSize);
        recordHistory(artisticArtifact.payload, format);
      } catch (error) {
        setExportError(
          error instanceof Error && error.message
            ? error.message
            : 'The download could not be created.',
        );
      } finally {
        setExportFormat(null);
      }
      return;
    }

    if (qr.status !== 'ready' || hasStructuredError) return;
    if (!confirmDownload(format.toUpperCase())) return;

    setExportError(null);
    setExportFormat(format);

    try {
      verifyClassicRaster(qr.artifact.payload, qr.artifact.matrix, exportSize);
      if (format === 'png') {
        await downloadQrPng(qr.artifact.matrix, exportSize);
      } else if (format === 'svg') {
        downloadQrSvg(qr.artifact.matrix, exportSize);
      } else {
        await downloadQrPdf(qr.artifact.matrix);
      }
      recordHistory(qr.artifact.payload, format);
    } catch (error) {
      setExportError(
        error instanceof Error && error.message
          ? error.message
          : 'The download could not be created.',
      );
    } finally {
      setExportFormat(null);
    }
  }

  const canExport = qr.status === 'ready' && !hasStructuredError && exportFormat === null;

  function handleModeChange(nextMode: ContentMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setStructuredPayload('');
    setStructuredError(null);
    setArtisticArtifact(null);
    setExportError(null);
    setDraftRestored(false);
  }

  function handleTextChange(value: string) {
    setText(value);
    setDraftRestored(false);
    setExportError(null);
  }

  function handleDiscardDraft(): void {
    clearDraft();
    setText('');
    setDraftRestored(false);
    setExportError(null);
  }

  function handleDismissOnboarding(): void {
    dismissOnboarding();
    setShowOnboarding(false);
  }

  function handleDataErased(): void {
    appliedSettingsRef.current = DEFAULT_SETTINGS;
    setShowPayloadInspector(DEFAULT_SETTINGS.showPayloadInspector);
    setConfirmBeforeExport(DEFAULT_SETTINGS.confirmBeforeExport);
    setUnlockPageUrl(DEFAULT_SETTINGS.unlockPageUrl);
    setErrorCorrectionLevel(DEFAULT_SETTINGS.defaultErrorCorrection);
    setExportSize(DEFAULT_SETTINGS.defaultExportSize);
    applyTheme(DEFAULT_SETTINGS.theme);
    setMode('text');
    setText('');
    setStructuredPayload('');
    setStructuredError(null);
    setArtisticArtifact(null);
    setExportError(null);
    setDraftRestored(false);
    setShowOnboarding(true);
  }

  function handleStructuredChange(value: string, nextError: string | null) {
    setStructuredPayload(value);
    setStructuredError(nextError);
    setExportError(null);
  }

  function handleArtisticChange(artifact: ArtisticArtifact | null) {
    setArtisticArtifact(artifact);
    setExportError(null);
  }

  function handleScanResult(scannedText: string) {
    setText(scannedText);
    setMode('text');
    setStructuredPayload('');
    setStructuredError(null);
    setArtisticArtifact(null);
    setScanOpen(false);
    setExportError(null);
    setDraftRestored(false);
  }

  function handleHistoryUse(entry: HistoryEntry) {
    setText(entry.payload);
    setMode('text');
    setStructuredPayload('');
    setStructuredError(null);
    setArtisticArtifact(null);
    setHistoryOpen(false);
    setExportError(null);
    setDraftRestored(false);
  }

  function openMultiFrame(initialText = ''): void {
    setMultiFrameText(initialText);
    setMultiFrameOpen(true);
  }

  const modalOpen =
    scanOpen ||
    historyOpen ||
    settingsOpen ||
    accountOpen ||
    multiFrameOpen ||
    photoOpen ||
    fileTransferOpen ||
    bulkOpen ||
    shortcutsOpen;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        if (shortcutsOpen) {
          event.preventDefault();
          setShortcutsOpen(false);
        } else if (scanOpen) {
          setScanOpen(false);
        } else if (historyOpen) {
          setHistoryOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (accountOpen) {
          setAccountOpen(false);
        } else if (multiFrameOpen) {
          setMultiFrameOpen(false);
        } else if (photoOpen) {
          setPhotoOpen(false);
        } else if (fileTransferOpen) {
          setFileTransferOpen(false);
        } else if (bulkOpen) {
          setBulkOpen(false);
        }
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      // Alt shortcuts are global; ignore them while typing in a field is not
      // needed because Alt+letter does not produce text on most layouts.
      const key = event.key.toLowerCase();
      const handlers: Readonly<Record<string, () => void>> = {
        s: () => setScanOpen(true),
        m: () => openMultiFrame(),
        f: () => setFileTransferOpen(true),
        b: () => setBulkOpen(true),
        h: () => setHistoryOpen(true),
        a: () => setAccountOpen(true),
        g: () => setSettingsOpen(true),
        k: () => setShortcutsOpen(true),
      };
      const handler = handlers[key];
      if (!handler) return;
      if (modalOpen && key !== 'k') return;
      event.preventDefault();
      handler();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsOpen,
    scanOpen,
    historyOpen,
    settingsOpen,
    accountOpen,
    multiFrameOpen,
    photoOpen,
    fileTransferOpen,
    bulkOpen,
    modalOpen,
  ]);

  const capacityPercent = Math.round(capacity.usageRatio * 100);
  const previewCaption = isArtisticReady
    ? 'Artistic QR keeps protected function patterns clear and is re-verified on every export. Before publishing, scan the exported image with the device your audience will use.'
    : 'Classic QR uses the open ISO/IEC 18004 standard. Before publishing, scan the exported code with the device your audience will use.';
  const exportHint = isArtisticReady
    ? 'PNG, SVG, and PDF are rendered from the verified artistic raster at the chosen size. Every export keeps a four-module quiet zone.'
    : 'PNG for screens, SVG and vector PDF for print. Every export keeps a four-module quiet zone.';

  const contentStatus =
    mode === 'text' ? (
      detected.kind === 'link' ? (
        <>
          <strong>Link</strong>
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
        <strong>{MODE_STATUS[mode]}</strong>
        <span aria-hidden="true"> · </span>
        {compatibility.compatibility === 'standard'
          ? 'Standard QR content'
          : compatibility.compatibility === 'unlock-link'
            ? 'Unlock link'
            : 'OmniQR-only'}
      </>
    ) : (
      'Waiting for details'
    );

  return (
    <div className="app-shell">
      <a href="#studio-main" className="skip-link">
        Skip to studio
      </a>

      <header className="app-rail">
        <div className="rail-head">
          <a href="/" className="brand-lockup" aria-label="OmniQR home">
            <span className="brand-mark-shell" aria-hidden="true">
              <BrandMark className="size-6" />
            </span>
            <span className="brand-text">
              <span className="brand-name">OmniQR</span>
              <span className="brand-tag">QR studio</span>
            </span>
          </a>
          <ThemeToggle />
        </div>

        <nav className="rail-nav" aria-label="Workspace tools">
          <div className="rail-group">
            <p className="rail-label">Studio</p>
            <button
              type="button"
              className="rail-item is-active"
              aria-current="page"
              onClick={() => {
                document.getElementById('studio-main')?.scrollIntoView({ block: 'start' });
                document.getElementById('content')?.focus({ preventScroll: true });
              }}
            >
              <CubeIcon className="size-4" />
              <span>Create</span>
            </button>
          </div>

          <div className="rail-group">
            <p className="rail-label">Tools</p>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="rail-item"
              aria-label="Scan a QR code"
              aria-keyshortcuts="Alt+S"
              title="Scan a QR code (Alt+S)"
            >
              <ScanIcon className="size-4" />
              <span>Scan</span>
              <span className="rail-key" aria-hidden="true">
                Alt S
              </span>
            </button>
            <button
              type="button"
              onClick={() => openMultiFrame()}
              className="rail-item"
              aria-label="Multi-frame codes"
              aria-keyshortcuts="Alt+M"
              title="Multi-frame codes (Alt+M)"
            >
              <LayersIcon className="size-4" />
              <span>Frames</span>
              <span className="rail-key" aria-hidden="true">
                Alt M
              </span>
            </button>
            <button
              type="button"
              onClick={() => setFileTransferOpen(true)}
              className="rail-item"
              aria-label="File transfer codes"
              aria-keyshortcuts="Alt+F"
              title="File transfer codes (Alt+F)"
            >
              <UploadIcon className="size-4" />
              <span>Files</span>
              <span className="rail-key" aria-hidden="true">
                Alt F
              </span>
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="rail-item"
              aria-label="Bulk generation from CSV"
              aria-keyshortcuts="Alt+B"
              title="Bulk generation from CSV (Alt+B)"
            >
              <ListIcon className="size-4" />
              <span>Bulk</span>
              <span className="rail-key" aria-hidden="true">
                Alt B
              </span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="rail-item"
              aria-label="View history"
              aria-keyshortcuts="Alt+H"
              title="View history (Alt+H)"
            >
              <FolderIcon className="size-4" />
              <span>History</span>
              <span className="rail-key" aria-hidden="true">
                Alt H
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="rail-item"
              aria-label="Account and vault"
              aria-keyshortcuts="Alt+A"
              title="Account, vault and data (Alt+A)"
            >
              <UserIcon className="size-4" />
              <span>Account</span>
              <span className="rail-key" aria-hidden="true">
                Alt A
              </span>
            </button>
          </div>
        </nav>

        <div className="rail-foot">
          <p className="rail-status">
            <span className="rail-pulse" aria-hidden="true" />
            Local only · nothing uploaded
          </p>
          <InstallAppButton />
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rail-item"
            aria-label="Settings"
            aria-keyshortcuts="Alt+G"
            title="Settings (Alt+G)"
          >
            <GearIcon className="size-4" />
            <span>Settings</span>
            <span className="rail-key" aria-hidden="true">
              Alt G
            </span>
          </button>
          <a
            href={REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            className="rail-item"
            aria-label="Source on GitHub"
            title="Source on GitHub"
          >
            <GitHubIcon className="size-4" />
            <span>Source</span>
            <ArrowUpRightIcon className="ml-auto size-3.5" />
          </a>
        </div>
      </header>

      <main id="studio-main" className="studio-main" tabIndex={-1}>
        <div className="studio-topbar">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Classic QR / Local generation
          </p>
          <div className="topbar-facts">
            <a href="/cards.html" target="_blank" rel="noopener" className="card-link">
              <span aria-hidden="true" /> Make a QR card <ArrowUpRightIcon className="size-4" />
            </a>
            <span className="badge badge-success">Browser-local</span>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              aria-label="Keyboard shortcuts"
              aria-keyshortcuts="Alt+K"
              title="Keyboard shortcuts (Alt+K)"
              onClick={() => setShortcutsOpen(true)}
            >
              <KeyboardIcon className="size-4" />
            </button>
          </div>
        </div>

        {showOnboarding ? (
          <section className="onboarding-card" aria-labelledby="onboarding-title">
            <div className="onboarding-copy">
              <p className="eyebrow">
                <span className="eyebrow-dot eyebrow-dot--cyan" aria-hidden="true" />
                First time here
              </p>
              <p id="onboarding-title" className="onboarding-title">
                Your QR studio, kept on this device
              </p>
              <p className="onboarding-lede">
                Create and scan without an account. History, settings and an optional
                passphrase-encrypted vault stay in this browser. Cloud sign-in appears only when a
                Supabase project is configured at build time, and signing in does not upload your
                library yet.
              </p>
            </div>
            <div className="onboarding-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  handleDismissOnboarding();
                  setAccountOpen(true);
                }}
              >
                Set up your workspace
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleDismissOnboarding}
              >
                Start creating
              </button>
            </div>
          </section>
        ) : null}

        <div className={cn('studio-grid', mode === 'artistic' && 'studio-grid--canvas')}>
          <section aria-labelledby="create-heading" className="editor-panel">
            <div className="editor-head">
              <h1 id="create-heading" className="display-title">
                Type it. <span className="display-title-accent">Scan it.</span>
              </h1>
              <p className="lede">Create a QR code as you type. Your data stays on this device.</p>
              <button
                type="button"
                className="image-entry photo-entry"
                onClick={() => setPhotoOpen(true)}
              >
                <ImageIcon className="size-5" aria-hidden="true" />
                <span>Add a QR to a photo</span>
                <ArrowUpRightIcon className="size-4 ml-auto" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="image-entry file-entry"
                onClick={() => setFileTransferOpen(true)}
              >
                <UploadIcon className="size-5" aria-hidden="true" />
                <span>Store an image or file</span>
                <ArrowUpRightIcon className="size-4 ml-auto" aria-hidden="true" />
              </button>
            </div>

            <div className="editor-section">
              <div className="section-heading">
                {mode === 'text' ? (
                  <label htmlFor="content" className="section-index">
                    01 / Content
                  </label>
                ) : (
                  <span className="section-index">01 / Content</span>
                )}
                <span className="mono text-[0.66rem] text-ink-muted">
                  {formatNumber(characters)} chars · {formatNumber(bytes)} bytes
                </span>
              </div>

              <fieldset>
                <legend className="sr-only">Content type</legend>
                <div className="mode-grid">
                  {CONTENT_MODES.map((definition) => {
                    const Icon = MODE_ICONS[definition.id];
                    const selected = mode === definition.id;
                    return (
                      <label
                        key={definition.id}
                        className={cn(
                          'mode-tile',
                          definition.id === 'artistic' && 'mode-tile--artist',
                          selected && 'is-selected',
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
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{definition.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {draftRestored && mode === 'text' ? (
                <div className="draft-notice" role="status">
                  <span>Draft restored from this browser.</span>
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
                    className="link-quiet mono text-[0.66rem] uppercase"
                  >
                    Discard draft
                  </button>
                </div>
              ) : null}

              <div className="content-shell">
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
                    className="content-textarea"
                  />
                ) : (
                  <div className="content-body">
                    <StructuredEditor
                      key={mode}
                      mode={mode}
                      onPayloadChange={handleStructuredChange}
                      errorCorrectionLevel={errorCorrectionLevel}
                      unlockPageUrl={unlockPageUrl}
                      showPayloadInspector={showPayloadInspector}
                      onArtisticChange={handleArtisticChange}
                    />
                  </div>
                )}
                <div className="content-meta">
                  <p id="content-status">{contentStatus}</p>
                  <span className="mono text-[0.58rem] uppercase tracking-[0.1em] text-ink-subtle">
                    UTF-8
                  </span>
                </div>
              </div>

              {showScanProof && hasStageContent && (
                <PresentQr
                  raster={stageRaster ?? (qr.status === 'ready' ? qr.artifact.raster : null)}
                  confirmExport={confirmBeforeExport}
                />
              )}
              <div className="capacity-block">
                <div
                  role="progressbar"
                  aria-label="QR byte capacity used"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, capacityPercent)}
                >
                  <div className="capacity-labels">
                    <span>Byte capacity · level {effectiveLevel}</span>
                    <span className="tabular-nums">
                      {formatNumber(capacity.bytes)} / {formatNumber(capacity.capacityBytes)} bytes
                      {' · '}
                      {capacityPercent}%
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={cn(
                        'progress-fill',
                        !capacity.fits
                          ? 'progress-fill--danger'
                          : capacity.usageRatio > 0.9
                            ? 'progress-fill--warning'
                            : 'progress-fill--accent',
                      )}
                      style={{
                        width: `${capacity.fits ? Math.max(capacity.bytes > 0 ? 2 : 0, capacityPercent) : 100}%`,
                      }}
                    />
                  </div>
                </div>
                {capacity.bytes > 0 && capacity.fits ? (
                  <p className="capacity-note">
                    {formatNumber(capacity.remainingBytes)} bytes left at recovery level{' '}
                    {effectiveLevel}
                    {capacity.version !== null ? ` · version ${capacity.version}` : ''}.
                  </p>
                ) : null}
                {!capacity.fits ? (
                  <p className="capacity-note capacity-note--danger">
                    Over capacity by {formatNumber(capacity.overflowBytes)} bytes. Nothing was
                    truncated or generated.
                  </p>
                ) : null}
              </div>

              {qr.status === 'error' ? (
                <div>
                  <p id="content-error" role="alert" className="field-error">
                    <AlertIcon className="mt-0.5 size-4 shrink-0" />
                    <span>{qr.message}</span>
                  </p>
                  {capacity.fittingLevels.length > 0 ? (
                    <div className="capacity-overflow-actions">
                      <span className="text-[0.7rem] text-ink-muted">
                        Lower recovery to fit one code:
                      </span>
                      {capacity.fittingLevels.map((entry) => (
                        <button
                          key={entry.level}
                          type="button"
                          onClick={() => setErrorCorrectionLevel(entry.level)}
                          className="level-chip"
                        >
                          Level {entry.level} · {formatNumber(entry.capacityBytes)} bytes
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {mode === 'text' && text.length > 0 ? (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => openMultiFrame(text)}
                        className="link-quiet mono text-[0.66rem] uppercase"
                      >
                        Or split it across multi-frame codes
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {mode === 'text' ? (
                <div className="suggestion-row">
                  <span>Try:</span>
                  <button type="button" onClick={() => handleTextChange('https://example.com')}>
                    a link
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTextChange('Meet me at the library at six.')}
                  >
                    a short message
                  </button>
                </div>
              ) : null}
            </div>

            <fieldset className="editor-section">
              <legend className="sr-only">Error correction level</legend>
              <div className="section-heading">
                <span className="section-index">02 / Recovery</span>
                <span className="mono text-[0.66rem] text-ink-muted">
                  {RECOVERY_LABELS[errorCorrectionLevel]} ·{' '}
                  {ERROR_CORRECTION_RECOVERY[errorCorrectionLevel]}%
                </span>
              </div>

              <div className="recovery-grid">
                {ERROR_CORRECTION_LEVELS.map((level) => {
                  const selected = level === errorCorrectionLevel;
                  return (
                    <label key={level} className={cn('recovery-tile', selected && 'is-selected')}>
                      <input
                        type="radio"
                        name="recovery"
                        value={level}
                        checked={selected}
                        onChange={() => setErrorCorrectionLevel(level)}
                        className="sr-only"
                      />
                      <span className="recovery-letter">{level}</span>
                      <span className="recovery-pct">{ERROR_CORRECTION_RECOVERY[level]}%</span>
                      <span className="sr-only">{RECOVERY_LABELS[level]}</span>
                    </label>
                  );
                })}
              </div>
              <p className="field-hint">{RECOVERY_NOTES[errorCorrectionLevel]}</p>
            </fieldset>
          </section>

          <section className="stage-column" aria-labelledby="preview-heading">
            <div className="stage-panel">
              <div className="stage-head">
                <div className="stage-head-left">
                  <span className="eyebrow-dot" aria-hidden="true" />
                  <h2 id="preview-heading" className="stage-title">
                    Live proof
                  </h2>
                </div>
                <span
                  className={cn('status-pill', `status-pill--${statusTone}`)}
                  aria-live="polite"
                >
                  <span className="status-dot" aria-hidden="true" />
                  {statusLabel}
                </span>
              </div>

              <div className="stage-body">
                <div className="stage-visual-grid">
                  <div className="stage-main">
                    {hasStageContent ? (
                      <QrStage matrix={stageMatrix} raster={stageRaster} compare={stageCompare} />
                    ) : (
                      <div className="qr-chamber">
                        <StagePlaceholder
                          state={qr.status === 'error' || hasStructuredError ? 'error' : 'empty'}
                        />
                      </div>
                    )}
                  </div>

                  <aside className="scan-proof" aria-label="Scan-ready flat preview">
                    <div className="scan-proof-art">
                      {isArtisticReady ? (
                        <RasterArtwork
                          raster={artisticArtifact.result.raster}
                          label="Generated QR code preview"
                        />
                      ) : qr.status === 'ready' && !hasStructuredError ? (
                        <QrArtwork matrix={qr.artifact.matrix} />
                      ) : (
                        <PreviewPlaceholder
                          state={qr.status === 'error' || hasStructuredError ? 'error' : 'empty'}
                        />
                      )}
                    </div>
                    <div className="scan-proof-copy">
                      <div className="scan-proof-head">
                        <span className="scan-proof-title">Scan copy</span>
                        <span className={cn('badge', showScanProof && 'badge-success')}>
                          {showScanProof ? 'Flat' : 'Idle'}
                        </span>
                      </div>
                      <p className="scan-proof-note">
                        {showScanProof
                          ? 'Exact export geometry. Flat, quiet zone included.'
                          : 'Your flat code will appear here after verification.'}
                      </p>
                    </div>
                  </aside>
                </div>

                {showScanProof ? (
                  <p className="text-[0.72rem] leading-5 text-ink-muted">
                    {compatibility.compatibilityLabel}
                  </p>
                ) : null}

                {mode === 'artistic' ? (
                  <p className="canvas-banner">
                    <span className="badge badge-cyan">Canvas</span>
                    <span>
                      {isArtisticReady
                        ? 'Compare the artwork with the verified export. Test a scan before printing.'
                        : 'Artistic mode uses an image as decoration. To encode the image itself, choose Store an image or file.'}
                    </span>
                  </p>
                ) : null}

                <dl className="meta-grid">
                  {metadata.map((item) => (
                    <div key={item.label} className="meta-tile">
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="export-block">
                  <div className="export-head">
                    <label htmlFor="export-size" className="control-label">
                      Output size
                    </label>
                    <select
                      id="export-size"
                      value={exportSize}
                      onChange={(event) => setExportSize(Number(event.target.value) as ExportSize)}
                      className="export-size-select"
                    >
                      {EXPORT_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size} px
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="export-actions">
                    <button
                      type="button"
                      onClick={() => void handleExport('png')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'png'}
                      className="btn btn-primary btn-lg btn-mono export-png"
                    >
                      <DownloadIcon className="size-4" />
                      {exportFormat === 'png' ? 'Preparing PNG…' : 'Download PNG'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('svg')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'svg'}
                      className="export-btn-secondary"
                    >
                      {exportFormat === 'svg' ? 'Preparing…' : 'SVG'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('pdf')}
                      disabled={!canExport}
                      aria-busy={exportFormat === 'pdf'}
                      className="export-btn-secondary"
                    >
                      {exportFormat === 'pdf' ? 'Preparing…' : 'PDF'}
                    </button>
                  </div>

                  <p
                    className={cn('export-note', exportError && 'is-error')}
                    role={exportError ? 'alert' : undefined}
                  >
                    {exportError ?? exportHint}
                  </p>
                </div>
              </div>
            </div>

            <p className="stage-caption">{previewCaption}</p>
          </section>
        </div>

        <section aria-labelledby="notes-heading" className="notes-section">
          <h2 id="notes-heading" className="eyebrow">
            Field notes
          </h2>
          <div className="notes-grid">
            <div className="note-card">
              <p className="note-card-index">01</p>
              <h3>Open standard</h3>
              <p>
                Classic codes use ISO/IEC 18004. Wi-Fi, contact, and event presets produce ordinary
                QR content, not a private format.
              </p>
            </div>
            <div className="note-card">
              <p className="note-card-index">02</p>
              <h3>Local by default</h3>
              <p>
                This build has no accounts, analytics, or content uploads. Encoding happens in your
                browser tab.
              </p>
            </div>
            <div className="note-card">
              <p className="note-card-index">03</p>
              <h3>Built to verify</h3>
              <p>
                Every generated code is decoded by an independent verifier before preview and again
                before export.
              </p>
            </div>
          </div>
        </section>

        <footer className="site-footer">
          <p>
            OmniQR <span aria-hidden="true">·</span> v0.12.0 <span aria-hidden="true">·</span>{' '}
            Apache-2.0
          </p>
          <div className="site-footer-links">
            <a href={ROADMAP_URL} target="_blank" rel="noreferrer">
              Roadmap
            </a>
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
              Source
            </a>
          </div>
        </footer>
      </main>

      {scanOpen && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="scan-title">
          <ScanView onPayloadDecoded={handleScanResult} onClose={() => setScanOpen(false)} />
        </div>
      )}

      {historyOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-title"
        >
          <HistoryView onClose={() => setHistoryOpen(false)} onUseEntry={handleHistoryUse} />
        </div>
      )}

      {settingsOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
        >
          <SettingsView
            onClose={() => setSettingsOpen(false)}
            onSettingsChange={handleSettingsChange}
          />
        </div>
      )}

      {multiFrameOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="multiframe-title"
        >
          <MultiFrameView onClose={() => setMultiFrameOpen(false)} initialText={multiFrameText} />
        </div>
      )}

      {photoOpen && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="photo-title">
          <PhotoCodeView
            initialText={mode === 'text' ? text : ''}
            onClose={() => setPhotoOpen(false)}
            onScan={() => {
              setPhotoOpen(false);
              setScanOpen(true);
            }}
          />
        </div>
      )}
      {fileTransferOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="filetransfer-title"
        >
          <FileTransferView onClose={() => setFileTransferOpen(false)} />
        </div>
      )}

      {bulkOpen && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
          <BulkView onClose={() => setBulkOpen(false)} />
        </div>
      )}

      {accountOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-title"
        >
          <AccountView
            onClose={() => setAccountOpen(false)}
            onSettingsChange={handleSettingsChange}
            onDataErased={handleDataErased}
          />
        </div>
      )}

      {shortcutsOpen && (
        <div
          className="modal-layer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
        >
          <div className="dialog-card">
            <div className="dialog-head">
              <h2 id="shortcuts-title" className="dialog-title">
                Keyboard shortcuts
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close keyboard shortcuts"
                onClick={() => setShortcutsOpen(false)}
              >
                <XIcon className="size-4" />
              </button>
            </div>
            <div className="dialog-body">
              <p className="field-hint mb-3 mt-0">
                Shortcuts open workspace tools without leaving the current draft. On macOS, use the
                Option key in place of Alt.
              </p>
              <div className="shortcuts-grid">
                {SHORTCUTS.map((shortcut) => (
                  <div key={shortcut.keys} className="shortcut-row">
                    <span>{shortcut.label}</span>
                    <kbd>{shortcut.keys}</kbd>
                  </div>
                ))}
              </div>
            </div>
            <div className="dialog-foot">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShortcutsOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
