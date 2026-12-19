import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import type { ScannedKind } from '../lib/scan';
import {
  CalendarIcon,
  CheckIcon,
  CopyIcon,
  LinkIcon,
  LockIcon,
  MailIcon,
  MapPinIcon,
  MessageIcon,
  PhoneIcon,
  ScanIcon,
  ShieldIcon,
  UserIcon,
  WifiIcon,
} from './icons';

export interface ScanAlertProps {
  readonly tone: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly children?: ReactNode;
}

export function ScanAlert({ tone, message, children }: ScanAlertProps) {
  const toneClass = {
    info: 'callout--info',
    warning: 'callout--warning',
    error: 'callout--danger',
  } as const;

  return (
    <div className={cn('callout', toneClass[tone])} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
      <span>{message}</span>
    </div>
  );
}

export interface ScanResultCardProps {
  readonly kind: ScannedKind;
  readonly label: string;
  readonly rawText: string;
  readonly onCopy: () => void;
  /** Optional feedback shown next to the copy button. */
  readonly copied?: boolean;
}

function KindIcon({ kind }: { readonly kind: ScannedKind }) {
  switch (kind) {
    case 'link':
      return <LinkIcon className="size-4" />;
    case 'wifi':
      return <WifiIcon className="size-4" />;
    case 'contact':
      return <UserIcon className="size-4" />;
    case 'event':
      return <CalendarIcon className="size-4" />;
    case 'email':
      return <MailIcon className="size-4" />;
    case 'sms':
      return <MessageIcon className="size-4" />;
    case 'phone':
      return <PhoneIcon className="size-4" />;
    case 'location':
      return <MapPinIcon className="size-4" />;
    case 'secure':
      return <LockIcon className="size-4" />;
    case 'secure-link':
      return <ShieldIcon className="size-4" />;
    default:
      return <ScanIcon className="size-4" />;
  }
}

export function ScanResultCard({
  kind,
  label,
  rawText,
  onCopy,
  copied = false,
}: ScanResultCardProps) {
  return (
    <div className="scan-result">
      <div className="scan-result-head">
        <span className="scan-result-icon" aria-hidden="true">
          <KindIcon kind={kind} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="scan-result-label">{label}</p>
          <p className="scan-result-raw">{rawText}</p>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="icon-btn icon-btn--sm shrink-0"
          aria-label="Copy raw content"
          title="Copy raw content"
        >
          {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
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
        'btn btn-mono',
        isSecondary ? 'btn-secondary' : 'btn-primary',
        'min-h-10',
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex size-4 items-center justify-center" aria-hidden="true">
          {icon}
        </span>
      )}
      {busy ? 'Scanning…' : children}
    </button>
  );
}
