# Roadmap

OmniQR is developed in phases. Dates are deliberately omitted: reliability and verified behaviour
matter more than shipping an unvalidated feature on a schedule. Each phase must leave the previous
one stable.

## Phase 0 — Foundations

- [x] Initial workspace and environment inspection
- [x] Initial naming-conflict check
- [x] Dependency and license evaluation for the first slice
- [x] Initial architecture and repository layout
- [x] Initial threat model
- [x] Classic QR mode specification
- [x] CI for formatting, linting, typing, tests, and build
- [ ] Broader standards and prior-art review (ongoing)
- [ ] Independent security review (before any security-audit claim)

## Phase 1 — Functional classic application

### 1A — Classic QR foundation

- [x] Text and URL input
- [x] Live preview
- [x] Error-correction controls
- [x] PNG export at three sizes
- [x] SVG export
- [x] Local-only generation
- [x] Independent decoding test
- [x] Responsive light/dark interface

### 1B — Everyday formats and scanning

- [x] Wi-Fi, contact/vCard, email, SMS, telephone, calendar, and location presets
- [x] Structured-input validation
- [x] Uploaded-image QR decoding
- [x] Clipboard and drag-and-drop images
- [x] Live camera scanning where the browser supports it
- [x] Safe decoded-content presentation and URL confirmation
- [x] PDF export (vector A4 PDF via jsPDF; geometry verified in tests)

### 1C — Local library and settings

- [x] Local history with IndexedDB
- [x] Search, filters, tags, favourites, and bulk actions
- [x] Privacy-preserving retention controls
- [x] Settings for theme, defaults, and export preferences
- [x] Import/export of non-sensitive settings
- [x] Automated accessibility audit (axe-core WCAG A/AA rules over the main views and modals)
- [ ] Cross-browser and manual assistive-technology test pass

## Phase 2 — OmniQR Secure

- [x] Versioned encrypted payload format (`omniqrsec:` prefix, v1 envelope)
- [x] AES-256-GCM authenticated encryption
- [x] Argon2id password key derivation in the browser (t=3, m=64MiB, p=4)
- [x] Explicit offline protection model (no server, no unlock limits)
- [x] Secure local decoder with wrong-password and tamper tests
- [x] Password visibility toggle in encryption form
- [x] Two explicit protection modes: Mode A smartphone HTTPS unlock link with ciphertext-only
      fragment + static `/unlock.html`, and Mode B offline encrypted payload
- [x] Scanner unlock UI and unlock page for envelopes/unlock links (wrong-password, empty,
      malformed, tampered, Unicode handling)
- [x] Threat-model and protocol specification update
- [ ] Independent cryptographic review and published test vectors
- [ ] Unlock limits only where a real server can enforce them

## Phase 3 — OmniQR Canvas

- [x] Artistic QR generation with user imagery (core algorithm + UI form)
- [x] Readability assessment across independent decoders (jsQR + zxing-wasm cross-verification)
- [x] Transform testing: resize, blur, threshold, inversion, cropping, brightness (measured
      survival boundaries recorded in `packages/core/test/readability.test.ts`)
- [ ] Transform testing: JPEG and perspective distortion (needs codec/camera simulation support)
- [x] CPU-first image integration (local cover-image upload, pure-TS compositing, protected
      patterns/quiet zone, automatic readable fallbacks, verified PNG/SVG/PDF exports)
- [x] Experimental photo codes for digital images with verified PNG and optional JPEG exports
- [ ] Dedicated decoder for any custom image format
- [x] Honest compatibility labels and measured limits
- [ ] Physical camera/print compatibility matrix (requires real-device testing)

Invisible image data under lossy compression or camera capture is a research problem, not a promise.
It will not be labelled production-ready without reproducible evidence.

## Phase 4 — Universal binary support

- [x] Arbitrary file streams with bounded memory
- [x] Metadata and filename preservation
- [x] Streaming compression and decompression limits
- [x] Integrity verification
- [ ] ImageVault research for lossless digital image containers
- [ ] Multi-file and folder support with safe path handling

## Phase 5 — Advanced visual encoding

- [x] Colour barcode research (prior-art review in `docs/research/phase-5-colour-codes.md`)
- [ ] Colour mode protocol design and implementation (gated on the research evidence bar)
- [x] Multi-frame QR with missing-frame recovery (core library: `OMQM` frame format, XOR parity
      erasure recovery, CRC32 per frame)
- [x] Fountain/erasure-code evaluation including RaptorQ/RFC 6330
      (`docs/research/phase-5-fountain-codes.md`; decision: keep XOR parity for v1, revisit at
      Phase 6)
- [x] Image-sequence export (Frames tab: ZIP of PNG frames, ready for any animation tool)
- [ ] Animated-file export (APNG/GIF — needs a codec decision and playback verification)
- [ ] Cross-device decoding benchmarks

## Phase 6 — Large-file transfer

- [ ] Resumable local-network transfer
- [ ] Optional peer-to-peer/WebRTC transfer
- [ ] Encrypted transfer and capability URLs
- [ ] Streaming I/O and temporary-file lifecycle
- [ ] 1 MB to 1 GB tests, then 10 GB+ where hardware permits
- [ ] Clear distinction between embedded data and transfer invitations

## Phase 7 — Ecosystem

- [x] CLI (`encode`/`decode`, `frames encode`/`decode` with parity recovery, `bulk` from CSV —
      fully local)
- [x] Versioned protocol docs (multi-frame `OMQM` v1 and binary `OMQB` v1 specifications)
- [ ] Developer API docs and published package interfaces
- [ ] TypeScript SDK and WebAssembly package
- [x] PWA/offline installation (manifest, icons, production service worker)
- [x] Self-hosted Docker image (two-stage build + hardened nginx; built and smoke-tested in CI
      on every push; nothing is published or deployed)
