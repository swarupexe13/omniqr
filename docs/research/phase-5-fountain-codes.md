# Phase 5 research: fountain/erasure code evaluation (RaptorQ, RFC 6330)

Status: evaluation note (no implementation commitment).
Date: 2026-12-16.

This note evaluates whether OmniQR should move beyond the XOR parity scheme in the multi-frame
`OMQM` protocol toward rateless fountain codes. It reviews the standard, existing implementations,
and the fit with OmniQR's constraints.

## The standard

**RaptorQ (RFC 6330, IETF standards track)** is a systematic fountain code: the encoder can emit
an unbounded stream of encoding symbols from a source block, and the decoder recovers the block
from almost any sufficiently large set. Published recovery property (Qualcomm overview, quoted by
the Rust implementation): after receiving K + h symbols, reconstruction probability is
1 − 1/256^(h+1) — i.e. a couple of extra symbols is usually enough regardless of which symbols
were lost.

Contrast with OmniQR's current `OMQM` XOR parity:

| Property               | OMQM XOR parity (shipped)      | RaptorQ fountain                 |
| ---------------------- | ------------------------------ | -------------------------------- |
| Recovery bound         | exactly P lost frames, P known | probabilistic, "K + a couple"    |
| Overhead               | P frames for P-repair          | small, tunable repair percentage |
| Loss pattern knowledge | any positions, bounded count   | any positions, unbounded count   |
| Dependencies           | none (XOR + CRC32)             | codec implementation required    |
| Interop                | OmniQR-only format either way  | RFC-conformant streams interop   |

XOR parity is the right tool for the shipped use case: a handful of frames, a few losses, zero
dependencies, deterministic behaviour, trivially auditable.

## Existing implementations (surveyed 2026-12)

- **cberner/raptorq** (Rust, Apache-2.0) — the reference-quality Rust implementation; the basis of
  WASM ports. Benched and fuzzed upstream.
- **OpenRQ** (Java, Apache-2.0) — RFC 6330 implementation; notes a decoding performance
  bottleneck and missing interleaving.
- **RaptorQR (infrost/RaptorQR)** — a full animated-QR transfer system built on
  cberner/raptorq compiled to WASM plus fast_qr (WASM QR rendering) and zxing-wasm (scanning).
  Publishes measured throughput (e.g. ~250 KB/s over 4 parallel V30 codes at 30 FPS). Useful as
  prior art for Phase 6-style animated transfer more than as a library choice for us.
- **rvQR's ADR-014** — an instructive cautionary record: a "RaptorQ-structured" JS codec that is
  deliberately _not_ RFC-conformant because deriving the RFC tables from memory "yields a subtly
  broken codec that still appears to work". Their conclusion: conformance requires the RFC's
  published test vectors; self-testing cannot establish it.

## OmniQR-specific considerations

1. **Conformance is a test-vector problem.** Any "RaptorQ" claim must pass RFC 6330 test vectors
   and ideally cross-decode with an independent conformant implementation. A home-grown
   RaptorQ-like code must be labelled as such, never as RaptorQ.
2. **Patents.** RaptorQ has Qualcomm patent history; RFC 6330 does not grant rights. OmniQR's
   non-goals already exclude proprietary cryptography concerns; a patent review would be required
   before shipping a conformant encoder in a product context. This is unresolved and recorded here
   as a blocker, not ignored.
3. **Where it would actually help.** Our QR transports are short (tens of frames). Fountain codes
   pay off at higher frame counts with higher, unknown loss rates — i.e. Phase 6 animated/network
   transfer, not the current Frames tab. Adding RaptorQ to `OMQM` today would add a dependency and
   audit surface without a user-visible win.
4. **Integration shape if ever pursued**: a WASM codec (cberner/raptorq via wasm-bindgen) behind
   the existing frame abstraction, with `OMQM`-style headers extended by a codec identifier byte,
   validation against RFC test vectors in CI, and honest labelling until vectors pass.

## Recommendation

- **Keep XOR parity for `OMQM` v1.** It matches the shipped use case and carries zero dependency
  and patent risk.
- **Re-evaluate RaptorQ when Phase 6 (animated/network transfer) starts**, where loss rates and
  frame counts make rateless codes matter. Budget for: RFC test vectors in CI, a patent review,
  and a WASM dependency.
- **Never label a non-conformant code "RaptorQ".** The rvQR record shows how easy it is to build
  something that round-trips with itself and nothing else.

## Sources

- https://www.rfc-editor.org/rfc/rfc6330 (RFC 6330, RaptorQ)
- https://github.com/cberner/raptorq (Rust implementation, Apache-2.0)
- https://github.com/openrq-team/OpenRQ (Java implementation, Apache-2.0)
- https://github.com/infrost/RaptorQR (animated-QR transfer system using RaptorQ WASM)
- https://github.com/ruvnet/rvQR/blob/main/docs/adr/ADR-014-rvqr-fountain-selection.md (conformance cautionary ADR)
