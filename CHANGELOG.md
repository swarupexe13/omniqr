# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) after its first public
package release.

## [Unreleased]

### Added

- **Local-first account, vault, and data foundations:**
  - New **Account & vault** dialog (`AccountView.tsx`, rail "Account" or `Alt+A`) with four
    sections: local profile, private vault, optional cloud account, and your data. All local
    features work without an account or network.
  - Core storage extensions (`storage.ts`): versioned local profile and vault records in the
    existing IndexedDB `settings` store (no schema bump), `restoreHistoryEntries` that preserves
    entry IDs and skips existing ones, and `eraseAllLocalData`.
  - New core vault module (`vault.ts`): encrypted snapshot of history, settings, and profile
    using existing Argon2id + AES-256-GCM primitives; create/replace, optional removal of
    plain-text history after saving, unlock with explicit wrong/empty/malformed/unsupported
    errors, lock, idempotent restore, delete, and encrypted `omniqr-vault-backup` JSON
    export/import. Passphrases are never stored or recoverable.
  - Local data controls: export `omniqr-local-export` JSON (history, settings, profile, encrypted
    vault record) and erase all local data (both IndexedDB stores, draft, onboarding state, and
    local cloud session) with confirmation and honest failure reporting.
  - Plain-text studio draft autosave (`omniqr-draft-v1` in `localStorage`) with a restore notice
    and **Discard draft** action, plus a one-time dismissible onboarding notice.
  - Optional cloud sign-in adapter (`apps/web/src/lib/cloudAuth.ts`): dependency-free Supabase
    GoTrue REST calls with Web Crypto PKCE for Google, email one-time-code request/verify,
    session refresh, and local sign-out. Disabled unless both `VITE_SUPABASE_URL` and
    `VITE_SUPABASE_ANON_KEY` are configured at build time; the UI reports "Not configured"
    otherwise and states clearly that signing in does **not** upload or sync library data. No
    Supabase project, SMTP service, or OAuth client is bundled.
  - Tests: core vault/profile/migration/erase tests (21), cloud-auth adapter tests (27), draft
    and onboarding helper tests, AccountView tests (17), App shortcut/draft/onboarding tests,
    and axe-core audit coverage for the Account & vault dialog. Total suite is now **558 tests**
    (260 core, 256 web, 42 CLI).
  - Documentation updated in `README.md`, `ROADMAP.md`, `docs/known-limitations.md`, and
    `docs/architecture/overview.md`, including unconfigured cloud status and unsupported future
    features (cloud sync, collections/folders, templates, dynamic QR).
