import { cn } from '../lib/cn';

interface PreviewPlaceholderProps {
  readonly state: 'empty' | 'error';
}

/**
 * Placeholder shown in the flat scan-ready dock when there is no verified QR
 * yet. The accessible name is part of the UI contract used by tests.
 */
export function PreviewPlaceholder({ state }: PreviewPlaceholderProps) {
  const isError = state === 'error';

  return (
    <div
      role="img"
      aria-label={isError ? 'QR preview unavailable' : 'No QR code generated yet'}
      className={cn('preview-placeholder', isError && 'is-error')}
    >
      <div className="preview-placeholder-corners" aria-hidden="true">
        <span className="corner corner--tl" />
        <span className="corner corner--tr" />
        <span className="corner corner--bl" />
        <span className="corner corner--br" />
        <span className="preview-placeholder-core" />
        <span className="preview-placeholder-label">{isError ? 'No preview' : 'No code yet'}</span>
      </div>
    </div>
  );
}
