# Phase 0 initial research log

Date of checks: 2026-12-16. This is a scoped record of what was verified before the first
implementation slice. It is not a complete literature review, and later phases must extend it.

## 1. Naming and namespace check

| Item                           | Finding                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `omniqr.app`                   | Live, unrelated commercial digital-identity/QR profile service.                         |
| `omniqr.in`                    | Live, unrelated physical QR standee/Google-review service.                              |
| `swarupexe13/omniqr` on GitHub | Available at the time of check; used for this repository with a non-affiliation notice. |
| npm package `omniqr`           | HTTP 404 from the npm registry at the time of check.                                    |
| PyPI project `omniqr`          | HTTP 404 from the PyPI JSON API at the time of check.                                   |

**Conclusion:** “OmniQR” is acceptable as a working project name for this experimental repository,
but it is **not cleared for branding, domains, npm/PyPI publishing, or trademark use**. The existing
commercial products use the same name, and registry availability is not trademark clearance.
Resolve naming before a public product launch or package publication. This log is not legal advice.

## 2. Standards and baseline references

- ISO/IEC 18004 defines QR Code symbol specifications. The project targets ordinary, standard QR
  codes first; no proprietary wrapper is used in Classic mode.
- ISO/IEC 18004 is a paid ISO standard. The implementation relies on a maintained open-source
  encoder and independent decoder tests rather than reproducing or redistributing the standard.
- Future research must verify the current editions and licensing of:
  - ISO/IEC 23634 (JAB Code), for the colour-code phase.
  - RFC 6330 (RaptorQ) and fountain/erasure-code literature, for multi-frame recovery.
  - Argon2 (RFC 9106) and AES-GCM specifications, before encryption design.
  - Formal QR capacity and error-correction tables, for independent cross-checks.

No paper is cited here as accepted evidence until its official URL, authors, date, license, and
relevance are recorded in a later research document.

## 3. Dependencies adopted in Phase 1A

Versions and licenses were checked with the npm registry on 2026-12-16.

| Dependency                             | Version      | License    | Role                                     |
| -------------------------------------- | ------------ | ---------- | ---------------------------------------- |
| `qrcode`                               | 1.5.4        | MIT        | Standards-compliant QR matrix generation |
| `jsqr`                                 | 1.4.0        | Apache-2.0 | Independent decode verification in tests |
| `react` / `react-dom`                  | 19.3.1       | MIT        | Web UI                                   |
| `vite`                                 | 8.4.4        | MIT        | Development/build tool                   |
| `typescript`                           | 5.9.3        | Apache-2.0 | Type checking                            |
| `vitest`                               | 5.1.2        | MIT        | Unit/integration tests                   |
| `tailwindcss`                          | 4.3.5        | MIT        | Styling primitives                       |
| `@fontsource-variable/fraunces`        | 5.3.2        | OFL-1.1    | Bundled display typeface                 |
| `@fontsource-variable/instrument-sans` | 5.3.1        | OFL-1.1    | Bundled UI typeface                      |
| `clsx`                                 | 2.1.1        | MIT        | Conditional class names                  |
| `tailwind-merge`                       | 3.7.3        | MIT        | Safe class composition                   |
| `@testing-library/react`               | 16.3.3       | MIT        | UI tests                                 |
| `@testing-library/user-event`          | 14.6.15      | MIT        | Interaction tests                        |
| `happy-dom`                            | 21.0.4       | MIT        | Fast DOM test environment                |
| ESLint / typescript-eslint / Prettier  | per lockfile | MIT        | Static analysis and formatting           |

`lucide-react` was considered for icons but is not installed; the few functional icons are local SVG
components. No AI API, paid service, telemetry, or GPU dependency is included.

**Open dependency questions:**

- `jsQR` is independent but may lag modern decoders. Compare with ZXing-C++/ZXing and real devices
  before making broad compatibility claims.
- Add a browser-based end-to-end test runner (Playwright) before declaring the UI fully validated.
- Review `qrcode` maintenance and potentially add a second encoder cross-check in CI.
- Verify all transitive licenses and generate a third-party notice before distribution.

## 4. Technical findings that shaped the first implementation

1. **Do not reinvent QR.** Mature libraries handle Reed–Solomon coding, masking, version selection,
   and capacity tables. OmniQR should invest in reliability, workflows, encryption, and visual
   encoding instead.
2. **A standard QR code cannot hold a document.** Byte-mode capacities at version 40 range from
   1,273 bytes (H) to 2,953 bytes (L); numeric/alphanumeric payloads can use more characters but
   still have hard limits. Larger inputs require frames, image containers, or an external reference.
3. **Quiet zone is part of the artifact.** The core enforces at least four modules and centres the
   code when an exact export size is requested.
4. **Webcam/print claims require physical testing.** A jsQR decode of a generated raster proves
   round-trip correctness, not universal camera/print reliability.
5. **Unicode needs compatibility testing.** Non-ASCII text may be interpreted differently by older
   scanners. Keep this limitation visible and test across real devices before making broad claims.
6. **Encryption must be separate and versioned.** A password field without authenticated encryption
   is security theatre. Classic mode must remain a plain standard QR for compatibility.

## 5. Research queue for subsequent phases

- QR standards: ISO/IEC 18004 editions, ZXing/ZXing-C++, Nayuki QR, Segno, and independent capacity
  tests.
- Artistic QR: published optimization/image-embedding methods, automated readability metrics, and
  CPU-only candidate generation.
- Imaging: invisible watermarking and robust image containers under JPEG, resizing, screenshots, and
  print/camera capture; verify all cited papers and repositories first.
- Colour codes: JAB Code, HCC2D, palette calibration, camera white balance, print gamut, and
  custom decoder requirements.
- Transfer: animated QR, BBQr, TXQR, Fountain codes, RFC 6330, BLE/WebRTC/local network constraints.
- Security: Argon2id parameters, AES-GCM nonce handling, Web Crypto support, CSP, IndexedDB
  encryption, threat-model updates, and independent review options.
- Accessibility and i18n: screen-reader flow, keyboard scanning, RTL layout, language expansion,
  and WCAG 2.2 AA review.

## 6. Explicit limitations of this log

- No benchmark has been run yet; none is claimed.
- No physical print/camera compatibility test has been run yet.
- No security audit exists.
- The advanced references in the roadmap are directions, not implemented evidence.
