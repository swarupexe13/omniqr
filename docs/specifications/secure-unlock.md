# OmniQR Secure — encrypted payloads and unlock links

Status: **Implemented (v1 envelope)** \
Scope: password-protected QR content, Mode B offline decryption, Mode A smartphone unlock links, static unlock page

> This is an engineering specification, not a security audit. Real-device and independent
> cryptographic review remain outstanding.

## Envelope format (v1)

Encrypted payloads use a versioned authenticated-encryption envelope:

```text
omniqrsec:<base64url(version || salt || nonce || ciphertext || tag)>
```

- `omniqrsec:` — fixed ASCII prefix identifying an encrypted payload.
- `version` — one byte, `0x01`.
- `salt` — 16 bytes from the platform CSPRNG, fresh for every encryption.
- `nonce` — 12 bytes from the platform CSPRNG, fresh for every encryption.
- `ciphertext` — AES-256-GCM encryption of the UTF-8 plaintext (variable length).
- `tag` — 16-byte AES-256-GCM authentication tag.
- Encoding is unpadded base64url (`A-Z a-z 0-9 - _`). The smallest valid envelope is 45 bytes
  before base64url encoding.

Key derivation is Argon2id with production parameters `t=3`, memory `64 MiB`, parallelism `p=4`,
and a 32-byte derived key, using `@noble/hashes`; AES-256-GCM uses Web Crypto. Decryption accepts
the envelope, a raw base64url body, or a Mode A unlock link.

Failure reasons are explicit: malformed/incomplete input, unsupported version, empty password,
or authentication failure. Wrong password and tampered ciphertext both produce the same
authentication failure because GCM cannot distinguish them. Errors never echo plaintext or the
password.

## Two protection modes

### Mode B — Offline encrypted

- The QR payload is the `omniqrsec:` envelope itself.
- OmniQR's own scanner (upload, clipboard, or camera) detects the envelope, shows an unlock
  panel, and decrypts locally in the browser.
- Ordinary phone cameras and QR apps display the envelope text as raw ciphertext. That is
  expected and is stated in the UI. No plaintext appears in the QR image.
- There is no server component and no server-enforced rate limit. Security depends on password
  strength; anyone holding the code can attempt offline guessing.

### Mode A — Smartphone-compatible unlock link

- The QR payload is a standard HTTPS URL to a configured OmniQR unlock page:

  ```text
  <unlockPageUrl>#v1.<base64url envelope body without the omniqrsec: prefix>
  ```

- An ordinary phone camera recognises the HTTPS link and opens the unlock page. The page reads
  the fragment locally, prompts for the password, decrypts in the browser, and shows the
  plaintext only on success.
- The URL fragment is not sent to the server in HTTP requests. End-to-end browser tests assert
  that neither the `#v1.` fragment nor the ciphertext body appears in any request URL.
- The UI requires HTTPS for remote unlock-page URLs. Plain HTTP is accepted only for loopback
  test hosts (`localhost`, `127.0.0.1`, `::1`, `*.localhost`), with an explicit warning that
  other devices cannot open that link. URLs with usernames/passwords, fragments, or invalid
  syntax are rejected or normalised.
- No backend, hosted service, or deployment is included. The user must explicitly configure and
  host the built `unlock.html` page at the chosen address (the app itself serves `/unlock.html`
  when deployed). The app never auto-deploys or uploads anything.
- The unlock page accepts the Mode A fragment, a pasted `omniqrsec:` envelope, a raw base64url
  envelope, or a pasted unlock link. Pasting an envelope is useful when a camera displays the
  encrypted text instead of opening a link.
- The plaintext and password never appear in the URL, history, or logs. Encrypted generator
  history records the exported envelope/link only. Scanner history records the scanned
  ciphertext or unlock link, never the decrypted plaintext.

## Capacity and preflight

Encryption always adds fixed overhead (45 bytes) plus base64url expansion (≈4/3). The generator
computes the exact expected envelope bytes and rejects over-capacity requests **before** running
Argon2id. Mode A additionally includes the length of the configured unlock-page URL and `#v1.`.
If the exact result does not fit the selected QR level, nothing is truncated or generated; the
UI reports the byte counts and suggests lower recovery, shorter content, or multi-frame codes.
The Secure form shows a live "Draft fits" byte estimate so the user can see whether a draft will
fit before encrypting.

## Password handling

- Encryption requires a non-empty password and a matching confirmation in the UI. Both fields
  have show/hide controls.
- Passwords are held only in component state for the current page, passed to the KDF, and never
  persisted, logged, or placed in a URL.
- There is no password recovery. Losing the password makes the content unrecoverable.
- Argon2id with production parameters is memory-hard and may take a noticeable moment on a
  modest laptop; the UI shows busy state and disables re-submission while working.

## Compatibility summary

| Payload                  | Ordinary camera             | OmniQR scanner                       |
| ------------------------ | --------------------------- | ------------------------------------ |
| Mode A unlock link       | Opens the HTTPS unlock page | Detects link and shows unlock UI     |
| Mode B `omniqrsec:` text | Shows raw ciphertext text   | Shows unlock UI and decrypts locally |

## Verification

Core and web tests cover envelope round-trips, wrong password, tampering, malformed/truncated
base64url, unsupported versions, empty passwords, Unicode plaintext, Mode A URL validation and
loopback warnings, capacity preflight, unlock panel/page rendering, clipboard failure, and
history privacy. Browser E2E covers full Mode B and Mode A flows in Chromium with real
Argon2id/AES-GCM operations and independent ZXing decoding of exported images.

## Known limitations and open review

- No independent security audit, formal proof, or published test vectors yet.
- No server-enforced attempt throttling, account recovery, key rotation, or revocation.
- A weak password remains guessable offline; advise strong unique passwords.
- Mode A depends on the availability and integrity of the configured HTTPS origin hosting the
  unlock page. That hosting is user-controlled and out of scope for the local application.
- Envelope metadata reveals that content is encrypted and approximately how long the plaintext
  is; the format does not hide that encryption was used.
- Browser support requires Web Crypto and `@noble/hashes` Argon2id; unsupported environments fail
  with a clear error rather than a false success.
