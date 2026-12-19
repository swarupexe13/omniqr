# Data Model — 001-bugfix-audit

## Capacity analysis (`QrCapacityAnalysis`)

- `bytes: number` — UTF-8 byte length of payload (authoritative for byte-mode encoding)
- `characters: number` — Unicode code points (`Array.from`)
- `errorCorrectionLevel: L|M|Q|H`
- `capacityBytes: number` — byte-mode max at version 40 for the level (2953/2331/1663/1273)
- `remainingBytes: number` — capacity − bytes (may be negative)
- `overflowBytes: number` — max(0, bytes − capacity)
- `fits: boolean`
- `version: number | null` — minimal version 1–40 required when it fits (null for empty)
- `usageRatio: number` — bytes / capacity (clamped for display in UI only)
- `fittingLevels: readonly { level, capacityBytes, version }[]` — other levels that fit

## Qr artifact (`QrEncodeArtifact`)

- `payload: string` — exact encoded text (never truncated)
- `matrix: QrMatrix` — `size`, `modules`, `version`, `errorCorrectionLevel`, `maskPattern`
- `raster: QrRaster` — verified RGBA pixels
- `verification: { verified: boolean; decoder: 'jsqr'; version: number | null }`
- `compatibility: 'standard' | 'unlock-link' | 'omniqr-only'`
- `capacity: QrCapacityAnalysis`

## Artistic artifact (`ArtisticRenderResult`)

- `payload`, `matrix`, `raster` (verified final pixels), `requestedErrorCorrectionLevel`,
  `errorCorrectionLevel` (effective), `preset: 'clean'|'badge'|'duotone'`,
  `requestedConfig`, `config` (effective), `adjusted`, `adjustments: string[]`,
  `attempts: number`, `warnings: string[]`, `score` (1 when verified).

Artistic source retained in web state for re-export: `{ image: RgbaImage, config,
preset, effectiveLevel, targetSize }`; exact `payload` in artifact.

## Secure envelope (`v1`)

Binary: `version(1)=1 | salt(16) | nonce(12) | ciphertext(N) | tag(16)`; string form
`omniqrsec:<base64url(binary)>`. Unlock URL hash: `#v1.<base64url(binary)>` appended to
configured HTTPS unlock page URL. Link payload never contains plaintext or password.

Decrypt result: `{ ok: true, text } | { ok: false, reason: 'malformed' | 'authentication-failed' }`.

## Calendar event input → RFC 5545

Input fields: `title`, `description?`, `location?`, `start` (Date or wall/date string),
`end?`, `allDay?`, `timeZone?` (IANA), `organizerName?`, `organizerEmail?`, `url?`,
`uid?`, `dtstamp?`. Output lines: `BEGIN:VCALENDAR`, `VERSION:2.0`,
`PRODID:-//OmniQR//Event QR//EN`, `CALSCALE:GREGORIAN`, `BEGIN:VEVENT`, `UID`,
`DTSTAMP` (UTC), `SUMMARY`, `DTSTART`/`DTEND` (UTC `...Z` or `;VALUE=DATE:YYYYMMDD`),
optional `DESCRIPTION`, `LOCATION`, `ORGANIZER;CN=...:mailto:...`, `URL`, `END:VEVENT`,
`END:VCALENDAR`; CRLF endings; lines folded ≤ 75 UTF-8 octets with leading space.

Validation: title required; valid start; end > start (for all-day: end date ≥ start date,
DTEND exclusive = end + 1 day; single-day when omitted); valid IANA time zone; organizer
email and URL validated when present.

## HistoryEntry (additive)

- `mode` adds `'secure' | 'artistic'`
- `exportFormat` adds `'pdf'`
  Recorded on successful export (source `generator`) and scanner use/unlock (`scanner`).

## AppSettings (additive)

- `unlockPageUrl: string` — default `''`; validated HTTPS (or loopback HTTP) when used for
  Mode A; editable in Secure form and Settings.
