# Threat model

Status: living document, updated 2026-12-17. This is an early design artifact, not evidence of a
security audit.

## Scope

This revision covers the implemented local-first web application and its dependencies: Classic QR
generation and export (PNG/SVG/PDF), structured presets including RFC 5545 calendar events, QR
scanning from uploaded images/clipboard/live camera, IndexedDB history, settings, PWA service
worker, artistic QR with local cover-image embedding, and OmniQR Secure payloads in both Mode B
(offline encrypted) and Mode A (smartphone unlock link + static `/unlock.html` page). Multi-frame
and binary/file-transfer tools, bulk generation, and the CLI are also part of the repository.

There is no OmniQR backend, account system, analytics, or cloud upload. Any HTTPS origin used for
Mode A unlock links is hosted and controlled by the user; the project does not deploy one.

## Assets

- Content the user enters, including text, URLs, structured fields, and calendar details.
- Encryption passwords and decrypted plaintext.
- Wi-Fi credentials, contact details, calendar details, and organizer information entered into
  structured presets.
- Cover images chosen for artistic QR embedding.
- Images uploaded or pasted for scanning, and live camera frames (which may show private
  surroundings or codes).
- Exported QR images and files (PNG, SVG, PDF, `.ics`, ZIP, etc.).
- Local browser storage: IndexedDB history and settings, plus service-worker caches.
- Mobile unlock-page URL configuration.
- The user's browser, local data, and device resources.
- Project integrity: source, releases, CI, and the dependency supply chain.

## Trust boundaries

1. **User input → browser DOM.** All input is untrusted, including pasted Unicode, extremely long
   strings, calendar fields, clipboard content, and image files.
2. **Uploaded cover/scan image → browser image decoder/canvas.** Files are untrusted; dimensions
   and byte sizes are bounded before/while decoding.
3. **Core rendering → exported PNG/SVG/PDF/ICS.** Payload text and colours cross into files and
   markup; SVG metadata is fixed/escaped and `.ics` values are escaped and folded.
4. **Generated files → recipient/scanner.** Exported files are untrusted input to other software.
5. **Scanner input → decoder.** Images, clipboard blobs, camera frames, and pasted envelopes are
   untrusted external input passed to `jsQR`, parsing, and decryption code.
6. **Scanner/unlock output → user actions.** Decoded URLs, payloads, and plaintext must never cause
   automatic actions.
7. **Encrypted envelope / unlock link → local decryptor.** Ciphertext, salts, nonces, tags, and
   fragments are untrusted until authenticated by AES-256-GCM.
8. **Static unlock page + fragment → browser memory.** The `#v1.` fragment is read client-side;
   requests to the configured origin must not include it.
9. **Application → dependencies.** npm packages execute at build/runtime.
10. **Local persistence.** IndexedDB history/settings and Cache Storage hold user data on the
    device; service workers serve cached app shell assets.
11. **Future server/network → local data.** Uploads and transfer invitations require explicit
    consent and authentication; not present today.

## Current threats and controls

