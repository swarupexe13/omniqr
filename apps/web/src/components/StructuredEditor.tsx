import {
  ARTISTIC_PRESETS,
  classifyPayload,
  DEFAULT_IMAGE_CONFIG,
  generateQrPipeline,
  OmniQrError,
  type ArtisticPreset,
  type ErrorCorrectionLevel,
  type ImageConfig,
  type RgbaImage,
  type WifiSecurity,
} from '@omniqr/core';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from 'react';

import {
  ARTISTIC_IMAGE_ACCEPT,
  ArtisticImageError,
  decodeArtisticImage,
  validateArtisticImageFile,
} from '../lib/artisticImage';
import type { ArtisticArtifact } from '../lib/artisticExport';
import { downloadIcs } from '../lib/download';
import { formatPreviewDate, formatPreviewInstant, parseIcsPreview } from '../lib/icsPreview';
import {
  buildContact,
  buildEmail,
  buildEvent,
  buildLocation,
  buildPhone,
  buildSecurePayload,
  buildSms,
  buildWifi,
  checkSecureReadiness,
  defaultEventTimeZone,
  INITIAL_CONTACT,
  INITIAL_EMAIL,
  INITIAL_EVENT,
  INITIAL_LOCATION,
  INITIAL_PHONE,
  INITIAL_SECURE,
  INITIAL_SMS,
  INITIAL_WIFI,
  type EventValues,
  type PresetResult,
  type SecureValues,
  type StructuredMode,
} from '../lib/presets';
import { cn } from '../lib/cn';
import { AlertIcon, CheckIcon, ImageIcon, ShieldIcon } from './icons';

const labelClass = 'control-label';
const inputClass = 'control-input';
const textareaClass = 'control-textarea';
const selectClass = 'control-select';
const secondaryButtonClass = 'btn btn-secondary btn-sm btn-mono';

