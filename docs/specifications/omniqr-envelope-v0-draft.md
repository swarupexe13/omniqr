# OmniQR secure envelope — draft 0.1

Status: **Design draft only. Not implemented. Not stable. Not interoperable.**  
Do not use this document as a security guarantee or as an implemented protocol.

## Goal

Define a versioned, authenticated binary container for OmniQR-aware modes such as encrypted
payloads, compressed content, and signed metadata. Plain Classic QR remains outside this envelope so
it can be read by ordinary scanners.

## Non-goals for the first secure implementation

- Inventing cryptographic primitives.
- Encrypting with a password directly or using a home-grown KDF.
- Hiding the fact that content is encrypted.
- Promising server-enforced password limits for an offline payload.
- Claiming post-quantum security.
- Supporting untrusted archive extraction inside the decoder.

## Candidate architecture (subject to review)

```text
magic | envelope version | mode/flags | KDF id | KDF params |
salt | nonce | ciphertext length | ciphertext | authentication tag
```

Candidate primitives to evaluate, not yet adopted:

- AES-256-GCM for authenticated encryption.
- Argon2id for password-based key derivation.
- Cryptographically secure random salts and nonces from the platform CSPRNG.
- SHA-256 or BLAKE3 only for dedicated integrity workflows, not as a substitute for AEAD.
- Web Crypto plus a reviewed browser-compatible Argon2id implementation.

## Required design decisions before implementation

1. Exact canonical byte layout and endianness.
2. Which metadata is authenticated as associated data.
3. KDF parameter encoding, defaults, minimums, and upgrade path.
4. Nonce construction and reuse prevention across exports/imports.
5. Compression placement relative to encryption and safeguards against decompression bombs.
6. Error taxonomy that fails closed and never leaks plaintext.
7. Whether direct embedded encryption is offered alongside hosted access, and how the two are
   distinguished in the UI.
8. Cross-implementation test vectors and independent review.
9. Compatibility/password recovery expectations; lost passwords cannot be recovered.
10. Limits for memory, iterations, ciphertext size, and browser support.

## Two protection models

### Offline encrypted payload

Ciphertext is physically encoded into the visual artifact and decrypted locally by a compatible
OmniQR decoder. There is no server to throttle guesses. Security depends on a strong password,
reviewed KDF parameters, and keeping the payload's authenticated encryption intact. OmniQR must
state these limits plainly.

### Online protected reference

A standard QR opens a hosted interface that authenticates a user or asks for a password before
accessing content. This requires a server with rate limiting, access control, logging hygiene, and
an explicit privacy model. It is not implemented and must not be conflated with offline
cryptography.

## Threat-model links

See [`../security/threat-model.md`](../security/threat-model.md). A full protocol spec and test
vectors must be accepted before any secure feature is marked usable.
