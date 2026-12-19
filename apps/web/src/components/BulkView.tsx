import { parseCsv, type ErrorCorrectionLevel } from '@omniqr/core';
import { useRef, useState } from 'react';

import { generateBulkZip, BULK_MAX_CODES } from '../lib/bulkGenerate';
import { downloadBytes } from '../lib/download';
import { formatNumber } from '../lib/format';
import { AlertIcon, CheckIcon, DownloadIcon, XIcon } from './icons';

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
    <div className="dialog-card dialog-card--bulk">
      <div className="dialog-head">
        <h2 id="bulk-title" className="dialog-title">
          Bulk generation
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn icon-btn--sm"
          aria-label="Close"
          title="Close"
        >
          <XIcon className="size-4" />
        </button>
      </div>

      <div className="module-panel">
        <p className="module-lede">
          Generate up to {formatNumber(BULK_MAX_CODES)} QR codes from a CSV file and download them
          as one ZIP archive with a manifest mapping files to payloads. Parsing and generation run
          entirely on this device.
        </p>

        <div>
          <label htmlFor="bulk-file" className="module-label">
            CSV file
          </label>
          <input
            ref={fileInputRef}
            id="bulk-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void handleFilePicked(event.target.files?.[0] ?? null)}
            className="file-input"
          />
          {fileName !== null && parsed !== null ? (
            <p className="module-file-summary">
              {fileName} · {formatNumber(parsed.rows.length)} rows · {parsed.columnCount} columns
            </p>
          ) : null}
        </div>

        {parseError !== null ? (
          <p role="alert" className="field-error !mt-0">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{parseError}</span>
          </p>
        ) : null}

        {parsed !== null ? (
          <>
            <div className="form-grid form-grid--two">
              <div className="settings-field">
                <label htmlFor="bulk-payload-column" className="module-label">
                  Payload column
                </label>
                <select
                  id="bulk-payload-column"
                  value={payloadColumn}
                  onChange={(event) => setPayloadColumn(Number(event.target.value))}
                  className="control-select !mt-0"
                >
                  {columnOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="bulk-name-column" className="module-label">
                  Name column (optional)
                </label>
                <select
                  id="bulk-name-column"
                  value={nameColumn === null ? '' : String(nameColumn)}
                  onChange={(event) =>
                    setNameColumn(event.target.value === '' ? null : Number(event.target.value))
                  }
                  className="control-select !mt-0"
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

            <div className="module-actions">
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={skipHeader}
                  onChange={(event) => setSkipHeader(event.target.checked)}
                />
                <span>First row is a header</span>
              </label>

              <div className="ml-auto flex items-center gap-2">
                <label htmlFor="bulk-ec" className="module-label !mb-0">
                  Error correction
                </label>
                <select
                  id="bulk-ec"
                  value={errorCorrectionLevel}
                  onChange={(event) =>
                    setErrorCorrectionLevel(event.target.value as ErrorCorrectionLevel)
                  }
                  className="control-select !mt-0 w-auto"
                >
                  <option value="L">L</option>
                  <option value="M">M</option>
                  <option value="Q">Q</option>
                  <option value="H">H</option>
                </select>
              </div>
            </div>

            <p className="field-hint !m-0">
              {formatNumber(Math.max(0, dataRowCount))} data row
              {dataRowCount === 1 ? '' : 's'} will be considered.
            </p>

            <div className="module-actions">
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={busy}
                aria-busy={busy}
                className="btn btn-primary"
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                {busy ? 'Generating…' : `Generate ZIP (${ZIP_FILENAME})`}
              </button>
            </div>
          </>
        ) : null}

        {generateError !== null ? (
          <p role="alert" className="field-error !mt-0">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{generateError}</span>
          </p>
        ) : null}

        {result !== null ? (
          <div className="callout callout--success" role="status">
            <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {formatNumber(result.fileCount)} codes written to {ZIP_FILENAME}
              {result.skipped.length > 0
                ? `; skipped ${formatNumber(result.skipped.length)} empty row(s): ${result.skipped.slice(0, 10).join(', ')}${result.skipped.length > 10 ? ', …' : ''}`
                : ''}
              .
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
