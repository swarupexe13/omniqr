# Feature Specification: Critical QR Bug Fixes and Full Feature Audit

Feature: `001-bugfix-audit` · Date: 2026-12-17 · Status: Implemented (see tasks.md)

## User Scenarios & Testing

### P1 — Reliable capacity for any supported QR content

A user types or pastes a message, link, or structured payload of any length. As they type,
they see how many UTF-8 bytes are used against the real byte capacity of the selected
recovery level, the QR version that will be used, and whether it fits. Content is never
truncated: either it fits and encodes verbatim (versions 1–40, including multilingual text
and emoji), or it is rejected with exact byte counts and actionable alternatives (lower
recovery level, or multi-frame codes for content beyond a single QR).

- **Why P1**: Reported symptom "generation stops at ~10–12 words" blocks every other flow.
- **Independent test**: Generate 0–1000-word inputs across levels, languages, and boundaries;
  decode every accepted code with independent decoders and compare exact text; verify the
  rejection messages and live capacity indicator.
- **Acceptance scenarios**
  - Given 10, 12, 50, and 200 English words at level M, when generated, then the preview is
    ready, capacity reads bytes/capacity, and independent decoders return the exact text.
  - Given Marathi, Hindi, emoji, CJK, and mixed line-break text, when generated, then UTF-8
    bytes are counted correctly and the decoded text matches exactly.
  - Given content exceeding 2,953 bytes (the largest single QR), when generated, then no QR
    is produced, an alert states the byte excess and no level fits, and a path to
    multi-frame codes is offered.
  - Given content that fits only at a lower recovery level, when over capacity at the
    current level, then the message names the fitting level(s).

### P2 — Working artistic QR codes with embedded images

A user chooses an image, an optional style preset, and image placement/blending settings.
Generation composites the image into a real QR code while keeping finder, timing, and
alignment patterns and the quiet zone intact; the app validates the composited image with
an independent decoder and automatically tries safer adjustments if needed. The preview,
downloaded PNG/SVG/PDF, and the encoded payload are the same artifact. A verified result
explains whether ordinary scanners are expected to read it or whether it is OmniQR-only
(e.g., encrypted content).

- **Why P2**: Artistic QR was completely non-functional and produced an invalid payload.
- **Independent test**: Render synthetic cover images through the core pipeline; verify
  protected modules are unchanged and both independent decoders read the raster; in a real
  browser upload an image, generate, download, and independently decode the exported file;
  attempt an unreadable configuration and confirm automatic fallback/adjustments.
- **Acceptance scenarios**
  - Given a payload, a cover image, and valid settings, when generated, then the returned
    raster decodes exactly to the encoded payload and the preview matches the raster.
  - Given settings that break decoding (e.g. oversized opaque image), when generated, then
    safer candidates are attempted automatically; if one succeeds the UI reports the
    adjustments; if none succeed a clear error is shown and no broken artifact is exported.
  - Given an optional password, when set, then the encrypted envelope is what gets encoded,
    verified, and exported; the result is labelled OmniQR-only.
  - Given the generated PNG downloaded at the selected size, when decoded by independent
    decoders, then it yields the exact encoded payload.

### P3 — Password-protected QR with reachable unlock UI

Two clearly separated modes:

- **Mode A (smartphone link)**: produces a valid HTTPS link (configurable unlock-page URL)
  to OmniQR's static unlock page, with the encrypted envelope in the URL fragment and never
  the plaintext or password. An ordinary phone camera opens the page; the password is
  entered there and decryption happens locally. If the link cannot fit one QR code, the app
  says so and offers the offline envelope instead.
- **Mode B (offline envelope)**: produces the versioned `omniqrsec:` envelope. Ordinary
  cameras show raw text (expected and disclosed); scanning it inside OmniQR's scanner opens
  an unlock UI with password entry, show/hide, and explicit wrong-password/tampered/malformed
  errors, not raw text.

- **Why P3**: Secure QR claimed encryption but scanning only showed raw text and phones
  could not open anything useful.
- **Independent test**: Round-trip encryption/decryption including Unicode, wrong password,
  tampered ciphertext, malformed envelopes; build/parse unlock URLs; in browser generate
  both modes and unlock through the scanner/unlock page.
