# Research Notes — 001-bugfix-audit

## Baseline reproduction (real Chromium via Playwright against `npm run dev`)

- Text mode already produced previews for 1, 5, 10, 12, 13, 20, 50, 100, 200, 400 words at
  level M (200 words ≈ 1,489 bytes → version 34; 400 words ≈ 3,089 bytes → TOO_LONG alert).
  Cold direct probes of `QRCode.create` similarly auto-selected versions 1–40 and decoded
  with jsQR + zxing-wasm for ASCII, Devanagari, emoji, line breaks, JSON, and boundary byte
  counts. **The exact "stops at 10–12 words" symptom did not reproduce on the current
  baseline.** Contributing facts found: no capacity UI, generic error without numbers or
  remedies, production-level H byte limit is only 1,273 bytes (~200 English words), and the
  stale-while-revalidate service worker (`omniqr-cache-v1`) can serve a previous build on
  one load after an update. Forcing explicit byte-mode segments, explicit version selection
  from an exact capacity table, live capacity feedback, and a service-worker cache bump make
  the capacity path deterministic and auditable.
- Artistic mode: `buildArtistic` returned `INCOMPLETE`; the UI generated a canvas blob URL
  and set the payload to `payload|ARTISTIC|blob:...|score`, so the "QR" encoded that string
  and no real embedded-image artifact existed. Core `artistic.ts` was stubbed
  (`testReadability` returned 0/null; `generateArtisticQr` ignored the image).
- Secure mode: `omniqrsec:` is real AES-256-GCM + Argon2id (verified by existing tests),
  but no unlock URL/Mode A existed, and `ScanView`/`describeScannedPayload` had no secure
  kind, so scanning only showed raw text. No recipient-side decryption UI existed.
- Event mode: payload was a bare `BEGIN:VEVENT` fragment (no `VCALENDAR`, `VERSION`,
  `PRODID`, `UID`, `DTSTAMP`), always UTC, no time zone/all-day/organizer/URL support, and no
  `.ics` download or preview. End-before-start validation worked. RFC 5545 requires a
  complete iCalendar object; many clients reject bare VEVENT.
- Audit: generated codes were never written to history (HistoryView was disconnected), no
  settings defaults were loaded by App, settings theme/confirm/inspector were dead, the
  mobile header hid every tool button with no alternative, and the artistic image remove
  button sat inside a label without relative positioning.

## Decisions

- **D1 Byte-mode encoding.** Decision: encode as one explicit byte-mode segment with UTF-8
  bytes and select version from the exact per-version byte capacity table (1–40).
  Rationale: deterministic capacity = bytes, no segment-optimizer surprises, exact live
  indicator, preflight matches encoder. Alternatives: rely on library auto-segmentation
  (rejected: indicator can disagree with numeric/alphanumeric modes and obscures version
  selection). Consequence: numeric-only payloads use byte capacity (2331 bytes at M)
  instead of numeric-mode capacity; documented in UI as byte capacity.
- **D2 Artistic rendering is pure core over RGBA pixels.** Decision: browser only decodes
  the uploaded image to `RgbaImage` (max 512 px) and encodes final raster to files; all
  compositing/verification is DOM-free core TypeScript. Rationale: testable, CPU-only,
  deterministic, no new dependencies. Alternatives: node-canvas/sharp (native deps,
  rejected) or canvas-only code (untestable in core).
- **D3 Function-pattern protection.** Decision: protect finder/separator/format blocks,
  timing row/column 6, 5×5 alignment patterns for versions ≥ 2, and version info blocks
  (v ≥ 7); composite only inside the QR module span, never the quiet zone. Rationale:
  preserves scanner sync and keeps geometric mask approach; candidate decode verification
  catches anything else.
- **D4 Automatic fallback ordering.** Decision: try requested config first; then reduce
  image scale stepwise (×0.8, ×0.65, ×0.5, safe max); then raise ECC to H with the same
  scale ladder if the requested level was lower. Rationale: preserves user intent when
  possible, degrades minimally, always verifies final pixels. Alternatives: reject any
  unsafe config (worse UX) or silently reduce (dishonest; rejected).
- **D5 Mode A link format.** Decision: `${unlockPageUrl}#v1.<base64url envelope body
without omniqrsec: prefix>`. Unlock page is a static bundled `unlock.html`. Use HTTPS
  only (http allowed only for loopback with explicit warning). Rationale: fragment is not
  sent in HTTP requests, no backend needed, short enough for typical payloads, versioned.
  Alternatives: query parameter (sent to server; rejected), remote storage id (requires
  backend/deployment; out of scope and would need user permission).
- **D6 Larger Mode A payloads.** Decision: preflight URL capacity at the selected level;
  refuse with exact numbers and guide to Mode B/offline envelope, lower ECC, or
  multi-frame/file transfer; unlock page accepts pasted/pasted-from-file envelope for
  transferred content. Rationale: no silent truncation/broken link; no unauthorized backend.
- **D7 Event time zone handling.** Decision: accept IANA zone wall-clock input, convert to
  UTC using `Intl.DateTimeFormat` offset calculation (two-pass to handle DST), emit UTC
  `DTSTART`/`DTEND`; all-day uses `VALUE=DATE` with exclusive DTEND. Rationale: avoids
  shipping incomplete VTIMEZONE definitions, portable across calendar clients. Alternatives:
  emit TZID without VTIMEZONE (spec-incomplete, rejected).
- **D8 Pipeline shape.** Decision: sync `encodeQr` (capacity → matrix → raster → jsQR
  verification) + `renderArtisticQr` + async `generateQrPipeline` orchestrating optional
  encryption/artistic; web App uses `encodeQr` for classic/structured forms and accepts
  verified artistic artifacts from the artistic form (same core functions).
- **D9 History and settings.** Decision: record history on successful export (generator)
  and on scanner use/unlock (scanner); extend entry mode to include `secure`/`artistic`
  and export format to include `pdf`; load default EC/size/theme/unlock URL at startup and
  apply theme live via settings event. Rationale: makes existing UI functional without new
  architecture.

## Resolved unknowns

- `qrcode` accepts explicit byte segments `[{ data, mode: 'byte' }]` with UTF-8 TextEncoder
  (probed with ASCII and Unicode).
- Alignment-pattern centres are computed from the standard formula; verified against
  `qrcode/lib/core/alignment-pattern.getPositions` output for versions 2–40.
- Windows local Playwright: Python 3.14 + Playwright + Chromium 159 available; no WSL
  required. `pngjs` and `jsqr`/`zxing-wasm` available in repo node_modules for decoding
  downloaded PNGs in Node.
