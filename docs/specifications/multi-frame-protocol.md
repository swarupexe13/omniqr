# OmniQR multi-frame protocol — format v1 (magic `OMQM`)

Status: **Implemented in `@omniqr/core` (`multiFrame.ts`)** and exercised by the web app's Frames
tab. This document describes the format as implemented; it is versioned so future revisions can
evolve without ambiguity.

## Purpose

Distribute one payload across several standard QR codes ("frames") so data larger than a single
code can be carried, and recover lost or damaged frames from parity codes. Each frame is an
ordinary QR code containing only base64url text, so any scanner can read the frame text even
though only the OmniQR reassembler understands the frames together.

## Frame layout (v1)

Every frame serialises to these bytes, in this order:

| Field         | Size | Notes                                       |
| ------------- | ---- | ------------------------------------------- |
| magic         | 4 B  | ASCII `OMQM`                                |
| version       | 1 B  | `0x01`                                      |
| frameType     | 1 B  | `0x00` data, `0x01` parity                  |
| frameIndex    | 4 B  | uint32 big-endian; index within its own set |
| totalFrames   | 4 B  | uint32 big-endian; data + parity count      |
| payloadLength | 4 B  | uint32 big-endian; payload byte count       |
| payload       | n B  | raw chunk bytes                             |
| crc32         | 4 B  | CRC-32 (IEEE 802.3) of the payload bytes    |

The QR code's text content is the base64url encoding (no padding) of these bytes.

## Encoding rules

1. The payload is split into data chunks of at most `maxChunkSize` bytes. The implementation caps
   chunks at 1000 bytes so the base64url expansion (~33 %) always fits a version-40 code at
   correction level M.
2. Data frames are indexed `0..N-1`.
3. Parity frames: with P parity frames, `parity[j]` is the byte-wise XOR of all data chunks `k`
   where `k % P == j`. Chunks are zero-padded to the longest chunk before XOR.
4. Parity frames are indexed `0..P-1` and serialised with `frameType = 0x01`.
5. QR text per frame: `base64url(serialize(frame))`.

## Recovery model

- With P parity frames, up to P missing (or CRC-invalid) frames among the data frames can be
  reconstructed: for each missing index, XOR the available chunks in its parity group with the
  corresponding parity chunk.
- Recovery is bounded. If more frames are lost than the parity count allows, decoding fails closed
  with a `MultiFrameError`; it never emits partial or guessed data.

## Decoding validation

Decoding a set of frame texts fails closed unless all of the following hold:

1. Every frame decodes as base64url and passes magic, version, frame-type, and CRC-32 checks.
2. All frames agree on `totalFrames`.
3. Data frame indices are unique and within the observed range; a duplicate data index or an index
   beyond the set is rejected.
4. Missing data frames number at most the parity count; the rest fail closed.
5. The reassembled payload is returned with the count of parity-recovered frames.

## Versioning

- The version byte is the first compatibility boundary. A v2 frame must change the magic or the
  version byte; decoders reject unknown versions with a clear error.
- The parity scheme is part of the format contract: changing XOR grouping changes recovery
  semantics and requires a new version.

## Known limits

- Frame loss beyond the parity count is unrecoverable by design.
- The format carries one payload per frame set; there is no multiplexing, ordering service, or
  inter-set integrity.
- QR error correction (per code) and frame parity (across codes) are independent layers; both can
  help, and neither substitutes for the other.
