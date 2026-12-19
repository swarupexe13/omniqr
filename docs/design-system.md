# OmniQR Spatial Encoding Studio — Design System

This document describes the visual language, tokens, layout rules, and component conventions
introduced by the Spatial Encoding Studio redesign of the OmniQR web application. The
implementation lives in [`apps/web/src/styles.css`](../apps/web/src/styles.css) and the components
under [`apps/web/src/components`](../apps/web/src/components). The redesign changes presentation
only: encoding, verification, encryption, scanning, history storage, and export formats are
unchanged, and every exported file remains flat and independently decodable.

## 1. Direction and principles

The interface is modelled on a scientific instrument / engineering workstation rather than a
generic dashboard. Its subject is the QR matrix itself, shown as a real object in a dark
visualization chamber beside a flat, scan-ready proof dock.

1. **Workflow first.** The studio reads top to bottom as `01 / Content` → `02 / Recovery` →
   Generate → Download, with the three primary export actions (PNG, SVG, PDF) pinned to the
   stage panel where the verified code is shown.
2. **Real data only.** The chamber paints the actual generated matrix (or the verified artistic
   raster) with Canvas 2D. There are no sample codes, placeholder statistics, invented transfer
   speeds, or simulated detections. Empty and error states say what is missing and why.
3. **Decorative preview, authoritative export.** Stage accent colours, perspective tilt,
   lighting, float animation, and HUD decoration are explicitly labelled decorative. They never
   affect the flat scan copy or any exported PNG/SVG/PDF.
4. **Honest instrumentation.** Technical readouts use JetBrains Mono and tabular numerals:
   byte capacity, matrix version, recovery percentage, frame counts, and derived encode
   progress. Numbers are either measured or derived from actual data.
5. **Quiet depth, not neon noise.** Depth comes from layered surfaces, hairline borders,
   restrained glow in the chamber, and two accents (violet and cyan). Meaning is never carried
   by colour alone: status always pairs colour with text, icon, or shape.

## 2. Colour tokens

Tokens are CSS custom properties defined on `:root` (light) and `.dark` (dark) and mirrored to
Tailwind 4 via `@theme inline` so both `bg-surface`-style utilities and semantic classes resolve
to the same variables. Dark is the flagship theme; the light theme is a fully designed
counterpart, not an inversion filter.

### Core surfaces and text

| Role          | Token             | Dark (flagship)      | Light                   | Notes                                 |
| ------------- | ----------------- | -------------------- | ----------------------- | ------------------------------------- |
| Canvas        | `--canvas`        | `#080b14`            | `#f2f5fc`               | Page background, subtle ambient glows |
| Surface       | `--surface`       | `#141b2d`            | `#ffffff`               | Cards, panels, dialogs                |
| Surface 2     | `--surface-2`     | `#1a2338`            | `#f7f9ff`               | Inset wells, secondary rows           |
| Surface glass | `--surface-glass` | `rgba(20,27,45,.78)` | `rgba(255,255,255,.82)` | Sticky rail / overlays                |
| Field         | `--field`         | `#0e1426`            | `#f6f8fd`               | Inputs and selects                    |
| Ink           | `--ink`           | `#f1f5ff`            | `#0e1324`               | Primary text                          |
| Ink muted     | `--ink-muted`     | `#9aa7c7`            | `#55617d`               | Labels, descriptions                  |
| Ink subtle    | `--ink-subtle`    | `#808dae`            | `#67728d`               | Placeholders, tertiary metadata       |
| Line          | `--line`          | `#26314b`            | `#dbe2f2`               | Hairline borders                      |
| Line strong   | `--line-strong`   | `#3a486c`            | `#b9c4dd`               | Hover / emphasis borders              |

### Accent and semantic colours

| Role           | Token                  | Dark      | Light     | Use                                                                 |
| -------------- | ---------------------- | --------- | --------- | ------------------------------------------------------------------- |
| Primary accent | `--accent`             | `#7665ff` | `#5b4fe6` | Primary buttons, selection, focus ring, progress fill               |
| Accent text    | `--accent-text`        | `#a79dff` | `#4c40d4` | Accent-coloured labels on surfaces                                  |
| Accent ink     | `--accent-ink`         | `#070b16` | `#ffffff` | Text on accent fills (4.75:1 on `#7665ff` in dark, AA for any size) |
| Cyan           | `--cyan`               | `#32d9e6` | `#0b7f8c` | Secondary technical accent, Canvas module, HUD dots                 |
| Success        | `--success` / `--sage` | `#4ad6a0` | `#0f7a52` | Verified / ready states, restrained emerald                         |
| Danger         | `--danger`             | `#ff8093` | `#b3263d` | Errors and destructive actions (accessible coral)                   |
| Warning        | `--warning`            | `#f2b65a` | `#8a5a00` | Near-capacity and attention states                                  |
| Secondary rose | `--pink`               | `#f07bb5` | `#b83a7a` | Occasional module distinction only                                  |
| Focus ring     | `--focus-ring`         | `#a79dff` | `#5b4fe6` | 2 px `:focus-visible` outline, 2 px offset                          |