- **Spatial Encoding Studio redesign:**
  - New visual language and design system (`apps/web/src/styles.css`, documented in
    `docs/design-system.md`): dark flagship canvas `#080B14` / surface `#141B2D`, electric
    violet `#7665FF`, cyan `#32D9E6`, restrained emerald success and coral error tokens, a
    fully designed light theme, and self-hosted Space Grotesk (display), Inter (UI), and
    JetBrains Mono (technical) variable fonts via Fontsource. CSS-first tokens with
    `@theme inline`; semantic classes carry component skin while unchanged core rendering and
    export APIs are preserved.
  - Rebuilt workspace shell: compact sticky rail (Scan, Multi-frame, File transfer, Bulk,
    History, Settings, theme toggle, GitHub), left input/config panel with numbered
    `01 / Content` and `02 / Recovery` sections, and a large preview stage with export actions.
  - Interactive 3D QR stage (`QrStage.tsx`) rendering the real generated matrix (or verified
    artistic raster) on a CSS 3D slab via Canvas 2D — no WebGL or 3D dependency. Drag and arrow
    keys tilt/orbit, Horizontal/Vertical/Lighting sliders, decorative stage accent swatches,
    Reset view, Fullscreen (API + CSS fallback), brief real-data assembly animation (≤520 ms),
    Flat mode, and artistic before/after Compare view. Scan-ready flat "Scan copy" dock always
    beside the chamber; exports stay flat, black-and-white, and independently decoded. Adaptive
    low-power texture budget (440 px vs 640 px), offscreen/hidden pause, reduced-motion
    handling, SVG/text fallback when 2D canvas is unavailable, and full cleanup on unmount.
  - Dedicated OmniQR Canvas workspace for cover-image artistic QR: drag/drop and upload,
    presets/blending controls, live before/after compare, verified readability state, optional
    encryption, and verified PNG/SVG/PDF exports. No colour-encoding or image-research modes
    are simulated.
  - Rebuilt scanner (clear viewport/frame/beam states, source modes, format indicators,
    decoded preview, encrypted-result password unlock, no simulated detection or auto-open),
    OmniQR Secure forms and `/unlock.html` page (mode cards, password + confirm, reveal,
    strength meter, compatibility notes), history library (real QR thumbnails, grid/list,
    search, mode/filter chips, protection/status indicators, download, rename label, favourite,
    bulk actions, import/export dialog, empty states), settings, file-transfer (honest derived
    encode-completion/progress, coverage, SHA-256 integrity; no fabricated speeds/ETAs),
    multi-frame, and bulk views.
  - History entries gained an optional `label?: string` with rename support (stored payload
    untouched; search matches labels; import validates optional labels).
  - Keyboard shortcuts (`Alt+S/M/F/B/H/G` tools, `Alt+K` shortcut sheet, `Esc` closes dialogs)
    and shortcut reference dialog; tool shortcuts are suppressed while another dialog is open.
  - New tests: `HistoryView.test.tsx`, `QrStage.test.tsx`, file-transfer derived-metrics
    coverage, App shortcut tests, and axe-core audits for populated History with the bulk menu
    open and the 3D/flat stage. Web suite is now 181 tests (455 total across workspaces).
  - Measurements and docs: `e2e/measure_perf.py` (reproducible production-build load,
    interaction, assembly, frame-pacing, and low-power measurements),
    `docs/design-system.md`, `docs/evaluation/redesign-3d-visualization.md`,
    `docs/evaluation/redesign-performance.md`, and `docs/known-limitations.md`.
  - Verified in real browsers: E2E suite (31 checks: 30 behaviour checks plus a clean-console
    check; exported PNG/SVG decoded with independent ZXing-C++) passes on Chromium and Microsoft
    Edge; visually reviewed screenshots across desktop dark/light, mobile 390×844, and unlock
    pages.
- **Reliability audit fixes and real-browser E2E:**
  - Exact UTF-8 byte-mode capacity analysis shared by the core and UI (versions 1–40 at L/M/Q/H),
    live capacity meter, actionable over-capacity guidance, one-click recovery-level remedy, and
    multi-frame handoff prefilled with the user's content. Classic generation now forces a single
    UTF-8 byte-mode segment with deterministic version selection and never truncates.
  - Complete RFC 5545 iCalendar event payloads (`VCALENDAR` + `VEVENT`, `UID`, `DTSTAMP`, CRLF line
    endings including the final line, escaped text/parameters, UTF-8-safe 75-octet folding, IANA
    wall-clock → UTC conversion with DST gap rejection/overlap policy, all-day `VALUE=DATE` with
    exclusive `DTEND`, validated organizer/URL). Event form now includes a live calendar preview
    and a `Download .ics` action whose bytes are identical to the QR payload.
  - OmniQR Secure two-mode UI: **Mode A** smartphone HTTPS unlock link (`#v1.<ciphertext>` fragment,
    HTTPS requirement, loopback warning, live URL-fit check) and **Mode B** offline encrypted
    QR. Added static `/unlock.html` page (Vite multi-page build, service-worker cache v2) accepting
    fragments or pasted envelopes/unlock links, plus scanner unlock UI for both modes. Password
    fields include show/hide controls and confirmation; decrypted text can be reused in the editor.
  - Real local artistic QR pipeline: cover-image upload/decode (PNG/JPEG/WebP, 5 MB/512 px limits),
    `clean`/`badge`/`duotone` presets, scale/offset/radius/opacity controls, optional password,
    protected finder/timing/alignment/format/version patterns and quiet zone, candidate fallback
    with disclosed adjustments, and re-verified PNG/SVG/PDF export. Payload compatibility labels
    distinguish standard, unlock-link, and OmniQR-only content.
  - Shared core pipeline (`classifyPayload`, `encodeQr`, `generateQrPipeline`) with deterministic
    encrypted-size preflight before Argon2id, independent decode verification before preview and
    export, and honest compatibility labels used by both generator and scanner.
  - History/settings updates: history modes `secure`/`artistic` and PDF format, settings
    `unlockPageUrl` with live application, validated/sanitized settings and history import,
    hardened IndexedDB open/settings load errors, and scanner history that records ciphertext/link
    rather than decrypted plaintext. History records exports on successful save only.
  - Accessibility/UI fixes: labelled dialogs and headings, semantic wrapper cleanup in modal views,
    explicit accessible names for controls, and responsive overflow fixes across forms/dialogs.
  - Automated tests: core capacity, RFC 5545 event, secure URL/envelope, artistic masking/fallback,
    pipeline, and storage tests; web event preview, secure presets, artistic helpers, unlock panel,
    unlock page, scanner UI, classifier, accessibility, and app integration tests.
  - Real-browser E2E (`e2e/run_e2e.py` + `e2e/decode_png.mjs`): starts the dev server, drives
    Chromium through capacity/Unicode/remedy, event preview/ICS/SVG/PDF equality, Mode A/B flows
    with real Argon2id/AES-GCM, artistic upload/export/re-scan, history/settings persistence,
    mobile 390×844 overflow checks, and zero-console-error assertions. Exported rasters are decoded
    with the independent ZXing-C++ decoder.