- [ ] Optional desktop and mobile shells
- [x] Bulk generation from CSV (CLI `bulk` command and the web "Bulk" tab with ZIP download)
- [ ] Optional dynamic/editable QR service

## Phase 8 — Long-term research

- [ ] Adaptive colour encoding
- [ ] Automated, robust readability assessment
- [ ] Hybrid visual/network transfer
- [ ] Public reproducible benchmarks
- [ ] Interoperability test suites
- [ ] Independent academic and security review

## Reliability audit (post-0.12.0)

- [x] Exact UTF-8 byte capacity across versions 1–40 with live UI meter, overflow guidance,
      recovery-level remedy, and multi-frame handoff
- [x] Shared core pipeline (validation → optional encryption → capacity → encoding/rendering →
      independent decode verification) and honest compatibility labels
- [x] Complete RFC 5545 iCalendar events with live preview and identical `.ics` download
- [x] Real artistic QR pipeline with verified exports and scanner compatibility
- [x] Real-browser Chromium E2E (`e2e/run_e2e.py`) with independent ZXing-C++ export decoding
- [ ] Physical-device tests (iPhone/Android cameras, Google Lens, Safari/Firefox/Edge mobile,
      printed samples) — require the user's hardware
- [ ] Canvas/ImageVault research for lossless digital image containers remains future research

## Interface redesign — Spatial Encoding Studio (post-0.12.0)

- [x] Design system: CSS-first tokens, dark flagship + light theme, self-hosted Space Grotesk /
      Inter / JetBrains Mono variable fonts, documented in `docs/design-system.md`
- [x] Workspace shell redesign: compact rail navigation, input/config panel, preview stage with
      export actions, responsive single-column mobile workflow
- [x] Interactive 3D real-matrix QR stage (CSS 3D + Canvas 2D, no WebGL): drag/keyboard tilt,
      lighting/accent/reset/fullscreen controls, assembly animation, flat mode, artistic
      before/after compare, scan-ready flat proof dock, low-power/reduced-motion/offscreen/canvas
      fallbacks
- [x] OmniQR Canvas workspace for existing artistic QR (upload/drag-drop, presets/blending,
      before/after compare, measured readability, optional encryption, verified exports)
- [x] Scanner, OmniQR Secure forms + `/unlock.html`, history library, settings, file transfer,
      multi-frame, and bulk views rebuilt in the new design language
- [x] History visuals: real QR thumbnails, grid/list layouts, mode/status/protection indicators,
      rename label, bulk actions, import/export dialog, honest empty states
- [x] Keyboard shortcuts + shortcut sheet; axe-core audits extended (populated history + bulk
      menu, 3D/flat stage); history/file-transfer/QrStage/App tests added
- [x] Measured production-build performance (`e2e/measure_perf.py`) recorded in
      `docs/evaluation/redesign-performance.md`; technical evaluation in
      `docs/evaluation/redesign-3d-visualization.md`
- [x] Known limitations documented (colour QR and image-research modes not offered, local-only
      build, performance/test caveats) in `docs/known-limitations.md`
- [x] Real-browser E2E passes on Chromium and Microsoft Edge (31 checks, including the
      clean-console check)
- [ ] Physical-device visual/performance/assistive-technology verification (phones, Safari,
      Firefox mobile, screen readers) — requires real devices
- [ ] Optional hosted unlock page for Mode A smartphone links — requires explicit deployment
      approval and hosting

## Product evolution — local-first account foundations (post-redesign)

- [x] Local browser profile (display name) in the existing IndexedDB settings store, with
      validation and remove action
- [x] Private encrypted vault snapshot (history, settings, profile) using Argon2id +
      AES-256-GCM: create/replace, optional removal of plain-text history after vault save,
      unlock/lock, restore with existing-ID skipping, delete, and encrypted backup JSON
      export/import
- [x] **Account & vault** workspace dialog (rail + `Alt+A`): local profile, vault state and
      actions, optional cloud account status, and local data export/erase
- [x] Local data export (`omniqr-local-export` v1) and erase-all-local-data (history, settings,
      profile, vault, draft, onboarding state, local cloud session)
- [x] Plain-text studio draft autosave with restore notice and discard; one-time dismissible
      onboarding notice
- [x] Dependency-free Supabase Auth REST adapter (email one-time code, Google OAuth PKCE,
      session refresh, local sign-out) gated on build-time `VITE_SUPABASE_URL` and
      `VITE_SUPABASE_ANON_KEY`, with an honest "Not configured" state and explicit "signing in
      does not upload your library" copy
- [x] Tests: core vault/profile storage, cloud-auth adapter against mocked HTTP, draft/onboarding
      helpers, AccountView flows, App shortcuts/draft/onboarding integration, and axe-core audit
      for the Account & vault dialog
- [ ] Verify the cloud auth adapter against a real Supabase project (email delivery and Google
      OAuth redirect allow-list require real credentials)
- [ ] Cloud sync/backup of history, settings, profile, or vault — **not implemented**; signing in
      never uploads or syncs data
- [ ] Account dashboard, collections/folders, templates library, and cross-device vault views
- [ ] Cloud-side account deletion and data controls
- [ ] Dynamic/editable QR, analytics, native packaging, and full interface localisation

## Non-goals and constraints

- No proprietary cryptography.
- No mandatory account, cloud upload, paid API, GPU, or closed service for core functionality.
- No claim that arbitrary data fits in one conventional QR code.
- No automatic execution of decoded content.
- No public deployment or package release without explicit approval.