### Stage tokens

The visualization chamber is intentionally dark in both themes (defined once on `:root`) so the
real black-and-white QR texture stays legible and the 3D slab reads consistently:

| Token            | Value                  | Purpose                                                                                     |
| ---------------- | ---------------------- | ------------------------------------------------------------------------------------------- |
| `--stage-bg`     | `#070b16`              | Chamber base                                                                                |
| `--stage-bg-2`   | `#0c1327`              | Chamber gradient end                                                                        |
| `--stage-text`   | `#f1f5ff`              | HUD text                                                                                    |
| `--stage-muted`  | `#9aa8cb`              | Hints, deck notes                                                                           |
| `--stage-line`   | `rgba(255,255,255,.1)` | Chamber hairlines                                                                           |
| `--stage-accent` | `#7665ff` (default)    | Overridden per view by the decorative swatches (`#7665ff`, `#32d9e6`, `#34d399`, `#f5b455`) |

Stage accent swatches are always named `… stage accent` and marked decorative in the UI copy.
They never change the QR foreground/background (`#000000` / `#ffffff`), which are fixed in the
core renderer.

### Compatibility aliases

Legacy components referenced `--panel`, `--panel-strong`, `--panel-ink`, `--panel-muted`,
`--clay`, and `--pink`. Those names are kept as aliases mapped to the new palette so older rule
sets and tests continue to work without duplicating colours.

## 3. Typography

Three self-hosted variable fonts are bundled through Fontsource (no runtime CDN or network
request):

| Role               | Family                  | Package                               | Usage                                                                                                   |
| ------------------ | ----------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Display / headings | Space Grotesk Variable  | `@fontsource-variable/space-grotesk`  | `h1`–`h4`, the display headline, dialog titles, brand name                                              |
| Interface / body   | Inter Variable          | `@fontsource-variable/inter`          | Body text, labels, buttons, descriptions (OpenType `cv02/03/04/11`)                                     |
| Technical / data   | JetBrains Mono Variable | `@fontsource-variable/jetbrains-mono` | Section indices (`01 / Content`), payload strings, capacity numbers, coordinates, badges, JSON previews |

Rules:

- Headings use tight display tracking (`-0.015em`) and the display family; they are never set
  in monospace.
- Numeric data uses tabular numerals (`font-variant-numeric: tabular-nums`) so capacity and
  frame counters do not jitter.
- Minimum readable sizes are preserved in metadata and technical labels; micro-labels never go
  below `0.58rem` and are always paired with a larger label or accessible name.
- Fonts are emitted as language-subset `woff2` files (15 files total in the build); browsers
  fetch only the three Latin subsets (Inter 48 kB, JetBrains Mono 40 kB, Space Grotesk 22 kB)
  for an English UI. No font is fetched from a third-party host.

## 4. Layout and responsive structure

### Desktop shell

- `.app-shell` is a two-column grid: a `236px` sticky `.app-rail` (brand lockup, primary
  navigation, tools, theme toggle, GitHub link) plus the main workspace.
- The workspace uses `.studio-grid`: a left input/configuration panel (`editor-panel`) and a
  right stage column (`stage-column`). The stage column contains the preview panel
  (chamber + scan-proof dock + metadata + exports), followed by "Field notes" and the footer.
- The stage grid (`.stage-visual-grid`) pairs the 3D chamber with a narrow flat "Scan copy"
  dock (`.scan-proof`) at wider widths so users always see the authoritative scan-ready code
  next to the decorative preview.
- The OmniQR Canvas (artistic) mode uses `.studio-grid--canvas` with a slightly wider editor
  column to accommodate cover-image controls without squeezing the preview.

### Breakpoints

| Breakpoint          | Behaviour                                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `max-width: 1280px` | Editor column narrows to `405px` (`440px` for Canvas), stage deck tightens, chamber min-height reduced.                                            |
| `max-width: 1080px` | Rail becomes a sticky top bar; studio becomes a single column.                                                                                     |
| `max-width: 720px`  | Stage visual grid stacks chamber over scan-proof; deck sliders wrap; dialogs become full-width sheets.                                             |
| `max-width: 520px`  | Phone layout at 390×844: single vertical workflow, touch-sized controls, dialogs inset with no horizontal overflow; export actions stay reachable. |
| `min-width: 560px`  | Small enhancements for wider phones/tablets (pills, stat rows).                                                                                    |