- Image-sequence export: the Frames tab can download the whole frame sequence as a ZIP of PNG
  frames (`buildFramesZip`), ready for any animation or GIF tool. The raster-to-PNG step is
  injectable, so the ZIP assembly is fully tested without a canvas.
- Self-hosting: a two-stage `Dockerfile` (node build → nginx static serve), hardened
  `docker/nginx.conf` (SPA fallback, immutable asset caching, security headers), and
  `.dockerignore`. A dedicated Docker workflow builds the image on every push and smoke-tests
  it in a running container (app shell, PWA assets, SPA fallback); no image is published.
  Verified green in CI — the development machine itself has no Docker daemon by choice.

### Fixed

- History bulk-actions menu: the click-outside handler now ignores clicks inside the menu and
  its trigger (`[data-bulk-menu]`, `[data-bulk-trigger]`), so the menu no longer closes before
  a bulk action can be selected; covered by a unit regression test and browser verification.
- Calendar event payloads now include the RFC 5545-required final CRLF after `END:VCALENDAR`
  (found by the real-browser `.ics` E2E check) and use a full `VCALENDAR` wrapper instead of the
  earlier reduced `VEVENT`-only text.
- Password-protected scanning no longer leaves users with raw ciphertext only; Mode A/B payloads
  are classified and open the unlock flow. Encrypted payloads never include plaintext/password in
  URLs or history, and over-capacity encrypted drafts are refused before key derivation.
- Artistic QR generation now performs real CPU-only embedded-image compositing with protected
  pattern masks and verified exports instead of stub output.
- Structured/settings/history dialogs were corrected to avoid invalid landmark nesting and to
  expose accessible names; previously silent import and IndexedDB failures now surface user-safe
  messages.

### Changed

- Web UI presentation, layout, typography, dark/light themes, secondary workspaces, and
  unlock page were redesigned as the Spatial Encoding Studio. Encoding, verification,
  encryption, scanning, history storage semantics, and export bytes/formats are unchanged.
- Capacity accounting is byte-accurate for Unicode/multilingual content; the UI reports UTF-8
  bytes (not characters) against the exact selected-level limit.
- README, architecture overview, protocol specs, roadmap, and threat model updated to reflect the
  implemented features and limitations; design system, 3D visualization evaluation, measured
  performance, and known limitations are now documented under `docs/`.

### Planned

- JPEG and perspective transform testing.
- PNG bulk generation in the web app (SVG-only for now).
- Animated-file export (APNG/GIF) once a codec and playback verification path exist.

## [0.12.0] — 2026-12-16

### Added

