# Known limitations

This document lists what the redesigned OmniQR web application deliberately does **not** do, what
has not yet been verified on real hardware, and the caveats behind the measured results. It is
the honest counterpart to the feature list in the [README](../README.md) and
[ROADMAP](../ROADMAP.md).

## 1. Scope of this build

- **No public deployment or hosted service.** The app is a static client-side build plus a
  framework-independent core package. Nothing has been deployed or published. Mode A
  (smartphone unlock links) requires the user to host the built static `unlock.html` at an HTTPS
  address they control; the project does not provide or deploy an unlock host. A local Vite dev
  server is available for local use only.
- **Local-first only.** There is no account, cloud sync, analytics, telemetry, or server API.
  History and settings stay in the browser's local storage (IndexedDB, plus a theme mirror in
  `localStorage`); clearing site data deletes them, and there is no cross-device sync.
- **Physical-device behaviour is unverified.** Automated tests drive headless desktop Chromium
  and Edge, plus happy-dom unit tests. Real phone cameras, Safari/iOS, Firefox, Google Lens and
  other third-party scanner apps, printed codes, and screen readers have **not** been tested on
  physical devices. Browser/OS camera permission flows and autofocus/exposure behaviour vary by
  device.
- **Docker is not verified locally.** The self-hosted image build and smoke test run in CI only;
  the development machine has no Docker daemon.
- **No independent security audit.** The Secure mode uses standard primitives (Argon2id,
  AES-256-GCM) through `@noble/hashes` and the Web Crypto API, with local tests, but the project
  has not received an independent cryptographic or security audit and must not be described as
  audited.

## 2. Features intentionally not offered (not simulated)

These are **not** present in the interface; no mock controls, fake results, or placeholder modes
are shown for them:

- **Colour QR encoding / high-capacity colour codes.** Only the ISO/IEC 18004 black-and-white
  matrix is generated. Stage accent swatches, cyan labels, and UI colours are **decorative
  interface colour only** — they do not encode data, do not increase capacity, and never affect
  exports. The research review in
  [`docs/research/phase-5-colour-codes.md`](research/phase-5-colour-codes.md) explains why colour
  encoding is gated on stronger evidence and a decoder design.
- **Image-research modes** such as invisible-image data encoding, ImageVault/photo containers, a
  custom image decoder, AI image generation, or "hide a file in a picture" modes. OmniQR Canvas
  only performs real cover-image artistic QR compositing with protected QR modules and decode
  verification. Nothing in the Canvas workspace claims research modes exist.
- **Colour/data capacity claims beyond ISO byte capacity.** The capacity meter reports exact
  UTF-8 byte capacity of standard QR versions 1–40 at L/M/Q/H, and refuses over-capacity content
  without truncation.
- **Animated file export (APNG/GIF)** and animated scanning; the Frames workspace exports a ZIP
  of PNG frame images for external tools only, and its transfer view shows embedded/pasted frame
  data, not live animated streaming.
- **Network-assisted or large-file transfer.** File transfer embeds integrity-checked chunks
  inside standard QR codes up to the 256 KB UI limit. There is no peer-to-peer/WebRTC transport,
  resumable network transfer, external "reference" QR pointing to a file host, or fabricated
  transfer speed/ETA. The progress panel reports only derived encode completion, payload
  coverage, and per-frame SHA-256 integrity — all data is embedded in the codes themselves.
- **Thousands-of-files/directory transfer, multi-file folder support, fountain codes.** v1 uses
  chunked frames with SHA-256 integrity and XOR parity for multi-frame text; large-scale
  fountain/RaptorQ codes remain future research.

## 3. 3D visualization and design-system caveats

- **CSS 3D + Canvas 2D, not WebGL.** The stage renders a real texture on a CSS 3D slab. There are
  no physically based materials, real-time shadows, refraction, or per-module 3D geometry, and no
  WebGL dependency is added. See
  [`docs/evaluation/redesign-3d-visualization.md`](evaluation/redesign-3d-visualization.md).
- **Browsers without CSS 3D transforms or Canvas 2D** get a flattened composition. If 2D canvas
  context creation fails, the stage falls back to an SVG rendering of the real matrix (classic
  codes) or a text pointer to the flat scan proof (artistic rasters). The flat scan copy and
  exports never depend on the 3D stage.
- **Texture resolution is bounded** (640 px normal, 440 px low-power, independent of DPR) to cap
  cost. In large fullscreen views on high-DPI displays the slab can look softer than the vector
  flat preview; exports are always rendered at the selected 512/1024/2048 px or vector quality.
- **Stage decoration never affects scannability.** Accent colours, lighting, tilt, and compare
  view are decorative; every PNG/SVG/PDF export is flat and black-and-white and is verified
  before download. Stage visuals are not a substitute for testing a printed or on-screen code
  with the scanner you intend to use.
