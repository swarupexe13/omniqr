# Architecture overview

## Context

OmniQR is a local-first web application backed by a framework-independent TypeScript core. It
creates standard QR codes (plain, structured presets, RFC 5545 events, optional OmniQR Secure
envelopes, and artistically embedded cover images) and scans standard QR codes from uploaded
images, the clipboard, or a live camera. It renders previews, exports PNG/SVG/PDF, records local
history, and presents decoded content safely. It has no OmniQR server, database, analytics, or
network API, and all local features work without an account. An optional client-side Supabase
Auth adapter (email one-time code and Google PKCE sign-in) activates only when build-time
Supabase settings are provided and does not upload or sync any library data.

Mode A unlock links point to a static `/unlock.html` page that users can host themselves. That
page is part of the static web build and decrypts fragments locally; it requires no backend.

## Current structure

```text
┌──────────────────────────────────────────────────────────────────────┐
│ apps/web                                                             │
│ React 19 · TypeScript · Vite · Tailwind CSS                          │
│                                                                      │
│  forms / validation ─► shared core pipeline ─► verified preview       │
│  cover image decode  ─► core artistic render  ─► PNG/SVG/PDF export   │
│  secure builder      ─► core Mode A/B logic   ─► /unlock.html page    │
│  upload / clipboard / camera ─► core decode ─► classify ─► unlock UI  │
│  export/use actions  ─► IndexedDB history, settings, profile & vault │
│  account & vault UI  ─► optional Supabase Auth REST (unconfigured)    │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────────┐
│ packages/core — framework-independent TypeScript                     │
│                                                                      │
│  capacity.ts   exact byte capacities (versions 1–40 × L/M/Q/H)       │
│  classic.ts    forced UTF-8 byte-mode encoding, version selection   │
│  payloads.ts   Wi-Fi/vCard/mailto/SMS/phone/geo + RFC 5545 events    │
│  secure.ts     AES-256-GCM + Argon2id envelope, Mode A URL parsing   │
│  artistic.ts   pure-TS RGBA compositing + protected-module mask      │
│  pipeline.ts   classify, encodeQr, generateQrPipeline, verification  │
│  render/raster/SVG/PDF-ready matrix, decode via jsQR                 │
│  storage.ts    IndexedDB history/settings/profile/vault schema        │
│  vault.ts      Argon2id + AES-256-GCM vault snapshot create/unlock    │
│  multi-frame/binary/archive/ZIP/CSV primitives                       │
└──────────────────────────────────────────────────────────────────────┘
```

Browser-only APIs (canvas, Blob/downloads, file inputs, clipboard, camera, service worker) stay
in `apps/web`. The core has no React import and can run in Node/browser tests; only randomness
uses platform CSPRNG APIs.

### Frontend boundary

`apps/web` owns interaction state, accessibility, previews, downloads, scan adapters, image
decode/encode, local persistence wiring, and user-facing limitations. It does not reimplement
QR encoding, error correction, masking, payload serialization, cryptographic envelopes, or the
decode algorithm.

### Core boundary

`packages/core` owns:

- Exact capacity analysis (`analyzeQrCapacity`) and version selection.
- Forced UTF-8 byte-mode matrix generation via `qrcode`.
- Validated structured payload builders including RFC 5545 iCalendar events with CRLF and
  UTF-8-safe 75-octet folding.
- Versioned OmniQR Secure envelope creation/parsing/decryption and Mode A unlock-link
  construction/validation.
- Pure-TypeScript artistic compositing over RGBA buffers, protected-pattern masks, fallback
  candidates, and independent `jsQR` verification.
- Shared payload classification and compatibility labels.
- Shared generation pipeline: validation → optional encryption → capacity → encoding/rendering →
  independent decode verification.
- SVG/raster generation, decode via `jsQR`, local storage schema, and multi-frame/binary/ZIP/CSV
  primitives.

### Dependency boundary

