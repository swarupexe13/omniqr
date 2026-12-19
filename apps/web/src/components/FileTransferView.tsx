import {
  BinaryError,
  chunkFile,
  createClassicQr,
  decodeFrameFromText,
  DEFAULT_BINARY_OPTIONS,
  reassembleChunks,
  serializeBinaryFrame,
  base64urlEncode,
  type BinaryDecodeResult,
  type QrMatrix,
} from '@omniqr/core';
import { useRef, useState } from 'react';

import { cn } from '../lib/cn';
import { downloadBytes, downloadQrSvg } from '../lib/download';
import { formatNumber } from '../lib/format';
import { QrArtwork } from './QrArtwork';
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, UploadIcon, XIcon } from './icons';

interface FileTransferViewProps {
  readonly onClose: () => void;
}

type Tab = 'encode' | 'decode';

/** Practical UI bound: keeps the code count and previews manageable in a browser tab. */
const MAX_UI_FILE_BYTES = 256 * 1024;

interface EncodeResult {
  readonly frameTexts: readonly string[];
  readonly matrices: readonly QrMatrix[];
  readonly fileName: string;
  readonly fileSize: number;
  readonly compressed: boolean;
}

/** Strip path separators and control characters from an untrusted metadata name. */
function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'payload';
  const cleaned = base.replace(/[^\w.\-() ]+/g, '_').trim();
  return cleaned.length > 0 ? cleaned : 'payload';
}

