# ADR 0002: Classic QR encoding and verification stack

- Status: Accepted
- Date: 2026-12-16

## Context

Standard QR generation is a mature, standards-defined problem. Reimplementing error correction,
mask selection, version selection, or bitstream layout would add risk without product benefit.
Verification must not depend only on the encoder's own interpretation.

## Decision

- Use [`qrcode`](https://www.npmjs.com/package/qrcode) (`qrcode@1.5.4`, MIT) for QR matrix creation.
- Keep the dependency behind the `@omniqr/core` API so it can be replaced if maintenance or
  correctness becomes a concern.
- Use `jsQR` (`jsqr@1.4.0`, Apache-2.0) in tests as an independent decoder. It is not used to
  generate codes.
- Render SVG and PNG output ourselves from the matrix, with validated colours, a minimum four-module
  quiet zone, and no payload metadata.
- Do not call a code verified solely because it renders. Tests decode the generated raster and
  compare the payload exactly.

## Why not reimplement QR?

The QR specification involves Reed–Solomon error correction, interleaving, mode optimisation,
version/capacity tables, masking, format/version information, and subtle edge cases. Mature
libraries are more likely to be correct than a new implementation. OmniQR's differentiation should
come from usable encoding strategy, security, image integration, and verification—not from
unnecessary duplication of standard QR primitives.

## Why not Segno, Nayuki, or ZXing at this stage?

They are credible alternatives and remain candidates for cross-implementation tests or later
decoders. The chosen library offered a compact browser-compatible API for version, matrix, and
mask output, with a permissive license. A future comparative test may change this decision. Such a
change must not alter Classic QR payload compatibility.

## Consequences

- The web bundle includes a QR encoder and a decoder only in development/test dependencies.
- `jsQR`'s maintenance status and decoding coverage must be reviewed periodically.
- Physical-device and print testing are still required; a successful jsQR test is not proof that
  every camera, printer, or material works.
- Colour and artistic modes must not assume that standard QR tests cover their custom decoding.

## Update (2026-12-16): second independent decoder

`zxing-wasm` (`3.x`, MIT) was added as a test-only devDependency of `@omniqr/core` and is used to
cross-verify generated codes in `test/decoders.test.ts`. It never ships in the core API or the web
bundle. This anticipates the "cross-implementation tests" option noted above: agreement between
jsQR and zxing is now required for every generated code used in verification tests.
