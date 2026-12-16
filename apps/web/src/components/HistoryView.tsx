import { useCallback, useEffect, useRef, useState } from 'react';

import {
  bulkAddTags,
  bulkDeleteHistory,
  bulkRemoveTags,
  bulkUpdateFavourite,
  countHistory,
  deleteHistoryEntry,
  exportHistory,
  importHistory,
  queryHistory,
  updateHistoryEntry,
  type HistoryEntry,
  type HistoryQuery,
  type ImportResult,
} from '@omniqr/core';

import {
  CopyIcon,
  DownloadIcon,
  FilterIcon,
  FolderIcon,
  MagnifyingGlassIcon,
  StarIcon,
  TagIcon,
  TrashIcon,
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

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + '…';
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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActionMenu, setBulkActionMenu] = useState<{ x: number; y: number } | null>(null);
  const [showImportExport, setShowImportExport] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [exportJson, setExportJson] = useState('');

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

  async function handleSearchChange(value: string): Promise<void> {
    setQuery(value);
    setPage(0);
  }

  async function handleModeToggle(mode: HistoryEntry['mode']): Promise<void> {
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode],
    );
    setPage(0);
  }

  async function handleTagToggle(tag: string): Promise<void> {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
    setPage(0);
  }

  async function handleEntryClick(entry: HistoryEntry): Promise<void> {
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

  async function handleExport(): Promise<void> {
    const json = await exportHistory();
    setExportJson(json);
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

  async function downloadExport(): Promise<void> {
    const blob = new Blob([exportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniqr-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyExport(): void {
    navigator.clipboard.writeText(exportJson);
  }

  function handleSelectionChange(id: string): void {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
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
      if (bulkActionMenu && !(e.target as HTMLElement).closest('[data-bulk-menu]')) {
        setBulkActionMenu(null);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [bulkActionMenu]);

  const hasFilters =
    query || selectedModes.length > 0 || selectedTags.length > 0 || favouriteOnly || selectedSource;

  return (
    <div className="flex flex-col h-full max-h-[85vh] w-full max-w-[720px] mx-auto">
      <header className="flex items-center justify-between gap-4 border-b border-line p-4">
        <h2 className="font-display text-xl font-medium">History</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
            aria-label="Import/Export"
          >
            <FolderIcon className="size-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
            aria-label="Close history"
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

      <div className="border-b border-line p-4 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="history-search" className="sr-only">
            Search history
          </label>
          <div className="relative flex-1">
            <MagnifyingGlassIcon
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id="history-search"
              type="search"
              value={query}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search payloads, tags…"
              className="w-full h-9 pl-10 pr-3 border border-line bg-field text-ink placeholder:text-ink-muted/55 outline-none focus:border-clay"
            />
          </div>
          <button
            type="button"
            onClick={() => setSelectedModes([])}
            disabled={selectedModes.length === 0}
            className="h-9 px-3 border border-line bg-surface text-ink-muted hover:bg-field disabled:opacity-45 disabled:cursor-not-allowed"
            aria-label="Clear mode filter"
          >
            <FilterIcon className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by mode">
          {MODE_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => handleModeToggle(value)}
              className={`
                h-7 px-2 text-[11px] border rounded-[4px] transition-colors
                ${
                  selectedModes.includes(value)
                    ? 'border-clay bg-field text-ink'
                    : 'border-line bg-surface text-ink-muted hover:bg-field'
                }
              `}
              aria-pressed={selectedModes.includes(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {selectedTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 h-6 px-2 text-[10px] border border-clay/40 bg-[color-mix(in_oklab,var(--clay)_8%,var(--field))] text-clay rounded-[4px]"
              >
                <TagIcon className="size-3" aria-hidden="true" />
                {tag}
                <button
                  type="button"
                  onClick={() => handleTagToggle(tag)}
                  className="ml-1 hover:text-ink"
                  aria-label={`Remove tag ${tag}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="size-3"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={favouriteOnly}
              onChange={(e) => setFavouriteOnly(e.target.checked)}
              className="size-4 accent-clay"
            />
            Favourites only
          </label>
          <label className="flex items-center gap-1.5 text-[12px] text-ink-muted cursor-pointer">
            <span>Source:</span>
            <select
              value={selectedSource}
              onChange={(e) => {
                setSelectedSource(e.target.value as 'generator' | 'scanner' | '');
                setPage(0);
              }}
              className="h-7 px-2 border border-line bg-field text-ink text-[11px] outline-none focus:border-clay"
            >
              <option value="">All</option>
              {SOURCE_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[12px] text-ink-muted cursor-pointer">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as typeof sortBy);
                setPage(0);
              }}
              className="h-7 px-2 border border-line bg-field text-ink text-[11px] outline-none focus:border-clay"
            >
              {SORT_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {hasFilters && (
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
            className="text-[11px] text-clay hover:underline"
          >
            Clear all filters
          </button>
        )}
      </div>

      <div className="flex-1 overflow-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-ink-muted">Loading…</div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-center text-ink-muted gap-2">
            <FolderIcon className="size-12" aria-hidden="true" />
            <p>No history entries yet</p>
            <p className="text-[12px]">Generate or scan QR codes to build your history</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-4 py-2 border-b border-line/50 text-[11px] text-ink-muted">
              <span>
                {totalCount} {totalCount === 1 ? 'entry' : 'entries'}
              </span>
              {selectedIds.length > 0 && <span>{selectedIds.length} selected</span>}
            </div>
            <div className="divide-y divide-line/50">
              {entries.map((entry) => (
                <div key={entry.id} className="p-3 hover:bg-surface/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(entry.id)}
                      onChange={() => handleSelectionChange(entry.id)}
                      className="mt-1 size-4 accent-clay shrink-0"
                      aria-label="Select entry"
                    />
                    <button
                      type="button"
                      onClick={() => handleEntryClick(entry)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink truncate">
                          {truncate(entry.payload, 80)}
                        </span>
                        {entry.favourite && (
                          <StarIcon
                            className="size-3.5 text-clay shrink-0"
                            aria-label="Favourite"
                          />
                        )}
                        {entry.source === 'scanner' && (
                          <MagnifyingGlassIcon
                            className="size-3.5 text-sage shrink-0"
                            aria-label="Scanned"
                          />
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-ink-muted">
                        <span className="font-mono">{formatDate(entry.createdAt)}</span>
                        <span className="px-1.5 py-0.5 border border-line/50 rounded-[3px]">
                          {entry.mode}
                        </span>
                        <span className="font-mono">
                          {entry.errorCorrectionLevel} · {entry.exportSize}px ·{' '}
                          {entry.exportFormat.toUpperCase()}
                        </span>
                        {entry.tags.length > 0 && (
                          <span className="flex items-center gap-1">
                            <TagIcon className="size-2.5" aria-hidden="true" />
                            {entry.tags.slice(0, 3).join(', ')}
                            {entry.tags.length > 3 ? '…' : ''}
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFavouriteToggle(entry);
                        }}
                        className="h-7 w-7 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field hover:text-clay"
                        aria-label={
                          entry.favourite ? 'Remove from favourites' : 'Add to favourites'
                        }
                      >
                        <StarIcon
                          className={`size-4 ${entry.favourite ? 'fill-current text-clay' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteEntry(entry.id);
                        }}
                        className="h-7 w-7 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field hover:text-danger"
                        aria-label="Delete entry"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {totalCount > pageSize && (
              <div className="flex items-center justify-center gap-2 p-3">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="h-8 px-3 border border-line bg-surface text-ink text-[11px] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <span className="text-[11px] text-ink-muted">Page {page + 1}</span>
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={(page + 1) * pageSize >= totalCount}
                  className="h-8 px-3 border border-line bg-surface text-ink text-[11px] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {bulkActionMenu && (
        <div
          data-bulk-menu
          className="fixed z-50 border border-line bg-field rounded-[6px] shadow-lg py-1"
          style={{ left: bulkActionMenu.x, top: bulkActionMenu.y }}
        >
          <button
            type="button"
            onClick={handleBulkDelete}
            className="w-full px-3 py-1.5 text-left text-[12px] text-danger hover:bg-surface"
          >
            Delete selected
          </button>
          <button
            type="button"
            onClick={() => handleBulkFavourite(true)}
            className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface"
          >
            Mark as favourite
          </button>
          <button
            type="button"
            onClick={() => handleBulkFavourite(false)}
            className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface"
          >
            Remove favourite
          </button>
          <button
            type="button"
            onClick={handleBulkAddTag}
            className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface"
          >
            Add tag…
          </button>
          <button
            type="button"
            onClick={handleBulkRemoveTag}
            className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface"
          >
            Remove tag…
          </button>
        </div>
      )}

      {showImportExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-export-title"
        >
          <div className="w-full max-w-[480px] bg-field border border-line rounded-[8px] overflow-hidden">
            <header className="flex items-center justify-between gap-4 border-b border-line p-4">
              <h3 id="import-export-title" className="font-display text-lg font-medium">
                Import / Export History
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowImportExport(false);
                  setImportJson('');
                  setImportResult(null);
                  setExportJson('');
                }}
                className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
                aria-label="Close"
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
            <div className="p-4 space-y-4 max-h-[60vh] overflow-auto">
              <section>
                <h4 className="font-medium text-ink mb-2">Export</h4>
                <p className="text-[12px] text-ink-muted mb-2">
                  Download or copy your complete history (including settings) as JSON.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={downloadExport}
                    className="flex-1 h-9 border border-line bg-surface text-ink hover:bg-field"
                  >
                    <DownloadIcon className="size-4" />
                    Download JSON
                  </button>
                  <button
                    type="button"
                    onClick={copyExport}
                    className="flex-1 h-9 border border-line bg-surface text-ink hover:bg-field"
                  >
                    <CopyIcon className="size-4" />
                    Copy to clipboard
                  </button>
                </div>
                {exportJson && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-mono text-[10px] text-ink-muted">
                      Preview ({exportJson.length} chars)
                    </summary>
                    <pre className="mt-1 max-h-40 overflow-auto text-[10px] text-ink-muted bg-surface p-2 rounded-[4px]">
                      {exportJson}
                    </pre>
                  </details>
                )}
              </section>
              <section>
                <h4 className="font-medium text-ink mb-2">Import</h4>
                <p className="text-[12px] text-ink-muted mb-2">
                  Paste a previously exported JSON file to merge history and settings.
                </p>
                <textarea
                  value={importJson}
                  onChange={(e) => setImportJson(e.target.value)}
                  rows={6}
                  placeholder="Paste JSON here…"
                  className="w-full border border-line bg-surface text-ink p-2 font-mono text-[11px] outline-none focus:border-clay"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleImport}
                    className="flex-1 h-9 border border-line bg-surface text-ink hover:bg-field"
                  >
                    Import
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportJson('');
                      setImportResult(null);
                    }}
                    className="h-9 px-3 border border-line bg-surface text-ink-muted hover:bg-field"
                  >
                    Clear
                  </button>
                </div>
                {importResult && (
                  <div
                    className={`p-2 text-[11px] rounded-[4px] ${importResult.errors.length > 0 ? 'bg-danger/10 text-danger' : 'bg-clay/10 text-clay'}`}
                  >
                    <p>
                      Imported: {importResult.imported}, Skipped: {importResult.skipped}
                    </p>
                    {importResult.errors.length > 0 && (
                      <ul className="mt-1 list-disc list-inside space-y-0.5">
                        {importResult.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            </div>
            <footer className="flex justify-end gap-2 border-t border-line p-4">
              <button
                type="button"
                onClick={() => {
                  setShowImportExport(false);
                  setImportJson('');
                  setImportResult(null);
                  setExportJson('');
                }}
                className="h-9 px-3 border border-line bg-surface text-ink hover:bg-field"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
