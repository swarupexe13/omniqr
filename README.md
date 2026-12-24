# OmniQR

**Any data. One visual language.**

OmniQR is a local-first platform for turning digital information into reliable visual codes. The
long-term goal is broader than a QR generator: standard, encrypted, artistic, image-based,
colour, animated, and network-assisted modes should share one carefully designed encoding system.

The project is being built in phases. Only features that work and are tested are presented as
available.

## QR Cards

Open **Make a QR card** or visit `/cards.html` to create a 1080 × 1350 PNG with a custom
caption and five colour options. Cards supports English, Hindi, Spanish, Portuguese, French
and Arabic. The full studio remains in English. A style link shares only the colour and
language. The PNG contains the actual QR payload and caption, so share it intentionally.

See [global delivery](docs/global-delivery.md) for CDN setup, the initial transfer budgets,
a local container check and a traffic model for ten million visits per day.

## Add a QR to a photo

Choose **Add a QR to a photo → Phone camera**. Enter a link or note, select a picture
and choose **Create photo code**. **Corner QR** keeps the full picture with a visible
QR in the selected corner. **Photo blend** mixes the centre crop with the QR pattern.
Ordinary QR readers need a visible pattern. Test the saved image on the intended phone.

For a normal-looking photo choose **Hidden · OmniQR only**. The recipient opens the
image in **OmniQR → Scan → Upload image**. Ordinary camera apps cannot read this mode.
It provides no secrecy or sender authentication. See [format and limits](docs/specifications/photo-code.md).

## Store an image or file in a QR

Choose **Store an image or file** (Alt+F) and pick an image. **Phone camera · One QR**
encodes a small, lossy thumbnail in a link. Scan and tap the link to open the picture in
the browser. The URL fragment contains the encoded file. Anyone with the link can read it.
Use a trusted HTTPS deployment of this build with `/image.html` reachable by the recipient.
Localhost links only work on the computer serving them. No photo upload is needed.
For a full-resolution photo already hosted online, put its HTTPS link in the main text editor.

**Offline thumbnail** produces a single OmniQR frame. **Original** preserves files up
to 1 MiB across one or more codes. A standard camera can show raw text for these formats.
OmniQR Scan previews single-frame images, including existing codes. Use **Files → Reassemble**
with all PNG codes for a multi-frame transfer. Unzip first if needed.

## Account, vault and local data

Open **Account** in the workspace rail or press `Alt+A` for the local-first **Account & vault**
dialog. No account or network connection is required for any of it:

- **Local profile:** an optional display name kept only in this browser's IndexedDB. It is not an
  online identity and is never uploaded.
- **Private vault:** encrypts a snapshot of local history, settings, and the local profile with a
  passphrase using Argon2id + AES-256-GCM, stored as a ciphertext envelope in IndexedDB. You can
  unlock and restore it into the library (existing history IDs are skipped, settings/profile are
  applied), lock it, replace it, delete it, export an encrypted backup JSON, or import one. You
  may remove plain-text history when saving so it remains only inside the vault. **There is no
  passphrase recovery:** a lost passphrase means the vault cannot be decrypted.
- **Your data:** export a JSON copy of local history, settings, profile, and encrypted vault
  record, or erase all local OmniQR data from this browser. Erasing deletes IndexedDB stores, the
  saved draft, onboarding state, and the local cloud session; it does not delete a cloud auth
  account. Exported history and profile JSON are not encrypted.
- **Draft and onboarding:** plain-text studio content autosaves to `localStorage`
  (`omniqr-draft-v1`) with a restore notice and **Discard draft** action; structured, artistic,
  and secure forms are not drafted. A dismissible first-run notice is stored locally.

### Optional cloud sign-in (no cloud sync)

Cloud sign-in is **not configured by default**, and the dialog says **Not configured**. A
Supabase Auth adapter activates only when both build-time environment variables are set:

```bash
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<public anon key>
```

When configured, the dialog supports email one-time-code sign-in and Google OAuth with PKCE via
Supabase's REST endpoints (`/auth/v1/otp`, `/auth/v1/verify`, `/auth/v1/token`,
`/auth/v1/logout`), plus session refresh and local sign-out. Configure the site URL/redirect URL
in your Supabase project for Google callbacks. **Signing in does not upload, back up, or sync
history, settings, the vault, or profile:** cloud sync is not implemented. No Supabase project,
SMTP service, or OAuth client is included, and live identity flows have not been verified
against a real project in this repository. See [known limitations](docs/known-limitations.md).

## Current status

**Phases 1A–1C, 2, 3, 4, 5 (multi-frame core), 7 (CLI, bulk, self-hosted Docker build), the
post-0.12 reliability audit, the Spatial Encoding Studio UI redesign, and the local-first
account/vault/data foundations are implemented as described below.**

