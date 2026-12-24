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
- **Local-first only.** No OmniQR server, analytics, telemetry, or server API exists. History,
  settings, the optional local profile, and the encrypted vault record stay in the browser's
  IndexedDB; theme, plain-text draft, and onboarding flags use `localStorage`, and cloud auth
  keeps its session and PKCE verifier in browser storage. Clearing site data deletes local data,
  and there is no cross-device sync. Optional cloud sign-in is only a client adapter to a
  user-configured Supabase project and does not upload or back up anything.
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
- **Camera recognition of hidden photo codes.** [Photo codes](specifications/photo-code.md) are
  for digital image files. They store text or a link. Arbitrary photo file containers, AI
  image generation and reliable recovery after editing are outside this feature.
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
- **Cloud sync, cloud backup, collections/folders, templates, and hosted dashboards.** None are
  implemented. Signing in only creates a cloud auth session on this device; it never uploads
  history, settings, the local profile, or the vault, and the dialog states that cloud sync is
  not enabled. No mock sync status or fake upload is shown.
- **Hosted accounts, billing, SMS one-time codes, social sign-in beyond Google, and realtime
  collaboration.** Only email-code and Google PKCE sign-in through an optional Supabase project
  are wired, and only when both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present at
  build time. No Supabase project, SMTP service, or Google OAuth client is included.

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

## 6. Local account, vault, draft, and cloud-auth limits

- **The local profile is not an account.** It is a display name (trimmed, 1–60 characters) kept
  in this browser's IndexedDB only; it grants no identity, ownership, or recovery capability.
  Nothing on this device verifies who created it.
- **The private vault is an encrypted snapshot, not live sync or a full backup system.** Saving
  snapshots the current history, settings, and local profile into one ciphertext envelope. Later
  changes are not reflected until the vault is saved again (replacing it re-encrypts the current
  library with the new passphrase). Restoring applies the snapshot's settings and profile and
  inserts snapshot history entries whose IDs are not already present; it skips existing IDs and
  does not delete newer history. Replacing a vault does not ask for the old passphrase; anyone
  with access to this unlocked browser session can overwrite the stored vault. **There is no
  passphrase recovery**, no key rotation beyond re-encrypting into a new vault, no per-entry
  selective restore, and no independent audit of this vault workflow.
- **Deleting or importing vaults.** The optional "remove plain-text history after saving"
  checkbox clears local history only after the encrypted snapshot is stored. Deleting a vault
  leaves history and settings untouched. Exported `omniqr-vault-backup` JSON contains the
  ciphertext envelope and metadata (`entryCount`, timestamps) but never the passphrase;
  importing a backup replaces the locally stored vault record after schema validation.
- **Data export is plain text for non-vault data.** `omniqr-local-export` JSON includes history,
  settings, and the display name in readable form plus the encrypted vault record; store and
  share it accordingly. **Erase local data** deletes both IndexedDB stores (history and
  settings, which also holds profile and vault) and the local draft, onboarding state, and
  cloud session in this origin, and resets app state to defaults. It cannot reach other
  browsers, profiles, devices, backups, or a cloud auth account.
- **Plain-text drafts use unencrypted `localStorage`.** Only the text content mode autosaves a
  draft (`omniqr-draft-v1`); structured, artistic, and secure forms do not. Drafts are
  origin-local, last-write-wins across tabs, survive reloads, and can be discarded explicitly;
  sensitive text should not be left in an unattended browser profile. When storage is
  unavailable, drafting fails silently while editing still works in memory.
- **Onboarding is a dismissible local notice.** Dismissal is stored in `localStorage`; clearing
  site data shows it again. It is not an account setup wizard and does not track completion.
- **Cloud sign-in is optional and unverified against a live project.** Without both build-time
  Supabase env vars, no cloud controls are offered and the dialog says "Not configured".
  When configured, only email one-time-code and Google OAuth PKCE flows over Supabase GoTrue
  REST endpoints are implemented (no Supabase SDK, password login, magic link, SMS, or other
  providers). Email delivery depends on the project's SMTP setup; Google callbacks require the
  site/redirect URL to be allow-listed in that project; HTTPS is required except for loopback
  development URLs. Automated tests exercise the adapter against mocked HTTP responses and
  stubbed browser navigation, **not a real Supabase project, inbox, or Google OAuth consent
  screen**. PKCE verifiers live in `sessionStorage` for up to ten minutes; session tokens live
  in `localStorage` until sign-out, local data erase, or expiry rejection. Signing out clears
  the local session and calls the logout endpoint when possible; it does not delete the cloud
  auth user, and no account-deletion flow is provided.

## 7. Accessibility verification limits

- Automated axe-core audits (WCAG A/AA rules) pass across the application, dialogs, stage, and
  unlock page, and keyboard behaviour is covered by tests. **Manual testing with real screen
  readers and assistive technology (NVDA, VoiceOver, TalkBack) has not been performed**, and the
  WCAG 2.2 AA target has not been independently audited.
- Automated rules catch missing labels, ARIA misuse, duplicate landmarks, contrast failures
  covered by the ruleset, etc., but cannot fully validate reading order, focus management
  nuance, or comprehension.
- Mobile layout is verified in headless browsers at 390×844 with no horizontal overflow, not on
  physical touch devices.

## 8. Known deliberate UI behaviours

- Keyboard shortcuts `Alt+S`, `Alt+M`, `Alt+F`, `Alt+B`, `Alt+H`, `Alt+A`, `Alt+G` open workspace
  tools and `Alt+K` opens the shortcut sheet; `Escape` closes the open dialog. Other tool
  shortcuts are ignored while a dialog is open so a modal cannot be silently replaced. Some
  browsers or operating systems reserve `Alt` combinations; the sidebar stays the primary
  navigation.
- History rename/label and bulk tag edits use `prompt()`/`confirm()` for destructive or free-text
  actions; these are native browser dialogs and are not restyled. Renaming changes only the
  optional label and never rewrites the stored payload.
- The History import/export sub-dialog is a nested modal above the History dialog; closing it
  returns to History. Bulk selection is cleared after actions that modify the selection.
- Favourite and scanned indicators in History are shown as labelled images/badges, not colour
  dots alone.