- Web bulk generation ("Bulk" tab): parse a CSV locally, choose payload/name columns, header
  handling, and error correction, then download every code as one ZIP archive with a
  `manifest.csv` mapping files to payloads (up to 500 codes).
- Core ZIP writer (`createZipArchive`, STORE method): standard .zip output validated by an
  independent reader in tests and by Windows' own `Expand-Archive` extractor; unsafe entry names
  are rejected. Shared CRC-32 module (`crc32`) now backs both the ZIP writer and the multi-frame
  protocol.
- CSV parser (`parseCsv`) and filename sanitiser (`sanitizeFileName`) moved into `@omniqr/core`,
  shared by the CLI bulk command and the web bulk generator.

### Changed

- The web a11y audit now covers the Bulk modal as well.

## [0.11.0] — 2026-12-16

### Added

- CLI `frames encode`/`frames decode`: split payloads into multi-frame QR files with parity
  recovery, plus a `frames.txt` manifest; decode restores text or binary payloads and reports
  parity-recovered frames.
- CLI `bulk`: generate one QR code per CSV row (RFC 4180-style parser with quoted fields), with
  `--column`, `--name-column`, `--header`, and a bounded `--max-codes` (default 500); file names
  from CSV are sanitised and de-duplicated.
- Versioned protocol specifications written from the implementation: multi-frame `OMQM` v1 and
  binary `OMQB` v1 (`docs/specifications/`), including validation rules, capacity bounds, and
  known limits.
- PWA offline install: web app manifest, installable icons from a reproducible generator, and a
  same-origin stale-while-revalidate service worker registered in production builds only.
- Automated accessibility audit (axe-core, WCAG A/AA) over the main application and both transfer
  modals; ESLint is now completely clean.
- Git tags and GitHub Releases for v0.8.0, v0.9.0, and v0.10.0; repository description and topics.

## [0.10.0] — 2026-12-16

### Added

- PDF export: vector A4 PDF of the generated code (jsPDF, MIT, loaded on demand). Every dark
  module is drawn as a filled rectangle, so the code stays crisp at any print size; the four-module
  quiet zone and centring are verified by geometry tests. See ADR 0004.
- Readability assessment: measured survival boundaries for Classic QR codes under resize, blur,
  binarisation, inversion, cropping, and brightness shifts, decoded with the independent jsQR
  decoder (`packages/core/test/readability.test.ts`).
- Cross-decoder verification: every generated code used in verification tests must be recovered
  exactly by both jsQR and zxing-wasm (new test-only devDependency, MIT).

## [0.9.0] — 2026-12-16

### Added

- OmniQR CLI (`@omniqr/cli`): `omniqr encode <payload>` to SVG or PNG (error-correction levels,
  PNG size, output path) and `omniqr decode <image.png>` to recover the encoded text with the
  independent jsQR decoder. Fully local; 22 tests including PNG round-trips and CLI
  end-to-end runs. See ADR 0003 for packaging and codec choices.
- Multi-frame web UI ("Frames" tab): split text into multiple QR frames with selectable parity
  count, preview and export every frame as SVG, copy the raw frame texts, and reassemble a payload
  from pasted frame texts with parity recovery of lost frames.
- Core `encodeDataToFrameStrings()` primitive exposing the base64url frame texts used by the UI.
- File transfer web UI ("Files" tab): split a small file (up to 256 KB in the UI) into integrity-
  checked QR codes with optional compression, and reassemble the exact file from pasted frame
  texts with SHA-256 verification and a safe download name.
- `scripts/verify.ps1`: local verification gate that mirrors CI step-for-step and stops at the
  first failure with a non-zero exit code, so truncated or interleaved output can never mask a
  failed check.
- Footer version string corrected to the current release.

### Fixed

- Binary encoding now reports the post-compression chunk count in every frame header. Previously a
  compressible multi-chunk file produced fewer chunks than the header claimed, and reassembly
  rejected its own output. Covered by a new regression test.
- Web download helper satisfies the strict `BlobPart` typing (plain `ArrayBuffer`-backed copy) so
  type checking passes on all supported Node/TypeScript combinations.

### Changed

