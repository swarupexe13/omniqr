import {
  bulkAddTags,
  bulkDeleteHistory,
  bulkRemoveTags,
  bulkUpdateFavourite,
  countHistory,
  createClassicQr,
  deleteHistoryEntry,
  exportHistory,
  importHistory,
  queryHistory,
  updateHistoryEntry,
  type HistoryEntry,
  type HistoryQuery,
  type ImportResult,
  type QrMatrix,
} from '@omniqr/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '../lib/cn';
import { downloadQrPng, downloadQrSvg } from '../lib/download';
import { formatNumber } from '../lib/format';
import { downloadQrPdf } from '../lib/pdfExport';
import { QrArtwork } from './QrArtwork';
import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  FilterIcon,
  FolderIcon,
  GridIcon,
  ImageIcon,
  ListIcon,
  LockIcon,
  MagnifyingGlassIcon,
  StarIcon,
  TagIcon,
  TrashIcon,
  XIcon,
} from './icons';

interface HistoryViewProps {
  readonly onClose: () => void;
  readonly onUseEntry: (entry: HistoryEntry) => void;
}

const SORT_OPTIONS = [
  { value: 'createdAt-desc', label: 'Newest first' },
  { value: 'createdAt-asc', label: 'Oldest first' },
  { value: 'updatedAt-desc', label: 'Recently updated' },
  { value: 'payload-asc', label: 'Payload A–Z' },
] as const;

const MODE_OPTIONS = [
  { value: 'text', label: 'Text' },
  { value: 'wifi', label: 'Wi-Fi' },
  { value: 'contact', label: 'Contact' },
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
  { value: 'phone', label: 'Phone' },
  { value: 'location', label: 'Location' },
  { value: 'event', label: 'Event' },
  { value: 'secure', label: 'Secure' },
  { value: 'artistic', label: 'Artistic' },
  { value: 'scanned', label: 'Scanned' },
] as const;

const SOURCE_OPTIONS = [
  { value: 'generator', label: 'Generated' },
  { value: 'scanner', label: 'Scanned' },
] as const;

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Renders the entry's real, scannable payload matrix as a library thumbnail.
 * Very large scanned payloads can exceed QR capacity; those get an honest
 * placeholder instead of breaking the whole library view.
 */
function HistoryThumb({ entry }: { readonly entry: HistoryEntry }) {
  let matrix: QrMatrix | null;
  try {
    matrix = createClassicQr(entry.payload, {
      errorCorrectionLevel: entry.errorCorrectionLevel,
    });
  } catch {
    matrix = null;
  }

  if (matrix === null) {
    return (
      <span className="history-thumb-fallback" role="img" aria-label="QR thumbnail unavailable">
        <ImageIcon className="size-5" aria-hidden="true" />
      </span>
    );
  }

  return <QrArtwork matrix={matrix} label="QR code thumbnail" />;
}

function entryTitle(entry: HistoryEntry): string {
  return entry.label ?? entry.payload;
}

function isSecureMode(mode: HistoryEntry['mode']): boolean {
  return mode === 'secure' || mode === 'artistic';
}