- **Acceptance scenarios**
  - Given Mode A with a reachable HTTPS unlock URL and small secret, when generated, then
    the QR encodes only that URL; opening the fragment page in a browser prompts for a
    password and reveals plaintext only after successful authentication.
  - Given Mode A content too large for one QR, when generating, then no broken/truncated
    link is produced and the user is guided to Mode B or a larger transfer path.
  - Given Mode B in OmniQR's scanner, when scanned, then a password field is shown; wrong
    password and tampering show an authentication error; correct password reveals UTF-8
    text; no plaintext is placed in the URL or logs.
  - Given localhost as unlock origin, when selected, then the UI warns that other devices
    cannot reach it.

### P4 — Standards-compliant Event QR

A user fills title, description, location, start/end, time zone, all-day, organizer, and
URL. The app produces a complete RFC 5545 iCalendar object (`VCALENDAR` + `VEVENT`) with
CRLF line endings, 75-octet UTF-8-safe folding, correct text escaping, UID, DTSTAMP, and
UTC or date-only times with DST-correct conversion. The form shows a readable event preview
and offers an `.ics` download identical to the encoded payload, with honest wording that
camera apps vary in calendar support.

- **Why P4**: The previous payload was a bare `VEVENT` fragment, not a calendar file, and
  lacked required properties.
- **Independent test**: Unit tests unfold and inspect generated calendars, boundaries,
  time-zone/DST cases, all-day, escaping, end-before-start validation, and independent
  decoder round-trip; browser E2E downloads the `.ics` and checks it equals the QR payload.
- **Acceptance scenarios**
  - Given a timed event with time zone, when generated, then DTSTART/DTEND are UTC with `Z`
    and match the wall time in that zone (including around DST changes).
  - Given an all-day event, then DTSTART/DTEND use `VALUE=DATE`, with DTEND as the exclusive
    next day for a single-day event.
  - Given punctuation, newlines, long multilingual text, then values are escaped and
    physical lines never exceed 75 octets.
  - Given end not after start, then validation blocks generation with a safe message.
  - Given a valid event, then the preview, `.ics` download, and QR payload are identical.

### P5 — Full feature audit and shared pipeline

Every existing mode, button, modal, export, scanner mode, history, and settings control is
exercised; dead or misleading controls are fixed or honestly labelled. Generation follows
one shared pipeline: validation → serialization → payload analysis/capacity → optional
encryption → QR encoding → rendering → independent decode verification → export/history.
The exact encoded payload is what is previewed, verified, exported, and recorded.

- **Independent test**: Browser audit at desktop and phone viewports with console/error
  checks, overflow checks, and real interactions; automated unit/integration tests for the
  pipeline; history entries recorded on export/scan use; settings defaults actually applied.
- **Acceptance scenarios**
  - Given a successful export, then a history entry is stored and viewable with matching
    payload/mode metadata.
  - Given a mobile viewport, then every tool (scanner, frames, files, bulk, history,
    settings) is reachable and no horizontal overflow occurs.
  - Given a failed generation/export, then a safe actionable message is shown, no stack
    trace appears, and no partial artifact is offered.

## Edge Cases

- Empty input, whitespace-only input, 0–1000 words, exact version/level byte boundaries,
  content one byte over capacity, surrogate pairs/emoji/Devanagari/CJK, CRLF/LF text.
- Cover images: transparent pixels, extreme aspect ratios, oversized files, unsupported
  types, corrupt files, image larger than safe ECC coverage.
- Encryption: wrong password, tampered tag/ciphertext, malformed base64url, wrong envelope
  version, Unicode, empty password in UI, unlock URL missing/invalid fragment, non-HTTPS
  origin, localhost origin, link too large for one QR.
- Events: end before/equal start, invalid dates, unknown time zone, DST spring-forward and
  fall-back, all-day end before start, special characters and very long folded lines,
  organizer email validation, URL validation.
- History/settings storage failures (private mode/quota) must not break generation.

## Functional Requirements

- **FR-001** Classic QR encodes UTF-8 payloads verbatim across versions 1–40 and rejects
  over-capacity input without truncation, naming byte counts and the limit.
- **FR-002** Capacity analysis reports UTF-8 bytes, per-level byte capacity, required
  version, remaining/overflow bytes, and fitting lower levels; the UI shows it live.
- **FR-003** Over-capacity UI offers lower recovery (when it fits) and multi-frame transfer
  (when content exceeds every single-code limit).
- **FR-004** Artistic QR composites a user image into a real QR, protecting function
  patterns (finder, timing, alignment, format/version areas) and the quiet zone, with
  selectable presets/settings.
