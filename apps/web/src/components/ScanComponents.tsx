import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

export interface ScanAlertProps {
  readonly tone: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly children?: ReactNode;
}

export function ScanAlert({ tone, message, children }: ScanAlertProps) {
  const variants = {
    info: 'text-ink-muted bg-field border-line',
    warning: 'text-clay bg-[color-mix(in_oklab,var(--clay)_8%,var(--field))] border-clay/40',
    error: 'text-danger bg-[color-mix(in_oklab,var(--danger)_8%,var(--field))] border-danger/40',
  } as const;

  return (
    <div
      className={cn(
        'flex items-start gap-2.5 p-3 text-[12px] leading-5 border rounded-[6px]',
        variants[tone],
      )}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
      <span>{message}</span>
    </div>
  );
}

export interface ScanResultCardProps {
  readonly kind:
    'link' | 'wifi' | 'contact' | 'event' | 'email' | 'sms' | 'phone' | 'location' | 'text';
  readonly label: string;
  readonly rawText: string;
  readonly onCopy: () => void;
}

const KIND_ICONS: Record<ScanResultCardProps['kind'], string> = {
  link: '🔗',
  wifi: '📶',
  contact: '👤',
  event: '📅',
  email: '✉️',
  sms: '💬',
  phone: '📞',
  location: '📍',
  text: '📝',
};

export function ScanResultCard({ kind, label, rawText, onCopy }: ScanResultCardProps) {
  return (
    <div className="border border-line bg-field rounded-[8px] p-3">
      <div className="flex items-start gap-2">
        <span className="text-[20px] shrink-0" aria-hidden="true">
          {KIND_ICONS[kind]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{label}</p>
          <p className="mt-1 font-mono text-[11px] leading-5 text-ink-muted break-all">{rawText}</p>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="mt-0.5 shrink-0 h-8 w-8 flex items-center justify-center border border-line bg-surface text-ink-muted hover:bg-field hover:text-ink"
          aria-label="Copy raw content"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <rect x="9" y="9" width="11" height="11" rx="1" />
            <path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export interface ScanButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon?: ReactNode;
  readonly busy?: boolean;
  readonly variant?: 'primary' | 'secondary';
}

export function ScanButton({
  icon,
  busy,
  disabled,
  children,
  className,
  variant = 'primary',
  ...props
}: ScanButtonProps) {
  const isSecondary = variant === 'secondary';
  return (
    <button
      disabled={disabled || busy}
      aria-busy={busy}
      className={cn(
        'inline-flex items-center justify-center gap-2 h-10 px-3 font-mono text-[12px] disabled:cursor-not-allowed disabled:opacity-45',
        isSecondary
          ? 'border border-line bg-surface text-ink hover:bg-field'
          : 'border border-line bg-surface text-ink hover:bg-field',
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="size-4" aria-hidden="true">
          {icon}
        </span>
      )}
      {busy ? 'Scanning…' : children}
    </button>
  );
}
