import {
  createClassicQr,
  decodeFramesToData,
  DEFAULT_MULTI_FRAME_OPTIONS,
  encodeDataToFrameStrings,
  MultiFrameError,
  type QrMatrix,
} from '@omniqr/core';
import { useState } from 'react';

import { downloadBytes, downloadQrSvg } from '../lib/download';
import { formatNumber } from '../lib/format';
import { buildFramesZip } from '../lib/framesZip';
import { QrArtwork } from './QrArtwork';
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, XIcon } from './icons';

interface MultiFrameViewProps {
  readonly onClose: () => void;
  /** Optional starting text when opened from the over-capacity guidance. */
  readonly initialText?: string;
}

type Tab = 'encode' | 'decode';

interface EncodeResult {
  readonly frameStrings: readonly string[];
  readonly matrices: readonly QrMatrix[];
  readonly dataFrameCount: number;
  readonly parityFrameCount: number;
  readonly frameCount: number;
  readonly totalPayloadBytes: number;
}

interface DecodeResult {
  readonly data: Uint8Array;
  readonly frameCount: number;
  readonly recoveredFrames: number;
  readonly text: string | null;
}

const PAYLOAD_FILENAME = 'omniqr-multi-frame-payload.bin';

function decodeUtf8OrNull(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function MultiFrameView({ onClose, initialText }: MultiFrameViewProps) {
  const [tab, setTab] = useState<Tab>('encode');

  // Encode state
  const [payloadText, setPayloadText] = useState(initialText ?? '');
  const [parityFrames, setParityFrames] = useState(1);
  const [encodeResult, setEncodeResult] = useState<EncodeResult | null>(null);
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [encodeBusy, setEncodeBusy] = useState(false);
  const [frameTextCopied, setFrameTextCopied] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  // Decode state
  const [frameText, setFrameText] = useState('');
  const [decodeResult, setDecodeResult] = useState<DecodeResult | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodeBusy, setDecodeBusy] = useState(false);
  const [payloadTextCopied, setPayloadTextCopied] = useState(false);

  async function handleEncode(): Promise<void> {
    setEncodeBusy(true);
    setEncodeError(null);
    setEncodeResult(null);
    setFrameTextCopied(false);
    try {
      const bytes = new TextEncoder().encode(payloadText);
      const encoded = await encodeDataToFrameStrings(bytes, {
        ...DEFAULT_MULTI_FRAME_OPTIONS,
        parityFrames,
      });
      const matrices = encoded.frameStrings.map((text) =>
        createClassicQr(text, {
          errorCorrectionLevel: DEFAULT_MULTI_FRAME_OPTIONS.errorCorrectionLevel,
        }),
      );
      setEncodeResult({
        frameStrings: encoded.frameStrings,
        matrices,
        dataFrameCount: encoded.dataFrameCount,
        parityFrameCount: encoded.parityFrameCount,
        frameCount: encoded.frameCount,
        totalPayloadBytes: encoded.totalPayloadBytes,
      });
    } catch (error: unknown) {
      setEncodeError(
        error instanceof MultiFrameError
          ? error.message
          : 'These frames could not be generated. Check the input and try again.',
      );
    } finally {
      setEncodeBusy(false);
    }
  }

  async function handleDecode(): Promise<void> {
    setDecodeBusy(true);
    setDecodeError(null);
    setDecodeResult(null);
    setPayloadTextCopied(false);
    try {
      const lines = frameText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const decoded = await decodeFramesToData(lines, DEFAULT_MULTI_FRAME_OPTIONS);
      setDecodeResult({
        data: decoded.data,
        frameCount: decoded.frameCount,
        recoveredFrames: decoded.recoveredFrames,
        text: decodeUtf8OrNull(decoded.data),
      });
    } catch (error: unknown) {
      setDecodeError(
        error instanceof MultiFrameError
          ? error.message
          : 'These frames could not be reassembled. Paste the complete frame text and try again.',
      );
    } finally {
      setDecodeBusy(false);
    }
  }

  async function copyFrameText(): Promise<void> {
    if (!encodeResult) return;
    await navigator.clipboard.writeText(encodeResult.frameStrings.join('\n'));
    setFrameTextCopied(true);
  }

  async function downloadFramesZip(): Promise<void> {
    if (!encodeResult) return;
    setZipError(null);
    setZipBusy(true);
    try {
      const zip = await buildFramesZip(encodeResult.matrices, { targetSize: 1024 });
      downloadBytes(zip, 'omniqr-frames.zip', 'application/zip');
    } catch (error: unknown) {
      setZipError(
        error instanceof Error ? error.message : 'The frame archive could not be created.',
      );
    } finally {
      setZipBusy(false);
    }
  }

  async function copyDecodedText(): Promise<void> {
    if (decodeResult?.text === null || decodeResult?.text === undefined) return;
    await navigator.clipboard.writeText(decodeResult.text);
    setPayloadTextCopied(true);
  }

  return (
    <div className="dialog-card dialog-card--transfer">
      <div className="dialog-head">
        <h2 id="multiframe-title" className="dialog-title">
          Multi-frame codes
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

      <div role="tablist" aria-label="Multi-frame mode" className="tablist">
        <button
          type="button"
          role="tab"
          id="multiframe-tab-encode"
          aria-selected={tab === 'encode'}
          aria-controls="multiframe-panel-encode"
          onClick={() => setTab('encode')}
          className="tab"
        >
          Encode
        </button>
        <button
          type="button"
          role="tab"
          id="multiframe-tab-decode"
          aria-selected={tab === 'decode'}
          aria-controls="multiframe-panel-decode"
          onClick={() => setTab('decode')}
          className="tab"
        >
          Reassemble
        </button>
      </div>

      {tab === 'encode' ? (
        <div
          role="tabpanel"
          id="multiframe-panel-encode"
          aria-labelledby="multiframe-tab-encode"
          className="module-panel"
        >
          <p className="module-lede">
            Splits text into several standard QR codes. Each code carries one chunk, and optional
            parity codes let the payload be rebuilt even if some codes are lost. Everything stays on
            this device.
          </p>

          <div>
            <label htmlFor="multiframe-payload" className="module-label">
              Text to split
            </label>
            <textarea
              id="multiframe-payload"
              value={payloadText}
              onChange={(event) => {
                setPayloadText(event.target.value);
                setEncodeResult(null);
                setEncodeError(null);
              }}
              rows={4}
              placeholder="Paste or type the text you want to spread across frames"
              className="control-textarea"
            />
          </div>

          <div className="module-actions !items-end">
            <div>
              <label htmlFor="multiframe-parity" className="module-label">
                Parity codes
              </label>
              <select
                id="multiframe-parity"
                value={parityFrames}
                onChange={(event) => setParityFrames(Number(event.target.value))}
                className="control-select !mt-0 w-auto"
              >
                <option value={1}>1 — recover 1 lost code</option>
                <option value={2}>2 — recover 2 lost codes</option>
                <option value={3}>3 — recover 3 lost codes</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => void handleEncode()}
              disabled={payloadText.length === 0 || encodeBusy}
              aria-busy={encodeBusy}
              className="btn btn-primary"
            >
              {encodeBusy ? 'Generating…' : 'Generate frames'}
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
                  {formatNumber(encodeResult.frameCount)} codes ·{' '}
                  {formatNumber(encodeResult.dataFrameCount)} data +{' '}
                  {formatNumber(encodeResult.parityFrameCount)} parity
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(encodeResult.totalPayloadBytes)} bytes</span>
                <div className="ml-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadFramesZip()}
                    disabled={zipBusy}
                    aria-busy={zipBusy}
                    className="btn btn-secondary btn-sm"
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    {zipBusy ? 'Zipping…' : 'Download ZIP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyFrameText()}
                    className="btn btn-secondary btn-sm"
                  >
                    {frameTextCopied ? (
                      <CheckIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      <CopyIcon className="size-3.5" aria-hidden="true" />
                    )}
                    {frameTextCopied ? 'Copied' : 'Copy frame text'}
                  </button>
                </div>
              </div>

              {zipError !== null ? (
                <p role="alert" className="field-error !mt-0">
                  <AlertIcon className="mt-0.5 size-4 shrink-0" />
                  <span>{zipError}</span>
                </p>
              ) : null}

              <ul className="module-cards">
                {encodeResult.matrices.map((matrix, index) => {
                  const isParity = index >= encodeResult.dataFrameCount;
                  return (
                    <li key={index} className="module-card">
                      <div className="module-card-head">
                        <span>
                          {isParity ? 'Parity' : 'Data'} {index + 1} / {encodeResult.frameCount}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            downloadQrSvg(
                              matrix,
                              1024,
                              `omniqr-frame-${String(index + 1).padStart(2, '0')}-of-${String(encodeResult.frameCount).padStart(2, '0')}.svg`,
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
                  );
                })}
              </ul>

              <p className="field-hint !mt-0">
                Scan each code and paste its text into the Reassemble tab. With{' '}
                {formatNumber(encodeResult.parityFrameCount)} parity code
                {encodeResult.parityFrameCount === 1 ? '' : 's'}, up to the same number of lost
                codes can still be rebuilt.
              </p>
            </>
          ) : null}
        </div>
      ) : (
        <div
          role="tabpanel"
          id="multiframe-panel-decode"
          aria-labelledby="multiframe-tab-decode"
          className="module-panel"
        >
          <p className="module-lede">
            Paste the frame texts you collected (one per line). Order does not matter; missing
            frames are rebuilt from parity when possible.
          </p>

          <div>
            <label htmlFor="multiframe-frames" className="module-label">
              Frame texts
            </label>
            <textarea
              id="multiframe-frames"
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
              {decodeBusy ? 'Reassembling…' : 'Reassemble payload'}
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
              <div className="flex w-full flex-wrap items-center gap-3">
                <span>{formatNumber(decodeResult.frameCount)} frames used</span>
                {decodeResult.recoveredFrames > 0 ? (
                  <span>· {formatNumber(decodeResult.recoveredFrames)} recovered from parity</span>
                ) : null}
                <div className="ml-auto flex flex-wrap gap-2">
                  {decodeResult.text !== null ? (
                    <button
                      type="button"
                      onClick={() => void copyDecodedText()}
                      className="btn btn-secondary btn-sm"
                    >
                      {payloadTextCopied ? (
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                      ) : (
                        <CopyIcon className="size-3.5" aria-hidden="true" />
                      )}
                      {payloadTextCopied ? 'Copied' : 'Copy text'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => downloadBytes(decodeResult.data, PAYLOAD_FILENAME)}
                    className="btn btn-secondary btn-sm"
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Download
                  </button>
                </div>
              </div>

              {decodeResult.text !== null ? (
                <pre className="module-code w-full">{decodeResult.text}</pre>
              ) : (
                <p className="field-hint !m-0 w-full">
                  The payload is binary ({formatNumber(decodeResult.data.length)} bytes). Use the
                  download button to save it.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