| Threat                                                  | Relevance | Controls                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Oversized input causing CPU/memory exhaustion           | Present   | Classic QR uses exact UTF-8 byte capacity analysis and rejects overflow before encoding/export; encrypted requests are capacity-preflighted before Argon2id; no truncation; scan images bounded (20 MB, 1600 px); camera frames bounded (1280 px); cover images capped at 5 MB and downscaled to 512 px; history import/export validated                                                                                      |
| Malicious markup in SVG/PDF/ICS                         | Present   | SVG metadata is fixed/generic and XML-escaped; colours restricted to validated hex; payload not embedded in SVG metadata; calendar values escape backslashes, commas, semicolons, newlines; URL schemes validated; folded lines cannot inject new properties                                                                                                                                                                  |
| XSS through rendered content                            | Low       | React escapes text; no `dangerouslySetInnerHTML`; decoded text and decrypted plaintext render as text inside `<pre>`/text nodes; no HTML or script execution                                                                                                                                                                                                                                                                  |
| Accidental upload of content                            | Present   | No OmniQR network calls, accounts, analytics, or backend; generation, encryption, scanning, history, and artistic compositing run locally. Mode A navigation occurs only when the user scans/opens a link; the static unlock page decrypts locally and sends no fetch containing the fragment                                                                                                                                 |
| Plaintext/password leakage through Mode A URL or logs   | Present   | Mode A URL fragment carries only `v1.<base64url envelope>` (ciphertext, salt, nonce, tag); plaintext and password never enter URLs; browser fragments are not sent in HTTP requests (asserted in E2E); generator/scanner history stores ciphertext/link, not decrypted plaintext; UI copy and tests avoid logging secrets; errors are payload-free                                                                            |
| Weak encryption, nonce reuse, or tampering              | Present   | AES-256-GCM authenticated encryption with fresh CSPRNG 16-byte salt and 12-byte nonce per encryption; Argon2id (`t=3`, 64 MiB, `p=4`) key derivation via `@noble/hashes`; 16-byte tag; malformed/unsupported/empty-password/authentication failures are distinct and fail closed without plaintext; no home-grown cryptography                                                                                                |
| Offline password guessing / no server rate limits       | Present   | Documented limitation for both modes; there is no server to enforce throttling; Argon2id raises per-guess cost; users are told strong unique passwords are required; no recovery mechanism exists                                                                                                                                                                                                                             |
| Misleading encryption/security claims                   | Present   | UI distinguishes standard, unlock-link, and OmniQR-only payloads; Mode B plainly warns ordinary cameras show ciphertext; Mode A warns about loopback-only URLs; README/threat model state no security audit and no server-enforced limits; docs label remaining research                                                                                                                                                      |
| Unlock-page origin trust / availability                 | Present   | Only HTTPS remote origins accepted; loopback HTTP is allowed solely for local testing with a visible warning; no deployment/upload by the app; origin integrity, TLS, and hosting are user responsibilities. The static unlock page processes fragments locally. Users who host it elsewhere must ensure the built page is actually served                                                                                    |
| Phishing/malware encoded by a user                      | Present   | App creates user-requested codes only; it does not endorse destinations; scanner shows raw text and label and never auto-opens links or executes content; the user must explicitly choose "Use this code"                                                                                                                                                                                                                     |
| Malformed image/cover/decoder crash                     | Present   | Image type/size validation; browser decoders handle untrusted bytes; canvas dimensions bounded; `jsQR` and parsing failures show user-safe errors; artistic generation fails closed if verification fails                                                                                                                                                                                                                     |
| Artwork destroys scannability / creates a false success | Present   | Protected finder/separator/timing/alignment/format/version modules and quiet zone are never overwritten; every artistic candidate is decoded with `jsQR` and must equal the exact payload; automatic smaller-scale/higher-recovery fallbacks are disclosed; if none verifies, `ARTISTIC_FAILED` is thrown and nothing is exported; export re-renders and re-verifies; E2E decodes exported PNG/SVG/PDF rasters with ZXing-C++ |
| Secret leakage in local history                         | Present   | History is local IndexedDB only; encrypted generator exports store the envelope/link; scanner decrypted results store the scanned ciphertext/link instead of plaintext. Ordinary (unencrypted) payloads are stored as entered/scanned by design and disclosed; history can be cleared/retention-configured; imports are validated and unknown modes/formats skipped                                                           |
| Sensitive structured fields exposed                     | Present   | Explicit Wi-Fi/contact/calendar warnings; exact payload inspector; no confidentiality claim for standard content; no persistence beyond local history                                                                                                                                                                                                                                                                         |
| Injection via structured field values                   | Present   | Wi-Fi/vCard/iCalendar escaping, percent-encoded mailto parameters, validated organizer URL/email, CR/LF injection rejection, React text rendering, exact-output tests                                                                                                                                                                                                                                                         |
| Invalid structured data producing a code                | Present   | Required-field checks, time-range and DST-gap validation, organizer/URL checks; builders fail closed with user-safe messages; no partial payload is encoded or exported                                                                                                                                                                                                                                                       |
| Auto-execution of decoded content                       | Present   | Scanner shows text; links/files are never auto-opened; calendar data is not auto-imported; "Use this code" requires explicit user action; unlock page requires explicit password submission and shows plaintext only after authentication                                                                                                                                                                                     |
| Camera/microphone access without consent                | Present   | Camera is started only on explicit live-camera mode selection; browser prompts for permission; fallback to file/clipboard upload always available; stream stopped on mode switch/unmount                                                                                                                                                                                                                                      |
| Clipboard content leakage                               | Present   | Clipboard read/write occurs only on explicit user actions; failures show guidance; no background polling; images never leave the tab                                                                                                                                                                                                                                                                                          |
| Download filename/format confusion                      | Present   | Fixed filenames (`omniqr-classic.*`, `omniqr-artistic.*`, `omniqr-event.ics`, etc.) and MIME types; no arbitrary filename from payload; ICS uses `text/calendar;charset=utf-8`                                                                                                                                                                                                                                                |
| Service-worker stale content / cache poisoning          | Present   | Service worker registered only in production builds; same-origin assets only; cache version bumped (v2) and `/unlock.html` precached; navigation falls back appropriately; no payload/ciphertext cached by the worker                                                                                                                                                                                                         |
| Resource exhaustion from repeated scans                 | Present   | Scan loop stops on first decode; camera stream released; canvas reused per frame; decryption runs only on explicit unlock with bounded envelope sizes                                                                                                                                                                                                                                                                         |
| Information leakage via camera frames                   | Present   | Frames processed in-memory only; never stored or transmitted; camera use visible via browser indicator                                                                                                                                                                                                                                                                                                                        |
| Browser storage unavailable / failed init               | Present   | IndexedDB open failures are caught and surfaced with a clear message; settings load errors show an alert and app remains usable; scanner history write failures are best-effort and do not block results                                                                                                                                                                                                                      |