const COMMON_TIME_ZONES = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
] as const;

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
      {hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

const PayloadInspectorContext = createContext(true);

interface PresetShellProps {
  readonly payload: string;
  readonly error: string | null;
  readonly note?: ReactNode;
  readonly noteTone?: 'info' | 'warning';
  readonly children: ReactNode;
}

function PresetShell({ payload, error, note, noteTone = 'info', children }: PresetShellProps) {
  const showPayloadInspector = useContext(PayloadInspectorContext);

  return (
    <div>
      <div className="form-grid form-grid--two">{children}</div>

      {note ? (
        noteTone === 'warning' ? (
          <p className="preset-note">
            <AlertIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
            <span>{note}</span>
          </p>
        ) : (
          <p className="preset-note max-w-[58ch]">{note}</p>
        )
      ) : null}

      {error ? (
        <p role="alert" className="field-error">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      {showPayloadInspector && payload.length > 0 ? (
        <details className="payload-inspector">
          <summary>View encoded payload</summary>
          <pre>{payload}</pre>
        </details>
      ) : null}
    </div>
  );
}

interface SecretInputProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Distinguishes the show/hide buttons of multiple password fields. */
  readonly label: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly describedBy?: string;
}

function SecretInput({
  id,
  value,
  onChange,
  label,
  placeholder,
  disabled = false,
  describedBy,
}: SecretInputProps) {
  const [reveal, setReveal] = useState(false);

  return (
    <div className="secret-field">
      <input
        id={id}
        type={reveal ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        disabled={disabled}
        aria-describedby={describedBy}
        className={inputClass}
      />
      <button
        type="button"
        onClick={() => setReveal((current) => !current)}
        aria-label={`${reveal ? 'Hide' : 'Show'} ${label}`}
        aria-pressed={reveal}
        disabled={disabled}
        className="secret-toggle"
      >
        {reveal ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

interface PasswordStrength {
  readonly score: 0 | 1 | 2 | 3 | 4;
  readonly label: string;
  readonly color: string;
}

function assessPasswordStrength(password: string): PasswordStrength {
  if (password.length === 0) {
    return { score: 0, label: 'Enter a password', color: 'var(--line-strong)' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  if (score === 0) {
    return { score: 1, label: 'Weak', color: 'var(--danger)' };
  }
  if (score === 1) return { score: 1, label: 'Weak', color: 'var(--danger)' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'var(--warning)' };
  if (score === 3) return { score: 3, label: 'Good', color: 'var(--accent)' };
  return { score: 4, label: 'Strong', color: 'var(--success)' };
}

function PasswordStrengthMeter({ password }: { readonly password: string }) {
  const strength = assessPasswordStrength(password);
  return (
    <div className="strength-meter" role="group" aria-label={`Strength: ${strength.label}`}>
      <div className="strength-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={step <= strength.score ? 'is-on' : undefined}
            style={{ '--strength-color': strength.color } as CSSProperties}
          />
        ))}
      </div>
      <p className="strength-label">
        <span>Password strength: {strength.label}</span>
        <span>8+ chars, mixed case, number &amp; symbol</span>
      </p>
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
        className="form-span"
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

      <label className="form-span flex items-center gap-2.5 text-[13px] text-ink">
        <input
          type="checkbox"
          checked={values.hidden}
          onChange={(event) => update({ hidden: event.target.checked })}
          className="size-4 accent-clay"
        />
        <span>The network does not broadcast its name</span>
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
        className="form-span"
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

      <Field id="contact-address" label="Address" className="form-span">
        <input
          id="contact-address"
          value={values.address}
          onChange={(event) => update({ address: event.target.value })}
          autoComplete="off"
          placeholder="12 St James's Square, London"
          className={inputClass}
        />
      </Field>

      <Field id="contact-note" label="Note" className="form-span">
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
      <Field id="email-to" label="To" required className="form-span">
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

      <Field id="email-subject" label="Subject" className="form-span">
        <input
          id="email-subject"
          value={values.subject}
          onChange={(event) => update({ subject: event.target.value })}
          autoComplete="off"
          placeholder="Optional subject"
          className={inputClass}
        />
      </Field>

      <Field id="email-body" label="Message" className="form-span">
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
      <Field id="sms-number" label="Phone number" required className="form-span">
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

      <Field id="sms-message" label="Message" className="form-span">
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
      <Field id="phone-number" label="Phone number" required className="form-span">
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

function formatEventPreview(
  preview: NonNullable<ReturnType<typeof parseIcsPreview>>,
  timeZone: string,
): { readonly when: string; readonly end: string | null } {
  if (preview.allDay) {
    if (!preview.startDate) return { when: 'Date not set', end: null };
    const start = formatPreviewDate(preview.startDate);
    if (preview.endDate && preview.endDate !== preview.startDate) {
      return {
        when: `${start} · all day`,
        end: `Ends ${formatPreviewDate(preview.endDate)} (end date exclusive)`,
      };
    }
    return { when: `${start} · all day`, end: null };
  }

  if (!preview.start) return { when: 'Start time not set', end: null };
  const zone = timeZone.trim() || 'UTC';
  const start = formatPreviewInstant(preview.start, zone);
  const end = preview.end ? formatPreviewInstant(preview.end, zone) : null;
  return {
    when: `${start} (${zone})`,
    end: end ? `Ends ${end}` : null,
  };
}

function EventForm({ onPayloadChange }: FormProps) {
  const [initial] = useState<EventValues>(() => ({
    ...INITIAL_EVENT,
    timeZone: defaultEventTimeZone(),
  }));
  const { values, payload, error, update } = usePresetForm(initial, buildEvent, onPayloadChange);

  const preview = useMemo(() => {
    if (!payload || error) return null;
    return parseIcsPreview(payload);
  }, [payload, error]);
  const previewTimes = preview ? formatEventPreview(preview, values.timeZone) : null;

  function handleAllDayChange(allDay: boolean): void {
    if (allDay) {
      update({
        allDay,
        start: values.start ? values.start.slice(0, 10) : '',
        end: values.end ? values.end.slice(0, 10) : '',
      });
    } else {
      // Date-only strings are not valid datetime-local values; clear them so
      // the fields never show an empty box with stale data behind it.
      const hasDateOnly =
        (values.start.length === 10 && values.start.length > 0) ||
        (values.end.length === 10 && values.end.length > 0);
      update({
        allDay,
        start: hasDateOnly ? '' : values.start,
        end: hasDateOnly ? '' : values.end,
      });
    }
  }

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Stored as an RFC 5545 iCalendar VEVENT. Phone cameras do not automatically create calendar events — open the downloaded .ics file or scan with a calendar app that imports iCalendar."
    >
      <Field id="event-title" label="Title" required className="form-span">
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
          type={values.allDay ? 'date' : 'datetime-local'}
          value={values.start}
          onChange={(event) => update({ start: event.target.value })}
          aria-required="true"
          className={inputClass}
        />
      </Field>

      <Field id="event-end" label="Ends">
        <input
          id="event-end"
          type={values.allDay ? 'date' : 'datetime-local'}
          value={values.end}
          onChange={(event) => update({ end: event.target.value })}
          className={inputClass}
        />
      </Field>

      <div className="form-span">
        <label className="flex items-center gap-2.5 text-[13px] text-ink">
          <input
            id="event-allday"
            type="checkbox"
            checked={values.allDay}
            onChange={(event) => handleAllDayChange(event.target.checked)}
            className="size-4 accent-clay"
          />
          All-day event (dates only, no time of day)
        </label>
      </div>

      <Field
        id="event-timezone"
        label="Time zone (IANA)"
        hint="Wall-clock times are interpreted in this IANA zone (for example Asia/Kolkata) and stored as UTC."
      >
        <input
          id="event-timezone"
          value={values.timeZone}
          onChange={(event) => update({ timeZone: event.target.value })}
          list="event-timezone-options"
          autoComplete="off"
          spellCheck={false}
          disabled={values.allDay}
          placeholder="Asia/Kolkata"
          className={inputClass}
        />
        <datalist id="event-timezone-options">
          {COMMON_TIME_ZONES.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
      </Field>

      <Field id="event-location" label="Location">
        <input
          id="event-location"
          value={values.location}
          onChange={(event) => update({ location: event.target.value })}
          autoComplete="off"
          placeholder="Studio, Floor 2"
          className={inputClass}
        />
      </Field>

      <Field id="event-description" label="Description" className="form-span">
        <textarea
          id="event-description"
          value={values.description}
          onChange={(event) => update({ description: event.target.value })}
          rows={2}
          placeholder="Optional notes"
          className={textareaClass}
        />
      </Field>

      <Field id="event-organizer-name" label="Organizer name">
        <input
          id="event-organizer-name"
          value={values.organizerName}
          onChange={(event) => update({ organizerName: event.target.value })}
          autoComplete="off"
          placeholder="Events team"
          className={inputClass}
        />
      </Field>

      <Field id="event-organizer-email" label="Organizer email">
        <input
          id="event-organizer-email"
          type="email"
          value={values.organizerEmail}
          onChange={(event) => update({ organizerEmail: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          placeholder="events@example.com"
          className={inputClass}
        />
      </Field>

      <Field id="event-url" label="Event URL" className="form-span">
        <input
          id="event-url"
          type="url"
          value={values.url}
          onChange={(event) => update({ url: event.target.value })}
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.com/events/design-review"
          className={inputClass}
        />
      </Field>

      {preview && previewTimes ? (
        <section aria-labelledby="event-preview-heading" className="panel-inset form-span p-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="event-preview-heading"
              className="font-mono text-[0.62rem] font-medium uppercase tracking-[0.1em] text-ink-muted"
            >
              Calendar preview
            </h2>
            <span className="badge">iCalendar · RFC 5545</span>
          </div>
          <p className="mt-2.5 font-display text-[1.05rem] font-semibold text-ink">
            {preview.title}
          </p>
          <p className="mt-1 text-[0.8rem] leading-5 text-ink">{previewTimes.when}</p>
          {previewTimes.end ? (
            <p className="text-[0.75rem] leading-5 text-ink-muted">{previewTimes.end}</p>
          ) : null}
          <dl className="mt-3 grid gap-1.5 text-[0.76rem] leading-5">
            {preview.location ? (
              <div className="flex gap-2">
                <dt className="control-label shrink-0">Location</dt>
                <dd className="min-w-0 break-words text-ink">{preview.location}</dd>
              </div>
            ) : null}
            {preview.organizer ? (
              <div className="flex gap-2">
                <dt className="control-label shrink-0">Organizer</dt>
                <dd className="min-w-0 break-words text-ink">{preview.organizer}</dd>
              </div>
            ) : null}
            {preview.description ? (
              <div className="flex gap-2">
                <dt className="control-label shrink-0">Notes</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words text-ink">
                  {preview.description}
                </dd>
              </div>
            ) : null}
            {preview.url ? (
              <div className="flex gap-2">
                <dt className="control-label shrink-0">URL</dt>
                <dd className="min-w-0 break-all text-ink">{preview.url}</dd>
              </div>
            ) : null}
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadIcs(payload)}
              className={secondaryButtonClass}
            >
              Download .ics
            </button>
            <span className="text-[0.7rem] leading-4 text-ink-muted">
              Saves the exact iCalendar payload encoded in this QR code.
            </span>
          </div>
        </section>
      ) : null}
    </PresetShell>
  );
}

interface SecureFormProps extends FormProps {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly initialUnlockPageUrl: string;
}

function SecureForm({
  onPayloadChange,
  errorCorrectionLevel,
  initialUnlockPageUrl,
}: SecureFormProps) {
  const [values, setValues] = useState<SecureValues>(() => ({
    ...INITIAL_SECURE,
    unlockPageUrl: initialUnlockPageUrl,
  }));
  const [payload, setPayload] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const readiness = useMemo(
    () => checkSecureReadiness(values, errorCorrectionLevel),
    [values, errorCorrectionLevel],
  );

  function resetGenerated(): void {
    setPayload('');
    setError(null);
    onPayloadChange('', null);
  }

  function updateValues(patch: Partial<SecureValues>): void {
    setValues((current) => ({ ...current, ...patch }));
    resetGenerated();
  }

  async function handleEncrypt(): Promise<void> {
    if (busy) return;
    if (!readiness.ready) {
      const message = readiness.error ?? readiness.hint ?? 'Complete the fields to encrypt.';
      setError(message);
      onPayloadChange('', message);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await buildSecurePayload(values, errorCorrectionLevel);
      if (result.error !== null || result.payload.length === 0) {
        const message =
          result.error ?? 'Encryption did not produce a payload. Check the fields and try again.';
        setError(message);
        setPayload('');
        onPayloadChange('', message);
        return;
      }
      setPayload(result.payload);
      setError(null);
      onPayloadChange(result.payload, null);
    } catch {
      const message = 'Encryption failed in this browser. Check the fields and try again.';
      setError(message);
      setPayload('');
      onPayloadChange('', message);
    } finally {
      setBusy(false);
    }
  }

  // A payload encrypted at a different recovery level is stale for the form:
  // if it no longer fits the current level the app shows the capacity error and
  // the form falls back to the draft state so the user can re-encrypt.
  const generated = payload.length > 0 && readiness.ready;
  const liveError = payload.length > 0 ? null : (error ?? readiness.error);
  const hint = payload.length > 0 ? null : readiness.hint;
  const isLinkMode = values.mode === 'link';

  return (
    <PresetShell
      payload={payload}
      error={liveError}
      note={
        isLinkMode
          ? 'Mode A — Smartphone link. Ordinary phone cameras open your HTTPS OmniQR unlock page; the recipient enters the password there. Only the AES-256-GCM ciphertext travels in the link fragment and the password is never placed in the QR code or URL.'
          : 'Mode B — Offline encrypted. Ordinary phone cameras show an omniqrsec: ciphertext string. Scan it with OmniQR’s scanner (or paste it on the unlock page) and enter the password to decrypt in the browser.'
      }
      noteTone={isLinkMode ? 'info' : 'warning'}
    >
      <fieldset className="form-span m-0 min-w-0 border-0 p-0">
        <legend className={cn(labelClass, 'mb-0')}>Delivery mode</legend>
        <div className="mode-cards">
          <label className={cn('mode-card', isLinkMode && 'is-selected')}>
            <input
              type="radio"
              name="secure-mode"
              value="link"
              checked={isLinkMode}
              onChange={() => updateValues({ mode: 'link' })}
              disabled={busy}
              className="mt-0.5 size-4 shrink-0 accent-clay"
            />
            <span className="min-w-0">
              <span className="mode-card-title">Smartphone link</span>
              <span className="mode-card-text">
                Opens an HTTPS OmniQR unlock page on ordinary phone cameras. Best for recipients
                without the OmniQR app.
              </span>
            </span>
          </label>
          <label className={cn('mode-card', !isLinkMode && 'is-selected')}>
            <input
              type="radio"
              name="secure-mode"
              value="offline"
              checked={!isLinkMode}
              onChange={() => updateValues({ mode: 'offline' })}
              disabled={busy}
              className="mt-0.5 size-4 shrink-0 accent-clay"
            />
            <span className="min-w-0">
              <span className="mode-card-title">Offline encrypted</span>
              <span className="mode-card-text">
                Shorter omniqrsec: envelope. Unlock it in OmniQR’s scanner or paste it on the unlock
                page. Ordinary cameras show ciphertext only.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <Field id="secure-content" label="Content to encrypt" required className="form-span">
        <textarea
          id="secure-content"
          value={values.content}
          onChange={(event) => updateValues({ content: event.target.value })}
          rows={3}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          disabled={busy}
          placeholder="Enter the secret content to encrypt…"
          className={textareaClass}
        />
      </Field>

      {isLinkMode ? (
        <Field
          id="secure-unlock-url"
          label="Unlock page URL"
          required
          className="form-span"
          hint="HTTPS address hosting OmniQR’s unlock.html page (for example https://your-site.example/unlock.html). Plain http://localhost works only on this device for testing."
        >
          <input
            id="secure-unlock-url"
            type="url"
            inputMode="url"
            value={values.unlockPageUrl}
            onChange={(event) => updateValues({ unlockPageUrl: event.target.value })}
            autoComplete="off"
            spellCheck={false}
            aria-required="true"
            disabled={busy}
            placeholder="https://your-site.example/unlock.html"
            className={inputClass}
          />
        </Field>
      ) : null}

      <Field id="secure-password" label="Password" required>
        <SecretInput
          id="secure-password"
          value={values.password}
          onChange={(password) => updateValues({ password })}
          label="password"
          placeholder="Enter a strong password"
          disabled={busy}
        />
        <PasswordStrengthMeter password={values.password} />
      </Field>

      <Field id="secure-confirm" label="Confirm password" required>
        <SecretInput
          id="secure-confirm"
          value={values.confirmPassword}
          onChange={(confirmPassword) => updateValues({ confirmPassword })}
          label="confirm password"
          placeholder="Re-enter the password"
          disabled={busy}
        />
        <div className="secure-status mt-2.5 !p-2.5" aria-hidden="true">
          <span className="secure-icon !size-7 !rounded-lg">
            <ShieldIcon className="size-3.5" />
          </span>
          <span className="text-[0.7rem] leading-[1.45]">
            <strong>AES-256-GCM</strong> authenticated encryption with <strong>Argon2id</strong> key
            derivation. Keys are derived locally; nothing leaves this tab.
          </span>
        </div>
      </Field>

      {isLinkMode && readiness.isLoopback ? (
        <p role="status" className="callout callout--warning form-span m-0">
          <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
          <span>
            This unlock page URL points to a loopback address, so only this device can open the
            link. Use an HTTPS address reachable by recipients before sharing.
          </span>
        </p>
      ) : null}

      {hint && liveError === null ? <p className="field-hint form-span !mt-0">{hint}</p> : null}

      {!generated && readiness.ready && readiness.capacity && readiness.payloadBytes !== null ? (
        <div className="callout callout--info form-span">
          <p className="m-0">
            Draft fits: about {readiness.payloadBytes.toLocaleString('en-US')} of{' '}
            {readiness.capacity.capacityBytes.toLocaleString('en-US')} bytes at recovery level{' '}
            {errorCorrectionLevel}. Select “Encrypt &amp; generate” to derive the key with Argon2id
            and encrypt in this tab.
          </p>
        </div>
      ) : null}

      {generated ? (
        <div role="status" className="secure-status secure-status--ready form-span">
          <span className="secure-icon">
            <CheckIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="m-0">
              <strong>
                Encrypted payload ready · {classifyPayload(payload).compatibilityLabel}
              </strong>
            </p>
            <p className="mt-1 text-[0.72rem] leading-[1.5]">
              {isLinkMode
                ? 'The QR code contains the unlock-page URL and ciphertext fragment. Share the password separately — it is not in the code.'
                : 'The QR code contains the omniqrsec: envelope. Unlock it with the OmniQR scanner or the unlock page.'}
            </p>
          </div>
        </div>
      ) : null}

      <div className="form-span">
        <button
          type="button"
          onClick={() => void handleEncrypt()}
          disabled={busy}
          aria-busy={busy}
          className="btn btn-primary btn-lg btn-mono w-full"
        >
          {busy ? 'Encrypting…' : generated ? 'Re-encrypt with new salt' : 'Encrypt & generate'}
        </button>
      </div>
    </PresetShell>
  );
}

interface ArtisticFormProps extends FormProps {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly onArtisticChange?: (artifact: ArtisticArtifact | null, error: string | null) => void;
}

function ArtisticForm({
  onPayloadChange,
  errorCorrectionLevel,
  onArtisticChange,
}: ArtisticFormProps) {
  const [content, setContent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [preset, setPreset] = useState<ArtisticPreset>('clean');
  const [config, setConfig] = useState<ImageConfig>(() => ({ ...DEFAULT_IMAGE_CONFIG }));

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [image, setImage] = useState<RgbaImage | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [draggingImage, setDraggingImage] = useState(false);

  const [payload, setPayload] = useState('');
  const [artifact, setArtifact] = useState<ArtisticArtifact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  function invalidateArtifact(): void {
    setArtifact(null);
    setPayload('');
    setError(null);
    onArtisticChange?.(null, null);
    onPayloadChange('', null);
  }

  async function loadImageFile(file: File): Promise<void> {
    setImageBusy(true);
    setError(null);
    try {
      validateArtisticImageFile(file);
      const pixels = await decodeArtisticImage(file);
      const previewUrl = URL.createObjectURL(file);
      setImageFile(file);
      setImage(pixels);
      setImagePreview(previewUrl);
      setArtifact(null);
      setPayload('');
      setError(null);
      onArtisticChange?.(null, null);
      onPayloadChange('', null);
    } catch (caught) {
      const message =
        caught instanceof ArtisticImageError
          ? caught.message
          : 'This image could not be read. Choose another PNG, JPEG, or WebP image.';
      setImageFile(null);
      setImage(null);
      setImagePreview(null);
      setArtifact(null);
      setPayload('');
      setError(message);
      onArtisticChange?.(null, message);
      onPayloadChange('', message);
    } finally {
      setImageBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    await loadImageFile(file);
  }

  function handleImageDragOver(event: DragEvent<HTMLDivElement>): void {
    if (busy || imageBusy) return;
    event.preventDefault();
    setDraggingImage(true);
  }

  function handleImageDragLeave(event: DragEvent<HTMLDivElement>): void {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDraggingImage(false);
  }

  function handleImageDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDraggingImage(false);
    if (busy || imageBusy) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void loadImageFile(file);
  }

  function removeImage(): void {
    setImageFile(null);
    setImage(null);
    setImagePreview(null);
    invalidateArtifact();
  }

  function updateContent(value: string): void {
    setContent(value);
    invalidateArtifact();
  }

  function updatePassword(value: string): void {
    setPassword(value);
    invalidateArtifact();
  }

  function updateConfirmPassword(value: string): void {
    setConfirmPassword(value);
    invalidateArtifact();
  }

  function updatePreset(value: ArtisticPreset): void {
    setPreset(value);
    invalidateArtifact();
  }

  function updateConfig(patch: Partial<ImageConfig>): void {
    setConfig((current) => ({ ...current, ...patch, protectQuietZone: true }));
    invalidateArtifact();
  }

  function failValidation(message: string): void {
    setError(message);
    setArtifact(null);
    setPayload('');
    onArtisticChange?.(null, message);
    onPayloadChange('', message);
  }

  async function handleGenerate(): Promise<void> {
    if (busy || imageBusy) return;
    if (content.trim().length === 0) {
      failValidation('Enter the content to encode.');
      return;
    }
    if (!image) {
      failValidation('Choose a PNG, JPEG, or WebP cover image to embed.');
      return;
    }
    if (password.length === 0 && confirmPassword.length > 0) {
      failValidation('Enter a password or clear the confirmation field.');
      return;
    }
    if (password.length > 0 && password !== confirmPassword) {
      failValidation('Passwords do not match.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await generateQrPipeline({
        payload: content,
        errorCorrectionLevel,
        password: password.length > 0 ? password : undefined,
        artistic: { image, config, preset },
      });
      if (!result.artistic) {
        throw new OmniQrError(
          'ARTISTIC_FAILED',
          'The artistic QR code could not be rendered. Nothing was exported.',
        );
      }
      const nextArtifact: ArtisticArtifact = {
        payload: result.payload,
        encrypted: result.encrypted,
        image,
        preset: result.artistic.preset,
        result: result.artistic,
      };
      setArtifact(nextArtifact);
      setPayload(result.payload);
      setError(null);
      onArtisticChange?.(nextArtifact, null);
      onPayloadChange(result.payload, null);
    } catch (caught) {
      const message =
        caught instanceof OmniQrError
          ? caught.message
          : 'This image could not be embedded while keeping the QR code readable. Nothing was exported.';
      setArtifact(null);
      setPayload('');
      setError(message);
      onArtisticChange?.(null, message);
      onPayloadChange('', message);
    } finally {
      setBusy(false);
    }
  }

  const presetDefinition =
    ARTISTIC_PRESETS.find((entry) => entry.id === preset) ?? ARTISTIC_PRESETS[0];

  return (
    <PresetShell
      payload={payload}
      error={error}
      note="Artistic QR embeds your cover image inside the code while keeping finder, timing, alignment, and quiet-zone patterns intact. Every render is decoded and verified before it is shown; if the requested style is unreadable, OmniQR tries smaller scales and higher recovery automatically and tells you what changed."
    >
      <Field id="artistic-content" label="Content to encode" required className="form-span">
        <textarea
          id="artistic-content"
          value={content}
          onChange={(event) => updateContent(event.target.value)}
          rows={3}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          disabled={busy}
          placeholder="Enter the content to encode…"
          className={textareaClass}
        />
      </Field>

      <Field
        id="artistic-image"
        label="Cover image"
        required
        className="form-span"
        hint="PNG, JPEG, or WebP up to 5 MB. Decoded locally in this tab and scaled to at most 512 px for compositing — nothing is uploaded."
      >
        <div
          className={cn('dropzone-field flex flex-col gap-2', draggingImage && 'is-dragging')}
          onDragOver={handleImageDragOver}
          onDragLeave={handleImageDragLeave}
          onDrop={handleImageDrop}
        >
          <input
            ref={fileInputRef}
            id="artistic-image"
            type="file"
            accept={ARTISTIC_IMAGE_ACCEPT}
            onChange={(event) => void handleImageChange(event)}
            disabled={busy || imageBusy}
            className="file-input"
          />
          <p className="m-0 flex items-center gap-2 text-[0.72rem] leading-[1.45] text-ink-muted">
            <ImageIcon className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
            Drag and drop a cover image here, or choose a file above. The image blends behind the QR
            modules and never covers protected function patterns.
          </p>
          {imageBusy ? (
            <p role="status" className="m-0 text-[0.75rem] text-ink-muted">
              Decoding image…
            </p>
          ) : null}
          {imagePreview && image ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-line bg-surface p-2.5">
              <img
                src={imagePreview}
                alt="Cover image preview"
                className="size-16 shrink-0 rounded-[0.45rem] object-cover"
              />
              <div className="min-w-0 flex-1 text-[0.75rem] leading-5 text-ink-muted">
                <p className="truncate font-medium text-ink">{imageFile?.name ?? 'Cover image'}</p>
                <p className="font-mono text-[0.66rem]">
                  {image.width} × {image.height} px decoded
                </p>
              </div>
              <button
                type="button"
                onClick={removeImage}
                disabled={busy}
                className={secondaryButtonClass}
              >
                Remove
              </button>
            </div>
          ) : null}
        </div>
      </Field>

      <Field id="artistic-preset" label="Style preset" hint={presetDefinition.description}>
        <select
          id="artistic-preset"
          value={preset}
          onChange={(event) => updatePreset(event.target.value as ArtisticPreset)}
          disabled={busy}
          className={selectClass}
        >
          {ARTISTIC_PRESETS.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
      </Field>

      <div>
        <label htmlFor="artistic-scale" className={labelClass}>
          Image scale · {Math.round(config.scale * 100)}%
        </label>
        <input
          id="artistic-scale"
          type="range"
          min="0.05"
          max="0.5"
          step="0.01"
          value={config.scale}
          onChange={(event) => updateConfig({ scale: Number(event.target.value) })}
          disabled={busy}
          className="range mt-2"
        />
        <p className="field-hint">
          Fraction of QR width covered by the image. Safer at lower values.
        </p>
      </div>

      <div>
        <label htmlFor="artistic-radius" className={labelClass}>
          Corner radius · {Math.round(config.cornerRadius * 100)}%
        </label>
        <input
          id="artistic-radius"
          type="range"
          min="0"
          max="0.5"
          step="0.01"
          value={config.cornerRadius}
          onChange={(event) => updateConfig({ cornerRadius: Number(event.target.value) })}
          disabled={busy}
          className="range mt-2"
        />
        <p className="field-hint">Rounded corners for the blended image.</p>
      </div>

      <div>
        <label htmlFor="artistic-offset-x" className={labelClass}>
          Horizontal offset · {Math.round(config.offsetX * 100)}%
        </label>
        <input
          id="artistic-offset-x"
          type="range"
          min="-0.2"
          max="0.2"
          step="0.01"
          value={config.offsetX}
          onChange={(event) => updateConfig({ offsetX: Number(event.target.value) })}
          disabled={busy}
          className="range mt-2"
        />
      </div>

      <div>
        <label htmlFor="artistic-offset-y" className={labelClass}>
          Vertical offset · {Math.round(config.offsetY * 100)}%
        </label>
        <input
          id="artistic-offset-y"
          type="range"
          min="-0.2"
          max="0.2"
          step="0.01"
          value={config.offsetY}
          onChange={(event) => updateConfig({ offsetY: Number(event.target.value) })}
          disabled={busy}
          className="range mt-2"
        />
      </div>

      <div className="form-span">
        <label htmlFor="artistic-opacity" className={labelClass}>
          Image opacity · {Math.round(config.opacity * 100)}%
        </label>
        <input
          id="artistic-opacity"
          type="range"
          min="0.2"
          max="1"
          step="0.05"
          value={config.opacity}
          onChange={(event) => updateConfig({ opacity: Number(event.target.value) })}
          disabled={busy}
          className="range mt-2"
        />
        <p className="field-hint">
          Lower opacity makes the artwork subtler and easier to scan. The four-module quiet zone is
          always kept clear.
        </p>
      </div>

      <Field
        id="artistic-password"
        label="Password (optional)"
        hint="Encrypt the content with AES-256-GCM + Argon2id before embedding. Leave empty to encode plain content."
      >
        <SecretInput
          id="artistic-password"
          value={password}
          onChange={updatePassword}
          label="password"
          placeholder="Optional password"
          disabled={busy}
        />
      </Field>

      <Field id="artistic-confirm" label="Confirm password">
        <SecretInput
          id="artistic-confirm"
          value={confirmPassword}
          onChange={updateConfirmPassword}
          label="confirm password"
          placeholder="Re-enter the password"
          disabled={busy}
        />
      </Field>

      <div className="form-span">
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={busy || imageBusy}
          aria-busy={busy}
          className="btn btn-primary btn-lg btn-mono w-full"
        >
          {busy
            ? 'Rendering & verifying…'
            : artifact
              ? 'Re-render artistic QR'
              : 'Generate artistic QR'}
        </button>
        <p className="field-hint">
          Requested recovery level: {errorCorrectionLevel}. The renderer may raise recovery to H if
          that is what keeps the code readable; verified pixels are shown in the preview.
        </p>
      </div>

      {artifact ? (
        <div role="status" className="artistic-result-card form-span">
          <p className="m-0 flex items-start gap-2 font-semibold text-ink">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
            <span>
              Verified artistic QR · decoded to the exact payload in the rendered pixels (version{' '}
              {artifact.result.matrix.version})
            </span>
          </p>
          <p className="mt-1 text-ink-muted">
            {classifyPayload(artifact.payload).compatibilityLabel}
            {artifact.encrypted ? ' Password-protected content — unlock it in OmniQR.' : ''}
          </p>
          {artifact.result.adjusted ? (
            <div className="mt-2">
              <p className="control-label">Automatic readability adjustments</p>
              <ul className="text-ink">
                {artifact.result.adjustments.map((adjustment) => (
                  <li key={adjustment}>{adjustment}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {artifact.result.warnings.length > 0 ? (
            <div className="mt-2">
              <p className="control-label">Style notes</p>
              <ul className="text-ink-muted">
                {artifact.result.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-2 text-[0.72rem] leading-[1.45] text-ink-muted">
            Preview reflects the verified raster. PNG, SVG, and PDF downloads re-render at the
            selected output size and verify again before saving.
          </p>
        </div>
      ) : null}
    </PresetShell>
  );
}

interface StructuredEditorProps {
  readonly mode: StructuredMode;
  readonly onPayloadChange: (payload: string, error: string | null) => void;
  readonly errorCorrectionLevel?: ErrorCorrectionLevel;
  readonly unlockPageUrl?: string;
  readonly showPayloadInspector?: boolean;
  readonly onArtisticChange?: (artifact: ArtisticArtifact | null, error: string | null) => void;
}

export function StructuredEditor({
  mode,
  onPayloadChange,
  errorCorrectionLevel = 'M',
  unlockPageUrl = '',
  showPayloadInspector = true,
  onArtisticChange,
}: StructuredEditorProps) {
  let editor: ReactNode;

  switch (mode) {
    case 'wifi':
      editor = <WifiForm onPayloadChange={onPayloadChange} />;
      break;
    case 'contact':
      editor = <ContactForm onPayloadChange={onPayloadChange} />;
      break;
    case 'email':
      editor = <EmailForm onPayloadChange={onPayloadChange} />;
      break;
    case 'sms':
      editor = <SmsForm onPayloadChange={onPayloadChange} />;
      break;
    case 'phone':
      editor = <PhoneForm onPayloadChange={onPayloadChange} />;
      break;
    case 'location':
      editor = <LocationForm onPayloadChange={onPayloadChange} />;
      break;
    case 'event':
      editor = <EventForm onPayloadChange={onPayloadChange} />;
      break;
    case 'secure':
      editor = (
        <SecureForm
          onPayloadChange={onPayloadChange}
          errorCorrectionLevel={errorCorrectionLevel}
          initialUnlockPageUrl={unlockPageUrl}
        />
      );
      break;
    case 'artistic':
      editor = (
        <ArtisticForm
          onPayloadChange={onPayloadChange}
          errorCorrectionLevel={errorCorrectionLevel}
          onArtisticChange={onArtisticChange}
        />
      );
      break;
  }

  return (
    <PayloadInspectorContext.Provider value={showPayloadInspector}>
      {editor}
    </PayloadInspectorContext.Provider>
  );
}
