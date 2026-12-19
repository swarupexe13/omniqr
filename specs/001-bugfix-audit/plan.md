# Implementation Plan — 001-bugfix-audit

## Summary

Fix the four reported critical bugs and complete a feature audit through a shared core
pipeline, explicit capacity accounting, a real artistic renderer, two secure modes with
recipient unlock UI + static unlock page, RFC 5545 event serialization with preview/ICS
download, and reconnection of history/settings/mobile navigation. No deployment, push, or
external service.

## Technical Context

- TypeScript 5.9, React 19, Vite 8, Tailwind 4, npm workspaces; Node >= 22.
- Core: pure TS, `qrcode@1.5.4`, `jsqr@1.4.0`, `@noble/hashes` + `argon2-browser`.
- Tests: Vitest + happy-dom + Testing Library (core/web/cli) + zxing-wasm (test-only
  independent second decoder) + axe-core (a11y). Real-browser E2E: Python Playwright
  (`e2e/run_e2e.py`) against local Vite dev server + Node decode helper for exported PNGs.
- Storage: IndexedDB via core `storage.ts`; unchanged DB version, additive fields.
- Constraints: CPU-only, runs on Windows laptop, free deps only, no external deploy/push.

## Constitution Check

| Principle                   | Status | Evidence                                                                                            |
| --------------------------- | ------ | --------------------------------------------------------------------------------------------------- |
| Local-first & private       | PASS   | No network/storage service; fragment ciphertext only; no payload logs; no deploy.                   |
| Standards first / versioned | PASS   | ISO 18004 bytes+version table; RFC 5545; `omniqrsec:` v1 + `#v1.` link version.                     |
| Verified correctness        | PASS   | Independent jsQR verification on every artifact; zxing cross-check in tests; E2E downloads decoded. |
| Honest accessible UX        | PASS   | Capacity/mode/compatibility labels; explicit limitations; axe + mobile E2E.                         |
| Free modest engineering     | PASS   | No new runtime deps; pure CPU algorithms; verify.ps1 gate.                                          |

No violations requiring Complexity Tracking.

## Structure (real paths)

- Core (`packages/core/src/`): `capacity.ts` (new), `classic.ts`, `artistic.ts`,
  `secure.ts`, `payloads.ts`, `pipeline.ts` (new), `errors.ts`, `storage.ts`, `index.ts`.
- Core tests (`packages/core/test/`): `capacity.test.ts` (new), `artistic.test.ts`,
  `secure.test.ts`, `payloads.test.ts`, `pipeline.test.ts` (new), `storage.test.ts`.
- Web (`apps/web/`): `vite.config.ts`, `unlock.html` (new), `src/unlock.tsx` (new),
  `src/App.tsx`, `src/components/StructuredEditor.tsx`, `ScanView.tsx`,
  `ScanComponents.tsx`, `SettingsView.tsx`, `UnlockPanel.tsx` (new), `RasterArtwork.tsx`
  (new), `icons.tsx`, `src/lib/presets.ts`, `scan.ts`, `artisticImage.ts` (new),
  `artisticExport.ts` (new), `download.ts`, `pdfExport.ts`, `pwa.ts`, `public/sw.js`.
- Web tests (`apps/web/tests/`): `presets.test.ts`, `App.test.tsx`, `capacityUi` additions,
  `UnlockPanel.test.tsx` (new), `unlockUrl.test.ts` (new), `scan.test.ts` (new).
- E2E (`e2e/`): `run_e2e.py` (new), `decode_png.mjs` (new).
- Docs: `README.md`, `CHANGELOG.md`, `ROADMAP.md`, `docs/specifications/*`,
  `docs/security/threat-model.md`, `.specify/memory/constitution.md`, `specs/001-*`.
- Speckit artifacts: `spec.md`, `checklists/requirements.md`, `research.md`, `plan.md`,
  `tasks.md`, `data-model.md`.

## Phases

1. **Core foundations**: capacity table/analysis; byte-mode classic encoder; errors.
2. **Core creators**: RFC 5545 events; secure unlock URLs/detailed decrypt; artistic
   compositing + protected mask + fallback verification; shared pipeline; exports.
3. **Web integration**: capacity meter/guidance, artistic UI + export, secure modes +
   UnlockPanel + unlock page, event form/preview/ICS, history/settings/mobile fixes.
4. **Tests & docs**: unit/integration/E2E, docs/specs/threat model, Speckit convergence.
5. **Verification**: prettier, verify.ps1, E2E run, final report with honest limits.

## Testing Strategy

Test-first/regression for each bug: core unit tests for boundaries and malformed inputs;
independent decoders (jsQR + zxing-wasm) on final rasters including artistic PNGs; web
Testing Library tests for UI state/messages; real Chromium E2E for uploads, downloads,
scanner unlock, unlock page, ICS equality, mobile viewport. Physical camera/phone scanner
behaviour is explicitly listed as user-assisted, not simulated.
