import { addHistoryEntry } from '@omniqr/core';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';

import { decodeImageFile, decodeVideoFrame } from '../lib/imageScan';
import {
  describeCameraError,
  describeScannedPayload,
  MAX_IMAGE_DIMENSION,
  ScanError,
  SCAN_ACCEPT,
  validateScanFile,
} from '../lib/scan';
import { cn } from '../lib/cn';

import { AlertIcon, CameraIcon, ClipboardIcon, ScanIcon, UploadIcon, XIcon } from './icons';
import { ScanAlert, ScanButton, ScanResultCard } from './ScanComponents';
import { ScannedImage } from './ScannedImage';
import { looksLikeImageCode } from '../lib/imageLink';
import { UnlockPanel } from './UnlockPanel';

function photoDestination(text: string) {
  try {
    const url = new URL(text);
    if (url.protocol === 'https:' && !url.username && !url.password) return url;
  } catch {
    /* Ordinary messages do not have a destination. */
  }
  return null;
}

interface ScanViewProps {
  readonly onPayloadDecoded: (text: string) => void;
  readonly onClose: () => void;
}

export function ScanView({ onPayloadDecoded, onClose }: ScanViewProps) {
  const [mode, setMode] = useState<'file' | 'clipboard' | 'camera'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    text: string;
    photo?: boolean;
    kind: ReturnType<typeof describeScannedPayload>['kind'];
  } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);

  const scanRequest = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scanFrameRef = useRef<number | null>(null);
  const scanLoopRef = useRef<(() => void) | null>(null);

  function stopCamera(): void {
    if (scanFrameRef.current !== null) {
      cancelAnimationFrame(scanFrameRef.current);
      scanFrameRef.current = null;
    }
    const stream = videoRef.current?.srcObject as MediaStream | null;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  function clear(): void {
    scanRequest.current++;
    setScanning(false);
    setFile(null);
    setResult(null);
    setCameraError(null);
    setCopied(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFilePicked(files: FileList | null): void {
    const picked = files?.[0];
    if (!picked) return;
    scanRequest.current++;
    setScanning(false);

    try {
      validateScanFile(picked);
      setCameraError(null);
      setResult(null);
      setCopied(false);
      setFile(picked);
    } catch (error: unknown) {
      setFile(null);
      setResult(null);
      if (error instanceof ScanError) {
        setCameraError(error.message);
      } else {
        setCameraError('This file could not be read.');
      }
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setDragging(false);
    handleFilePicked(event.dataTransfer.files);
  }

  const decodeFile = useCallback(async (file: File): Promise<void> => {
    const request = ++scanRequest.current;
    setScanning(true);
    setCameraError(null);
    try {
      let photo = false;
      const text = await decodeImageFile(file, () => {
        photo = true;
      });
      if (request !== scanRequest.current) return;
      if (text) {
        const desc = describeScannedPayload(text);
        setResult({ text, kind: desc.kind, photo });
      } else {
        setCameraError(
          'No readable QR code was found. For a photo code, try the original file without resizing or compression.',
        );
      }
    } catch (error: unknown) {
      if (request !== scanRequest.current) return;
      setResult(null);
      setCameraError(
        error instanceof ScanError
          ? error.message
          : 'This image could not be read. Try another PNG, JPEG, WebP, GIF, or BMP image.',
      );
    } finally {
      if (request === scanRequest.current) setScanning(false);
    }
  }, []);

  const scanLoop = useCallback((): void => {
    if (!videoRef.current || !canvasRef.current || videoRef.current.readyState < 2) {
      scanFrameRef.current = requestAnimationFrame(() => scanLoopRef.current?.());
      return;
    }

    let text: string | null;
    try {
      text = decodeVideoFrame(videoRef.current, canvasRef.current);
    } catch (error: unknown) {
      stopCamera();
      setCameraError(
        error instanceof ScanError
          ? error.message
          : 'Camera frames could not be read. Try uploading an image instead.',
      );
      return;
    }
    if (text) {
      stopCamera();
      const desc = describeScannedPayload(text);
      setResult({ text, kind: desc.kind });
      return;
    }

    scanFrameRef.current = requestAnimationFrame(() => scanLoopRef.current?.());
  }, []);

  useEffect(() => {
    scanLoopRef.current = scanLoop;
    return () => {
      scanLoopRef.current = null;
    };
  }, [scanLoop]);

  const startCamera = useCallback(async (): Promise<void> => {
    stopCamera();
    setCameraError(null);
    setResult(null);
    setCameraReady(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: MAX_IMAGE_DIMENSION },
          height: { ideal: MAX_IMAGE_DIMENSION },
        },
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      canvasRef.current = document.createElement('canvas');
      scanLoop();
    } catch (error) {
      setCameraError(describeCameraError(error));
    }
  }, [scanLoop]);

  const readClipboard = useCallback(async (): Promise<void> => {
    setScanning(true);
    setCameraError(null);
    setResult(null);

    try {
      if (!navigator.clipboard?.read) {
        throw new ScanError('Clipboard image reading is not supported in this browser.');
      }

      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            const file = new File([blob], 'clipboard.png', { type });
            validateScanFile(file);
            await decodeFile(file);
            return;
          }
        }
      }
      setCameraError('No image was found on the clipboard.');
    } catch (error: unknown) {
      setResult(null);
      if (error instanceof ScanError) {
        setCameraError(error.message);
      } else if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setCameraError(
          'Clipboard access was blocked. Paste the image into the file picker instead.',
        );
      } else {
        setCameraError('The clipboard could not be read.');
      }
    } finally {
      setScanning(false);
    }
  }, [decodeFile]);

  function copyResult(): void {
    if (!result) return;
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      setCameraError(
        'Copy was blocked by the browser. Select the text above and copy it manually.',
      );
      return;
    }
    void clipboard
      .writeText(result.text)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {
        setCameraError(
          'Copy was blocked by the browser. Select the text above and copy it manually.',
        );
      });
  }

  function recordScanHistory(payload: string): void {
    // Scanner history is best-effort: a blocked IndexedDB must not stop a scan result.
    void addHistoryEntry({
      payload,
      mode: 'scanned',
      errorCorrectionLevel: 'M',
      exportSize: 1024,
      exportFormat: 'png',
      tags: [],
      favourite: false,
      source: 'scanner',
    }).catch(() => undefined);
  }

  function useResult(): void {
    if (result) {
      recordScanHistory(result.text);
      onPayloadDecoded(result.text);
      onClose();
    }
  }

  function useDecryptedText(text: string): void {
    if (result) {
      // Keep decrypted secrets out of local history: record the scanned
      // ciphertext (or unlock link) instead of the plaintext.
      recordScanHistory(result.text);
      onPayloadDecoded(text);
      onClose();
    }
  }

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (mode === 'camera') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- async camera start
      startCamera();
    } else {
      stopCamera();
    }
  }, [mode, startCamera]);

  useEffect(() => {
    if (mode === 'clipboard') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- async clipboard read
      readClipboard();
    }
  }, [mode, readClipboard]);

  useEffect(() => {
    if (file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- async image decode updates scan status
      decodeFile(file);
    }
  }, [file, decodeFile]);

  const imageCode = result && !result.photo && looksLikeImageCode(result.text);
  const destination =
    result?.photo && result.kind === 'link' ? photoDestination(result.text) : null;

  const modeButtons = [
    { id: 'file', label: 'Upload image', icon: <UploadIcon className="size-4" /> },
    { id: 'clipboard', label: 'From clipboard', icon: <ClipboardIcon className="size-4" /> },
    { id: 'camera', label: 'Live camera', icon: <CameraIcon className="size-4" /> },
  ] as const;

  const isStreaming =
    (mode === 'camera' && cameraReady && !result) ||
    (mode === 'file' && scanning) ||
    (mode === 'clipboard' && scanning);
  const isIdle =
    mode === 'file'
      ? !scanning && !result && !file
      : mode === 'clipboard'
        ? !scanning && !result
        : !cameraReady && !scanning && !result;
  const liveLabel = result
    ? 'Detected'
    : scanning
      ? 'Scanning'
      : mode === 'camera' && cameraReady
        ? 'Live'
        : 'Ready';

  return (
    <div className="dialog-card scan-view">
      <div className="dialog-head">
        <h2 id="scan-title" className="dialog-title">
          Scan a QR code
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn icon-btn--sm"
          aria-label="Close scanner"
          title="Close scanner"
        >
          <XIcon className="size-4" />
        </button>
      </div>

      <div className="dialog-body scan-body">
        <div className="scan-modes" role="radiogroup" aria-label="Scan source">
          {modeButtons.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => {
                clear();
                setMode(id);
              }}
              className="scan-mode-btn"
            >
              <span aria-hidden="true" className="inline-flex">
                {icon}
              </span>
              {label}
            </button>
          ))}
        </div>

        {cameraError ? (
          <ScanAlert
            tone="error"
            message={cameraError}
            children={<AlertIcon className="mt-0.5 size-4 shrink-0" />}
          />
        ) : null}

        <div className={cn('scan-viewport', isIdle && 'is-idle')}>
          {mode === 'camera' ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                onLoadedData={() => setCameraReady(true)}
                aria-hidden="true"
              />
              {!cameraReady ? (
                <div className="scan-viewport-copy">
                  <strong>Starting camera…</strong>
                  <span>Allow camera access when your browser asks.</span>
                </div>
              ) : null}
            </>
          ) : (
            <div className="scan-viewport-copy">
              {mode === 'file' ? (
                scanning ? (
                  <>
                    <strong>Scanning…</strong>
                    <span>Checking for a QR pattern or hidden photo code.</span>
                  </>
                ) : result ? (
                  <>
                    <strong>{result.photo ? 'Photo code detected' : 'QR code detected'}</strong>
                    <span>Decoded locally. Review the result below.</span>
                  </>
                ) : file ? (
                  <>
                    <strong>Image ready</strong>
                    <span>{file.name}</span>
                  </>
                ) : (
                  <>
                    <strong>Awaiting an image</strong>
                    <span>Choose a QR image or a photo with a hidden OmniQR message.</span>
                  </>
                )
              ) : scanning ? (
                <>
                  <strong>Reading clipboard…</strong>
                  <span>Looking for an image on your clipboard.</span>
                </>
              ) : result ? (
                <>
                  <strong>{result.photo ? 'Photo code detected' : 'QR code detected'}</strong>
                  <span>Decoded locally from the clipboard image.</span>
                </>
              ) : (
                <>
                  <strong>Clipboard image</strong>
                  <span>Copy a QR image, then OmniQR reads it directly in this tab.</span>
                </>
              )}
            </div>
          )}

          <span className={cn('scan-live-badge', isStreaming && 'is-streaming')}>
            <span className="scan-live-dot" aria-hidden="true" />
            {liveLabel}
          </span>

          <div className="scan-frame" aria-hidden="true">
            <span className="scan-frame-corner scan-frame-corner--tl" />
            <span className="scan-frame-corner scan-frame-corner--tr" />
            <span className="scan-frame-corner scan-frame-corner--bl" />
            <span className="scan-frame-corner scan-frame-corner--br" />
            <span className="scan-beam" />
          </div>

          {mode === 'camera' && cameraReady && !result ? (
            <div className="scan-viewport-actions">
              <span className="scan-live-badge">
                <ScanIcon className="size-3" />
                Frame scan
              </span>
            </div>
          ) : null}
        </div>

        {mode === 'file' && (
          <div className="flex flex-col gap-3">
            <label
              className={cn('scan-dropzone', dragging && 'is-dragging')}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                setDragging(false);
              }}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                id="scan-file"
                type="file"
                accept={SCAN_ACCEPT}
                onChange={(event) => {
                  handleFilePicked(event.target.files);
                  event.target.value = '';
                }}
                className="sr-only"
                aria-label="Choose an image file"
              />
              <span className="scan-dropzone-icon" aria-hidden="true">
                <UploadIcon className="size-5" />
              </span>
              <strong>Drag an image here or click to choose</strong>
              <span>PNG, JPEG, WebP, GIF, BMP · up to 20 MB · {MAX_IMAGE_DIMENSION} px max</span>
            </label>
            {file && !result && (
              <ScanButton
                icon={<ScanIcon className="size-4" />}
                busy={scanning}
                disabled={scanning}
                onClick={() => file && decodeFile(file)}
              >
                Scan this image
              </ScanButton>
            )}
          </div>
        )}

        {mode === 'clipboard' && (
          <div className="scan-result-actions">
            {scanning && (
              <ScanButton busy disabled>
                Scanning…
              </ScanButton>
            )}
            {!scanning && !result && !cameraError && (
              <ScanButton icon={<ScanIcon className="size-4" />} onClick={readClipboard}>
                Try again
              </ScanButton>
            )}
          </div>
        )}

        {mode === 'camera' && (
          <p className="field-hint !mt-0 text-center">
            Point the camera at a QR code. The scan runs entirely in this tab — no images leave your
            device.
          </p>
        )}

        {result?.photo && (
          <div className="module-summary" role="status">
            Hidden message found in the image. Check the sender before using a link.
          </div>
        )}
        {result && (result.kind === 'secure' || result.kind === 'secure-link') && (
          <div className="flex flex-col gap-3">
            <ScanResultCard
              kind={result.kind}
              label={describeScannedPayload(result.text).label}
              rawText={result.text}
              onCopy={copyResult}
              copied={copied}
            />
            {result.kind === 'secure-link' ? (
              <p className="field-hint !mt-0">
                This link carries encrypted content for an OmniQR unlock page. Enter its password
                below to decrypt the content in this tab.
              </p>
            ) : (
              <p className="field-hint !mt-0">
                {!result.photo && 'Ordinary cameras show this encrypted text as-is. '}Enter the
                password below to decrypt it in this tab.
              </p>
            )}
            <UnlockPanel key={result.text} input={result.text} onUseText={useDecryptedText} />
            <div className="scan-result-actions">
              <ScanButton className="flex-1" variant="secondary" onClick={clear}>
                Scan another
              </ScanButton>
            </div>
          </div>
        )}

        {imageCode && result && (
          <ScannedImage key={result.text} text={result.text} onClear={clear} />
        )}
        {result && !imageCode && result.kind !== 'secure' && result.kind !== 'secure-link' && (
          <div className="flex flex-col gap-3">
            <ScanResultCard
              kind={result.kind}
              label={describeScannedPayload(result.text).label}
              rawText={result.text}
              onCopy={copyResult}
              copied={copied}
            />
            <div className="scan-result-actions">
              {destination && (
                <a
                  className="btn btn-primary photo-link"
                  href={destination.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open {destination.hostname}
                </a>
              )}
              <ScanButton className="flex-1" onClick={useResult}>
                Use this code
              </ScanButton>
              <ScanButton className="flex-1" variant="secondary" onClick={clear}>
                Scan another
              </ScanButton>
            </div>
          </div>
        )}
      </div>

      <div className="scan-foot">
        Scanning happens locally in your browser. No image is uploaded.
      </div>
    </div>
  );
}