- A redesigned **Spatial Encoding Studio** interface: compact workspace rail, left input/config
  panel (`01 / Content`, `02 / Recovery`, Generate, Download), and a large interactive preview
  stage on the right. The stage renders the **real generated matrix** on a CSS 3D slab using a
  Canvas 2D texture — drag or arrow keys to orbit, sliders for horizontal/vertical tilt and
  lighting, decorative stage accents, reset/fullscreen, and a brief real-data assembly animation
  — beside a flat, scan-ready "Scan copy" proof dock. Stage visuals are decorative: every export
  stays flat, black-and-white, and independently decoded. Flat, compare (original artwork vs
  verified QR), reduced-motion, low-power, offscreen-pause, and missing-canvas fallbacks are
  built in. See [design system](docs/design-system.md) and
  [3D visualization evaluation](docs/evaluation/redesign-3d-visualization.md).
- Self-hosted variable fonts (Space Grotesk display, Inter UI, JetBrains Mono technical),
  designed dark and light themes, and a CSS-first token system. The scanner, Secure unlock page,
  OmniQR Canvas workspace, history library (real thumbnails, grid/list, search, filters, bulk
  actions, rename, export/import), settings, file transfer, multi-frame, and bulk generation
  views were rebuilt in the same language; existing accessible names, behaviours, and exports
  are preserved.
- Keyboard shortcuts: `Alt+S / M / F / B / H / A / G` open the workspace tools (Scan,
  Multi-frame, File transfer, Bulk, History, Account & vault, Settings), `Alt+K` opens the
  shortcut sheet, and `Esc` closes the open dialog.
- Enter text or a URL and get a live, standards-compliant QR code encoded as UTF-8 bytes with the
  smallest fitting version 1–40. A live byte-capacity bar reports usage, exact limits, and
  remedies; over-capacity content is never truncated or silently generated.
- Build Wi-Fi, contact, email, SMS, phone, location, and calendar payloads through validated
  forms. Calendar events produce complete RFC 5545 `VCALENDAR`/`VEVENT` iCalendar with live
  preview and an identical downloadable `.ics`. These produce ordinary scanner-readable QR
  content, not a private OmniQR format.
- Scan QR codes from uploaded images, the clipboard, or a live camera feed — all locally in the
  browser. Password-protected payloads show an unlock panel (wrong/empty/malformed errors,
  local decryption) instead of raw text only.
