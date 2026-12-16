# Security policy

## Supported versions

| Version | Status                                       |
| ------- | -------------------------------------------- |
| 0.7.x   | Initial development; security fixes accepted |
| 0.6.x   | Superseded; upgrade to 0.7.x                 |
| 0.5.x   | Superseded; upgrade to 0.7.x                 |
| 0.4.x   | Superseded; upgrade to 0.7.x                 |
| 0.3.x   | Superseded; upgrade to 0.7.x                 |
| 0.2.x   | Superseded; upgrade to 0.7.x                 |
| 0.1.x   | Superseded; upgrade to 0.7.x                 |

No version has received an independent security audit. Do not describe OmniQR as audited.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting for this repository:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Include the affected version/commit, reproduction steps, impact, and any suggested fix.

Do not publish a working exploit, sensitive QR payload, password, private key, or personal data in
a public issue. Do not test against systems or data you do not own.

Maintainers will acknowledge a report as soon as practical, investigate it, and coordinate a fix
and disclosure. This is a small project without a guaranteed response SLA or bug bounty.

## Security scope

Current security-relevant areas include:

- Input handling and bounds.
- Structured payload construction and escaping (Wi-Fi, vCard, iCalendar, mailto, SMS, phone, geo).
- SVG generation and escaping.
- PNG raster generation.
- QR decoding via independent `jsQR` on RGBA pixels; inversion support; input validation.
- Scan image/frame scaling and canvas reuse; camera permission handling; clipboard image reading.
- Local history storage (IndexedDB) and settings persistence.
- Settings import/export validation.
- AES-256-GCM authenticated encryption with Argon2id key derivation (OmniQR Secure).
- Encrypted payload format validation, wrong-password detection, tamper evidence.
- Image compositing (canvas-based artistic QR generation with embedded imagery).
- Binary file chunking, framing, and integrity verification (SHA-256) for multi-code QR encoding.
- Multi-frame encoding with per-frame CRC32 verification and XOR parity erasure recovery; frames
  are validated for consistent totals, contiguous indices, and bounded parity counts before
  reassembly.
- CLI (`@omniqr/cli`): local file reads and writes only; no network access, no telemetry, and
  decoded payloads are printed rather than executed.
- PDF export draws vector rectangles only; the file contains no payload text and no URLs.
- Dependency integrity.
- Browser-only data handling and absence of accidental uploads.
- Future archives and network transfer.

Classic QR codes are not encrypted. Anyone who can see the code can read its content. Structured
presets such as Wi-Fi and vCard are also plain text: a Wi-Fi password or contact details encoded in
a code are readable by anyone who scans it. The interface states this directly.

OmniQR Secure provides authenticated encryption for offline payloads using AES-256-GCM with
Argon2id key derivation (t=3, m=64MiB, p=4). Offline encrypted payloads cannot enforce
server-side password-attempt limits; strong passwords are required. The interface enforces
password confirmation and provides a visibility toggle. Wrong-password attempts fail closed
with no information leakage; tampered ciphertext is detected via AES-GCM authentication tag.

## Current privacy properties

- The application does not send entered content to a server.
- Scanning (uploaded images, clipboard, camera) happens entirely in the browser tab; no image,
  frame, or decoded payload leaves the device.
- Encrypted payloads are generated and decrypted locally; no password or plaintext leaves the device.
- History and settings are stored locally in IndexedDB; no data leaves the browser.
- No analytics or account system is included.
- Export metadata is deliberately free of the encoded payload.
- The app requires no runtime secret or API key.

These properties can change only with explicit documentation and review.

## Dependency policy

New dependencies must have:

- A maintained release history and a compatible open-source license.
- A clear role that justifies their size and attack surface.
- No telemetry or unnecessary network behaviour.

Dependencies are pinned through the lockfile and checked in CI. This is not a guarantee against
supply-chain compromise.

## Out of scope for this repository

- Physical theft of a printed QR code.
- A recipient voluntarily forwarding decoded content.
- Misuse of a QR code to distribute phishing or malware.
- Compromised user devices, browsers, or operating systems.
- Third-party websites reached through a QR payload.

Those risks still inform the threat model and future scanner safeguards.
