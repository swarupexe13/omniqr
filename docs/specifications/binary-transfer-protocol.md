# OmniQR binary transfer protocol — format v1 (magic `OMQB`)

Status: **Implemented in `@omniqr/core` (`binary.ts`)** and exercised by the web app's Files tab.
This document describes the format as implemented; it is versioned so future revisions can evolve
without ambiguity.

## Purpose

Carry an arbitrary file across one or more standard QR codes with strong integrity guarantees.
Each code is an ordinary QR containing only base64url text; reassembly verifies SHA-256 at both
chunk and file level, so a corrupted or incomplete transfer is rejected rather than silently
accepted.

## Chunk frame layout (v1)

| Field       | Size | Notes                                                     |
| ----------- | ---- | --------------------------------------------------------- |
| magic       | 4 B  | ASCII `OMQB`                                              |
| version     | 1 B  | `0x01`                                                    |
| flags       | 1 B  | bit 0: last chunk; bit 1: payload compressed              |
| chunkIndex  | 4 B  | uint32 big-endian                                         |
| totalChunks | 4 B  | uint32 big-endian; count of chunk frames                  |
| chunkLength | 4 B  | uint32 big-endian; payload byte count                     |
| payload     | n B  | chunk bytes (see metadata and compression rules)          |
| fileHash    | 32 B | SHA-256 of the entire original file (same in every frame) |
| chunkHash   | 32 B | SHA-256 of this frame's payload bytes                     |

The QR code's text content is the base64url encoding (no padding) of these bytes.

### First-chunk metadata

The first chunk's payload is prefixed with a JSON metadata object and a `0x00` separator:

```
{"name":"…","size":N,"type":"…","lastModified":T} 0x00 <file bytes…>
```

`size` is the size of the original (decompressed) file. The name is untrusted input: consumers
must sanitise it before using it as a filesystem path.

### Compression

When compression is requested and available (browser `CompressionStream`/`DecompressionStream`,
deflate), chunking operates on the compressed bytes and only if compression actually shrinks the
data. The compressed flag is set on every frame. `totalChunks` in the header is the
post-compression count, so headers always match the frames that exist.

## Capacity rules

- Per-chunk payload bound: derived from the version-40 byte capacity of the chosen error
  correction level, minus 82 bytes of frame overhead, scaled for base64url expansion with a safety
  margin (`maxPayloadBytesPerChunk`).
- Default limits: 100 MB file size, 1000 chunks. The web Files tab applies a smaller, explicitly
  documented UI bound (256 KB) to keep code counts manageable.
- Encoding fails closed when either bound would be exceeded.

## Reassembly validation

Reassembly fails closed unless all of the following hold:

1. All chunks share one `fileHash` and one `totalChunks`.
2. Chunk indices are contiguous `0..n-1` with no gaps or duplicates.
3. Every chunk's SHA-256 matches its `chunkHash`.
4. After decompression, the byte length equals `metadata.size`.
5. The SHA-256 of the reassembled bytes equals `fileHash`.

There is no partial-success mode: a transfer is either verified whole or rejected.

## Versioning

- The version byte is the compatibility boundary; unknown versions are rejected.
- The metadata object is forward-compatible by parsing rules (unknown JSON fields are ignored);
  changing field semantics requires a new version.

## Known limits

- Frame loss is not recoverable within this format (unlike the multi-frame `OMQM` parity scheme);
  a missing chunk fails reassembly. Combine with careful transcription or repeat transfers.
- File names and types come from the sender and must be treated as untrusted on receipt.
- The format provides integrity, not confidentiality. Pair with offline encryption when privacy
  is required.