- Create password-protected encrypted QR codes using AES-256-GCM and Argon2id in two explicit
  modes: **Mode A smartphone link** (HTTPS OmniQR unlock page with ciphertext in the URL
  fragment, never the password/plaintext) and **Mode B offline encrypted** (decrypted by
  OmniQR's own scanner; ordinary cameras show ciphertext as expected). A static `/unlock.html`
  page handles fragments and pasted envelopes.
- Create artistic QR codes by uploading a local cover image (PNG/JPEG/WebP, CPU-only
  compositing), choosing presets/scale/offset/opacity and an optional password; every rendered
  candidate and export is decode-verified, with automatic readable fallbacks reported honestly.
- Browse, search, filter, tag, and bulk-manage local history of generated and scanned codes.
  Decrypted outputs are not written to history; encrypted ciphertext/link is recorded instead.
- Configure defaults for theme, error correction, export size/format, and the Secure unlock page
  URL; settings apply live. Importing settings/history validates records and skips unsupported
  modes/formats.
- Encode arbitrary files into one or more QR codes with streaming compression, chunking, framing,
  and integrity verification (SHA-256).
- Split text into multiple QR frames with XOR parity erasure recovery, then reassemble them from
  pasted frame texts — including recovery of lost frames (Frames tab).
- Split a small file into integrity-checked QR codes with compression and rebuild the exact file
  from pasted frame texts (Files tab).
- Bulk-generate QR codes from a CSV file and download them as one ZIP with a manifest (Bulk tab).
- Inspect the exact encoded payload before exporting.
- Choose error correction from L, M, Q, or H.
- Download a PNG at 512, 1024, or 2048 px, a vector SVG for print, or an A4 vector PDF (lazy
  loaded).
- Local browser profile, passphrase-encrypted vault snapshot with restore and encrypted
  backup/import, local data export/erase, plain-text draft restore, and one-time onboarding are
  available from the **Account & vault** dialog (`Alt+A`). Optional Supabase sign-in stays
  unconfigured unless build-time env vars are provided and never uploads library data.
- Everything is generated locally in the browser. There is no OmniQR server, analytics, upload,
  or server dependency, and all local features work without signing in. Mode A requires you to
  host the built static `unlock.html` at the HTTPS address you configure; the project does not
  deploy it for you.
- Generated matrices are round-trip tested with independent QR decoders (`jsQR` and
  `zxing-wasm`), and exported files are checked by real-browser E2E with the independent
  ZXing-C++ decoder.
- Colour accents in the UI and stage are decorative only. Colour QR encoding/capacity is **not
  offered** and image-research modes are not simulated; see
  [known limitations](docs/known-limitations.md) and the
  [colour-code research note](docs/research/phase-5-colour-codes.md).
- Light and dark interfaces, keyboard-accessible controls, reduced-motion support, and a
  responsive layout (desktop rail → single-column mobile workflow) are included.
- Install OmniQR as a home-screen app from supported browsers. On iPhone and iPad, the app
  explains the Safari Share → Add to Home Screen steps.

### Not implemented yet

Colour codes, animated transfer, perspective-corrected photo scanning, multi-file directory
support, cloud sync/backup, collections/folders, templates, and hosted accounts are **not**
available. They are planned and documented in [ROADMAP.md](ROADMAP.md), not mocked in the
interface. Optional cloud sign-in only authenticates a session on this device and does not
upload data. No hosted unlock service, server-enforced rate limits, or cloud account deletion
exist, and the project has not received an independent security audit. Colour accents in the UI
and 3D stage are decorative only and never encode data or change exports. Measurement
conditions, device-testing gaps, and other caveats are listed in
[known limitations](docs/known-limitations.md).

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
production build. The current suite is **558 automated tests**: 260 in the core package, 256 in
the web application, and 42 in the CLI package, including local vault/profile encryption and
storage tests, Account & vault UI flows, draft/onboarding behaviour, and mocked-HTTP cloud-auth
adapter tests. A separate real-browser E2E suite
(`python e2e/run_e2e.py`) starts the Vite dev server and drives headless Chromium through 30
behaviour checks (capacity, event/ICS, Secure Mode A/B, artistic upload/export, history,
settings, mobile layout) plus a clean-console check (31 checks in total); exported PNG/SVG
rasters are decoded with the independent ZXing-C++ decoder (`e2e/decode_png.mjs`). It also passes
on Microsoft Edge via
`python e2e/run_e2e.py --channel msedge`. E2E requires Python Playwright and the repo
dependencies; it is not part of the minimal `verify.ps1` gate. Measured production-build
performance is reproducible with `python e2e/measure_perf.py` (see
[measured performance](docs/evaluation/redesign-performance.md)); numbers and caveats are in
[known limitations](docs/known-limitations.md). Individual commands:

```bash
npm test
npm run typecheck
npm run lint
npm run build
python e2e/run_e2e.py
python e2e/run_e2e.py --channel msedge
python e2e/measure_perf.py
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
- Password-protected QR content and local vault snapshots are encrypted locally with AES-256-GCM
  - Argon2id. Mode A unlock links carry only the ciphertext envelope in the URL fragment;
    passwords, vault passphrases, and plaintext never enter the URL, and decrypted plaintext is
    not written to history. There is no server-enforced rate limit, vault passphrase recovery, or
    independent security audit yet.
- Exported local data JSON includes plain-text history, settings, and display name; vault backup
  JSON and vault records contain only the encrypted envelope. Treat exported files accordingly.
- Optional cloud sign-in, when configured, sends only auth requests to the configured Supabase
  project; it does not upload library data. Cloud session tokens are kept in browser storage.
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
- [Calendar event (RFC 5545 iCalendar) specification](docs/specifications/icalendar-event.md)
- [Artistic QR specification](docs/specifications/artistic-qr.md)
- [OmniQR Secure and unlock links specification](docs/specifications/secure-unlock.md)
- [QR scanning specification](docs/specifications/scanning.md)
- [Multi-frame protocol (`OMQM` v1)](docs/specifications/multi-frame-protocol.md)
- [Binary transfer protocol (`OMQB` v1)](docs/specifications/binary-transfer-protocol.md)
- [Threat model](docs/security/threat-model.md)
- [Design system — Spatial Encoding Studio](docs/design-system.md)
- [3D visualization evaluation](docs/evaluation/redesign-3d-visualization.md)
- [Measured performance of the redesign](docs/evaluation/redesign-performance.md)
- [Known limitations](docs/known-limitations.md)
- [Architectural decisions](docs/decisions/)
- [Research log](docs/research/phase-0-initial-research.md)
- [Contributing](CONTRIBUTING.md)
- [Roadmap](ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Governance](GOVERNANCE.md)

## License

Apache License 2.0. See [LICENSE](LICENSE). Dependencies are checked for compatible licenses before
adoption; details are recorded in the research log and decision records.
