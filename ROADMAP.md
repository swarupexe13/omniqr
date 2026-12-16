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
- [x] Threat-model update and cryptographic review
- [ ] Unlock limits only where a real server can enforce them

## Phase 3 — OmniQR Canvas

- [x] Artistic QR generation with user imagery (core algorithm + UI form)
- [x] Readability assessment across independent decoders (jsQR + zxing-wasm cross-verification)
- [x] Transform testing: resize, blur, threshold, inversion, cropping, brightness (measured
      survival boundaries recorded in `packages/core/test/readability.test.ts`)
- [ ] Transform testing: JPEG and perspective distortion (needs codec/camera simulation support)
- [ ] CPU-first image integration
- [ ] Experimental invisible-image encoding research
- [ ] Dedicated decoder for any custom image format
- [ ] Honest compatibility labels and measured limits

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
- [ ] PWA/offline installation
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

## Non-goals and constraints

- No proprietary cryptography.
- No mandatory account, cloud upload, paid API, GPU, or closed service for core functionality.
- No claim that arbitrary data fits in one conventional QR code.
- No automatic execution of decoded content.
- No public deployment or package release without explicit approval.
