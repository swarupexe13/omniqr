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
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon } from './icons';

interface MultiFrameViewProps {
  readonly onClose: () => void;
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

export function MultiFrameView({ onClose }: MultiFrameViewProps) {
  const [tab, setTab] = useState<Tab>('encode');

  // Encode state
  const [payloadText, setPayloadText] = useState('');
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

  const tabButtonClass = (active: boolean): string =>
    active
      ? 'border-b-2 border-ink font-medium text-ink'
      : 'border-b-2 border-transparent text-ink-muted hover:text-ink';

  return (
    <div className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto border border-line bg-panel text-ink shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 id="multiframe-title" className="font-display text-lg font-semibold">
          Multi-frame codes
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
        aria-label="Multi-frame mode"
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
            Splits text into several standard QR codes. Each code carries one chunk, and optional
            parity codes let the payload be rebuilt even if some codes are lost. Everything stays on
            this device.
          </p>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="multiframe-payload"
              className="font-mono text-[10.5px] uppercase text-ink-muted"
            >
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
              className="w-full resize-y border border-line bg-surface p-3 text-[13px] leading-5 outline-none focus:border-ink/40"
            />
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="multiframe-parity"
                className="font-mono text-[10.5px] uppercase text-ink-muted"
              >
                Parity codes
              </label>
              <select
                id="multiframe-parity"
                value={parityFrames}
                onChange={(event) => setParityFrames(Number(event.target.value))}
                className="h-9 border border-line bg-surface px-2 text-[13px] outline-none focus:border-ink/40"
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
              className="h-9 border border-ink bg-ink px-4 text-[12px] font-medium text-panel disabled:cursor-not-allowed disabled:opacity-40"
            >
              {encodeBusy ? 'Generating…' : 'Generate frames'}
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
                  {formatNumber(encodeResult.frameCount)} codes ·{' '}
                  {formatNumber(encodeResult.dataFrameCount)} data +{' '}
                  {formatNumber(encodeResult.parityFrameCount)} parity
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(encodeResult.totalPayloadBytes)} bytes</span>
                <button
                  type="button"
                  onClick={() => void downloadFramesZip()}
                  disabled={zipBusy}
                  className="ml-auto inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink disabled:opacity-40"
                >
                  <DownloadIcon className="size-3.5" />
                  {zipBusy ? 'Zipping…' : 'Download ZIP'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyFrameText()}
                  className="inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                >
                  {frameTextCopied ? (
                    <CheckIcon className="size-3.5" />
                  ) : (
                    <CopyIcon className="size-3.5" />
                  )}
                  {frameTextCopied ? 'Copied' : 'Copy frame text'}
                </button>
              </div>

              {zipError !== null && (
                <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
                  <AlertIcon className="mt-0.5 size-4 shrink-0" />
                  {zipError}
                </p>
              )}

              <ul className="grid gap-4 sm:grid-cols-2">
                {encodeResult.matrices.map((matrix, index) => {
                  const isParity = index >= encodeResult.dataFrameCount;
                  return (
                    <li key={index} className="flex flex-col gap-2 border border-line p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10.5px] uppercase text-ink-muted">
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
                          className="inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                        >
                          <DownloadIcon className="size-3.5" />
                          SVG
                        </button>
                      </div>
                      <QrArtwork matrix={matrix} />
                    </li>
                  );
                })}
              </ul>

              <p className="text-[12px] leading-5 text-ink-muted">
                Scan each code and paste its text into the Reassemble tab. With{' '}
                {formatNumber(encodeResult.parityFrameCount)} parity code
                {encodeResult.parityFrameCount === 1 ? '' : 's'}, up to the same number of lost
                codes can still be rebuilt.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-5">
          <p className="max-w-[60ch] text-[12.5px] leading-5 text-ink-muted">
            Paste the frame texts you collected (one per line). Order does not matter; missing
            frames are rebuilt from parity when possible.
          </p>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="multiframe-frames"
              className="font-mono text-[10.5px] uppercase text-ink-muted"
            >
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
              {decodeBusy ? 'Reassembling…' : 'Reassemble payload'}
            </button>
          </div>

          {decodeError !== null && (
            <p role="alert" className="flex items-start gap-2 text-[12.5px] text-[#e6a58f]">
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              {decodeError}
            </p>
          )}

          {decodeResult !== null && (
            <div className="flex flex-col gap-3 border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-ink-muted">
                <span>{formatNumber(decodeResult.frameCount)} frames used</span>
                {decodeResult.recoveredFrames > 0 && (
                  <span>· {formatNumber(decodeResult.recoveredFrames)} recovered from parity</span>
                )}
                <div className="ml-auto flex gap-2">
                  {decodeResult.text !== null && (
                    <button
                      type="button"
                      onClick={() => void copyDecodedText()}
                      className="inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                    >
                      {payloadTextCopied ? (
                        <CheckIcon className="size-3.5" />
                      ) : (
                        <CopyIcon className="size-3.5" />
                      )}
                      {payloadTextCopied ? 'Copied' : 'Copy text'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadBytes(decodeResult.data, PAYLOAD_FILENAME)}
                    className="inline-flex items-center gap-1.5 border border-line px-2.5 py-1 font-mono text-[10px] uppercase hover:border-ink/40 hover:text-ink"
                  >
                    <DownloadIcon className="size-3.5" />
                    Download
                  </button>
                </div>
              </div>

              {decodeResult.text !== null ? (
                <pre className="max-h-64 overflow-auto border border-line bg-panel p-3 text-[12.5px] leading-5 whitespace-pre-wrap">
                  {decodeResult.text}
                </pre>
              ) : (
                <p className="text-[12.5px] text-ink-muted">
                  The payload is binary ({formatNumber(decodeResult.data.length)} bytes). Use the
                  download button to save it.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