Verified at 1440×1000 desktop (dark/light) and 390×844 mobile (dark/light): every sidebar
button, form, dialog, and the unlock page fits with zero horizontal overflow.

### Modal system

Secondary workspaces (Scan, History, Settings, Multi-frame, File transfer, Bulk, Shortcuts) render
through `App`'s `.modal-layer` wrapper (`role="dialog"`, `aria-modal="true"`,
`aria-labelledby`). Each view owns its `.dialog-card` root with a variant
(`.dialog-card--history`, `--settings`, `--transfer`, `--bulk`, `.scan-view`). The history
import/export sub-dialog portals above the modal layer (`.history-modal-layer`, z-index 90);
the bulk-actions menu is fixed-position (z-index 80) and dismisses on outside click (`Escape`
closes the open History dialog through the app-level handler).

## 5. Component conventions

- **Buttons**: `.btn` variants (`btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`,
  `btn-mono`, `btn-lg`) built on the token set, with minimum touch targets and visible
  `:focus-visible` outline. Icon-only buttons always carry an `aria-label` and a tooltip.
- **Inputs and fields**: `.field-input` / shared form primitives use `--field` background, hairline
  borders, accent focus ring, inline hint text, and an error state that pairs colour with an
  icon and message text.
- **Mode and recovery tiles**: radio inputs styled as selectable tiles (`.mode-tile`,
  `.recovery-tile`) with real radio semantics, selected borders, and descriptive sublabels.
  Error-correction tiles show both the letter and recovery percentage.
- **Capacity meter**: a `role="progressbar"` named "QR byte capacity used" with `aria-valuenow`,
  numeric usage in bytes (UTF-8), remaining-byte guidance, and overflow/action states. The
  numeric text and progress bar share a parent element.
- **Status pills and badges**: `.status-pill` (Waiting for input / Needs attention / Ready to
  scan) and `.badge` tones pair colour with text; `aria-live="polite"` announces status changes.
- **Studio card sections**: numbered `01 / …`, `02 / …` sections separate content, protection,
  and export decisions.
- **Stage deck**: segmented geometry control (3D / Flat / Compare), decorative accent swatches,
  Reset view, Fullscreen, and sliders (Horizontal, Vertical, Lighting) each with an `<output>`
  value and accessible name. See
  [`evaluation/redesign-3d-visualization.md`](evaluation/redesign-3d-visualization.md).
- **History library**: `.history-card` grid view and `.history-row` list view share the same
  data; cards show real generated QR thumbnails, mode/status badges, payload snippets, labels,
  tags, dates, and icon actions (Use, Download, Rename, Favourite, Delete). Bulk selection exposes
  a menu (`Bulk actions`) with Delete / Favourite / Tag actions.
- **Scanner**: a clearly active viewport with frame brackets and scanning beam, explicit
  source modes, format indicators, decoded preview, and a password unlock panel for encrypted
  results. Detection is only reported from a real decoder result; decoded URLs are never opened
  automatically.
- **OmniQR Secure**: protection mode cards (Mode A smartphone link, Mode B offline encrypted),
  password + confirm with reveal control, strength meter, capacity preflight, and scanner
  compatibility notes. The static `/unlock.html` page reuses the same visual language.
- **Modules (File transfer, Multi-frame, Bulk)**: dialogs in the workstation style with honest
  derived metrics — the file transfer result shows `Encode complete`, `N / N codes · 100%`,
  payload coverage, and per-frame SHA-256 integrity, never fabricated speeds or ETAs.
- **Empty and error states**: each workspace names the missing action and what will appear,
  instead of showing fake content or meaningless charts.

## 6. Motion and reduced motion

- Motion uses short durations (`--motion-fast: 140ms`, `--motion-med: 240ms`) with an ease-out
  curve; transitions are limited to colour, border, shadow, opacity, transform, and filter.
- The 3D chamber has one ambient float animation (`slab-float`) that pauses (via
  `animation-play-state`) when the chamber is offscreen or the tab is hidden (`.is-paused` via
  `IntersectionObserver` + `visibilitychange`), in Flat mode, and on low-power devices.
- The matrix assembly reveal lasts at most 520 ms (360 ms on low-power devices), is derived from
  real module data, and is skipped entirely for `prefers-reduced-motion: reduce`.
- `@media (prefers-reduced-motion: reduce)` collapses all animation and transition durations to
  `0.001ms`, disables `slab-float`, and skips the JavaScript reveal so the final matrix is
  painted immediately.
- No looping decorative canvas or expensive particle system runs in the background.

## 7. Accessibility

Target: **WCAG 2.2 AA**. The redesign preserves every existing accessible name, role, and test
hook and adds new coverage:

- **Landmarks and headings**: one `h1` ("Type it. Scan it."), labelled sections, and dialogs
  labelled by their titles.
