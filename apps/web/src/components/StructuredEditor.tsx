import type { WifiSecurity } from '@omniqr/core';
import { useState, type ReactNode } from 'react';

import {
  buildArtistic,
  buildContact,
  buildEmail,
  buildEvent,
  buildLocation,
  buildPhone,
  buildSecure,
  buildSms,
  buildWifi,
  INITIAL_ARTISTIC,
  INITIAL_CONTACT,
  INITIAL_EMAIL,
  INITIAL_EVENT,
  INITIAL_LOCATION,
  INITIAL_PHONE,
  INITIAL_SMS,
  INITIAL_SECURE,
  INITIAL_WIFI,
  type PresetResult,
  type StructuredMode,
} from '../lib/presets';
import { AlertIcon, ImageIcon } from './icons';

const labelClass = 'block font-mono text-[9.5px] uppercase text-ink-muted';
const inputClass =
  'mt-1.5 h-10 w-full border border-line bg-field px-3 text-[14px] text-ink outline-none transition-colors placeholder:text-ink-muted/45 focus:border-ink/45 focus:ring-1 focus:ring-ink/15 disabled:cursor-not-allowed disabled:opacity-50';
const textareaClass =
  'mt-1.5 block min-h-[92px] w-full resize-y border border-line bg-field px-3 py-2.5 text-[14px] leading-5 text-ink outline-none transition-colors placeholder:text-ink-muted/45 focus:border-ink/45 focus:ring-1 focus:ring-ink/15';
const selectClass =
  'mt-1.5 h-10 w-full border border-line bg-field px-2.5 text-[14px] text-ink outline-none focus:border-ink/45 focus:ring-1 focus:ring-ink/15';

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly required?: boolean;
  readonly hint?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

function Field({ id, label, required = false, hint, className, children }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClass}>
        {label}
        {required ? (
          <span className="ml-1 text-clay" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-[11.5px] leading-4 text-ink-muted">{hint}</p> : null}
    </div>
  );
}

interface PresetShellProps {
  readonly payload: string;
  readonly error: string | null;
  readonly note?: ReactNode;
  readonly noteTone?: 'info' | 'warning';
  readonly children: ReactNode;
}