export function FileTransferView({ onClose }: FileTransferViewProps) {
  const [tab, setTab] = useState<Tab>('encode');

  // Encode state
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [encodeResult, setEncodeResult] = useState<EncodeResult | null>(null);
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [encodeBusy, setEncodeBusy] = useState(false);
  const [frameTextCopied, setFrameTextCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Decode state
  const [frameText, setFrameText] = useState('');
  const [decodeResult, setDecodeResult] = useState<BinaryDecodeResult | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodeBusy, setDecodeBusy] = useState(false);

  function handleFilePicked(picked: File | null): void {
    setFile(picked);
    setFileError(null);
    setEncodeResult(null);
    setEncodeError(null);
    setFrameTextCopied(false);

    if (picked !== null && picked.size > MAX_UI_FILE_BYTES) {
      setFileError(
        `This file (${formatNumber(picked.size)} bytes) is larger than the ${formatNumber(MAX_UI_FILE_BYTES)}-byte limit for QR file transfer.`,
      );
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleEncode(): Promise<void> {
    if (file === null) return;
    setEncodeBusy(true);
    setEncodeError(null);
    setEncodeResult(null);
    try {
      const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS);
      const frameTexts = chunks.map((chunk) => base64urlEncode(serializeBinaryFrame(chunk)));
      const matrices = frameTexts.map((text) =>
        createClassicQr(text, {
          errorCorrectionLevel: DEFAULT_BINARY_OPTIONS.errorCorrectionLevel,
        }),
      );
      const compressed = ((chunks[0]?.header.flags ?? 0) & 0x02) !== 0;
      setEncodeResult({
        frameTexts,
        matrices,
        fileName: file.name,
        fileSize: file.size,
        compressed,
      });
    } catch (error: unknown) {
      setEncodeError(
        error instanceof BinaryError
          ? error.message
          : 'This file could not be split into frames. Try a different file.',
      );
    } finally {
      setEncodeBusy(false);
    }
  }

  async function handleDecode(): Promise<void> {
    setDecodeBusy(true);
    setDecodeError(null);
    setDecodeResult(null);
    try {
      const lines = frameText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const chunks = lines.map((line) => decodeFrameFromText(line));
      const result = await reassembleChunks(chunks);
      setDecodeResult(result);
    } catch (error: unknown) {
      setDecodeError(
        error instanceof BinaryError
          ? error.message
          : 'These frames could not be reassembled. Paste the complete frame text and try again.',
      );
    } finally {
      setDecodeBusy(false);
    }
  }

  async function copyFrameText(): Promise<void> {
    if (encodeResult === null) return;
    await navigator.clipboard.writeText(encodeResult.frameTexts.join('\n'));
    setFrameTextCopied(true);
  }

  const frameCount = encodeResult?.frameTexts.length ?? 0;

  return (
    <div className="dialog-card dialog-card--transfer">
      <div className="dialog-head">
        <h2 id="filetransfer-title" className="dialog-title">
          File transfer codes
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

      <div role="tablist" aria-label="File transfer mode" className="tablist">
        <button
          type="button"
          role="tab"
          id="filetransfer-tab-encode"
          aria-selected={tab === 'encode'}
          aria-controls="filetransfer-panel-encode"
          onClick={() => setTab('encode')}
          className="tab"
        >
          Encode
        </button>
        <button
          type="button"
          role="tab"
          id="filetransfer-tab-decode"
          aria-selected={tab === 'decode'}
          aria-controls="filetransfer-panel-decode"
          onClick={() => setTab('decode')}
          className="tab"
        >
          Reassemble
        </button>
      </div>

      {tab === 'encode' ? (
        <div
          role="tabpanel"
          id="filetransfer-panel-encode"
          aria-labelledby="filetransfer-tab-encode"
          className="module-panel"
        >
          <p className="module-lede">
            Splits a small file into several standard QR codes with SHA-256 integrity checks and
            optional compression. Everything stays on this device; the receiving side pastes the
            frame texts to rebuild the exact file.
          </p>

          <div>
            <label htmlFor="filetransfer-file" className="module-label">
              File (max {formatNumber(MAX_UI_FILE_BYTES)} bytes)
            </label>
            <input
              ref={fileInputRef}
              id="filetransfer-file"
              type="file"
              onChange={(event) => handleFilePicked(event.target.files?.[0] ?? null)}
              className="file-input"
            />
            {file !== null ? (
              <p className="module-file-summary">
                {file.name} · {formatNumber(file.size)} bytes
                {file.type !== '' && ` · ${file.type}`}
              </p>
            ) : null}
          </div>

          {fileError !== null ? (
            <p role="alert" className="field-error !mt-0">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{fileError}</span>
            </p>
          ) : null}

          <div className="module-actions">
            <button
              type="button"
              onClick={() => void handleEncode()}
              disabled={file === null || encodeBusy}
              aria-busy={encodeBusy}
              className="btn btn-primary"
            >
              {encodeBusy ? 'Splitting…' : 'Generate codes'}
            </button>
          </div>

          {encodeError !== null ? (
            <p role="alert" className="field-error !mt-0">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{encodeError}</span>
            </p>
          ) : null}

          {encodeResult !== null ? (
            <>
              <div className="module-summary">
                <span>
                  {formatNumber(frameCount)} code{frameCount === 1 ? '' : 's'} ·{' '}
                  {formatNumber(encodeResult.fileSize)} bytes
                </span>
                {encodeResult.compressed ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>compressed</span>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => void copyFrameText()}
                  className="btn btn-secondary btn-sm ml-auto"
                >
                  {frameTextCopied ? (
                    <CheckIcon className="size-3.5" aria-hidden="true" />
                  ) : (
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                  )}
                  {frameTextCopied ? 'Copied' : 'Copy frame text'}
                </button>
              </div>

              <div className="transfer-progress">
                <div className="transfer-progress-head">
                  <span>Encode complete</span>
                  <strong>
                    {frameCount} / {frameCount} codes · 100%
                  </strong>
                </div>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label="Encode completion"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={100}
                >
                  <div className="progress-fill progress-fill--success" style={{ width: '100%' }} />
                </div>
                <div className="transfer-metrics">
                  <div className="transfer-metric">
                    <span>Codes encoded</span>
                    <strong>
                      {frameCount} / {frameCount}
                    </strong>
                  </div>
                  <div className="transfer-metric">
                    <span>Payload covered</span>
                    <strong>
                      {formatNumber(encodeResult.fileSize)} / {formatNumber(encodeResult.fileSize)}{' '}
                      B
                    </strong>
                  </div>
                  <div className="transfer-metric">
                    <span>Integrity</span>
                    <strong>SHA-256 / frame</strong>
                  </div>
                </div>
              </div>

              <ul className="module-cards">
                {encodeResult.matrices.map((matrix, index) => (
                  <li key={index} className="module-card">
                    <div className="module-card-head">
                      <span>
                        Code {index + 1} / {frameCount}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadQrSvg(
                            matrix,
                            1024,
                            `omniqr-file-${String(index + 1).padStart(3, '0')}-of-${String(frameCount).padStart(3, '0')}.svg`,
                          )
                        }
                        className="btn btn-secondary btn-sm"
                      >
                        <DownloadIcon className="size-3.5" aria-hidden="true" />
                        SVG
                      </button>
                    </div>
                    <div className="module-qr">
                      <QrArtwork matrix={matrix} />
                    </div>
                  </li>
                ))}
              </ul>

              <p className="field-hint !mt-0">
                Every code carries a SHA-256 integrity check. Scan or copy each code, then paste the
                texts into the Reassemble tab to rebuild the file byte-for-byte.
              </p>
            </>
          ) : null}
        </div>
      ) : (
        <div
          role="tabpanel"
          id="filetransfer-panel-decode"
          aria-labelledby="filetransfer-tab-decode"
          className="module-panel"
        >
          <p className="module-lede">
            Paste the frame texts you collected (one per line). Order does not matter. The file is
            only rebuilt when every code is present and every hash verifies.
          </p>

          <div>
            <label htmlFor="filetransfer-frames" className="module-label">
              Frame texts
            </label>
            <textarea
              id="filetransfer-frames"
              value={frameText}
              onChange={(event) => {
                setFrameText(event.target.value);
                setDecodeResult(null);
                setDecodeError(null);
              }}
              rows={6}
              placeholder={'One base64 frame text per line\n…'}
              className="module-code mt-1 block w-full resize-y"
            />
          </div>

          <div className="module-actions">
            <button
              type="button"
              onClick={() => void handleDecode()}
              disabled={frameText.trim().length === 0 || decodeBusy}
              aria-busy={decodeBusy}
              className="btn btn-primary"
            >
              {decodeBusy ? 'Reassembling…' : 'Reassemble file'}
            </button>
          </div>

          {decodeError !== null ? (
            <p role="alert" className="field-error !mt-0">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{decodeError}</span>
            </p>
          ) : null}

          {decodeResult !== null ? (
            <div className="module-summary">
              <UploadIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>
                {sanitizeFileName(decodeResult.metadata.name)} ·{' '}
                {formatNumber(decodeResult.data.length)} bytes verified
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadBytes(decodeResult.data, sanitizeFileName(decodeResult.metadata.name))
                }
                className={cn('btn btn-secondary btn-sm ml-auto')}
              >
                <DownloadIcon className="size-3.5" aria-hidden="true" />
                Download file
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
