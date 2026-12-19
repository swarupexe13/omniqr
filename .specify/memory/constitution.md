# OmniQR Constitution

Version: 1.0.0 · Ratified: 2026-12-17 · Last Amended: 2026-12-17

This constitution is derived from the existing OmniQR README, ROADMAP, ADRs, and the
user's bug-fix/audit brief of 2026-12-17. It records principles already practiced by the
project; it does not invent new product direction.

## Core Principles

### 1. Local-first and private by default

- Generation, scanning, encryption, and decryption run in the user's browser or CLI. No
  payload, image, password, or history entry is uploaded, logged, or sent to a third party.
- Secrets never appear in URLs, logs, analytics, error messages, or SVG/PDF metadata.
  Password-protected smartphone links carry ciphertext only; passwords are entered on the
  decoder page.
- Nothing is published, deployed, or pushed without explicit user permission.

### 2. Standards first, versioned OmniQR extensions

- Classic QR output follows ISO/IEC 18004 and must remain readable by ordinary scanners.
- Structured presets use their open schemas (RFC 5545 iCalendar, vCard 3.0, Wi-Fi,
  mailto:, tel:, geo:, SMSTO:) and must not claim universal scanner behaviour.
- OmniQR-specific protocols (OMQM, OMQB, `omniqrsec:`, unlock links, artistic rendering)
  are versioned, documented, and clearly labelled as requiring OmniQR or as limited by
  transfer size.

### 3. Verified correctness over claimed correctness

- Every generated artifact that can be exported is checked by an independent decoder
  against the exact encoded payload before success is reported.
- Tests cover boundaries, Unicode/multilingual text, malformed inputs, encryption
  failures, event serialization, artistic validation, exports, history, and mobile
  viewports. Mocked success is not evidence.
- Limitations and untested paths (especially physical phones and third-party scanner apps)
  are stated honestly in docs and reports.

### 4. Honest, actionable, accessible UX

- No silent failures, stack traces, or truncated payloads. Errors say what happened, what
  the limit is, and what the user can do next.
- Capacity, compatibility, verification, and encryption mode are visible before export.
- Interfaces meet WCAG 2.x A/AA automated checks, work with keyboard/screen readers, and
  remain usable on a phone viewport.

### 5. Free, modest, laptop-friendly engineering

- Apache-2.0, free/open dependencies only; no paid APIs, GPU requirements, or WSL
  requirement. Algorithms must run comfortably on the user's Windows laptop.
- The mandatory gate is `scripts/verify.ps1` (format, lint, typecheck, test, build,
  audit), and it must be green before a phase is reported done.

## Additional Constraints

- Runtime: Node >= 22, modern browsers; Vite + React + TypeScript + Tailwind; pure
  TypeScript core with no React/DOM dependency.
- Dependencies require compatible free/open licences and no install scripts beyond the
  existing allowlist.
- Do not remove working functionality while fixing or hiding broken features.

## Development Workflow and Quality Gates

1. Spec Kit artifacts live under `.specify/memory/` and `specs/`.
2. Fixes are test-first where practical; regression tests must fail before and pass after.
3. Local gate: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify.ps1`.
4. Browser E2E (`e2e/run_e2e.py`, Python Playwright) is run for real-browser verification
   and documented with actual results.
5. Version tags, releases, pushes, and deployments happen only with explicit user consent.

## Governance

- Amendments require explicit user approval and a version bump: MAJOR for removed or
  redefined principles, MINOR for new principles/sections, PATCH for wording.
- Any deviation from this constitution must be recorded in the feature plan and final
  report with justification.
