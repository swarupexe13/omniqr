# Initial threat model

Status: living document, updated 2026-12-16. This is an early design artifact, not evidence of a
security audit.

## Scope

This revision covers the Phase 1A/1B static web application and its dependencies: text and link
input, structured presets, QR scanning (uploaded images, clipboard, live camera), Classic QR
generation, preview, and PNG/SVG export. Later features are listed as forward-looking assets and
threats so the architecture does not ignore them.

## Assets

- Content the user enters (which may be private, though Classic QR is not confidential).
- Wi-Fi credentials and contact details entered into structured presets.
- Images uploaded or pasted for scanning (which may contain private QR codes).
- Live camera frames (which may show private surroundings or codes).
- Exported QR images and files, which may be printed or distributed.
- The user's browser, local data, and device resources.
- Future: encryption passwords, keys, decrypted files, signed payloads, hosted access tokens,
  history records, and transfer endpoints.
- Project integrity: source, releases, CI, and dependency supply chain.

## Trust boundaries

1. **User input → browser DOM.** All input is untrusted, including pasted Unicode, extremely long
   strings, clipboard content, and image files.
2. **Core rendering → exported SVG.** Text and colour values cross into markup.
3. **Generated file → recipient/scanner.** The exported file is untrusted input to other software.
4. **Application → dependencies.** npm packages execute with build/runtime privileges.
5. **Scanner input → decoder.** Image files, clipboard blobs, and camera frames are untrusted
   external input passed to `jsQR`.
6. **Scanner output → user actions.** Decoded URLs and files must never cause automatic actions.
7. **Future server/network → local data.** Uploads and transfer invitations require explicit
   consent and authentication.

## Current threats and controls

| Threat                                        | Current relevance    | Controls                                                                                                                           |
| --------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Oversized input causing CPU/memory exhaustion | Present              | QR encoder fails early when capacity is exceeded; no truncation; scan images scaled to max 1600/1280 px; file size capped at 20 MB |
| Malicious markup in SVG metadata              | Present              | Metadata is fixed/generic; title/description XML-escaped; colours restricted to validated hex values; payload is not embedded      |
| XSS through rendered content                  | Low in current UI    | React escapes text; no `dangerouslySetInnerHTML`; no decoded HTML rendering                                                        |
| Accidental upload of content                  | Present              | No network calls, accounts, analytics, or server; documented privacy property; scanner never uploads                               |
| Supply-chain compromise                       | Present              | Small dependency set, lockfile, license review, CI; no integrity attestations yet                                                  |
| Dependency vulnerability                      | Present              | `npm audit --omit=dev` in CI; periodic review; no audit claim                                                                      |
| Phishing/malware encoded by a user            | Present              | App creates user-requested codes only; it must not endorse destinations; scanner shows destination before use                      |
| Download filename/format confusion            | Low                  | Fixed `.png`/`.svg` filenames and MIME types; no arbitrary filename from payload                                                   |
| Sensitive data left in browser storage        | Not applicable today | No history or local persistence; future history will avoid plaintext by default                                                    |
| Sensitive structured fields exposed           | Present              | Explicit Wi-Fi/contact warnings; exact payload inspector; no confidentiality claim; no persistence or transmission                 |
| Injection via structured field values         | Present              | Wi-Fi/vCard/iCalendar escaping, percent-encoded mailto parameters, React text rendering, tested exact outputs                      |
| Invalid structured data producing a code      | Present              | Required-field checks; builders fail closed with user-safe messages; no partial payload is encoded                                 |
| User misinterprets Classic QR as encrypted    | Present              | Explicit "Classic QR is not encrypted" position; no password UI exists                                                             |
| Secret leakage in repository                  | Present              | `.env` ignored; no secrets in source or CI; security policy instructs private reporting                                            |
| Auto-execution of decoded content             | Not yet implemented  | Scanner, when added, must require explicit confirmation and never execute files                                                    |
| Camera/microphone access without consent      | Present              | Camera only started on explicit tab selection; permission requested by browser; fallback to image upload always available          |
| Malformed image causing decoder crash         | Present              | `jsQR` is memory-safe; canvas dimensions bounded; input validation rejects unsupported files                                       |
| Clipboard content leakage                     | Present              | Clipboard read only on explicit user action; no background polling; images never leave tab                                         |
| Malicious QR payload (phishing URL, etc.)     | Present              | Scanner shows raw text and schema label; user must explicitly choose "Use this code"; no auto-open                                 |
| Resource exhaustion from repeated scans       | Present              | Scan loop stops on first decode; camera stream released on tab switch; canvas reused per frame                                     |
| Information leakage via camera frames         | Present              | Frames processed in-memory only; never stored or transmitted; camera indicator shows active use                                    |

## Out-of-scope or accepted risks today

- A Classic QR code is readable by anyone who can see it. It provides no confidentiality.
- Structured presets containing Wi-Fi passwords or personal details are readable by anyone nearby
  who scans or photographs the code.
- A printed code can be copied or photographed. It cannot be remotely revoked.
- The application cannot prevent a user from encoding a deceptive message or URL.
- Browser extensions, compromised devices, and clipboard malware are outside application control.
- CDN/network compromise is not currently applicable because there are no external runtime assets.

## Future threats that must be designed before implementation

### Encryption (OmniQR Secure)

- Password guessing; offline payloads cannot enforce server-side attempt limits.
- Weak password-based key derivation; use only a reviewed KDF such as Argon2id and strong salts.
- Nonce reuse; authenticated encryption (AES-256-GCM or reviewed equivalent) with correct random
  nonces.
- Tampering with metadata or ciphertext; authenticated metadata and explicit failure.
- Plaintext/password leakage through logs, URLs, analytics, crash reports, history, or service
  workers.
- Misleading protection claims; clearly distinguish offline payload encryption from hosted access.

### Image/file decoding

- Malformed images and decoder exploits.
- Decompression bombs, parser resource exhaustion, and unsafe archive extraction.
- Path traversal and executable content disguised as a preview.
- Privacy leaks in image metadata (EXIF).
- Lossy transformations silently destroying payloads.

### Multi-frame and large-file transfer

- Frame injection, replay, truncation, and missing-frame denial of service. The multi-frame core
  (v0.8.0) mitigates frame injection and truncation with per-frame CRC32, consistent-total and
  contiguous-index validation, and bounded parity-based recovery; it fails closed when more frames
  are lost than the parity count allows.
- Unauthorized local-network peers and weak pairing.
- Upload without informed consent.
- Temporary-file leakage and cleanup failures.
- Resource exhaustion from advertised file sizes.
- Cross-origin, CSRF, WebRTC, and hosted-service authentication issues.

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
- CI runs linting, type checking, tests, build, and a runtime-dependency audit.
- Security reports go through GitHub private vulnerability reporting.
- Release and deployment changes will be reviewed separately.
- Logs and test fixtures must not contain real sensitive payloads.

## Open questions

- Which browser crypto/KDF implementation will be chosen for Argon2id without weakening the CSP or
  loading unreviewed remote code?
- What local history encryption/retention model best balances usability and privacy?
- How will hosted/dynamic QR access control be authenticated and rate-limited?
- Which independent decoder(s) and real devices will define the minimum compatibility bar?
- What resources are acceptable for physical print/camera testing?
