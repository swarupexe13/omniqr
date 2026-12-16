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

import { downloadBytes, downloadQrSvg } from '../lib/download';
import { formatNumber } from '../lib/format';
import { QrArtwork } from './QrArtwork';
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, UploadIcon } from './icons';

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

  const tabButtonClass = (active: boolean): string =>
    active
      ? 'border-b-2 border-ink font-medium text-ink'
      : 'border-b-2 border-transparent text-ink-muted hover:text-ink';

  return (
    <div className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto border border-line bg-panel text-ink shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 id="filetransfer-title" className="font-display text-lg font-semibold">
          File transfer codes
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="border border-line px-3 py-1.5 font-mono text-[10.5px] uppercase text-ink-muted hover:border-ink/40 hover:text-ink"
        >
          Close
        </button>
      </div>

      <div
        role="tablist"
        aria-label="File transfer mode"
        className="flex gap-4 border-b border-line px-5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'encode'}
          onClick={() => setTab('encode')}
          className={`py-3 font-mono text-[11px] uppercase ${tabButtonClass(tab === 'encode')}`}
        >
          Encode
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'decode'}
          onClick={() => setTab('decode')}
          className={`py-3 font-mono text-[11px] uppercase ${tabButtonClass(tab === 'decode')}`}
        >
          Reassemble
        </button>
      </div>

      {tab === 'encode' ? (
        <div className="flex flex-col gap-4 p-5">
          <p className="max-w-[60ch] text-[12.5px] leading-5 text-ink-muted">
            Splits a small file into several standard QR codes with SHA-256 integrity checks and
            optional compression. Everything stays on this device; the receiving side pastes the
            frame texts to rebuild the exact file.
          </p>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filetransfer-file"
              className="font-mono text-[10.5px] uppercase text-ink-muted"
            >
              File (max {formatNumber(MAX_UI_FILE_BYTES)} bytes)
            </label>
            <input
              ref={fileInputRef}
              id="filetransfer-file"
              type="file"
              onChange={(event) => handleFilePicked(event.target.files?.[0] ?? null)}
              className="w-full border border-line bg-surface p-2 text-[12.5px] text-ink-muted file:mr-3 file:border file:border-line file:bg-panel file:px-3 file:py-1.5 file:font-mono file:text-[10.5px] file:uppercase file:text-ink"
            />
            {file !== null && (
              <p className="text-[12px] text-ink-muted">
                {file.name} · {formatNumber(file.size)} bytes
                {file.type !== '' && ` · ${file.type}`}
              </p>
            )}
          </div>

          {fileError !== null && (
            <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              {fileError}
            </p>
          )}

          <div>
            <button
              type="button"
              onClick={() => void handleEncode()}
              disabled={file === null || encodeBusy}
              className="h-9 border border-ink bg-ink px-4 text-[12px] font-medium text-panel disabled:cursor-not-allowed disabled:opacity-40"
            >
              {encodeBusy ? 'Splitting…' : 'Generate codes'}
            </button>
          </div>

          {encodeError !== null && (
            <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              {encodeError}
            </p>
          )}

          {encodeResult !== null && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3 border border-line bg-surface px-4 py-3 text-[12px] text-ink-muted">
                <span>
                  {formatNumber(encodeResult.frameTexts.length)} code
                  {encodeResult.frameTexts.length === 1 ? '' : 's'} ·{' '}
                  {formatNumber(encodeResult.fileSize)} bytes
                </span>
                {encodeResult.compressed && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>compressed</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void copyFrameText()}
                  className="ml-auto inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                >
                  {frameTextCopied ? (
                    <CheckIcon className="size-3.5" />
                  ) : (
                    <CopyIcon className="size-3.5" />
                  )}
                  {frameTextCopied ? 'Copied' : 'Copy frame text'}
                </button>
              </div>

              <ul className="grid gap-4 sm:grid-cols-2">
                {encodeResult.matrices.map((matrix, index) => (
                  <li key={index} className="flex flex-col gap-2 border border-line p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10.5px] uppercase text-ink-muted">
                        Code {index + 1} / {encodeResult.frameTexts.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadQrSvg(
                            matrix,
                            1024,
                            `omniqr-file-${String(index + 1).padStart(3, '0')}-of-${String(encodeResult.frameTexts.length).padStart(3, '0')}.svg`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                      >
                        <DownloadIcon className="size-3.5" />
                        SVG
                      </button>
                    </div>
                    <QrArtwork matrix={matrix} />
                  </li>
                ))}
              </ul>

              <p className="text-[12px] leading-5 text-ink-muted">
                Every code carries a SHA-256 integrity check. Scan or copy each code, then paste the
                texts into the Reassemble tab to rebuild the file byte-for-byte.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-5">
          <p className="max-w-[60ch] text-[12.5px] leading-5 text-ink-muted">
            Paste the frame texts you collected (one per line). Order does not matter. The file is
            only rebuilt when every code is present and every hash verifies.
          </p>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filetransfer-frames"
              className="font-mono text-[10.5px] uppercase text-ink-muted"
            >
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
              className="w-full resize-y border border-line bg-surface p-3 font-mono text-[12px] leading-5 break-all outline-none focus:border-ink/40"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => void handleDecode()}
              disabled={frameText.trim().length === 0 || decodeBusy}
              className="h-9 border border-ink bg-ink px-4 text-[12px] font-medium text-panel disabled:cursor-not-allowed disabled:opacity-40"
            >
              {decodeBusy ? 'Reassembling…' : 'Reassemble file'}
            </button>
          </div>

          {decodeError !== null && (
            <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              {decodeError}
            </p>
          )}

          {decodeResult !== null && (
            <div className="flex flex-wrap items-center gap-3 border border-line bg-surface px-4 py-3 text-[12px] text-ink-muted">
              <UploadIcon className="size-4 shrink-0" />
              <span>
                {sanitizeFileName(decodeResult.metadata.name)} ·{' '}
                {formatNumber(decodeResult.data.length)} bytes verified
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadBytes(decodeResult.data, sanitizeFileName(decodeResult.metadata.name))
                }
                className="ml-auto inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
              >
                <DownloadIcon className="size-3.5" />
                Download file
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