export function HistoryView({ onClose, onUseEntry }: HistoryViewProps) {
  const [entries, setEntries] = useState<readonly HistoryEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedModes, setSelectedModes] = useState<HistoryEntry['mode'][]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [favouriteOnly, setFavouriteOnly] = useState(false);
  const [selectedSource, setSelectedSource] = useState<'generator' | 'scanner' | ''>('');
  const [sortBy, setSortBy] = useState<
    'createdAt-desc' | 'createdAt-asc' | 'updatedAt-desc' | 'payload-asc'
  >('createdAt-desc');
  const [page, setPage] = useState(0);
  const [pageSize] = useState(25);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActionMenu, setBulkActionMenu] = useState<{ x: number; y: number } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [showImportExport, setShowImportExport] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [exportJson, setExportJson] = useState('');
  const [exportCopied, setExportCopied] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadEntries = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const [sortField, sortOrder] = sortBy.split('-') as [
        'createdAt' | 'updatedAt' | 'payload',
        'asc' | 'desc',
      ];
      const q: HistoryQuery = {
        query: query || undefined,
        modes: selectedModes.length > 0 ? selectedModes : undefined,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
        favouriteOnly: favouriteOnly || undefined,
        source: selectedSource || undefined,
        sortBy: sortField,
        sortOrder,
        limit: pageSize,
        offset: page * pageSize,
      };
      const [data, total] = await Promise.all([queryHistory(q), countHistory(q)]);
      setEntries(data);
      setTotalCount(total);
      setSelectedIds([]);
    } catch (e) {
      console.error('Failed to load history:', e);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pageSize is fixed for the lifetime of the view
  }, [query, selectedModes, selectedTags, favouriteOnly, selectedSource, sortBy, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void loadEntries();
  }, [loadEntries]);

  function handleModeToggle(mode: HistoryEntry['mode']): void {
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode],
    );
    setPage(0);
  }

  function handleTagToggle(tag: string): void {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
    setPage(0);
  }

  function handleEntryClick(entry: HistoryEntry): void {
    onUseEntry(entry);
    onClose();
  }

  async function handleFavouriteToggle(entry: HistoryEntry): Promise<void> {
    await updateHistoryEntry(entry.id, { favourite: !entry.favourite });
    await loadEntries();
  }

  async function handleDeleteEntry(id: string): Promise<void> {
    if (!confirm('Delete this history entry?')) return;
    await deleteHistoryEntry(id);
    await loadEntries();
  }

  async function handleDownload(entry: HistoryEntry): Promise<void> {
    setActionError(null);
    try {
      const matrix = createClassicQr(entry.payload, {
        errorCorrectionLevel: entry.errorCorrectionLevel,
      });
      const base = `omniqr-${entry.mode}-${entry.id.slice(0, 8)}`;
      if (entry.exportFormat === 'png') {
        await downloadQrPng(matrix, entry.exportSize, `${base}.png`);
      } else if (entry.exportFormat === 'svg') {
        downloadQrSvg(matrix, entry.exportSize, `${base}.svg`);
      } else {
        await downloadQrPdf(matrix, `${base}.pdf`);
      }
    } catch (error: unknown) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'This entry could not be downloaded. The payload may be too large for a standard QR code.',
      );
    }
  }

  function startRename(entry: HistoryEntry): void {
    setRenamingId(entry.id);
    setRenameValue(entry.label ?? '');
  }

  function cancelRename(): void {
    setRenamingId(null);
    setRenameValue('');
  }

  async function handleRenameSave(entry: HistoryEntry): Promise<void> {
    const trimmed = renameValue.trim();
    setActionError(null);
    try {
      await updateHistoryEntry(entry.id, { label: trimmed.length > 0 ? trimmed : undefined });
      cancelRename();
      await loadEntries();
    } catch {
      setActionError('This entry could not be renamed in local storage.');
    }
  }

  async function handleExport(): Promise<void> {
    const json = await exportHistory();
    setExportJson(json);
    setExportCopied(false);
    setShowImportExport(true);
  }

  async function handleImport(): Promise<void> {
    if (!importJson.trim()) return;
    const result = await importHistory(importJson);
    setImportResult(result);
    if (result.imported > 0) {
      await loadEntries();
    }
  }

  function closeImportExport(): void {
    setShowImportExport(false);
    setImportJson('');
    setImportResult(null);
    setExportJson('');
    setExportCopied(false);
  }

  function downloadExport(): void {
    const blob = new Blob([exportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniqr-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyExport(): void {
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) return;
    void clipboard
      .writeText(exportJson)
      .then(() => setExportCopied(true))
      .catch(() => undefined);
  }

  function handleSelectionChange(id: string): void {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  }

  function openBulkMenu(trigger: HTMLElement): void {
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth;
    setBulkActionMenu({
      x: Math.max(8, Math.min(rect.left, viewportWidth - 200)),
      y: rect.bottom + 4,
    });
  }

  async function handleBulkDelete(): Promise<void> {
    if (!selectedIds.length) return;
    if (!confirm(`Delete ${selectedIds.length} selected entries?`)) return;
    await bulkDeleteHistory(selectedIds);
    setBulkActionMenu(null);
    await loadEntries();
  }

  async function handleBulkFavourite(favourite: boolean): Promise<void> {
    if (!selectedIds.length) return;
    await bulkUpdateFavourite(selectedIds, favourite);
    setBulkActionMenu(null);
    await loadEntries();
  }

  async function handleBulkAddTag(): Promise<void> {
    if (!selectedIds.length) return;
    const tag = prompt('Enter tag to add:');
    if (!tag?.trim()) return;
    await bulkAddTags(selectedIds, [tag.trim()]);
    setBulkActionMenu(null);
    await loadEntries();
  }

  async function handleBulkRemoveTag(): Promise<void> {
    if (!selectedIds.length) return;
    const tag = prompt('Enter tag to remove:');
    if (!tag?.trim()) return;
    await bulkRemoveTags(selectedIds, [tag.trim()]);
    setBulkActionMenu(null);
    await loadEntries();
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent): void {
      if (
        bulkActionMenu &&
        !(e.target as HTMLElement).closest('[data-bulk-menu], [data-bulk-trigger]')
      ) {
        setBulkActionMenu(null);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [bulkActionMenu]);

  const hasFilters =
    query || selectedModes.length > 0 || selectedTags.length > 0 || favouriteOnly || selectedSource;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  function renderEntryTitle(entry: HistoryEntry, variant: 'grid' | 'list') {
    return (
      <>
        <div className="history-card-title-row">
          <button
            type="button"
            className={variant === 'grid' ? 'history-card-title' : 'history-row-title'}
            onClick={() => handleEntryClick(entry)}
            title={entry.payload}
          >
            {entryTitle(entry)}
          </button>
          {entry.favourite ? (
            <span
              role="img"
              aria-label="Favourite"
              className="history-status-icon text-[var(--accent-text)]"
              title="Favourite"
            >
              <StarIcon className="size-3.5 fill-current" />
            </span>
          ) : null}
          {entry.source === 'scanner' ? (
            <span
              role="img"
              aria-label="Scanned"
              className="history-status-icon text-[var(--success)]"
              title="Scanned"
            >
              <MagnifyingGlassIcon className="size-3.5" />
            </span>
          ) : null}
        </div>
        {entry.label ? <p className="history-card-payload">{entry.payload}</p> : null}
        {renamingId === entry.id ? (
          <form
            className="history-rename-row"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRenameSave(entry);
            }}
          >
            <input
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              maxLength={80}
              placeholder="Name this code"
              aria-label="Entry name"
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Save
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={cancelRename}>
              Cancel
            </button>
          </form>
        ) : null}
      </>
    );
  }

  function renderEntryMeta(entry: HistoryEntry) {
    return (
      <div className="history-card-meta">
        <span className="badge">{entry.mode}</span>
        <span>
          {entry.errorCorrectionLevel} · {entry.exportSize}px · {entry.exportFormat.toUpperCase()}
        </span>
        <span>{formatDate(entry.createdAt)}</span>
        {entry.tags.length > 0 ? (
          <span className="inline-flex items-center gap-1">
            <TagIcon className="size-3" aria-hidden="true" />
            {entry.tags.slice(0, 3).join(', ')}
            {entry.tags.length > 3 ? '…' : ''}
          </span>
        ) : null}
      </div>
    );
  }

  function renderEntryActions(entry: HistoryEntry) {
    return (
      <div className="history-card-actions">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => handleEntryClick(entry)}
          title="Use this entry in the generator"
        >
          Use
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={() => void handleDownload(entry)}
          aria-label="Download entry"
          title={`Download ${entry.exportFormat.toUpperCase()}`}
        >
          <DownloadIcon className="size-4" />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={() => startRename(entry)}
          aria-label="Rename entry"
          title="Rename entry"
        >
          <EditIcon className="size-4" />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={() => void handleFavouriteToggle(entry)}
          aria-label={entry.favourite ? 'Remove from favourites' : 'Add to favourites'}
          title={entry.favourite ? 'Remove from favourites' : 'Add to favourites'}
        >
          <StarIcon
            className={cn('size-4', entry.favourite && 'fill-current text-[var(--accent-text)]')}
          />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={() => void handleDeleteEntry(entry.id)}
          aria-label="Delete entry"
          title="Delete entry"
        >
          <TrashIcon className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="dialog-card dialog-card--history history-view">
      <div className="dialog-head">
        <h2 id="history-title" className="dialog-title">
          History
        </h2>
        <div className="history-head-actions">
          <div className="segmented" role="group" aria-label="History layout">
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              title="Grid view"
              onClick={() => setViewMode('grid')}
            >
              <GridIcon className="size-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              title="List view"
              onClick={() => setViewMode('list')}
            >
              <ListIcon className="size-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleExport()}
            aria-label="Import/Export"
            title="Import / Export history"
          >
            <FolderIcon className="size-4" />
            <span className="hidden sm:inline">Import / Export</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="icon-btn icon-btn--sm"
            aria-label="Close history"
            title="Close history"
          >
            <XIcon className="size-4" />
          </button>
        </div>
      </div>

      <div className="history-toolbar">
        <div className="history-search-row">
          <label htmlFor="history-search" className="sr-only">
            Search history
          </label>
          <div className="history-search">
            <MagnifyingGlassIcon className="size-4" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="history-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search payloads, labels, tags…"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedModes([]);
              setPage(0);
            }}
            disabled={selectedModes.length === 0}
            className="icon-btn"
            aria-label="Clear mode filter"
            title="Clear mode filter"
          >
            <FilterIcon className="size-4" />
          </button>
        </div>

        <div className="history-filters" role="group" aria-label="Filter by mode">
          {MODE_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => handleModeToggle(value)}
              className="chip"
              aria-pressed={selectedModes.includes(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {selectedTags.length > 0 ? (
          <div className="history-filters">
            {selectedTags.map((tag) => (
              <span key={tag} className="chip is-active history-tag-chip">
                <TagIcon className="size-3" aria-hidden="true" />
                {tag}
                <button
                  type="button"
                  onClick={() => handleTagToggle(tag)}
                  aria-label={`Remove tag ${tag}`}
                >
                  <XIcon className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="history-filter-row">
          <label>
            <input
              type="checkbox"
              checked={favouriteOnly}
              onChange={(e) => {
                setFavouriteOnly(e.target.checked);
                setPage(0);
              }}
              className="size-3.5"
            />
            Favourites only
          </label>
          <label>
            <span>Source</span>
            <select
              value={selectedSource}
              onChange={(e) => {
                setSelectedSource(e.target.value as 'generator' | 'scanner' | '');
                setPage(0);
              }}
            >
              <option value="">All</option>
              {SOURCE_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Sort</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as typeof sortBy);
                setPage(0);
              }}
            >
              {SORT_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedModes([]);
                setSelectedTags([]);
                setFavouriteOnly(false);
                setSelectedSource('');
                setSortBy('createdAt-desc');
                setPage(0);
              }}
              className="link-quiet"
            >
              Clear all filters
            </button>
          ) : null}
        </div>
      </div>

      <div className="dialog-body history-body">
        {actionError !== null ? (
          <div className="callout callout--danger mb-3" role="alert">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        ) : null}

        {loading ? (
          <div className="empty-state">
            <p>Loading…</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon" aria-hidden="true">
              <FolderIcon className="size-5" />
            </span>
            <p>No history entries yet</p>
            <p className="field-hint !mt-0">Generate or scan QR codes to build your history</p>
          </div>
        ) : (
          <>
            <div className="history-summary">
              <span>
                {formatNumber(totalCount)} {totalCount === 1 ? 'entry' : 'entries'}
              </span>
              {selectedIds.length > 0 ? (
                <span className="history-summary-actions">
                  <span>{selectedIds.length} selected</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-bulk-trigger
                    aria-haspopup="menu"
                    aria-expanded={bulkActionMenu !== null}
                    onClick={(event) => {
                      if (bulkActionMenu) setBulkActionMenu(null);
                      else openBulkMenu(event.currentTarget);
                    }}
                  >
                    Bulk actions
                  </button>
                </span>
              ) : null}
            </div>

            {viewMode === 'grid' ? (
              <div className="history-grid">
                {entries.map((entry) => {
                  const isSelected = selectedIds.includes(entry.id);
                  const isSecure = entry.mode === 'secure';
                  return (
                    <article
                      key={entry.id}
                      className={cn('history-card', isSelected && 'is-selected')}
                    >
                      <div className="history-card-thumb">
                        <div className="history-thumb-badges">
                          {isSecure ? (
                            <span className="badge badge-accent">
                              <LockIcon className="size-3" aria-hidden="true" />
                              Encrypted
                            </span>
                          ) : isSecureMode(entry.mode) ? (
                            <span className="badge badge-accent">Artistic</span>
                          ) : null}
                        </div>
                        <label className="history-thumb-check">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectionChange(entry.id)}
                            className="size-4 accent-[var(--accent)]"
                            aria-label="Select entry"
                          />
                        </label>
                        <div className="history-thumb-canvas">
                          <HistoryThumb entry={entry} />
                        </div>
                      </div>
                      <div className="history-card-body">
                        {renderEntryTitle(entry, 'grid')}
                        {renderEntryMeta(entry)}
                        {renderEntryActions(entry)}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="history-list">
                {entries.map((entry) => {
                  const isSelected = selectedIds.includes(entry.id);
                  return (
                    <div key={entry.id} className={cn('history-row', isSelected && 'is-selected')}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectionChange(entry.id)}
                        className="history-row-check"
                        aria-label="Select entry"
                      />
                      <div className="history-row-thumb">
                        <HistoryThumb entry={entry} />
                      </div>
                      <div className="history-row-main">
                        {renderEntryTitle(entry, 'list')}
                        {renderEntryMeta(entry)}
                      </div>
                      <div className="history-row-actions">{renderEntryActions(entry)}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {totalCount > pageSize ? (
              <div className="history-pagination">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="btn btn-secondary btn-sm"
                >
                  Previous
                </button>
                <span>
                  Page {page + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={(page + 1) * pageSize >= totalCount}
                  className="btn btn-secondary btn-sm"
                >
                  Next
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>

      {bulkActionMenu
        ? createPortal(
            <div
              data-bulk-menu
              role="menu"
              aria-label="Bulk actions"
              className="history-bulk-menu"
              style={{ left: bulkActionMenu.x, top: bulkActionMenu.y }}
            >
              <button type="button" role="menuitem" onClick={() => void handleBulkDelete()}>
                Delete selected
              </button>
              <button type="button" role="menuitem" onClick={() => void handleBulkFavourite(true)}>
                Mark as favourite
              </button>
              <button type="button" role="menuitem" onClick={() => void handleBulkFavourite(false)}>
                Remove favourite
              </button>
              <button type="button" role="menuitem" onClick={() => void handleBulkAddTag()}>
                Add tag…
              </button>
              <button type="button" role="menuitem" onClick={() => void handleBulkRemoveTag()}>
                Remove tag…
              </button>
            </div>,
            document.body,
          )
        : null}

      {showImportExport
        ? createPortal(
            <div
              className="modal-layer history-modal-layer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="import-export-title"
              onClick={(event) => {
                if (event.target === event.currentTarget) closeImportExport();
              }}
            >
              <div className="dialog-card">
                <div className="dialog-head">
                  <h3 id="import-export-title" className="dialog-title">
                    Import / Export History
                  </h3>
                  <button
                    type="button"
                    onClick={closeImportExport}
                    className="icon-btn icon-btn--sm"
                    aria-label="Close import and export"
                  >
                    <XIcon className="size-4" />
                  </button>
                </div>
                <div className="dialog-body">
                  <section>
                    <h4 className="settings-section-title">Export</h4>
                    <p className="field-hint !mt-0">
                      Download or copy your complete history (including settings) as JSON.
                    </p>
                    <div className="module-actions mt-3">
                      <button type="button" onClick={downloadExport} className="btn btn-secondary">
                        <DownloadIcon className="size-4" />
                        Download JSON
                      </button>
                      <button type="button" onClick={copyExport} className="btn btn-secondary">
                        {exportCopied ? (
                          <CheckIcon className="size-4" />
                        ) : (
                          <CopyIcon className="size-4" />
                        )}
                        {exportCopied ? 'Copied' : 'Copy to clipboard'}
                      </button>
                    </div>
                    {exportJson ? (
                      <details className="mt-3">
                        <summary className="cursor-pointer font-mono text-[0.66rem] text-[var(--ink-muted)]">
                          Preview ({exportJson.length} chars)
                        </summary>
                        <pre className="module-code mt-2 max-h-44 overflow-auto">{exportJson}</pre>
                      </details>
                    ) : null}
                  </section>

                  <section className="unlock-section">
                    <h4 className="settings-section-title">Import</h4>
                    <p className="field-hint !mt-0">
                      Paste a previously exported JSON file to merge history and settings.
                    </p>
                    <textarea
                      value={importJson}
                      onChange={(e) => setImportJson(e.target.value)}
                      rows={6}
                      placeholder="Paste JSON here…"
                      aria-label="History JSON to import"
                      className="module-code mt-3 block w-full resize-y"
                    />
                    <div className="module-actions mt-3">
                      <button
                        type="button"
                        onClick={() => void handleImport()}
                        className="btn btn-primary"
                      >
                        Import
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImportJson('');
                          setImportResult(null);
                        }}
                        className="btn btn-secondary"
                      >
                        Clear
                      </button>
                    </div>
                    {importResult ? (
                      <div
                        className={cn(
                          'callout mt-3',
                          importResult.errors.length > 0 ? 'callout--warning' : 'callout--success',
                        )}
                        role="status"
                      >
                        <div>
                          <p>
                            Imported: {importResult.imported}, Skipped: {importResult.skipped}
                          </p>
                          {importResult.errors.length > 0 ? (
                            <ul className="mt-1 list-inside list-disc">
                              {importResult.errors.map((err, i) => (
                                <li key={i}>{err}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </section>
                </div>
                <div className="dialog-foot">
                  <button type="button" onClick={closeImportExport} className="btn btn-secondary">
                    Close
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
