import type { QrRaster } from '@omniqr/core';
import { useRef, useState } from 'react';
import { rasterToPngBlob } from '../lib/artisticExport';
import { triggerDownload } from '../lib/download';
import { CopyIcon, DownloadIcon, MaximizeIcon, XIcon } from './icons';
import { RasterArtwork } from './RasterArtwork';

type Props = { raster: QrRaster | null; confirmExport: boolean };

export function PresentQr({ raster, confirmExport }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState<QrRaster | null>(null);
  const [png, setPng] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const generation = useRef(0);

  async function open() {
    if (!raster || !dialog.current) return;
    const id = ++generation.current;
    setSnapshot(raster);
    setPng(null);
    setMessage('Preparing image…');
    dialog.current.showModal();
    try {
      const blob = await rasterToPngBlob(raster);
      if (id !== generation.current) return;
      setPng(new File([blob], 'omniqr.png', { type: 'image/png' }));
      setMessage('');
    } catch {
      if (id === generation.current) setMessage('PNG unavailable. Try SVG in the studio.');
    }
  }

  async function send(action: 'Share' | 'Copy' | 'Save') {
    if (
      !png ||
      (confirmExport &&
        !window.confirm(action + ' this QR image? Anyone with it can scan the code.'))
    )
      return;
    const id = generation.current;
    setMessage('');
    try {
      if (action === 'Share') await navigator.share({ files: [png] });
      else if (action === 'Copy') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        if (id === generation.current) setMessage('Image copied');
      } else triggerDownload(png, png.name);
    } catch (error) {
      if (
        id === generation.current &&
        !(error instanceof DOMException && error.name === 'AbortError')
      )
        setMessage(
          'Could not ' + action.toLowerCase() + ' the image. Try the studio download options.',
        );
    }
  }

  return (
    <>
      <button type="button" className="present-launch" onClick={() => void open()}>
        <MaximizeIcon className="size-4" /> Show QR
        <span>Scan or share</span>
      </button>
      <dialog
        ref={dialog}
        className="present-dialog"
        aria-labelledby="present-title"
        onClose={() => {
          generation.current++;
          setSnapshot(null);
          setPng(null);
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="present-title" className="font-display text-xl font-semibold">
            Scan this code
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close QR preview"
            onClick={() => dialog.current?.close()}
          >
            <XIcon className="size-5" />
          </button>
        </div>
        {snapshot && (
          <RasterArtwork raster={snapshot} label="QR code for scanning" className="present-art" />
        )}
        <div className="present-actions">
          {png &&
            typeof navigator.share === 'function' &&
            navigator.canShare?.({ files: [png] }) && (
              <button type="button" className="btn btn-primary" onClick={() => void send('Share')}>
                Share
              </button>
            )}
          {png &&
            typeof ClipboardItem !== 'undefined' &&
            typeof navigator.clipboard?.write === 'function' && (
              <button type="button" className="btn btn-secondary" onClick={() => void send('Copy')}>
                <CopyIcon className="size-4" />
                Copy
              </button>
            )}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!png}
            onClick={() => void send('Save')}
          >
            <DownloadIcon className="size-4" />
            Save PNG
          </button>
        </div>
        <p role="status" className="mt-2 text-center text-xs text-ink-muted">
          {message ||
            (snapshot && snapshot.width + ' × ' + snapshot.height + ' px · Verified preview')}
        </p>
      </dialog>
    </>
  );
}