- Upgraded `@noble/hashes` from 1.8.2 to 2.5.0 (security-dependency group). Subpath imports
  updated to the v2 module paths (`@noble/hashes/argon2.js`, `@noble/hashes/utils.js`); all
  OmniQR Secure tests pass with the new version.

### Planned

- PDF export.
- Readability assessment across independent decoders.
- Transform testing (resize, JPEG, blur, perspective, cropping).
- Colour codes.
- Fountain/erasure-code evaluation (RaptorQ, RFC 6330).
- CLI and SDK packages.

## [0.8.0] — 2026-12-16

### Added

- Multi-frame QR encoding core: split arbitrary data into multiple QR frames (`OMQM` magic prefix,
  v1 frame format) so large payloads can be distributed across several scannable codes.
- XOR parity frames for erasure recovery: with P parity frames, up to P missing or damaged data
  frames can be reconstructed.
- Per-frame CRC32 integrity verification; tampered frames are detected and rejected.
- Core primitives `encodeDataToQrMatrices()` and `decodeFramesToData()` with comprehensive tests,
  including single-frame, multi-frame, parity recovery, and rejection of inconsistent frames.
- Frame serialization primitives `serializeMultiFrame()`/`deserializeMultiFrame()` (renamed
  exports of the binary frame helpers to `serializeBinaryFrame()`/`deserializeBinaryFrame()` to
  avoid name collisions).

### Security

- All encoding and decoding happens locally in the browser; no payload data is transmitted.
- Frames are validated for consistent totals, contiguous indices, and CRC32 before reassembly.
- Recovery is bounded by the configured parity count; excessive frame loss fails closed.

## [0.7.0] — 2026-12-16

### Added

- OmniQR Binary: universal binary support for encoding arbitrary files into one or more QR codes.
- Versioned framed payload format (`omniqrsec:`-style `OMQB` magic prefix, v1 envelope) with per-chunk framing.
- Streaming compression/decompression using browser's CompressionStream/DecompressionStream.
- Chunked payload splitting with per-chunk SHA-256 integrity verification and file-level integrity check.
- Binary encode primitive: `encodeFileToQrMatrices()` converts any file into one or more QR matrices.
- Binary decode primitive: `decodeFrameFromText()` recovers a frame from a QR-decoded string; `reassembleChunks()` rebuilds the original file.
- Web-safe base64url encoding/decoding for QR-compatible text representation.
- File metadata (name, size, type, last modified) embedded in first chunk.
- Core tests for frame serialization, chunking, reassembly, tamper detection, and multi-file scenarios.

### Security

- All encoding/decoding happens locally in the browser; no file data is transmitted.
- File integrity verified via SHA-256 at both chunk and file level.
- Tampered chunks are detected and rejected.
- File size capped at 100 MB (configurable) to prevent memory exhaustion.
- Chunk count capped at 1000 to prevent excessive QR codes.

## [0.6.0] — 2026-12-16

### Added

- OmniQR Canvas core: artistic QR generation with embedded image compositing.
- Image mask calculation with corner radius, scale, offset, and opacity controls.
- Image configuration validation with safe scale limits per error correction level.
- Canvas-based image compositing pipeline (QR matrix → raster → composite → readability check).
- Readability verification using independent jsQR decoder.
- Web UI form: image upload, scale/offset/rotation/opacity controls, error correction selection.
- Core tests for mask calculation, scale validation, and QR matrix generation.
- Web test coverage for artistic form interactions.

### Security

- Artistic image compositing happens entirely in the browser; no image data is transmitted.
- Readability is verified before presenting the code to the user.
- Images larger than 5 MB are rejected to prevent memory exhaustion.

## [0.5.0] — 2026-12-16

### Added

- OmniQR Secure: password-protected encrypted QR codes with AES-256-GCM authenticated encryption.
- Argon2id password-based key derivation (t=3, m=64MiB, p=4) in the browser.
- Versioned encrypted payload format (`omniqrsec:` prefix, v1 envelope) with random salt and nonce.
- Secure content mode in the generator with password entry, confirmation, and visibility toggle.
- Encrypted payload indicator and safe decoder integration in the scan view.
- Core encryption primitives (`encryptString`, `decryptString`, `encryptPayload`, `decryptPayload`) with comprehensive tests.
- Wrong-password and tamper detection (authentication tag verification fails closed).
- Password visibility toggle in the encryption form.