function PresetShell({ payload, error, note, noteTone = 'info', children }: PresetShellProps) {
  return (
    <div>
      <div className="grid gap-3.5 sm:grid-cols-2">{children}</div>

      {note ? (
        noteTone === 'warning' ? (
          <p className="mt-3.5 flex items-start gap-2 text-[12px] leading-5 text-ink-muted">
            <AlertIcon className="mt-0.5 size-3.5 shrink-0 text-clay" />
            <span>{note}</span>
          </p>
        ) : (
          <p className="mt-3.5 max-w-[54ch] text-[12px] leading-5 text-ink-muted">{note}</p>
        )
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-5 text-danger">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      {payload.length > 0 ? (
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer font-mono text-[9.5px] uppercase text-ink-muted hover:text-ink">
            View encoded payload
          </summary>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all border border-line bg-field p-3 font-mono text-[11px] leading-5 text-ink-muted">
            {payload}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

function usePresetForm<T extends object>(
  initial: T,
  build: (values: T) => PresetResult,
  onPayloadChange: (payload: string, error: string | null) => void,
) {
  const [values, setValues] = useState<T>(initial);
  const [payload, setPayload] = useState('');
  const [error, setError] = useState<string | null>(null);

  function update(patch: Partial<T>) {
    const next = { ...values, ...patch };
    const result = build(next);
    setValues(next);
    setPayload(result.payload);
    setError(result.error);
    onPayloadChange(result.payload, result.error);
  }

  return { values, payload, error, update };
}

function useAsyncPresetForm<T extends object>(
  initial: T,
  build: (values: T) => Promise<PresetResult>,
  onPayloadChange: (payload: string, error: string | null) => void,
) {
  const [values, setValues] = useState<T>(initial);
  const [payload, setPayload] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function update(patch: Partial<T>) {
    const next = { ...values, ...patch };
    setLoading(true);
    const result = await build(next);
    setValues(next);
    setPayload(result.payload);
    setError(result.error);
    setLoading(false);
    onPayloadChange(result.payload, result.error);
  }

  return { values, payload, error, loading, update, setLoading, setPayload, setError };
}

interface FormProps {
  readonly onPayloadChange: (payload: string, error: string | null) => void;
}

function WifiForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_WIFI,
    buildWifi,
    onPayloadChange,
  );
  const openNetwork = values.security === 'nopass';

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="The password is stored inside the code. Anyone who scans it can read it. Prefer a guest network for public sharing."
      noteTone="warning"
    >
      <Field
        id="wifi-ssid"
        label="Network name"
        required
        className="sm:col-span-2"
        hint="The SSID as it appears in the device's Wi-Fi list."
      >
        <input
          id="wifi-ssid"
          value={values.ssid}
          onChange={(event) => update({ ssid: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="Studio Wi-Fi"
          className={inputClass}
        />
      </Field>

      <Field id="wifi-security" label="Security">
        <select
          id="wifi-security"
          value={values.security}
          onChange={(event) => {
            const security = event.target.value as WifiSecurity;
            update({ security, password: security === 'nopass' ? '' : values.password });
          }}
          className={selectClass}
        >
          <option value="WPA">WPA / WPA2 / WPA3</option>
          <option value="WEP">WEP</option>
          <option value="nopass">Open — no password</option>
        </select>
      </Field>

      <Field id="wifi-password" label="Password" required={!openNetwork}>
        <input
          id="wifi-password"
          type="password"
          value={values.password}
          onChange={(event) => update({ password: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required={!openNetwork}
          disabled={openNetwork}
          placeholder={openNetwork ? 'Not required' : 'Network password'}
          className={inputClass}
        />
      </Field>

      <label className="flex items-center gap-2.5 sm:col-span-2">
        <input
          type="checkbox"
          checked={values.hidden}
          onChange={(event) => update({ hidden: event.target.checked })}
          className="size-4 accent-clay"
        />
        <span className="text-[13px] text-ink">The network does not broadcast its name</span>
      </label>
    </PresetShell>
  );
}

function ContactForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_CONTACT,
    buildContact,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Rendered as a vCard 3.0. Contact details are visible to anyone who scans the code."
    >
      <Field id="contact-first" label="First name" required>
        <input
          id="contact-first"
          value={values.firstName}
          onChange={(event) => update({ firstName: event.target.value })}
          autoComplete="off"
          aria-required="true"
          placeholder="Ada"
          className={inputClass}
        />
      </Field>

      <Field id="contact-last" label="Last name">
        <input
          id="contact-last"
          value={values.lastName}
          onChange={(event) => update({ lastName: event.target.value })}
          autoComplete="off"
          placeholder="Lovelace"
          className={inputClass}
        />
      </Field>

      <Field id="contact-org" label="Organisation">
        <input
          id="contact-org"
          value={values.organization}
          onChange={(event) => update({ organization: event.target.value })}
          autoComplete="off"
          placeholder="Analytical Engine"
          className={inputClass}
        />
      </Field>

      <Field id="contact-title" label="Role">
        <input
          id="contact-title"
          value={values.title}
          onChange={(event) => update({ title: event.target.value })}
          autoComplete="off"
          placeholder="Mathematician"
          className={inputClass}
        />
      </Field>

      <Field id="contact-phone" label="Phone">
        <input
          id="contact-phone"
          type="tel"
          value={values.phone}
          onChange={(event) => update({ phone: event.target.value })}
          autoComplete="off"
          placeholder="+44 20 7946 0958"
          className={inputClass}
        />
      </Field>

      <Field id="contact-email" label="Email">
        <input
          id="contact-email"
          type="email"
          value={values.email}
          onChange={(event) => update({ email: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          placeholder="ada@example.com"
          className={inputClass}
        />
      </Field>

      <Field
        id="contact-website"
        label="Website"
        className="sm:col-span-2"
        hint="Include https:// so scanner apps can open it directly."
      >
        <input
          id="contact-website"
          type="url"
          value={values.website}
          onChange={(event) => update({ website: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.com"
          className={inputClass}
        />
      </Field>

      <Field id="contact-address" label="Address" className="sm:col-span-2">
        <input
          id="contact-address"
          value={values.address}
          onChange={(event) => update({ address: event.target.value })}
          autoComplete="off"
          placeholder="12 St James's Square, London"
          className={inputClass}
        />
      </Field>

      <Field id="contact-note" label="Note" className="sm:col-span-2">
        <textarea
          id="contact-note"
          value={values.note}
          onChange={(event) => update({ note: event.target.value })}
          rows={2}
          placeholder="Optional context"
          className={textareaClass}
        />
      </Field>
    </PresetShell>
  );
}

function EmailForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_EMAIL,
    buildEmail,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="A mailto link. It opens the default mail app with the fields prefilled; it does not send anything."
    >
      <Field id="email-to" label="To" required className="sm:col-span-2">
        <input
          id="email-to"
          type="email"
          value={values.to}
          onChange={(event) => update({ to: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="hello@example.com"
          className={inputClass}
        />
      </Field>

      <Field id="email-subject" label="Subject" className="sm:col-span-2">
        <input
          id="email-subject"
          value={values.subject}
          onChange={(event) => update({ subject: event.target.value })}
          autoComplete="off"
          placeholder="Optional subject"
          className={inputClass}
        />
      </Field>

      <Field id="email-body" label="Message" className="sm:col-span-2">
        <textarea
          id="email-body"
          value={values.body}
          onChange={(event) => update({ body: event.target.value })}
          rows={3}
          placeholder="Optional message"
          className={textareaClass}
        />
      </Field>
    </PresetShell>
  );
}

function SmsForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(INITIAL_SMS, buildSms, onPayloadChange);

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Opens the messaging app with the number and message prefilled. Some scanners only dial the number."
    >
      <Field id="sms-number" label="Phone number" required className="sm:col-span-2">
        <input
          id="sms-number"
          type="tel"
          value={values.number}
          onChange={(event) => update({ number: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="+1 555 010 9999"
          className={inputClass}
        />
      </Field>

      <Field id="sms-message" label="Message" className="sm:col-span-2">
        <textarea
          id="sms-message"
          value={values.message}
          onChange={(event) => update({ message: event.target.value })}
          rows={3}
          placeholder="Optional message"
          className={textareaClass}
        />
      </Field>
    </PresetShell>
  );
}

function PhoneForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_PHONE,
    buildPhone,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Opens the dialler with the number ready. A scan never places a call by itself."
    >
      <Field id="phone-number" label="Phone number" required className="sm:col-span-2">
        <input
          id="phone-number"
          type="tel"
          value={values.number}
          onChange={(event) => update({ number: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="+1 555 010 9999"
          className={inputClass}
        />
      </Field>
    </PresetShell>
  );
}

function LocationForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_LOCATION,
    buildLocation,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Decimal degrees. South and west are negative. Scanner apps choose their own map provider."
    >
      <Field id="location-latitude" label="Latitude" required>
        <input
          id="location-latitude"
          inputMode="decimal"
          value={values.latitude}
          onChange={(event) => update({ latitude: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="51.5074"
          className={inputClass}
        />
      </Field>

      <Field id="location-longitude" label="Longitude" required>
        <input
          id="location-longitude"
          inputMode="decimal"
          value={values.longitude}
          onChange={(event) => update({ longitude: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="-0.1278"
          className={inputClass}
        />
      </Field>
    </PresetShell>
  );
}

function EventForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, update } = usePresetForm(
    INITIAL_EVENT,
    buildEvent,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="An iCalendar VEVENT. Times are converted to UTC. Import support varies between scanner apps."
    >
      <Field id="event-title" label="Title" required className="sm:col-span-2">
        <input
          id="event-title"
          value={values.title}
          onChange={(event) => update({ title: event.target.value })}
          autoComplete="off"
          aria-required="true"
          placeholder="Design review"
          className={inputClass}
        />
      </Field>

      <Field id="event-start" label="Starts" required>
        <input
          id="event-start"
          type="datetime-local"
          value={values.start}
          onChange={(event) => update({ start: event.target.value })}
          aria-required="true"
          className={inputClass}
        />
      </Field>

      <Field id="event-end" label="Ends">
        <input
          id="event-end"
          type="datetime-local"
          value={values.end}
          onChange={(event) => update({ end: event.target.value })}
          className={inputClass}
        />
      </Field>

      <Field id="event-location" label="Location" className="sm:col-span-2">
        <input
          id="event-location"
          value={values.location}
          onChange={(event) => update({ location: event.target.value })}
          autoComplete="off"
          placeholder="Studio, Floor 2"
          className={inputClass}
        />
      </Field>

      <Field id="event-description" label="Description" className="sm:col-span-2">
        <textarea
          id="event-description"
          value={values.description}
          onChange={(event) => update({ description: event.target.value })}
          rows={2}
          placeholder="Optional notes"
          className={textareaClass}
        />
      </Field>
    </PresetShell>
  );
}

function SecureForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, loading, update } = useAsyncPresetForm(
    INITIAL_SECURE,
    buildSecure,
    onPayloadChange,
  );

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="This payload is encrypted with AES-256-GCM and Argon2id. Only someone with the password can decrypt it. The password is never stored in the QR code."
    >
      <Field id="secure-payload" label="Content to encrypt" required className="sm:col-span-2">
        <textarea
          id="secure-payload"
          value={values.payload}
          onChange={(event) => update({ payload: event.target.value })}
          rows={3}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="Enter the secret content to encrypt…"
          className={textareaClass}
        />
      </Field>

      <Field id="secure-password" label="Password" required className="sm:col-span-2">
        <div className="relative">
          <input
            id="secure-password"
            type="password"
            value={values.password}
            onChange={(event) => update({ password: event.target.value })}
            autoComplete="off"
            spellCheck={false}
            aria-required="true"
            placeholder="Enter a strong password"
            className={inputClass}
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => {
              const input = document.getElementById('secure-password') as HTMLInputElement;
              if (input) input.type = input.type === 'password' ? 'text' : 'password';
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
            aria-label="Toggle password visibility"
            disabled={loading}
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
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </div>
      </Field>

      <Field id="secure-confirm" label="Confirm password" required className="sm:col-span-2">
        <input
          id="secure-confirm"
          type="password"
          value={values.confirmPassword}
          onChange={(event) => update({ confirmPassword: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="Re-enter the password"
          className={inputClass}
          disabled={loading}
        />
      </Field>

      {loading && (
        <div className="sm:col-span-2 flex items-center gap-2 text-[12px] text-ink-muted">
          <svg
            className="animate-spin size-4 text-clay"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" />
          </svg>
          <span>Encrypting…</span>
        </div>
      )}
    </PresetShell>
  );
}

function ArtisticForm({ onPayloadChange }: FormProps) {
  const { values, payload, error, loading, update, setLoading, setPayload, setError } =
    useAsyncPresetForm(INITIAL_ARTISTIC, buildArtistic, onPayloadChange);

  function handleImageChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      update({ imageFile: null, imagePreview: null });
      return;
    }
    const url = URL.createObjectURL(file);
    update({ imageFile: file, imagePreview: url });
  }

  function removeImage(): void {
    if (values.imagePreview) {
      URL.revokeObjectURL(values.imagePreview);
    }
    update({ imageFile: null, imagePreview: null });
  }

  async function generateArtisticQr(): Promise<void> {
    if (!values.imageFile || !values.payload.trim()) return;
    setLoading(true);
    try {
      const { createClassicQr, rasterizeQr, decodeClassicQr } = await import('@omniqr/core');

      const matrix = createClassicQr(values.payload, {
        errorCorrectionLevel: values.errorCorrectionLevel,
      });
      const qrRaster = rasterizeQr(matrix, { targetSize: 1024, margin: 4 });

      const img = new Image();
      img.src = values.imagePreview!;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load image'));
      });

      const canvas = document.createElement('canvas');
      canvas.width = qrRaster.width;
      canvas.height = qrRaster.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

      ctx.putImageData(new ImageData(qrRaster.data, qrRaster.width, qrRaster.height), 0, 0);

      const size = Math.min(canvas.width, canvas.height) * values.scale;
      const x = (canvas.width - size) / 2 + values.offsetX * canvas.width;
      const y = (canvas.height - size) / 2 + values.offsetY * canvas.height;
      const radius = values.cornerRadius * size;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, radius);
      ctx.clip();
      ctx.globalAlpha = values.opacity;
      ctx.drawImage(img, x, y, size, size);
      ctx.restore();

      const composited = ctx.getImageData(0, 0, canvas.width, canvas.height);

      const decoded = decodeClassicQr(composited.data, composited.width, composited.height);

      const readability = decoded && decoded.text === values.payload ? 1.0 : 0.0;

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const url = URL.createObjectURL(blob);
        const resultPayload = `${values.payload}|ARTISTIC|${url}|${readability}`;
        setPayload(resultPayload);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate artistic QR');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Artistic QR codes embed an image in the center. Use error correction H for best readability. Test the result with your scanner before printing."
    >
      <Field id="artistic-payload" label="Content to encode" required className="sm:col-span-2">
        <textarea
          id="artistic-payload"
          value={values.payload}
          onChange={(event) => update({ payload: event.target.value })}
          rows={3}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          placeholder="Enter the content to encode…"
          className={textareaClass}
        />
      </Field>

      <Field id="artistic-ec" label="Error correction" required>
        <select
          id="artistic-ec"
          value={values.errorCorrectionLevel}
          onChange={(event) =>
            update({ errorCorrectionLevel: event.target.value as 'L' | 'M' | 'Q' | 'H' })
          }
          className={selectClass}
        >
          <option value="L">L — Low (~7% recovery)</option>
          <option value="M">M — Balanced (~15% recovery)</option>
          <option value="Q">Q — High (~25% recovery)</option>
          <option value="H">H — Maximum (~30% recovery) — recommended</option>
        </select>
      </Field>

      <Field id="artistic-image" label="Embedded image" required className="sm:col-span-2">
        <div className="flex flex-col gap-2">
          <input
            type="file"
            id="artistic-image"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleImageChange}
            className="sr-only"
            aria-label="Choose an image to embed"
          />
          <label
            htmlFor="artistic-image"
            className="flex items-center justify-center gap-2 h-32 border-2 border-dashed border-line bg-surface rounded-[8px] cursor-pointer hover:border-clay/50 transition-colors"
          >
            {values.imagePreview ? (
              <>
                <img
                  src={values.imagePreview}
                  alt="Preview"
                  className="max-h-full max-w-full rounded-[4px]"
                />
                <button
                  type="button"
                  onClick={removeImage}
                  className="absolute top-2 right-2 h-6 w-6 flex items-center justify-center bg-black/50 text-white rounded-full hover:bg-black/70"
                  aria-label="Remove image"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="size-4"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </>
            ) : (
              <>
                <ImageIcon className="size-12 text-ink-muted" aria-hidden="true" />
                <span className="text-ink-muted">Click or drag an image here</span>
              </>
            )}
          </label>
          <p className="text-[11px] text-ink-muted/70">
            PNG, JPEG, WebP · max 5 MB · recommended 512×512+
          </p>
        </div>
      </Field>

      <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
        <Field id="artistic-scale" label="Image scale" hint="Fraction of QR code size (0.1–0.4)">
          <input
            type="range"
            id="artistic-scale"
            min="0.1"
            max="0.4"
            step="0.01"
            value={values.scale}
            onChange={(event) => update({ scale: Number(event.target.value) })}
            className="w-full h-8 accent-clay"
          />
          <span className="text-[11px] text-ink-muted">{Math.round(values.scale * 100)}%</span>
        </Field>

        <Field id="artistic-offset-x" label="Horizontal offset" hint="Shift left/right">
          <input
            type="range"
            id="artistic-offset-x"
            min="-0.2"
            max="0.2"
            step="0.01"
            value={values.offsetX}
            onChange={(event) => update({ offsetX: Number(event.target.value) })}
            className="w-full h-8 accent-clay"
          />
          <span className="text-[11px] text-ink-muted">{Math.round(values.offsetX * 100)}%</span>
        </Field>

        <Field id="artistic-offset-y" label="Vertical offset" hint="Shift up/down">
          <input
            type="range"
            id="artistic-offset-y"
            min="-0.2"
            max="0.2"
            step="0.01"
            value={values.offsetY}
            onChange={(event) => update({ offsetY: Number(event.target.value) })}
            className="w-full h-8 accent-clay"
          />
          <span className="text-[11px] text-ink-muted">{Math.round(values.offsetY * 100)}%</span>
        </Field>

        <Field id="artistic-radius" label="Corner radius" hint="Rounded corners for the image">
          <input
            type="range"
            id="artistic-radius"
            min="0"
            max="0.5"
            step="0.01"
            value={values.cornerRadius}
            onChange={(event) => update({ cornerRadius: Number(event.target.value) })}
            className="w-full h-8 accent-clay"
          />
          <span className="text-[11px] text-ink-muted">
            {Math.round(values.cornerRadius * 100)}%
          </span>
        </Field>

        <Field id="artistic-opacity" label="Opacity" hint="Image transparency">
          <input
            type="range"
            id="artistic-opacity"
            min="0.3"
            max="1"
            step="0.05"
            value={values.opacity}
            onChange={(event) => update({ opacity: Number(event.target.value) })}
            className="w-full h-8 accent-clay"
          />
          <span className="text-[11px] text-ink-muted">{Math.round(values.opacity * 100)}%</span>
        </Field>

        <Field id="artistic-protect-qz" label="Protect quiet zone" className="sm:col-span-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={values.protectQuietZone}
              onChange={(event) => update({ protectQuietZone: event.target.checked })}
              className="size-4 accent-clay"
            />
            <span className="text-[13px] text-ink">
              Keep 4-module quiet zone clear around image
            </span>
          </label>
        </Field>
      </div>

      <button
        type="button"
        onClick={generateArtisticQr}
        disabled={loading || !values.imageFile || !values.payload.trim()}
        className="sm:col-span-2 mt-2 h-10 w-full border border-line bg-surface text-ink font-mono text-[12px] hover:bg-field disabled:cursor-not-allowed disabled:opacity-45"
      >
        {loading ? 'Generating…' : 'Generate artistic QR'}
      </button>
    </PresetShell>
  );
}

interface StructuredEditorProps {
  readonly mode: StructuredMode;
  readonly onPayloadChange: (payload: string, error: string | null) => void;
}

export function StructuredEditor({ mode, onPayloadChange }: StructuredEditorProps) {
  switch (mode) {
    case 'wifi':
      return <WifiForm onPayloadChange={onPayloadChange} />;
    case 'contact':
      return <ContactForm onPayloadChange={onPayloadChange} />;
    case 'email':
      return <EmailForm onPayloadChange={onPayloadChange} />;
    case 'sms':
      return <SmsForm onPayloadChange={onPayloadChange} />;
    case 'phone':
      return <PhoneForm onPayloadChange={onPayloadChange} />;
    case 'location':
      return <LocationForm onPayloadChange={onPayloadChange} />;
    case 'event':
      return <EventForm onPayloadChange={onPayloadChange} />;
    case 'secure':
      return <SecureForm onPayloadChange={onPayloadChange} />;
    case 'artistic':
      return <ArtisticForm onPayloadChange={onPayloadChange} />;
  }
}
