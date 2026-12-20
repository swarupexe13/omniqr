import {
  BinaryError,
  decodeClassicQr,
  rasterizeQr,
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
import { useEffect, useMemo, useRef, useState } from 'react';

import { frameTextOnly, isLocalViewer, viewerPrefix, PHONE_URL_BUDGET } from '../lib/imageLink';
import { fitImage } from '../lib/imageTransfer';
import { decodeImageFile } from '../lib/imageScan';
import { isSupportedImageFile, MAX_SCAN_FILE_BYTES, SCAN_ACCEPT } from '../lib/scan';
import { buildFrameSequenceZip } from '../lib/framesZip';
import { cn } from '../lib/cn';
import { downloadBytes, downloadQrPng, downloadQrSvg } from '../lib/download';
import { formatNumber } from '../lib/format';
import { QrArtwork } from './QrArtwork';
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, UploadIcon, XIcon } from './icons';

interface FileTransferViewProps {
  readonly onClose: () => void;
}

type Tab = 'encode' | 'decode';

/** Practical UI bound: keeps the code count and previews manageable in a browser tab. */
const MAX_UI_FILE_BYTES = 1024 * 1024;

interface EncodeResult {
  readonly frameTexts: readonly string[];
  readonly phoneLink?: string | undefined;
  readonly matrixAt: (index: number) => QrMatrix;
  readonly thumbnail?: File | undefined;
  readonly dimensions?: string | undefined;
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

function Thumbnail({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={ref} className="transfer-thumbnail" alt="Image stored in the code" />;
}

export function FileTransferView({ onClose }: FileTransferViewProps) {
  const [tab, setTab] = useState<Tab>('encode');

  const [storage, setStorage] = useState<'phone' | 'original' | 'offline'>('original');
  const [site, setSite] = useState(location.origin);
  const phone = storage === 'phone';
  function chooseStorage(next: typeof storage) {
    setStorage(next);
    setEncodeError(null);
    setEncodeResult(null);
    setFrameTextCopied(false);
  }
  const [index, setIndex] = useState(0);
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
    const image = picked !== null && isSupportedImageFile(picked);
    setStorage(image ? 'phone' : 'original');
    const limit = image ? MAX_SCAN_FILE_BYTES : MAX_UI_FILE_BYTES;
    setFileError(null);
    setEncodeResult(null);
    setEncodeError(null);
    setFrameTextCopied(false);

    if (picked !== null && picked.size > limit) {
      setFileError(
        `This file (${formatNumber(picked.size)} bytes) is larger than the ${formatNumber(limit)}-byte limit for QR file transfer.`,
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
      const prefix = phone ? viewerPrefix(site) : '';
      const small =
        storage !== 'original'
          ? await fitImage(file, phone ? PHONE_URL_BUDGET - prefix.length : undefined)
          : null;
      const encoded = small?.file ?? file;
      const chunks = small?.chunks ?? (await chunkFile(encoded, DEFAULT_BINARY_OPTIONS));
      const frameTexts = chunks.map((chunk) => base64urlEncode(serializeBinaryFrame(chunk)));
      const phoneLink = phone ? prefix + frameTexts[0]! : undefined;
      const matrixAt = (i: number) =>
        createClassicQr(phoneLink ?? frameTexts[i]!, {
          errorCorrectionLevel: small && !phone ? 'L' : DEFAULT_BINARY_OPTIONS.errorCorrectionLevel,
        });
      if (phoneLink) {
        const raster = rasterizeQr(matrixAt(0), { targetSize: 1024, margin: 4 });
        if (decodeClassicQr(raster.data, raster.width, raster.height)?.text !== phoneLink)
          throw new BinaryError('The image link could not be verified. Try another image.');
      }
      setIndex(0);
      setFrameTextCopied(false);
      const compressed = ((chunks[0]?.header.flags ?? 0) & 0x02) !== 0;
      setEncodeResult({
        frameTexts,
        phoneLink,
        matrixAt,
        fileName: encoded.name,
        fileSize: encoded.size,
        thumbnail: small?.file,
        dimensions: small?.dimensions,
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

  async function readCodes(files: File[]) {
    if (!files.length) return;
    setDecodeBusy(true);
    setDecodeResult(null);
    setDecodeError(null);
    const collected = new Set(
      (decodeResult ? '' : frameText)
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean),
    );
    let failed = 0;
    for (const image of files) {
      try {
        const text = await decodeImageFile(image);
        if (!text) throw new Error();
        const raw = frameTextOnly(text);
        decodeFrameFromText(raw);
        collected.add(raw);
      } catch {
        failed++;
      }
    }
    setFrameText([...collected].join('\n'));
    if (failed)
      setDecodeError(`Could not read ${failed} file code(s). Try the original PNG exports.`);
    setDecodeBusy(false);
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
      const chunks = lines.map((line) => decodeFrameFromText(frameTextOnly(line)));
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
    try {
      await navigator.clipboard.writeText(
        encodeResult.phoneLink ?? encodeResult.frameTexts.join('\n'),
      );
      setFrameTextCopied(true);
    } catch {
      setEncodeError('Clipboard unavailable. Download the PNG codes instead.');
    }
  }

  const matrix = useMemo(() => encodeResult?.matrixAt(index), [encodeResult, index]);
  async function saveCodes(all: boolean) {
    if (!encodeResult || !matrix) return;
    setEncodeBusy(true);
    setEncodeError(null);
    try {
      if (all) {
        const zip = await buildFrameSequenceZip(
          encodeResult.frameTexts.length,
          encodeResult.matrixAt,
          { targetSize: 1024 },
        );
        downloadBytes(zip, 'omniqr-codes.zip', 'application/zip');
      } else await downloadQrPng(matrix, 1024, `omniqr-file-${index + 1}.png`);
    } catch {
      setEncodeError('Could not save the codes. Try a smaller file.');
    } finally {
      setEncodeBusy(false);
    }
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
            Choose an image for a phone camera link or transfer an original file with OmniQR.
            Everything is prepared on this device.
          </p>

          <div>
            <label htmlFor="filetransfer-file" className="module-label">
              File (max 1 MiB original · 20 MiB for image resizing)
            </label>
            <input
              ref={fileInputRef}
              disabled={encodeBusy}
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

          {file && isSupportedImageFile(file) && (
            <>
              <fieldset className="transfer-choice" disabled={encodeBusy}>
                <legend className="sr-only">Image storage</legend>
                <label>
                  <input
                    type="radio"
                    name="storage"
                    checked={phone}
                    onChange={() => chooseStorage('phone')}
                  />{' '}
                  Phone camera · One QR
                  <small>Scan and tap the link to see a small, resized copy.</small>
                </label>
                <label>
                  <input
                    type="radio"
                    name="storage"
                    checked={storage === 'original'}
                    disabled={file.size > MAX_UI_FILE_BYTES}
                    onChange={() => chooseStorage('original')}
                  />{' '}
                  Original
                  <small>
                    {file.size > MAX_UI_FILE_BYTES
                      ? 'Over 1 MiB'
                      : 'Exact bytes · OmniQR Reassemble'}
                  </small>
                </label>
                <label>
                  <input
                    type="radio"
                    name="storage"
                    checked={storage === 'offline'}
                    onChange={() => chooseStorage('offline')}
                  />{' '}
                  Offline thumbnail
                  <small>OmniQR scanner only. Phone cameras show text.</small>
                </label>
              </fieldset>
              {phone ? (
                <div className="viewer-options">
                  <p className="module-lede">
                    The QR carries the thumbnail in a link. Your phone needs access to the viewer
                    website. Anyone with the link can see the image. Use only a trusted OmniQR site.
                  </p>
                  <label htmlFor="viewer-site" className="module-label">
                    OmniQR viewer site
                  </label>
                  <input
                    type="url"
                    id="viewer-site"
                    className="module-code w-full"
                    value={site}
                    disabled={encodeBusy}
                    onChange={(e) => {
                      setSite(e.target.value);
                      chooseStorage('phone');
                    }}
                  />
                  {isLocalViewer(location.hostname) && site === location.origin && (
                    <p className="viewer-warning" role="status">
                      Local preview only. A different phone cannot open localhost. Enter your
                      deployed HTTPS OmniQR site above to share.
                    </p>
                  )}
                </div>
              ) : (
                <p className="field-hint">
                  Ordinary phone scanners show encoded text in this mode. Use OmniQR to view it.
                </p>
              )}
            </>
          )}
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
              {encodeBusy ? 'Working…' : 'Generate codes'}
            </button>
          </div>

          {encodeError !== null ? (
            <p role="alert" className="field-error !mt-0">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{encodeError}</span>
            </p>
          ) : null}

          {encodeResult && matrix ? (
            <>
              {encodeResult.phoneLink && (
                <div className="module-summary">
                  <span>Scan with your camera and tap the link to view the image.</span>
                  <a
                    className="btn btn-secondary btn-sm"
                    href={encodeResult.phoneLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Preview image link
                  </a>
                </div>
              )}
              {encodeResult.thumbnail && (
                <div className="module-summary">
                  <Thumbnail file={encodeResult.thumbnail} />
                  {encodeResult.fileName} · {encodeResult.dimensions} px
                </div>
              )}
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
                  {frameTextCopied
                    ? 'Copied'
                    : encodeResult.phoneLink
                      ? 'Copy image link'
                      : 'Copy frame text'}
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

              <div className="module-card">
                <div className="module-card-head">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!index}
                    onClick={() => setIndex(index - 1)}
                  >
                    Previous
                  </button>
                  <span aria-live="polite">
                    Code {index + 1} / {frameCount}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={index + 1 >= frameCount}
                    onClick={() => setIndex(index + 1)}
                  >
                    Next
                  </button>
                </div>
                <div className="module-qr">
                  <QrArtwork matrix={matrix} />
                </div>
                <div className="module-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={encodeBusy}
                    onClick={() => void saveCodes(false)}
                  >
                    Save PNG
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => downloadQrSvg(matrix, 1024, `omniqr-file-${index + 1}.svg`)}
                  >
                    SVG
                  </button>
                  {frameCount > 1 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={encodeBusy}
                      onClick={() => void saveCodes(true)}
                    >
                      {encodeBusy ? 'Working…' : 'All PNGs (ZIP)'}
                    </button>
                  )}
                </div>
              </div>

              <p className="field-hint !mt-0">
                {encodeResult.phoneLink
                  ? 'Use the downloaded PNG at full resolution. The viewer needs the complete link.'
                  : 'Keep every code. In Reassemble, select all PNGs together or paste their frame texts.'}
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
            Select the QR images from Encode (unzip first), or paste one frame per line. Order does
            not matter.
          </p>
          <label className="module-label">
            {decodeResult ? 'Start a new transfer with QR images' : 'Add QR images'}
            <input
              type="file"
              multiple
              accept={SCAN_ACCEPT}
              className="file-input"
              disabled={decodeBusy}
              onChange={(e) => {
                void readCodes(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </label>
          <div>
            <label htmlFor="filetransfer-frames" className="module-label">
              Frame texts
            </label>
            <textarea
              id="filetransfer-frames"
              disabled={decodeBusy}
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
              {decodeBusy ? 'Reading…' : 'Reassemble file'}
            </button>
            {frameText && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={decodeBusy}
                onClick={() => {
                  setFrameText('');
                  setDecodeResult(null);
                  setDecodeError(null);
                }}
              >
                Clear frames
              </button>
            )}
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