## Out-of-scope or accepted risks

- A standard Classic QR code, structured preset, or unencrypted artistic QR is readable by anyone
  who can see it. It provides no confidentiality.
- Encryption does not hide the existence of encryption or approximately the plaintext length.
- A printed code can be copied or photographed and cannot be remotely revoked.
- The application cannot prevent a user from encoding a deceptive message or URL.
- The app cannot enforce password strength or prevent offline guessing against an exported code.
- Mode A relies on a user-hosted HTTPS page; compromise of that origin or the device is outside
  this application's control.
- Browser extensions, compromised devices, clipboard malware, and OS-level adversaries are outside
  application control.
- There are no external runtime assets or CDNs.
- Docker builds are smoke-tested in CI only; no image is published, and no production deployment
  exists.

## Future threats that must be designed before implementation

### Network and large-file transfer

- Frame injection, replay, truncation, and missing-frame denial of service. The multi-frame core
  mitigates frame injection and truncation with per-frame CRC32, consistent-total and
  contiguous-index validation, and bounded parity recovery; it fails closed beyond parity limits.
- Unauthorized local-network peers and weak pairing.
- Upload without informed consent; temporary-file leakage and cleanup failures.
- Resource exhaustion from advertised file sizes.
- Cross-origin, CSRF, WebRTC, and hosted-service authentication issues.
- Server-enforced unlock attempt limits and hosted access control where a real server exists.
- Colour barcode and invisible-image/image-container research: must not ship without reproducible
  verification and honest compatibility limits.

## Security invariants for all future phases

1. Encryption is real, versioned, authenticated, and based on public reviewed primitives.
2. Passwords are never stored, logged, placed in URLs, or sent unless explicitly required by a
   documented model.
3. External input is untrusted at every boundary.
4. Decoded content is displayed safely and never executed automatically.
5. File paths, archive entries, dimensions, decompressed sizes, and frame counts are bounded.
6. Uploads and network connections require explicit user action and a clear destination.
7. Errors fail closed and do not reveal decrypted content.
8. Claims of compatibility, security, or novelty must be backed by evidence.
9. Custom protocols are versioned and documented.
10. No feature is called security-audited before an independent audit has occurred.

## Operational practices

- Dependencies are locked and inspected for licenses and maintenance.
- CI and `scripts/verify.ps1` run formatting, linting, type checking, tests, build, and a
  production-dependency audit.
- Security reports go through GitHub private vulnerability reporting.
- Release and deployment changes require explicit approval.
- Logs and test fixtures must not contain real sensitive payloads.

## Open questions

- Independent security review and published test vectors for OmniQR Secure.
- Which local history encryption/retention model best balances usability and privacy?
- If an optional hosted/dynamic QR service is ever added, how will access control, rate limiting,
  and logging hygiene be enforced?
- Which independent decoders and real devices define the minimum compatibility bar?
- What resources are acceptable for physical print/camera testing?
