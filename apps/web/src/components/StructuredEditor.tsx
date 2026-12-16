import type { WifiSecurity } from '@omniqr/core';
import { useState, type ReactNode } from 'react';

import {
  buildContact,
  buildEmail,
  buildEvent,
  buildLocation,
  buildPhone,
  buildSecure,
  buildSms,
  buildWifi,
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
import { AlertIcon } from './icons';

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

  return { values, payload, error, loading, update };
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
  }
}
