import { parseCsv, type ErrorCorrectionLevel } from '@omniqr/core';
import { useRef, useState } from 'react';

import { generateBulkZip, BULK_MAX_CODES } from '../lib/bulkGenerate';
import { downloadBytes } from '../lib/download';
import { formatNumber } from '../lib/format';
import { AlertIcon, CheckIcon, DownloadIcon } from './icons';

interface BulkViewProps {
  readonly onClose: () => void;
}

const ZIP_FILENAME = 'omniqr-bulk-codes.zip';

interface ParsedCsv {
  readonly rows: readonly (readonly string[])[];
  readonly columnCount: number;
}

export function BulkView({ onClose }: BulkViewProps) {
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [payloadColumn, setPayloadColumn] = useState(0);
  const [nameColumn, setNameColumn] = useState<number | null>(null);
  const [skipHeader, setSkipHeader] = useState(false);
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<ErrorCorrectionLevel>('M');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ fileCount: number; skipped: readonly number[] } | null>(
    null,
  );
  const [generateError, setGenerateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFilePicked(file: File | null): Promise<void> {
    setParsed(null);
    setParseError(null);
    setResult(null);
    setGenerateError(null);
    setFileName(null);
    if (file === null) return;

    try {
      const text = await file.text();
      const rows = parseCsv(text);
      const columnCount = Math.max(...rows.map((row) => row.length));
      setParsed({ rows, columnCount });
      setFileName(file.name);
      setPayloadColumn(0);
      setNameColumn(null);
      setSkipHeader(false);
    } catch {
      setParseError('This file could not be read as CSV. Check the file and try again.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleGenerate(): Promise<void> {
    if (parsed === null) return;
    setBusy(true);
    setGenerateError(null);
    setResult(null);
    try {
      const generated = await generateBulkZip(parsed.rows, {
        errorCorrectionLevel,
        payloadColumn,
        nameColumn,
        skipHeader,
      });
      downloadBytes(generated.zip, ZIP_FILENAME, 'application/zip');
      setResult({ fileCount: generated.fileCount, skipped: generated.skipped });
    } catch (error: unknown) {
      setGenerateError(
        error instanceof Error
          ? error.message
          : 'The archive could not be generated. Check the column choices and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const columnOptions =
    parsed === null
      ? []
      : Array.from({ length: parsed.columnCount }, (_, index) => ({
          value: index,
          label: `Column ${index + 1}${parsed.rows[0]?.[index] ? ` — ${parsed.rows[0][index]!.slice(0, 24)}` : ''}`,
        }));

  const dataRowCount =
    parsed === null ? 0 : skipHeader ? parsed.rows.length - 1 : parsed.rows.length;

  return (
    <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto border border-line bg-panel text-ink shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 id="bulk-title" className="font-display text-lg font-semibold">
          Bulk generation
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="border border-line px-3 py-1.5 font-mono text-[10.5px] uppercase text-ink-muted hover:border-ink/40 hover:text-ink"
        >
          Close
        </button>
      </div>

      <div className="flex flex-col gap-4 p-5">
        <p className="max-w-[60ch] text-[12.5px] leading-5 text-ink-muted">
          Generate up to {formatNumber(BULK_MAX_CODES)} QR codes from a CSV file and download them
          as one ZIP archive with a manifest mapping files to payloads. Parsing and generation run
          entirely on this device.
        </p>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="bulk-file" className="font-mono text-[10.5px] uppercase text-ink-muted">
            CSV file
          </label>
          <input
            ref={fileInputRef}
            id="bulk-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void handleFilePicked(event.target.files?.[0] ?? null)}
            className="w-full border border-line bg-surface p-2 text-[12.5px] text-ink-muted file:mr-3 file:border file:border-line file:bg-panel file:px-3 file:py-1.5 file:font-mono file:text-[10.5px] file:uppercase file:text-ink"
          />
          {fileName !== null && parsed !== null && (
            <p className="text-[12px] text-ink-muted">
              {fileName} · {formatNumber(parsed.rows.length)} rows · {parsed.columnCount} columns
            </p>
          )}
        </div>

        {parseError !== null && (
          <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            {parseError}
          </p>
        )}

        {parsed !== null && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="bulk-payload-column"
                  className="font-mono text-[10.5px] uppercase text-ink-muted"
                >
                  Payload column
                </label>
                <select
                  id="bulk-payload-column"
                  value={payloadColumn}
                  onChange={(event) => setPayloadColumn(Number(event.target.value))}
                  className="h-9 border border-line bg-surface px-2 text-[13px] outline-none focus:border-ink/40"
                >
                  {columnOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="bulk-name-column"
                  className="font-mono text-[10.5px] uppercase text-ink-muted"
                >
                  Name column (optional)
                </label>
                <select
                  id="bulk-name-column"
                  value={nameColumn === null ? '' : String(nameColumn)}
                  onChange={(event) =>
                    setNameColumn(event.target.value === '' ? null : Number(event.target.value))
                  }
                  className="h-9 border border-line bg-surface px-2 text-[13px] outline-none focus:border-ink/40"
                >
                  <option value="">Automatic (code-001, …)</option>
                  {columnOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-[12.5px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={skipHeader}
                  onChange={(event) => setSkipHeader(event.target.checked)}
                  className="size-4 border-line"
                />
                First row is a header
              </label>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="bulk-ec"
                  className="font-mono text-[10.5px] uppercase text-ink-muted"
                >
                  Error correction
                </label>
                <select
                  id="bulk-ec"
                  value={errorCorrectionLevel}
                  onChange={(event) =>
                    setErrorCorrectionLevel(event.target.value as ErrorCorrectionLevel)
                  }
                  className="h-9 border border-line bg-surface px-2 text-[13px] outline-none focus:border-ink/40"
                >
                  <option value="L">L</option>
                  <option value="M">M</option>
                  <option value="Q">Q</option>
                  <option value="H">H</option>
                </select>
              </div>
            </div>

            <p className="text-[12px] text-ink-muted">
              {formatNumber(Math.max(0, dataRowCount))} data row
              {dataRowCount === 1 ? '' : 's'} will be considered.
            </p>

            <div>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={busy}
                className="inline-flex h-9 items-center gap-2 border border-ink bg-ink px-4 text-[12px] font-medium text-panel disabled:cursor-not-allowed disabled:opacity-40"
              >
                <DownloadIcon className="size-4" />
                {busy ? 'Generating…' : `Generate ZIP (${ZIP_FILENAME})`}
              </button>
            </div>
          </>
        )}

        {generateError !== null && (
          <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            {generateError}
          </p>
        )}

        {result !== null && (
          <p className="flex items-start gap-2 border border-line bg-surface px-4 py-3 text-[12.5px] text-ink-muted">
            <CheckIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              {formatNumber(result.fileCount)} codes written to {ZIP_FILENAME}
              {result.skipped.length > 0 &&
                `; skipped ${formatNumber(result.skipped.length)} empty row(s): ${result.skipped.slice(0, 10).join(', ')}${result.skipped.length > 10 ? ', …' : ''}`}
              .
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