- **Low-power detection is heuristic.** The stage treats coarse pointers, ≤4 logical cores, or
  ≤4 GB reported device memory as low power and uses the reduced texture budget and shorter
  reveal. Browsers that do not expose `deviceMemory` (e.g. Firefox/Safari) rely on the other
  signals.
- **Reduced motion** removes the slab float and the progressive assembly; the matrix appears at
  once. The reset/fullscreen transitions collapse to near-instant. This is intentional.
- **Light theme** shares the dark visualization chamber by design; the chamber is not re-themed
  to a light surface because the black/white QR texture and glow are tuned for the dark stage.
- **Fullscreen** uses the Fullscreen API where available and a fixed-position CSS fallback
  otherwise. Embedded/iframe contexts or strict permissions policies may block real fullscreen,
  in which case the fallback applies.

## 4. Performance measurement caveats

Measured numbers and methodology are in
[`docs/evaluation/redesign-performance.md`](evaluation/redesign-performance.md). Keep in mind:

- Results come from **one machine** with headless Chromium 159 over **loopback** at 1440×900,
  DPR 1 (12 logical threads reported). They are not field data, Lighthouse scores, or mobile
  benchmarks.
- Input → preview timings are sampled across animation frames, so values are quantised to the
  frame rate and include encode plus independent decode verification.
- Memory figures are single `performance.memory` snapshots (initial load and after one
  generation); no long-session leak or stress profile has been run.
- High-DPR and low-end mobile rendering, CSS `backdrop-filter`/blur cost on weak GPUs, and
  Safari/Firefox performance have not been measured.
- The shared production chunk includes the pre-existing QR encoder, decoder, Argon2id, and
  transfer code; the 3D stage adds no new JS library. Fonts add three same-origin `woff2` files
  (~111 kB fetched for a Latin UI).

## 5. Security and scanner limitations

- **Mode A requires hosting.** Unlock links validate HTTPS (loopback is warned about) and put
  only the ciphertext envelope in the URL fragment; the static `unlock.html` must be reachable
  at that URL. There is no hosted unlock page, no revocation, no server-enforced rate limit, and
  no way to recall a printed code.
- **Offline password security depends on password strength.** Argon2id parameters (t=3,
  m=64 MiB, p=4) raise the cost of guessing, but weak passwords remain guessable by anyone who
  obtains the QR payload. The UI shows honest strength feedback and scanner compatibility notes
  (ordinary cameras display Mode B ciphertext as opaque text).
- **Scanner scope.** In-browser scanning decodes PNG/JPEG/WebP/GIF/BMP uploads (≤20 MB, resized
  to ≤1600 px for decoding), clipboard images, and a live camera feed where `getUserMedia` is
  available in a secure context. There is no native app, no continuous background scanning, and
  no simulated detection. Decoded URLs are never auto-opened; encrypted results require the
  password to unlock and decrypted text is not written to history.
- **Argon2id/AES run on the main thread** in the browser (via `@noble/hashes` / Web Crypto), so
  encryption/unlock and large artistic composites can briefly block interaction on slow devices.
  No Web Worker offload is implemented.
- **Artistic QR readability is verified in software, not guaranteed in the physical world.**
  Generation and exports are independently decoded before being offered, but print quality,
  lighting, camera angle, and cover-image contrast can still affect real scans.

## 6. Accessibility verification limits

- Automated axe-core audits (WCAG A/AA rules) pass across the application, dialogs, stage, and
  unlock page, and keyboard behaviour is covered by tests. **Manual testing with real screen
  readers and assistive technology (NVDA, VoiceOver, TalkBack) has not been performed**, and the
  WCAG 2.2 AA target has not been independently audited.
- Automated rules catch missing labels, ARIA misuse, duplicate landmarks, contrast failures
  covered by the ruleset, etc., but cannot fully validate reading order, focus management
  nuance, or comprehension.
- Mobile layout is verified in headless browsers at 390×844 with no horizontal overflow, not on
  physical touch devices.

## 7. Known deliberate UI behaviours

- Keyboard shortcuts `Alt+S`, `Alt+M`, `Alt+F`, `Alt+B`, `Alt+H`, `Alt+G` open workspace tools
  and `Alt+K` opens the shortcut sheet; `Escape` closes the open dialog. Other tool shortcuts are
  ignored while a dialog is open so a modal cannot be silently replaced. Some browsers or
  operating systems reserve `Alt` combinations; the sidebar stays the primary navigation.
- History rename/label and bulk tag edits use `prompt()`/`confirm()` for destructive or free-text
  actions; these are native browser dialogs and are not restyled. Renaming changes only the
  optional label and never rewrites the stored payload.
- The History import/export sub-dialog is a nested modal above the History dialog; closing it
  returns to History. Bulk selection is cleared after actions that modify the selection.
- Favourite and scanned indicators in History are shown as labelled images/badges, not colour
  dots alone.
