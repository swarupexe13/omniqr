import { MAX_SINGLE_QR_BYTES, utf8ByteLength } from '@omniqr/core';
import { useEffect, useRef, useState } from 'react';
import { exportCameraPhoto, type CameraStyle, type Corner } from '../lib/cameraPhoto';
import { triggerDownload } from '../lib/download';
import { photoCapacity, type PhotoMode } from '../lib/photoCode';
import { exportPhoto, preparePhoto } from '../lib/photoExport';
import { SCAN_ACCEPT } from '../lib/scan';
import { CheckIcon, ImageIcon, ScanIcon, XIcon } from './icons';

type Props = { initialText: string; onClose: () => void; onScan: () => void };
export function PhotoCodeView({ initialText, onClose, onScan }: Props) {
  const [text, setText] = useState(initialText);
  const [camera, setCamera] = useState(true);
  const [style, setStyle] = useState<CameraStyle>('corner');
  const [corner, setCorner] = useState<Corner>('bottom-right');
  const [mode, setMode] = useState<PhotoMode>('subtle');
  const [photo, setPhoto] = useState<ImageData | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof exportPhoto>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shareFile = result?.jpg ?? result?.png;
  const preview = useRef<HTMLCanvasElement>(null);
  const output = useRef<HTMLImageElement>(null);
  const bytes = utf8ByteLength(text);
  const capacity = camera ? MAX_SINGLE_QR_BYTES : photo ? photoCapacity(photo, mode) : 0;
  const overflow = photo !== null && bytes > capacity;
  const ready = !!photo && !!text.trim() && !overflow && !busy;
  useEffect(() => {
    if (!photo || !preview.current) return;
    const canvas = preview.current;
    canvas.width = photo.width;
    canvas.height = photo.height;
    canvas.getContext('2d')?.putImageData(photo, 0, 0);
  }, [photo]);
  useEffect(() => {
    if (!result || !output.current) return;
    const url = URL.createObjectURL(result.png);
    output.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [result]);
  function reset() {
    setResult(null);
    setError('');
  }
  async function pick(file: File) {
    reset();
    setPhoto(null);
    setBusy(true);
    try {
      setPhoto(await preparePhoto(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read the picture.');
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!shareFile) return;
    try {
      await navigator.share({ files: [shareFile] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError('Sharing is unavailable. Save the file and attach it manually.');
    }
  }
  async function create() {
    if (!photo || !ready) return;
    reset();
    setBusy(true);
    try {
      setResult(
        camera
          ? await exportCameraPhoto(photo, text, style, corner)
          : await exportPhoto(photo, text, mode),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create a photo code.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="dialog-card photo-dialog">
      <div className="dialog-head">
        <h2 id="photo-title" className="dialog-title">
          Photo code
        </h2>
        <button
          className="icon-btn icon-btn--sm"
          type="button"
          aria-label="Close photo code"
          onClick={onClose}
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="module-panel">
        <div className="photo-readers" role="group" aria-label="Who can scan it?">
          <button
            type="button"
            aria-pressed={camera}
            disabled={busy}
            onClick={() => {
              if (!camera) {
                reset();
                setCamera(true);
              }
            }}
          >
            Phone camera
          </button>
          <button
            type="button"
            aria-pressed={!camera}
            disabled={busy}
            onClick={() => {
              if (camera) {
                reset();
                setCamera(false);
              }
            }}
          >
            Hidden · OmniQR only
          </button>
        </div>
        <p className="module-lede">
          {camera
            ? 'Scan with a regular phone camera or QR reader. A visible QR pattern is required. Use a full https:// link for a tappable destination.'
            : 'Hide a link or message without a visible QR grid. Anyone with OmniQR can read it. This does not encrypt your message.'}
        </p>
        <div className="photo-workspace">
          <div className="photo-source">
            <label
              className="photo-picker"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file && !busy) void pick(file);
              }}
            >
              <input
                type="file"
                className="sr-only"
                aria-label="Choose a cover photo"
                accept={SCAN_ACCEPT}
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void pick(file);
                }}
              />
              <canvas
                role="img"
                aria-label="Prepared photo"
                hidden={!photo || !!result}
                ref={preview}
              />
              {result && (
                <img
                  ref={output}
                  alt={
                    camera
                      ? 'Photo with verified standard QR code'
                      : 'Verified photo with embedded message'
                  }
                />
              )}
              {!photo && <ImageIcon className="size-10" />}
              <span>{photo ? 'Change photo' : 'Choose or drop a photo'}</span>
            </label>
            <p className="field-hint">
              {photo
                ? `${photo.width} × ${photo.height} px · Still image`
                : 'Up to 20 MiB · Long side limited to 1,600 px'}
            </p>
          </div>
          <div className="photo-fields">
            <label htmlFor="photo-text" className="module-label">
              Link or message
            </label>
            <textarea
              id="photo-text"
              className="module-code w-full"
              rows={3}
              dir="auto"
              placeholder="Paste a link or write a note…"
              disabled={busy}
              value={text}
              aria-invalid={overflow}
              onChange={(e) => {
                reset();
                setText(e.target.value);
              }}
            />
            <p className="field-hint" aria-live="polite">
              {bytes}
              {photo ? ' / ' + capacity : ''} UTF-8 bytes
            </p>
            {camera ? (
              <fieldset className="transfer-choice" disabled={busy}>
                <legend className="sr-only">Camera QR style</legend>
                <label>
                  <input
                    type="radio"
                    name="camera-style"
                    checked={style === 'corner'}
                    onChange={() => {
                      reset();
                      setStyle('corner');
                    }}
                  />{' '}
                  Corner QR
                  <small>Keep the full photo. The code grows if needed for scanning.</small>
                </label>
                {style === 'corner' && (
                  <select
                    aria-label="QR placement"
                    className="module-code w-full"
                    value={corner}
                    onChange={(e) => {
                      reset();
                      setCorner(e.target.value as Corner);
                    }}
                  >
                    <option value="bottom-right">Bottom right</option>
                    <option value="bottom-left">Bottom left</option>
                    <option value="top-right">Top right</option>
                    <option value="top-left">Top left</option>
                  </select>
                )}
                <label>
                  <input
                    type="radio"
                    name="camera-style"
                    checked={style === 'blend'}
                    onChange={() => {
                      reset();
                      setStyle('blend');
                    }}
                  />{' '}
                  Photo blend
                  <small>Centre-crop to a square and blend the photo into the QR pattern.</small>
                </label>
              </fieldset>
            ) : (
              <fieldset className="transfer-choice" disabled={busy}>
                <legend className="sr-only">Embedding method</legend>
                <label>
                  <input
                    type="radio"
                    name="photo-mode"
                    checked={mode === 'subtle'}
                    onChange={() => {
                      reset();
                      setMode('subtle');
                    }}
                  />{' '}
                  Subtle PNG<small>Smallest colour changes. Send the original file.</small>
                </label>
                <label>
                  <input
                    type="radio"
                    name="photo-mode"
                    checked={mode === 'resilient'}
                    onChange={() => {
                      reset();
                      setMode('resilient');
                    }}
                  />{' '}
                  Photo sharing
                  <small>
                    More tolerant of JPEG compression. May add faint texture. Transparency becomes
                    white.
                  </small>
                </label>
              </fieldset>
            )}
          </div>
        </div>
        {photo && capacity === 0 ? (
          <p className="field-error" role="alert">
            Choose a larger, opaque picture or switch methods.
          </p>
        ) : overflow ? (
          <p className="field-error" role="alert">
            Shorten your message by {bytes - capacity} bytes
            {camera ? '.' : ' or try a larger photo.'}
          </p>
        ) : null}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {result ? (
          <div className="photo-success">
            <div role="status">
              <CheckIcon className="size-4" />{' '}
              {camera
                ? 'Standard QR verified at full and reduced size'
                : 'Message verified in the saved image'}
            </div>
            <div className="module-actions">
              <button
                className="btn btn-primary"
                onClick={() => triggerDownload(result.png, result.png.name)}
              >
                Save photo PNG
              </button>
              {result.jpg && (
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    if (result.jpg) triggerDownload(result.jpg, result.jpg.name);
                  }}
                >
                  Save verified JPEG
                </button>
              )}
              {shareFile &&
                typeof navigator.share === 'function' &&
                navigator.canShare?.({ files: [shareFile] }) && (
                  <button className="btn btn-secondary" type="button" onClick={() => void share()}>
                    Share {result.jpg ? 'JPEG' : 'PNG'}
                  </button>
                )}
            </div>
            {(camera || mode === 'resilient') && !result.jpg && (
              <p className="field-hint">
                The JPEG copy could not be verified. Send the PNG as a file.
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready}
            onClick={() => void create()}
          >
            {busy ? 'Checking pixels…' : 'Create photo code'}
          </button>
        )}
        <div className="photo-instructions">
          {camera ? (
            <p>
              Point a phone camera at the saved picture or open it in a QR reader. Check it on the
              intended device before printing. For distant scans, use a larger code.
            </p>
          ) : (
            <p>
              Send the saved picture as a file or document. In OmniQR, choose{' '}
              <strong>Scan → Upload image</strong>. Ordinary camera scanners cannot read it.
              Cropping, resizing, screenshots and compression can erase the message.
            </p>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={onScan}>
            <ScanIcon className="size-4" />
            Open scanner
          </button>
        </div>
      </div>
    </div>
  );
}