### Security

- All encryption/decryption happens locally in the browser; no password or plaintext leaves the device.
- Wrong-password attempts fail closed with no information leakage.
- Tampered ciphertext is detected via AES-GCM authentication tag verification.
- Argon2id parameters use memory-hard settings (64 MiB) to resist brute-force attacks.
- Encrypted payloads are clearly marked and never mistaken for plain QR content.

## [0.4.0] — 2026-12-16

### Added

- Local history with IndexedDB: persistent storage of generated and scanned QR codes.
- History view with search, filtering by mode/tags/source, favourite marking, and bulk actions
  (delete, tag, favourite).
- Privacy-preserving retention controls: configurable time-based and count-based auto-deletion
  with favourite protection.
- Settings panel: theme (light/dark/system), default error correction, export size/format,
  payload inspector visibility, export confirmation.
- Settings and history import/export as JSON.
- Core storage primitives (`addHistoryEntry`, `queryHistory`, `bulkDeleteHistory`, etc.) with
  comprehensive tests.
- History modal with search, filters, pagination, and bulk action menu.
- Settings modal with live preview of changes and import/export.

### Security

- All history and settings stored locally in IndexedDB; no data leaves the browser.
- Retention policy respects favourite protection; never auto-deletes favourites.
- Settings import validates and filters keys; ignores unknown fields.

## [0.3.0] — 2026-12-16

### Added

- QR code scanning from uploaded images (PNG, JPEG, WebP, GIF, BMP up to 20 MB).
- QR code scanning from clipboard images.
- Live camera scanning with rear/environment camera preference.
- Safe decoded-content presentation: payload schema detection (link, Wi-Fi, contact, event, email,
  SMS, phone, location, text) with raw text display and copy button.
- Core decode primitive (`decodeClassicQr`) with independent jsQR decoder, inversion support,
  and input validation.
- Web scan adapters (`decodeImageFile`, `decodeVideoFrame`) with pixel scaling and canvas reuse.
- Scan modal with accessible mode selector (file, clipboard, camera), loading states, and error
  messages that never leak field values.
- Core tests for decode round-trips, inversion, blank images, and dimension validation.
- Web tests for scan view components (pending — integration tests for full flows).

### Security

- All scanning happens locally in the browser; no image is uploaded or leaves the device.
- Decoded content is never auto-opened, executed, or sent anywhere.
- Camera permission is explicitly requested; fallback to image upload is always available.
- Error messages for camera/clipboard failures are generic and do not leak system details.

## [0.2.0] — 2026-12-16

### Added

- Structured Wi-Fi, contact (vCard 3.0), email, SMS, phone, location, and calendar presets.
- Framework-independent payload builders with validation, escaping, and UTF-8-safe line folding.
- Payload inspector for viewing the exact content before export.
- Clear error states and warnings for sensitive fields such as Wi-Fi passwords.
- Core tests for exact payloads, escaping, folding, validation, and independent jsQR round-trips.
- Web tests for preset forms, validation messages, and mode switching.
- Structured preset format documentation.

### Security

- Structured presets remain plain, unencrypted QR content; the UI says so.
- Wi-Fi passwords and contact details are explicitly described as readable by anyone who scans the
  code.
- Validation messages never echo the entered field value.

## [0.1.0] — 2026-12-16

### Added

- Local-first React and TypeScript web application.
- Text and URL input with live Classic QR preview.
- Error-correction levels L, M, Q, and H.
- PNG export at 512, 1024, and 2048 px, plus SVG export.
- Framework-independent core package for matrix generation, SVG rendering, and raster output.
- Independent jsQR round-trip tests and finder-pattern checks.
- Responsive light/dark interface and keyboard-accessible controls.
- Initial architecture, threat model, protocol note, decision records, governance, and roadmap.
- CI workflow for formatting, linting, type checking, tests, and production build.

### Security

- No content uploads, analytics, accounts, or server dependency.
- SVG metadata does not include the encoded payload.
- Render colours are restricted to validated hex values; SVG text is escaped.