- **Keyboard**: every control is reachable in order; the 3D stage is focusable and rotates with
  arrow keys (Shift = 10°, arrows = 4°), resets with `Home` or `0`, and exposes the same values
  through sliders. `Alt+S/M/F/B/H/G` open workspace tools, `Alt+K` opens the shortcut sheet,
  `Esc` closes dialogs; tool shortcuts are suppressed while another dialog is open.
- **Screen-reader clarity**: decorative stage layers, camera beams, and HUD text are
  `aria-hidden`; the single accessible preview is the flat scan copy (`role="img"`, name
  "Generated QR code preview" / "QR preview unavailable"); status changes use `aria-live`; the
  capacity meter has a progressbar role with values; password strength is exposed as a group label
  rather than a competing status role.
- **Colour independence**: every badge, error, status, and selected state has a text or icon
  counterpart.
- **Touch targets**: navigation, icon actions, swatches, and sliders are sized for touch at
  mobile widths.
- **Automated audits**: axe-core (WCAG A/AA rules) runs in unit tests over the main app (empty,
  generated, event preview, Secure form, artistic form), all dialogs, Scan view, Unlock page, and
  the populated History library with its bulk menu open, plus the 3D/flat stage.

Automated checks do not replace manual screen-reader testing; see
[known limitations](known-limitations.md).

## 8. CSS architecture and files

- **CSS-first tokens**: `:root`, `.dark`, and `@theme inline` define the complete palette,
  typography, radii, shadows, motion, and stage variables in `styles.css`.
- **Semantic classes** carry component skin; Tailwind utilities are used sparingly for layout
  and spacing inside TSX. Colours are consumed through tokens (`var(--surface)`, `bg-surface`,
  etc.), not hard-coded values in components (the only literal palette values live in tokens,
  stage accent definitions, and the QR renderer itself).
- **Sections in `apps/web/src/styles.css`**: Base → Shared primitives → App shell (rail + studio)
  → Stage → Field notes & footer → Scanner → History → Settings → Secondary modules → Secure
  unlock page + panel → Motion → Responsive → Reduced motion, print & fallbacks.
- **Theme handling**: `theme-init.js` applies the stored theme before paint to avoid flashes;
  the app stores `omniqr-theme`, emits `ThemeSyncEvent`, and respects system preference when
  set to system. Print styles hide the rail, stage deck, footer, and dialogs so only the flat
  code and content remain.

Key files:

| File                                                                                                     | Responsibility                                                                               |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/web/src/styles.css`                                                                                | Complete token set, primitives, layout, component skins, responsive and motion rules         |
| `apps/web/src/App.tsx`                                                                                   | Workspace shell, rail navigation, generator/stage/export composition, shortcuts, modal layer |
| `apps/web/src/components/QrStage.tsx`                                                                    | Interactive 3D / flat / compare preview stage with Canvas 2D texture                         |
| `apps/web/src/components/StructuredEditor.tsx`                                                           | Structured presets, event editor, Secure form, artistic form                                 |
| `apps/web/src/components/ScanView.tsx`, `ScanComponents.tsx`                                             | Scanner viewport, states, result and unlock presentation                                     |
| `apps/web/src/components/HistoryView.tsx`                                                                | Visual history library, bulk actions, import/export                                          |
| `apps/web/src/components/UnlockPage.tsx`, `UnlockPanel.tsx`                                              | Secure unlock page and scanner unlock panel                                                  |
| `apps/web/src/components/FileTransferView.tsx`, `MultiFrameView.tsx`, `BulkView.tsx`, `SettingsView.tsx` | Secondary module dialogs                                                                     |
| `apps/web/src/components/icons.tsx`, `BrandMark.tsx`, `ThemeToggle.tsx`                                  | Inline SVG icon set and shared chrome                                                        |
| `apps/web/tests/*`                                                                                       | Behaviour, accessibility, and stage tests for the design system                              |

## 9. Do and don't

**Do**

- Show the real QR matrix or verified raster in the stage, and keep the flat scan copy visible.
- Pair colour with text/icon for every state; use `aria-label` on icon-only buttons.
- Label decorative controls as decorative; keep exports black-and-white and verified.
- Keep technical readouts in mono with tabular numerals and honest units.
- Respect `prefers-reduced-motion`, keyboard focus, and low-power texture budgets.

**Don't**

- Don't add fake statistics, fake scanning detection, mock history entries, or simulated
  transfer speed/ETA.
- Don't claim colour QR encoding/capacity, "AI" image research, or hidden-data modes; those are
  documented research only.
- Don't feed stage colours, tilt, shadows, or lighting into exported files.
- Don't introduce heavy 3D/WebGL libraries, remote fonts, or third-party runtime APIs for the
  interface.
- Don't encode meaning in colour alone or remove accessible names in favour of visual polish.
