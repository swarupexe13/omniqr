# Tasks — 001-bugfix-audit

Note: `checklists/requirements.md` is a reviewer-owned artifact left unchecked; the user's
brief explicitly authorised autonomous implementation, so tasks proceed while the checklist
remains for review.

## Phase 1 — Setup & Constitution

- [x] T001 Write `.specify/memory/constitution.md` grounded in existing docs/brief.
- [x] T002 Write `specs/001-bugfix-audit/spec.md`, `checklists/requirements.md`,
      `research.md`, `data-model.md`, `plan.md`, `tasks.md`.

## Phase 2 — Core foundations (P1 capacity)

- [x] T003 [US1] Add `packages/core/src/capacity.ts` with exact byte-capacity table
      (versions 1–40 × L/M/Q/H), `selectQrVersion`, `analyzeQrCapacity`.
- [x] T004 [US1] Update `packages/core/src/classic.ts` to force UTF-8 byte mode + explicit
      version selection, precise TOO_LONG message with bytes/limits, no truncation.
- [x] T005 [US1] Add `packages/core/test/capacity.test.ts`: 0–1000 words, exact boundaries at
      all levels, Unicode (Devanagari/Marathi/Hindi/emoji/CJK), dual-decoder round trips
      (jsQR + zxing-wasm), over-capacity errors without payload leakage.

## Phase 3 — Core creators

- [x] T006 [US4] Rewrite `packages/core/src/payloads.ts` event builder: RFC 5545
      VCALENDAR/VEVENT, UID/DTSTAMP, escaping, CRLF, 75-octet folding, IANA zone→UTC/DST
      conversion, all-day VALUE=DATE, organizer/URL, validation; keep legacy exports.
- [x] T007 [US3] Extend `packages/core/src/secure.ts`: `buildUnlockUrl`, `parseUnlockUrl`,
      `decryptStringDetailed`, validation (HTTPS/loopback rules, malformed/version errors).
- [x] T008 [US2] Replace `packages/core/src/artistic.ts` stubs with real pure-TS
      compositing: protected module mask (finder/timing/alignment/format/version), rounded
      rect/badge/duotone presets, candidate fallback + independent decode verification; keep
      legacy exports.
- [x] T009 [US5] Add `packages/core/src/pipeline.ts`: `encodeQr`, `classifyPayload`,
      `generateQrPipeline` (validation → optional encryption → capacity → encoding → rendering
      → verification); expand `errors.ts`; export from `index.ts`.
- [x] T010 [US5] Extend `packages/core/src/storage.ts` (settings `unlockPageUrl`, history
      modes `secure`/`artistic`, exportFormat `pdf`) and update storage tests.
- [x] T011 [US1–5] Update/add core tests: `payloads.test.ts` (RFC 5545 + DST + all-day),
      `secure.test.ts` (Mode A URLs, detailed failures, tamper, malformed), `artistic.test.ts`
      (mask protection, compositing, fallback, dual decode), `pipeline.test.ts` (encryption +
      artistic + compatibility).

## Phase 4 — Web integration (P1–P5)

- [x] T012 [US1] `App.tsx`: live capacity indicator + guidance, over-capacity remedies
      (switch level / open multi-frame prefilled), verified preview status, compatibility
      labels, artistic artifact preview/export, history recording, settings defaults,
      confirm-before-export, mobile tool navigation.
- [x] T013 [US2] Add `lib/artisticImage.ts`, `lib/artisticExport.ts`,
      `components/RasterArtwork.tsx`; rewrite Artistic form: upload/preview/remove, preset,
      sliders, optional password + confirm, Generate, verified preview, export PNG/SVG/PDF.
- [x] T014 [US3] Rewrite Secure form: Mode A/B selector, unlock page URL field with
      validation/localhost warning, live URL fit check, show/hide toggles, explicit Encrypt
      action; add `components/UnlockPanel.tsx`, `unlock.html`, `src/unlock.tsx`, Vite multi-page
      config, `lib/presets.ts` builders (`buildSecurePayload`), `lib/scan.ts` classification,
      `ScanView.tsx` unlock UI for envelope/unlock link, `ScanComponents.tsx` icons.
