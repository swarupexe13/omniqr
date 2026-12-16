# OmniQR

**Any data. One visual language.**

OmniQR is a local-first platform for turning digital information into reliable visual codes. The
long-term goal is broader than a QR generator: standard, encrypted, artistic, image-based,
colour, animated, and network-assisted modes should share one carefully designed encoding system.

The project is being built in phases. Only features that work and are tested are presented as
available.

## Current status

**Phase 1A, 1B, 1C, 2, 3 (OmniQR Canvas core), 4 (binary core), and the multi-frame core of
Phase 5 are complete.**

- Enter text or a URL and get a live, standards-compliant QR code.
- Build Wi-Fi, contact, email, SMS, phone, location, and calendar payloads through validated forms.
  They produce ordinary scanner-readable QR content, not a private OmniQR format.
- Scan QR codes from uploaded images, the clipboard, or a live camera feed — all locally in the
  browser.
- Browse, search, filter, tag, and bulk-manage a local history of generated and scanned codes.
- Configure defaults for theme, error correction, export size/format, and history retention.
- Import/export settings and history as JSON.
- Create password-protected encrypted QR codes using AES-256-GCM and Argon2id key derivation.
- Decrypt encrypted payloads locally with wrong-password detection and tamper evidence.
- Create artistic QR codes with embedded imagery using canvas compositing.
- Encode arbitrary files into one or more QR codes with streaming compression, chunking, framing,
  and integrity verification (SHA-256).
- Split text into multiple QR frames with XOR parity erasure recovery, then reassemble them from
  pasted frame texts — including recovery of lost frames (Frames tab).
- Split a small file into integrity-checked QR codes with compression and rebuild the exact file
  from pasted frame texts (Files tab).
- Bulk-generate QR codes from a CSV file and download them as one ZIP with a manifest (Bulk tab).
- Inspect the exact encoded payload before exporting.
- Choose error correction from L, M, Q, or H.
- Download a PNG at 512, 1024, or 2048 px.
- Download a vector SVG for print.
- Download a vector PDF (A4, crisp modules at any print size).
- Everything is generated locally in the browser. There is no account, analytics, upload, or
  server dependency.
- Generated matrices are round-trip tested with independent QR decoders (jsQR and zxing-wasm), and
  measured under resize, blur, threshold, inversion, crop, and brightness transforms.
- Light and dark interfaces, keyboard-accessible controls, and a responsive layout are included.

### Not implemented yet

Invisible-image encoding, colour codes, animated transfer, JPEG/perspective transform testing, and
multi-file directory support are **not** available. They are planned and documented in
[ROADMAP.md](ROADMAP.md), not mocked in the interface.

> **Naming note:** OmniQR is a working name. Unrelated commercial products use the same name
> (for example, `omniqr.app` and `omniqr.in`). This project is not affiliated with them. Public
> package and trademark use will be resolved before publishing SDKs. See
> [the initial research log](docs/research/phase-0-initial-research.md).

## Quick start

Requirements: Node.js 22.12 or newer, npm 10 or newer.

```bash
git clone https://github.com/swarupexe13/omniqr.git
cd omniqr
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

### CLI

The `@omniqr/cli` package provides the same encoding and independent decoding on the command
line. Everything runs locally; no content leaves your machine.

```bash
npm run build -w @omniqr/cli

# Encode to SVG (stdout) or PNG (file)
node packages/cli/dist/cli.js encode "https://example.com" --out qr.svg
node packages/cli/dist/cli.js encode "https://example.com" --format png --ec H --size 1024 --out qr.png

# Decode the first QR code in a PNG image
node packages/cli/dist/cli.js decode qr.png

# Split text into multiple QR frames (with parity recovery codes)
node packages/cli/dist/cli.js frames encode "large payload…" --out-dir frames --parity 2
node packages/cli/dist/cli.js frames decode frames/frames.txt

# Bulk-generate one QR code per CSV row
node packages/cli/dist/cli.js bulk links.csv --out-dir codes --column 0 --name-column 1
```

## Validation

```bash
npm run check
```

This runs formatting checks, ESLint, TypeScript checks, unit and integration tests, and a
production build. The current suite is 268 automated tests: 164 in the core package, 62 in the web
application, and 42 in the CLI package. Exported PNGs for both a plain link and a Wi-Fi preset were additionally decoded with
OpenCV's independent QR detector in a real browser session; these are one-off manual checks, not yet
CI tests. Individual commands:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Repository layout

```text
apps/web/          React + TypeScript application and browser tests
packages/core/     Framework-independent QR encoding and rendering primitives
packages/cli/      Command-line interface (encode to SVG/PNG, decode from PNG)
docs/              Architecture, security, protocol notes, decisions, research
scripts/           Local verification tooling
.github/workflows/ Continuous integration
```

The encoding core does not import React, browser UI, or a server framework. The first version is a
modular monolith with no backend; a backend will only be added where a feature genuinely requires
it.

## Security and privacy

- Classic QR content is encoded in the browser and is not sent anywhere by this application.
- Exported SVG files do not contain the payload in metadata, titles, descriptions, or comments.
- Untrusted colours and SVG metadata are validated or escaped.
- No secrets belong in this repository or in generated history.
- This project has **not** received a security audit. Do not describe it as audited.

See [SECURITY.md](SECURITY.md) and the [initial threat model](docs/security/threat-model.md).

## Design principles

1. Be explicit about limits. A single QR code cannot hold gigabytes.
2. Prefer open standards and proven libraries over custom cryptography or custom QR encoders.
3. Keep routine processing local and bounded.
4. Make the simple path simple; make advanced controls discoverable, not overwhelming.
5. Never present a mock result, a fake success state, or an unverified scannability claim.

## Documentation

- [Architecture](docs/architecture/overview.md)
- [Classic QR mode specification](docs/specifications/classic-qr-mode.md)
- [Structured preset payload notes](docs/specifications/structured-presets.md)
- [QR scanning specification](docs/specifications/scanning.md)
- [Multi-frame protocol (`OMQM` v1)](docs/specifications/multi-frame-protocol.md)
- [Binary transfer protocol (`OMQB` v1)](docs/specifications/binary-transfer-protocol.md)
- [Threat model](docs/security/threat-model.md)
- [Architectural decisions](docs/decisions/)
- [Research log](docs/research/phase-0-initial-research.md)
- [Contributing](CONTRIBUTING.md)
- [Roadmap](ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Governance](GOVERNANCE.md)

## License

Apache License 2.0. See [LICENSE](LICENSE). Dependencies are checked for compatible licenses before
adoption; details are recorded in the research log and decision records.
