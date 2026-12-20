import { useState, useEffect } from 'react';
import { BinaryError } from '@omniqr/core';
import { readImageCode } from '../lib/imageLink';
import { triggerDownload } from '../lib/download';

export function ScannedImage({ text, onClear }: { text: string; onClear: () => void }) {
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  const [message, setMessage] = useState('Checking image…');
  useEffect(() => {
    let cancelled = false;
    let url = '';
    void readImageCode(text)
      .then((file) => {
        if (cancelled) return;
        if (!file) {
          setMessage('No supported picture found. For file codes use Files → Reassemble.');
          return;
        }
        url = URL.createObjectURL(file);
        setPreview({ url, file });
      })
      .catch((error) => {
        if (!cancelled)
          setMessage(
            error instanceof BinaryError
              ? error.message
              : 'This code could not be verified. Try scanning the original image.',
          );
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [text]);
  return (
    <div className="scanned-image">
      {preview ? (
        <>
          <img
            src={preview.url}
            alt="Image stored in the QR code"
            onError={() => {
              setPreview(null);
              setMessage('The image could not be displayed.');
            }}
          />
          <button
            className="btn btn-primary"
            onClick={() => triggerDownload(preview.file, preview.file.name)}
          >
            Save image
          </button>
        </>
      ) : (
        <p role="status">{message}</p>
      )}
      <button className="btn btn-secondary" onClick={onClear}>
        Scan another
      </button>
    </div>
  );
}
