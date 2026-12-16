import { cn } from '../lib/cn';

interface PreviewPlaceholderProps {
  readonly state: 'empty' | 'error';
}

export function PreviewPlaceholder({ state }: PreviewPlaceholderProps) {
  const isError = state === 'error';

  return (
    <div
      role="img"
      aria-label={isError ? 'QR preview unavailable' : 'No QR code generated yet'}
      className="flex aspect-square w-full items-center justify-center bg-[#fffefb] p-8 sm:p-12"
    >
      <div className="relative flex size-full max-h-[250px] max-w-[250px] items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute left-0 top-0 size-12 border-l border-t border-[#d9d1bf] sm:size-16"
        />
        <span
          aria-hidden="true"
          className="absolute right-0 top-0 size-12 border-r border-t border-[#d9d1bf] sm:size-16"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-0 size-12 border-b border-l border-[#d9d1bf] sm:size-16"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-0 right-0 size-12 border-b border-r border-[#d9d1bf] sm:size-16"
        />
        <span
          className={cn(
            'size-2.5',
            isError ? 'bg-[#a34e34]' : 'border border-[#bcb29e] bg-transparent',
          )}
          aria-hidden="true"
        />
        <span className="absolute bottom-5 font-mono text-[9px] uppercase text-[#a19886]">
          {isError ? 'No preview' : 'No code yet'}
        </span>
      </div>
    </div>
  );
}
