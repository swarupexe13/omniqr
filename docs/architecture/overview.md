# Architecture overview

## Context

Phase 1A and the structured-preset and scanning parts of Phase 1B form a static, local-first web
application. It creates standard QR codes from text, links, or structured preset forms, and it
scans standard QR codes from uploaded images, the clipboard, or a live camera. It renders previews,
exports PNG or SVG, and presents decoded content safely. It has no server, database, account system,
analytics, or network API.

The architecture intentionally leaves room for later encryption, image encoding, and transfer
features without pretending those components exist today.

## Current structure

```text
┌──────────────────────────────────────────────────────────────┐
│ apps/web                                                    │
│ React 19 · TypeScript · Vite · Tailwind CSS                 │
│                                                              │
│  input / validation ──► live preview ──► PNG or SVG export  │
│  uploaded image / clipboard / camera ──► decode ──► payload  │
│                              │                               │
│                              ▼                               │
│                    @omniqr/core API                         │
└──────────────────────────────┬───────────────────────────────┘
                               │
┌──────────────────────────────▼───────────────────────────────┐
│ packages/core                                               │
│ framework-independent TypeScript                            │
│                                                              │
│  createClassicQr() → matrix                                 │
│  decodeClassicQr() → text                                   │
│  createQrLayout() / buildQrPath() / renderQrSvg()           │
│  rasterizeQr() → RGBA buffer                                │
│                                                              │
│  qrcode (MIT) supplies the standards-compliant QR encoder.  │
│  jsQR (Apache-2.0) supplies the independent QR decoder.     │
└──────────────────────────────────────────────────────────────┘

Browser-only at runtime. No application backend.
```

### Frontend boundary

`apps/web` owns interaction state, accessibility, previews, downloads, scan adapters, and
user-facing limitations. It does not implement QR error correction, masking, bitstream layout, or
the decode algorithm.

### Core boundary

`packages/core` is pure TypeScript with a narrow API. It owns:

- Validation of payload length and rendering options.
- Structured payload builders for Wi-Fi, vCard contacts, email, SMS, phone, geo coordinates, and
  calendar events, including escaping and UTF-8-safe line folding.
- Matrix generation via `qrcode`.
- SVG generation with escaped text and colour validation.
- Exact-size raster generation.
- Standard QR decoding via `jsQR` on RGBA pixels.

The core has no React import and no DOM requirement for generation, SVG, raster, or decode output.
Browser canvas/Blob APIs and clipboard/media devices remain in the web application.

### Dependency boundary

The QR algorithm is not reimplemented. `qrcode` is a mature MIT-licensed encoder. `jsQR` is an
independent Apache-2.0 decoder used for both production decoding and automated round-trip tests.
See [ADR 0002](../decisions/0002-classic-qr-stack.md).

## Data flow

### Generation (unchanged)

1. The user types or pastes content, or fills a structured preset form.
2. The web app builds the exact payload string (preset builders live in the core) and sends it to
   `createClassicQr()`.
3. The core encodes it as a standard QR matrix without an OmniQR wrapper.
4. The web app renders the matrix as an inline SVG preview using the same geometry as exports.
5. On an explicit download action, the core produces either a standalone SVG or an RGBA raster that
   the browser encodes as PNG.
6. No content is persisted or transmitted in this phase.

### Scanning (new)

1. The user opens the scan modal and chooses an input source: uploaded image, clipboard, or live
   camera.
2. The web app reads the image or video frame into an off-screen canvas, scaling to a maximum
   dimension (1600 px for images, 1280 px for camera).
3. The canvas pixels are passed to `decodeClassicQr()` in the core, which runs `jsQR` with
   inversion attempts.
4. If a payload is found, it is returned verbatim. The web app labels it with a schema hint
   (link, Wi-Fi, contact, event, email, SMS, phone, location, or text) and shows the raw text.
5. The user may copy the raw text or choose “Use this code” to pass it to the generator view.
6. No image, frame, or decoded payload leaves the browser tab.

## Key constraints

- A standard QR has finite capacity. The UI surfaces the encoder error rather than truncating data.
- A minimum four-module quiet zone is enforced by the core.
- Exports use a validated near-black foreground on white by default for scanner reliability.
- Payloads are not written into SVG metadata.
- Structured presets are ordinary QR text, not encrypted; Wi-Fi passwords and contact details are
  visible to anyone who scans the code.
- No auto-opening, execution, or network action follows generation.

## Planned evolution

Future features remain in the same modular monolith until demonstrated complexity justifies a
separate service:

```text
core/input        binary streams and format detection
core/compression  streaming compression with resource limits
core/encryption   versioned authenticated encryption envelope
core/protocol     shared payload framing and integrity metadata
encoders/*        classic, secure, artistic, image, chromatic, animated
decoders/*        format-specific verification and scanning
storage/*         local IndexedDB history and retention policy
transport/*       resumable/local-network transfer
apps/web          user interface and capability detection
```

These are design directions, not existing modules. Do not create empty folders to imply otherwise.

The protocol must distinguish clearly between:

- Data physically embedded in one code.
- Data split across frames or an image container.
- A reference/invitation to a network transfer.

## Reliability strategy

- Unit and integration tests, including independent decode verification.
- Strict TypeScript and a framework-free core.
- Repeatable CI (format, lint, typecheck, tests, build).
- Future property, fuzz, malformed-input, transform, accessibility, and cross-browser suites.
- No scannability claim without testing the exported artifact.
