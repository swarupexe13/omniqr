import { useCallback, useEffect, useRef, useState } from 'react';

import { decodeImageFile, decodeVideoFrame } from '../lib/imageScan';
import {
  describeCameraError,
  describeScannedPayload,
  isSupportedImageFile,
  MAX_IMAGE_DIMENSION,
  ScanError,
  SCAN_ACCEPT,
} from '../lib/scan';

import { AlertIcon, CameraIcon, ClipboardIcon, ScanIcon, UploadIcon } from './icons';
import { ScanAlert, ScanButton, ScanResultCard } from './ScanComponents';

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
    kind: ReturnType<typeof describeScannedPayload>['kind'];
  } | null>(null);
  const [scanning, setScanning] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scanLoopRef = useRef<number | null>(null);

  function stopCamera(): void {
    if (scanLoopRef.current !== null) {
      cancelAnimationFrame(scanLoopRef.current);
      scanLoopRef.current = null;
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
    setFile(null);
    setResult(null);
    setCameraError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleFilePicked(files: FileList | null): Promise<void> {
    const picked = files?.[0];
    if (!picked) return;

    try {
      validateFile(picked);
      setFile(picked);
      setResult(null);
      await decodeFile(picked);
    } catch (error: unknown) {
      setResult(null);
      if (error instanceof ScanError) {
        setCameraError(error.message);
      } else {
        setCameraError('This file could not be read.');
      }
    }
  }

  function validateFile(file: File): void {
    if (!isSupportedImageFile(file)) {
      throw new ScanError('Choose a PNG, JPEG, WebP, GIF, or BMP image.');
    }
    if (file.size === 0) {
      throw new ScanError('This image file is empty.');
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new ScanError('This image is larger than 20 MB. Choose a smaller image.');
    }
  }

  const decodeFile = useCallback(async (file: File): Promise<void> => {
    setScanning(true);
    try {
      const text = await decodeImageFile(file);
      if (text) {
        const desc = describeScannedPayload(text);
        setResult({ text, kind: desc.kind });
      } else {
        setCameraError('No readable QR code was found in this image.');
      }
    } finally {
      setScanning(false);
    }
  }, []);

  const scanLoop = useCallback((): void => {
    if (!videoRef.current || !canvasRef.current || videoRef.current.readyState < 2) {
      scanLoopRef.current = requestAnimationFrame(scanLoop);
      return;
    }

    const text = decodeVideoFrame(videoRef.current, canvasRef.current);
    if (text) {
      stopCamera();
      const desc = describeScannedPayload(text);
      setResult({ text, kind: desc.kind });
      return;
    }

    scanLoopRef.current = requestAnimationFrame(scanLoop);
  }, []);

  const startCamera = useCallback(async (): Promise<void> => {
    stopCamera();
    setCameraError(null);
    setResult(null);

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
            validateFile(file);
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
    if (result) {
      navigator.clipboard.writeText(result.text);
    }
  }

  function useResult(): void {
    if (result) {
      onPayloadDecoded(result.text);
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
      decodeFile(file);
    }
  }, [file, decodeFile]);

  const modeButtons = [
    { id: 'file', label: 'Upload image', icon: <UploadIcon className="size-4" />, disabled: false },
    {
      id: 'clipboard',
      label: 'From clipboard',
      icon: <ClipboardIcon className="size-4" />,
      disabled: false,
    },
    {
      id: 'camera',
      label: 'Live camera',
      icon: <CameraIcon className="size-4" />,
      disabled: false,
    },
  ] as const;

  return (
    <div className="flex flex-col h-full max-h-[85vh] w-full max-w-[480px] mx-auto">
      <header className="flex items-center justify-between gap-4 border-b border-line p-4">
        <h2 className="font-display text-xl font-medium">Scan a QR code</h2>
        <button
          type="button"
          onClick={onClose}
          className="h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field"
          aria-label="Close scanner"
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

      <div className="border-b border-line p-4">
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Scan source">
          {modeButtons.map(({ id, label, icon, disabled }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              disabled={disabled}
              onClick={() => {
                clear();
                setMode(id);
              }}
              className={`
                flex-1 flex items-center justify-center gap-2 h-9 px-2 border rounded-[6px]
                font-mono text-[11px] transition-colors
                ${
                  mode === id
                    ? 'border-clay bg-field text-ink'
                    : disabled
                      ? 'border-line/40 bg-surface text-ink-muted/50 cursor-not-allowed'
                      : 'border-line bg-surface text-ink-muted hover:bg-field'
                }
              `}
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-1 overflow-auto p-4">
        {cameraError ? (
          <ScanAlert
            tone="error"
            message={cameraError}
            children={<AlertIcon className="mt-0.5 size-4 shrink-0" />}
          />
        ) : null}

        {mode === 'file' && (
          <div className="flex flex-col items-center gap-4">
            <label className="w-full">
              <input
                ref={fileInputRef}
                type="file"
                accept={SCAN_ACCEPT}
                onChange={(e) => handleFilePicked(e.target.files)}
                className="sr-only"
                aria-label="Choose an image file"
              />
              <div className="border-2 border-dashed border-line bg-surface rounded-[8px] p-10 text-center w-full cursor-pointer hover:border-clay/50 transition-colors">
                <UploadIcon className="size-12 mx-auto text-ink-muted" aria-hidden="true" />
                <p className="mt-3 text-ink-muted">Drag an image here or click to choose</p>
                <p className="mt-1 font-mono text-[11px] text-ink-muted/70">
                  PNG, JPEG, WebP, GIF, BMP · up to 20 MB · {MAX_IMAGE_DIMENSION} px max
                </p>
              </div>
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
          <div className="flex flex-col items-center gap-4 text-center">
            <ClipboardIcon className="size-12 mx-auto text-ink-muted" aria-hidden="true" />
            <p className="text-ink-muted">Reading the clipboard…</p>
            {scanning && (
              <ScanButton busy={true} disabled>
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
          <div className="flex flex-col items-center gap-4">
            <div className="relative w-full max-w-[400px] aspect-square bg-field rounded-[8px] overflow-hidden">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
                aria-hidden="true"
              />
              {videoRef.current?.readyState !== 4 && (
                <div className="absolute inset-0 flex items-center justify-center bg-field/80">
                  <span className="text-ink-muted">Starting camera…</span>
                </div>
              )}
            </div>
            <p className="font-mono text-[11px] text-ink-muted/70 text-center max-w-[360px]">
              Point the camera at a QR code. The scan runs entirely in this tab — no images leave
              your device.
            </p>
          </div>
        )}

        {result && (
          <div className="mt-4 flex flex-col gap-3">
            <ScanResultCard
              kind={result.kind}
              label={describeScannedPayload(result.text).label}
              rawText={result.text}
              onCopy={copyResult}
            />
            <div className="flex gap-2">
              <ScanButton className="flex-1" onClick={useResult}>
                Use this code
              </ScanButton>
              <ScanButton className="flex-1" variant="secondary" onClick={clear}>
                Scan another
              </ScanButton>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-line p-4">
        <p className="font-mono text-[10px] text-ink-muted text-center">
          Scanning happens locally in your browser. No image is uploaded.
        </p>
      </footer>
    </div>
  );
}