- [x] T015 [US4] Rewrite Event form: all-day, time zone, organizer, URL; live calendar
      preview; .ics download identical to payload; update `lib/presets.ts` + honest copy.
- [x] T016 [US5] `SettingsView.tsx`: unlock page URL setting, settings-changed event;
      `public/sw.js` cache bump + unlock.html precache; `MultiFrameView` optional initial text.

## Phase 5 — Web tests, E2E, docs

- [x] T017 [P] Add/update web tests: `presets.test.ts`, `securePresets.test.ts`,
      `artisticHelpers.test.ts`, `icsPreview.test.ts`, `classify.test.ts`, `UnlockPanel.test.tsx`,
      `UnlockPage.test.tsx`, `ScanView.test.tsx`, `App.test.tsx` (24 integration tests incl. real core
      render with synthetic image pixels and mocked canvas image decode), and `accessibility.test.tsx`.
- [x] T018 [P] Add `e2e/run_e2e.py` + `e2e/decode_png.mjs` and run real headless Chromium E2E:
      30 behaviour checks + clean-console check pass (capacity/Unicode/remedy, event preview/ICS/SVG/PDF
      equality, Secure Mode A/B, artistic upload/PNG/SVG/PDF/re-scan, history/settings, mobile 390×844
      no-overflow). Exports are independently decoded with ZXing-C++.
- [x] T019 [P] Update docs: README, CHANGELOG (Unreleased), ROADMAP, architecture overview,
      structured-presets, classic-qr-mode, scanning, threat model; add `artistic-qr.md`,
      `icalendar-event.md`, and `secure-unlock.md`.
- [x] T020 Run `scripts/verify.ps1` after formatting, rerun E2E after final code changes; record
      actual results in final report. Final gate exit 0: format/lint/typecheck clean, 424 tests pass
      (core 232, web 150, CLI 42), web+CLI build succeeds, production-dependency audit reports 0
      vulnerabilities. E2E passes 30 behaviour checks + clean-console check in bundled Chromium
      159.0.8154.6 (52.9s) and installed Edge 159.0.4402.55 (61.4s).

## Defects found and fixed during this pass

- Calendar payloads were previously reduced `VEVENT` text without `VCALENDAR`/`UID`/`DTSTAMP`;
  replaced with complete RFC 5545 output (T006).
- **Found by E2E:** the final `END:VCALENDAR` line lacked the RFC 5545 §3.1 terminating CRLF.
  Fixed in `packages/core/src/payloads.ts`; core and web tests and E2E now assert trailing CRLF.
- Settings/history import validation hardened (unknown modes/formats skipped; malformed files
  explained); IndexedDB/settings load failures no longer surface as unhandled failures.
- Modal markup used landmark elements (`header`/`main`/`footer`) nested inside dialogs; replaced
  with `div` wrappers and explicit dialog labels/close names (a11y tests).
- Scanner classification lagged behind new payload kinds; unified on core `classifyPayload`.
- E2E initially assumed unbounded cover-image pixels (600 px) but the documented privacy/CPU limit
  downscales to 512 px; test corrected, not the app. E2E also needed exact label matching for the
  password field because "Show password" also contains "password" (test-only locator fix).
- Real-browser probing on a clean build did not reproduce a hard 10–12 word stop; contributing
  factors documented in the final report (no live capacity guidance, structured-field growth, high
  ECC limits, possible stale PWA cache). Capacity/guidance/remedies were rebuilt regardless.

## Dependencies / Ordering

- T003 → T004 → T005; T006/T007/T008 parallelizable after T004; T009 after T004/T007/T008;
  web tasks after core exports (T010/T011); E2E after web integration + tests; docs last.
- No push/tag/release/deploy tasks (explicitly out of scope without user permission).

## Convergence

- Remaining gaps after verification are recorded in the final report rather than left
  unchecked silently. Any newly found defect is appended here during final verification.