- **FR-005** Artistic generation validates each candidate with the independent decoder,
  tries documented fallbacks, reports adjustments or fails safely, and verifies the
  exported artifact.
- **FR-006** Artistic mode supports optional password encryption, with the encrypted
  payload encoded, verified, and labelled OmniQR-only.
- **FR-007** Secure Mode A builds a valid HTTPS lock/unlock page URL containing only the
  encrypted envelope in `#v1.<base64url>` and never plaintext/password; URL is configurable
  and rejects/ warns on origins unreachable by phones.
- **FR-008** Secure Mode A refuses to generate when the link cannot fit a single QR at the
  chosen level, with actionable guidance.
- **FR-009** Secure Mode B emits `omniqrsec:` v1 envelope using authenticated encryption
  (AES-256-GCM + Argon2id); scanner shows an unlock UI (password field, show/hide, errors)
  for envelopes and unlock links; unlock page works for both fragment links and pasted
  envelopes.
- **FR-010** Event payload is a complete RFC 5545 `VCALENDAR` carrying a `VEVENT` with UID,
  DTSTAMP, SUMMARY, optional DESCRIPTION, LOCATION, ORGANIZER, URL, DTSTART/DTEND; times
  support UTC conversion from IANA zone wall time and all-day `VALUE=DATE`; validation
  rejects end ≤ start and invalid zones/dates.
- **FR-011** Event UI includes title, description, location, start, end, all-day toggle,
  IANA time zone, organizer name/email, URL; shows a human-readable preview and downloads
  an `.ics` byte-identical to the encoded payload; copy avoids universal camera-import
  claims.
- **FR-012** A shared core pipeline performs analysis, encoding, rendering, and independent
  verification; UI preview/export/history use the same encoded payload and verified raster.
- **FR-013** Exports (PNG/SVG/PDF) work for classic and artistic artifacts at selected
  sizes; export failures show safe messages; history records exports and scanner uses.
- **FR-014** Settings that affect behavior (defaults, unlock page URL, confirm before
  export, payload inspector, retention) are applied; mobile navigation reaches all tools;
  dead/broken controls found in the audit are fixed or hidden/labelled.
- **FR-015** Errors shown to users are actionable and never contain stack traces or secret
  payload contents; debug logs avoid payloads.

## Key Entities

- **Encoded payload**: exact UTF-8 text placed in the QR.
- **Capacity analysis**: bytes, characters, level, per-level capacity, version, fit flags,
  fitting alternatives.
- **QR artifact**: matrix, verified raster, verification status, compatibility label,
  payload metadata; optional artistic source (image pixels, config, preset, effective
  level, adjustments).
- **Secure envelope**: versioned authenticated ciphertext envelope plus unlock-link
  wrapper (`#v1.`).
- **Calendar event**: structured event fields serialized into RFC 5545 text.
- **History entry**: local record of payload, mode, ECC, export size/format, tags, source.

## Success Criteria

- **SC-001** 100% of accepted payloads across the test matrix (0–1000 words, boundaries,
  Unicode, structured presets) decode exactly with two independent decoders (core suite).
- **SC-002** Zero silent truncations: over-capacity inputs always produce an error and no
  preview/export.
- **SC-003** Core test count grows with passing tests for every FR; full local gate
  (`scripts/verify.ps1`) passes.
- **SC-004** Browser E2E passes for text (12/100/over-capacity words), artistic
  upload→generate→download→independent decode, secure Mode B scanner unlock, secure Mode A
  unlock page, event preview/ICS equality, history recording, mobile tool access and no
  horizontal overflow, with no uncaught console errors.
- **SC-005** Physical-device tests remain explicitly listed as not performed by an agent.

## Assumptions

- The unlock page is a static page bundled with the app (`unlock.html`) that can be hosted
  on any HTTPS origin; no server or deployment is added or performed in this task.
- Larger Mode A content uses Mode B/offline envelope or existing multi-frame/file transfer
  and can be pasted into the unlock page; no remote storage service is introduced.
- Organizer is represented with name/email and encoded as `ORGANIZER;CN=...:mailto:...`.
- "Default" settings apply at startup; changing theme applies immediately; changing other
  defaults applies to the next session or next generation action as labelled.
- Existing public exports and working features are preserved; storage schema only extends
  allowed mode/format values and settings fields.
