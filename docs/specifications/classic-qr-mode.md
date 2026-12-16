# Classic QR mode — format v0

Status: **Implemented in Phase 1A**  
Application encoding mode: `classic`

## Purpose

Classic mode makes information available through a conventional QR code that ordinary scanner
software can read. It prioritises compatibility and predictability over payload size, branding, or
confidentiality.

## Payload

- The encoded payload is the user's input string, verbatim.
- No OmniQR magic bytes, prefix, signature, encryption envelope, tracking identifier, or metadata are
  added.
- The encoder may select numeric, alphanumeric, or byte mode according to the standard and the
  input, via the chosen QR library.
- Non-ASCII text is passed to the encoder as Unicode; UTF-8 byte interpretation is expected by the
  implementation and tests. Not every legacy scanner interprets non-ASCII consistently. Users should
  test critical multilingual content on target devices.
- Content is never truncated. If it does not fit, generation fails with an error.
- Classic content is not confidential or revocable.

## Symbology and error correction

- Standard QR Code, ISO/IEC 18004.
- Versions 1–40 are allowed as selected by the encoder.
- Error-correction levels: L (about 7%), M (about 15%), Q (about 25%), H (about 30%).
- Default level: M.
- Byte-mode capacities at version 40, for guidance only:

  | Level | Approx. byte capacity |
  | ----- | --------------------: |
  | L     |                 2,953 |
  | M     |                 2,331 |
  | Q     |                 1,663 |
  | H     |                 1,273 |

Actual capacity depends on the QR mode and input. Larger text requires a different mode, splitting,
or a transfer strategy. OmniQR will not imply otherwise.

## Visual requirements

- Minimum quiet zone: 4 modules. The core rejects smaller values.
- Export foreground: `#0e211a` (near-black forest) by default.
- Export background: `#ffffff` (white) by default.
- Colours must be 3- or 6-digit hex values; alpha colours are not accepted.
- Exact target sizes (512, 1024, 2048 px in the UI) centre the symbol within a white canvas. Integer
  module sizes are preserved; any rounding enlarges the effective quiet zone rather than cropping it.
- SVG metadata contains generic labels and never the payload.
- PNG and SVG exports are explicit user actions; nothing is uploaded.

## Verification requirements

A build is not considered correct unless:

1. Generated raster output decodes with an independent decoder.
2. The decoded payload equals the original input exactly.
3. All L/M/Q/H levels are exercised.
4. Unicode, whitespace, line breaks, and punctuation are round-trip tested.
5. Finder patterns are intact.
6. Empty and oversized inputs fail safely with useful errors.
7. Quiet-zone and export-size invariants pass layout tests.
8. SVG text/colour inputs are escaped or rejected.

These tests are necessary but do not replace physical camera, printer, and material testing.

## Security properties

- Classic mode provides **no encryption**, password protection, access control, signature, or
  revocation.
- Anyone who obtains the image can decode and copy its payload.
- A printed code cannot be remotely changed or invalidated.
- The mode is unsuitable for secrets, credentials, or sensitive documents.
- The application must not present Classic mode as secure.

## Versioning

`classic` v0 remains a plain standard QR. Compatible encoder/renderer bug fixes do not change the
format version. Any future wrapper that changes how readers interpret the payload—such as encryption
or signatures—requires a new mode and an independent format version.

Structured presets such as Wi-Fi or vCard, when added, still produce ordinary standard QR payloads
(specific URI/text schemas), not a new OmniQR container. Encryption is different: it requires an
OmniQR-aware decoder unless a compatible external envelope is deliberately adopted.

## Known limitations

- One code has hard capacity limits.
- Physical print quality, lighting, screen refresh, camera quality, and damage affect scanning.
- Non-ASCII scanner support varies.
- Standard QR has no built-in expiry or revocation.
- No physical-device compatibility matrix exists yet.