The QR algorithm is not reimplemented. `qrcode` (MIT) is the encoder; `jsQR` (Apache-2.0) is the
independent decoder used for production scanning and verification; `@noble/hashes` (MIT) provides
Argon2id and CSPRNG bytes; Web Crypto provides AES-256-GCM; `jsPDF` (MIT) is lazy-loaded for PDF
export; `zxing-wasm` is a test-only dev dependency and the E2E decoder. See
[ADR 0002](../decisions/0002-classic-qr-stack.md) and
[ADR 0004](../decisions/0004-pdf-export.md).

## Data flows

### Generation pipeline

1. The user enters text or fills a structured preset; the web layer validates form state and
   builds the exact payload via core builders.
2. Secure payloads encrypt the plaintext (with deterministic over-capacity preflight before
   Argon2id). Mode A links wrap the envelope in an HTTPS URL fragment.
3. Core capacity analysis predicts exact UTF-8 byte usage, version, overflow, and alternative
   recovery levels. The UI shows a live capacity meter; over-capacity content fails without
   generation or truncation.
4. `encodeQr` / `generateQrPipeline` produces a matrix (or verified artistic raster),
   rasterises it, and independently decodes the rendered pixels with `jsQR`, requiring exact
   payload equality before showing a preview.
5. On explicit export, the web app re-renders at the chosen size and verifies again; PNG, SVG,
   or PDF bytes are produced locally. Event `.ics` download uses the same exact payload.
6. Successful exports and scanner uses are recorded locally in IndexedDB (encrypted payloads store
   ciphertext/link, not decrypted plaintext).

### Scanning and unlock

1. The scan dialog accepts an uploaded image, clipboard image, or live camera frame, bounding
   dimensions before passing RGBA pixels to core `decodeClassicQr()` (`jsQR` with inversion
   attempts).
2. `classifyPayload()` labels plain links/presets/text, Mode A unlock links, and Mode B
   `omniqrsec:` envelopes.
3. Standard payloads show raw text and schema label; secure payloads show an unlock panel and
   decrypt locally only after password submission. Plaintext/errors are rendered as text, never
   executed or auto-opened.
4. `/unlock.html` reads a `#v1.` fragment locally or accepts a pasted envelope/unlock link and
   uses the same core decryptor. Fragments are not sent in HTTP requests.
5. History records the scanned payload (or scanned ciphertext/link for decrypted results).

## Key constraints

- A standard QR has finite capacity; the UI explains exact limits and never truncates.
- A minimum four-module quiet zone is enforced by the core.
- Exports use validated near-black foreground on white by default for scanner reliability.
- Payloads are not written into SVG metadata; exported artistic SVG embeds only the verified
  raster.
- Structured presets are ordinary QR text, not encrypted; Wi-Fi passwords and contact details
  are visible to anyone who scans the code. Encryption must be chosen explicitly.
- Mode A requires a user-controlled HTTPS origin; no backend is bundled or deployed.
- No auto-opening, execution, or network action follows generation or scanning.

## Planned evolution

Future features remain in the same modular monolith until demonstrated complexity justifies a
separate service:

```text
core/input        binary streams and format detection
core/compression  streaming compression with resource limits
core/encryption   versioned authenticated encryption envelope (implemented v1)
core/protocol     shared payload framing and integrity metadata
encoders/*        classic, secure, artistic, image, chromatic, animated
decoders/*        format-specific verification and scanning
storage/*         local IndexedDB history and retention policy (implemented)
transport/*       resumable/local-network transfer
apps/web          user interface and capability detection
```

[Photo codes](../specifications/photo-code.md) are a browser-side image watermark for text.
General file containers and colour/animated formats remain research topics. The protocol must continue to distinguish clearly between data physically
embedded in one code, data split across frames/containers, and a reference/invitation to a
network transfer.

## Reliability strategy

- Unit, integration, and web tests including independent decode verification and dual-decoder
  round-trips (`jsQR` + `zxing-wasm` in tests).
- Real-browser E2E (`e2e/run_e2e.py`) with independent ZXing-C++ PNG decoding of exported files.
- Strict TypeScript and a framework-free core.
- Repeatable local gate (`scripts/verify.ps1`) and CI: format, lint, typecheck, tests, build,
  production-dependency audit.
- No scannability, security-audit, or cross-device claim without testing the exported artifact.
