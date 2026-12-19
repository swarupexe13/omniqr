import { cn } from '../lib/cn';

interface BrandMarkProps {
  readonly className?: string;
}

/**
 * An abstract QR finder motif. The small clay square keeps the mark recognisable
 * at favicon sizes without imitating a real, scannable code.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="currentColor"
      className={cn('shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2" width="9" height="9" />
      <rect x="17" y="2" width="9" height="9" />
      <rect x="2" y="17" width="9" height="9" />
      <rect x="17" y="17" width="4" height="4" style={{ fill: 'var(--accent-text)' }} />
      <rect x="23" y="17" width="3" height="3" />
      <rect x="17" y="23" width="3" height="3" />
      <rect x="23" y="23" width="3" height="3" />
    </svg>
  );
}
