# Evaluation: interactive 3D QR visualization

This note records why the interactive preview is built as a **CSS 3D slab painted with a Canvas 2D
texture** rather than with Three.js/WebGL or a recorded animation, and documents the resulting
behaviour, limits, and test coverage. Measurements referenced here are recorded in
[redesign-performance.md](redesign-performance.md).

## 1. Requirements

The redesign called for a premium, futuristic, interactive 3D visualization of the QR code in the
main workspace with:

- the **real generated matrix** (never placeholder imagery or a fake render);
- drag and keyboard rotation, perspective/lighting/depth/accent controls, reset and fullscreen;
- a brief assembly animation driven by real data;
- graceful behaviour for reduced motion, low-power devices, missing canvas support, and
  offscreen tabs;
- no paid services, heavy assets, GPU requirement, or WebGL dependency;
- a flat scan-ready preview that is always available, and **exports that remain flat and
  scannable**.

The existing application is React 19 + TypeScript + Vite 8 with a framework-independent
`@omniqr/core` (pure TypeScript QR encoding, SVG rendering, RGBA rasterisation, jsQR decoding).
No 3D dependency existed, and adding one would have to justify its bundle, license, and
capability cost.

## 2. Options considered

| Option                                             | Fit                                                                                                        | Why not selected                                                                                                                                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **CSS 3D transforms + Canvas 2D texture (chosen)** | Real matrix texture, perspective, layered slab, lighting overlays and shadow via CSS; ~0 new dependencies. | Depth is bounded by CSS perspective/`preserve-3d` (no PBR, real-time shadows, or refraction).                                                                                                                                              |
| Three.js / WebGL scene                             | Richer lighting, geometry, shaders, post-processing.                                                       | Adds a large dependency and a GPU/WebGL requirement; context loss, battery and fallback complexity; accessibility needs a parallel DOM/2D path anyway; unnecessary for one textured slab. Contradicts the "no GPU requirement" constraint. |
| Pre-rendered video / GIF / sprite frames           | Easy to make look cinematic.                                                                               | Not generated from the real matrix per payload; heavy assets; scales poorly with versions 1–40 and artistic rasters; would be decoration rather than data.                                                                                 |
| SVG-only isometric illustration                    | Tiny, crisp, printable.                                                                                    | Static; cannot provide convincing drag rotation, live lighting, or the interactive controls requested.                                                                                                                                     |
| CSS 3D with inline SVG texture                     | Real matrix, crisp at any scale.                                                                           | Updating an SVG path per animation frame is heavier than `fillRect` calls on a single canvas; raster/artistic mode already needs 2D pixel compositing. Canvas 2D is still used for both classic and artistic inputs.                       |

## 3. Chosen design

`apps/web/src/components/QrStage.tsx` renders:

```
.qr-chamber (CSS vars: --stage-accent, --rx, --ry, --light-*, --light-angle)
  .qr-stage[role=group, tabIndex=0, aria-label="Interactive 3D QR stage…"]
    .qr-stage-ambient  (decorative blurred accent glow)
    .qr-stage-hud      (decorative live label, e.g. "Live matrix · 33 × 33")
    .qr-stage-scene    (aria-hidden; CSS perspective)
      .qr-slab-float   (ambient float animation, disabled when paused/low-power/reduced motion)
        .qr-slab       (preserve-3d; rotateX(var(--rx)) rotateY(var(--ry)) + depth/shadow)
          canvas.qr-slab-texture (640² normal / 440² low-power)  ← real matrix or verified raster
          .qr-slab-shade / .qr-slab-glare  ← lighting overlays from --light-*
    .qr-stage-hint     (decorative instruction)
  .stage-deck          (accessible controls: geometry, accent swatches, reset, fullscreen, sliders)
```

### 3.1 Data flow and fidelity

- The stage receives **only verified artifacts** from `App`:
  - classic/structured: the `QrMatrix` returned by the core pipeline after independent decode
    verification;
  - artistic: the verified `QrRaster` produced by the core compositing/verification step, plus
    the source cover (for compare).
- `drawClassicTexture` paints the final foreground/background (`#000000` / `#ffffff`) using the
  same quiet-zone layout as the exported code, calling `fillRect` per dark module.
- `drawRasterTexture` copies the verified RGBA raster into an offscreen canvas via
  `putImageData` and draws it scaled into the texture canvas.
- The stage never reads from or writes to exports. `App` exports from the core renderers and
  independently confirms decodability before saving, so stage accent, tilt, lighting, shadow,
  and animation cannot affect export bytes or scannability.

### 3.2 Interaction model

- **Drag to orbit:** pointer events (`pointerdown/move/up/cancel`) with pointer capture. For a
  mouse, only the primary button starts a drag. Horizontal movement changes `ry` at 0.45° per
  pixel and vertical movement changes `rx` at −0.4° per pixel, clamped to ±60°. Touch and pen
  pointers work through the same unified pointer events.
- **Keyboard:** with the stage focused, arrow keys adjust tilt in 4° steps (10° with Shift),
  `Home` or `0` resets the angle, and the stage exposes its instruction in its accessible name.
  Sliders (Horizontal, Vertical, Lighting) are real range inputs with labels and `<output>`
  values, so keyboard and assistive-technology users can set the same state.
- **Reset view:** returns tilt, lighting, accent, and compare split to defaults
  (`rx 14°, ry −18°, light 0.74, violet accent, compare 50%`).
- **Fullscreen:** uses the Fullscreen API on the chamber when available; if it is unavailable or
  rejected, toggles the `.is-fullscreen` fixed-position CSS fallback, and `Escape` exits the
  fallback.
- **Geometry control:** `3D`, `Flat`, and (when an artistic artifact exists) `Compare`.
  - `Flat` applies the same real texture without perspective for inspection and hides tilt
    sliders; the scan-proof dock remains the authoritative flat preview.
  - `Compare` shows a split view between the original cover and the verified raster on two
    560 px canvases with a range slider (`--compare-pos`). It auto-opens once when a verified
    artistic artifact arrives and falls back to `3D` when it is removed.
- **Assembly animation:** for classic codes, dark modules are drawn in a diagonal sweep over
  ≤520 ms (360 ms on low-power devices) using an ease-out cubic; artistic rasters reveal
  top-to-bottom. The animation is derived from the real matrix/raster, can be interrupted at any
  time by dragging, changing a control, or switching views (which snaps to the final frame), and
  is skipped entirely under `prefers-reduced-motion: reduce`.

### 3.3 Performance and resource strategy

- **No continuous JavaScript loop.** Ambient motion is a single CSS keyframe animation on the
  slab wrapper (`slab-float`); painting happens only when the source artifact changes (or during
  the short assembly). There is no `requestAnimationFrame` loop at idle.
- **Bounded texture budget.** The texture canvas is 640×640 CSS-independent pixels on normal
  devices and 440×440 when low power is detected (`pointer: coarse`, `hardwareConcurrency ≤ 4`,
  or `deviceMemory ≤ 4`), reducing fill cost and memory on phones. The canvas is not scaled by
  devicePixelRatio, intentionally bounding cost on high-DPI screens.
- **Offscreen and hidden-tab pause.** `IntersectionObserver` (threshold 0.05) and
  `visibilitychange` toggle `.is-paused`, which lowers the ambient glow and pauses the slab's
  float animation (`animation-play-state: paused`). The float also stays paused in Flat mode
  and on low-power devices. Non-intersecting or hidden stages do not animate.
- **Reduced motion.** `matchMedia('(prefers-reduced-motion: reduce)')` is read live (with change
  listener); when set, the stage paints the final matrix synchronously with no rAF and CSS media
  queries remove the slab animation and collapse transition durations.
- **Cleanup / disposal:** effects cancel pending animation frames, disconnect the observer,
  remove `visibilitychange`, `fullscreenchange`, and `keydown` listeners on unmount or dependency
  change. Compare canvases are only painted while the compare view is active. Offscreen canvas
  helpers are local to the paint call and released after use.
- **Static fallbacks:**
  - If `getContext('2d')` throws or returns `null`, the canvas is hidden and the slab shows an
    SVG rendering of the real matrix (`QrFallbackSvg`, with `shapeRendering="crispEdges"`). For
    artistic rasters without 2D support, a plain label directs the user to the flat scan-ready
    preview, which remains fully rendered and exportable.
  - If `requestFullscreen` is missing, the CSS fullscreen fallback is used.
  - If `IntersectionObserver` is missing, only visibility-based pausing applies.

### 3.4 Accessibility

- The decorative scene, rings, ambient glow, HUD, slab and overlays are `aria-hidden="true"`.
- The interactive stage is a labelled `role="group"` with keyboard support; in `Flat` it is
  removed from the tab order (`tabIndex=-1`) because tilt keys do not apply.
- The single accessible QR image on the page remains the flat scan copy in the adjacent
  "Scan-ready flat preview" dock (`role="img"`, "Generated QR code preview" or
  "QR preview unavailable"). The 3D stage does not compete with it for the `img` role.
- Reduced-motion preference is honoured, controls are native range inputs/buttons, and accent
  swatches carry explicit names and `aria-pressed`.
- Automated axe-core audits run on the stage in both 3D and Flat modes.

## 4. Measured behaviour (summary)

From `e2e/measure_perf.py` on headless Chromium 159 on the development machine (loopback, 1440×900,
DPR 1; details and caveats in [redesign-performance.md](redesign-performance.md)):

- Verified preview + slab texture visible after input: **61.3 ms median** under reduced motion
  (5 fresh runs; 50.5–136.5 ms range, includes encode + independent verification + layout).
- Normal-motion assembly: first slab pixels at **84–132 ms**, all modules drawn at
  **369–420 ms** (nominal budget 520 ms).
- Idle ambient motion pacing over 1.5 s: **60 fps** (90 frames, median 16.7 ms, p95 17.0 ms,
  0 frames > 25 ms).
- Low-power profile emulation (`hardwareConcurrency=2`, `deviceMemory=2`): stage gets
  `is-low-power`, texture size **440×440**.
- Reduced-motion emulation: computed `animation-name: none` on the slab and ambient layers; no
  rAF assembly is scheduled.

## 5. Testing coverage

- `apps/web/tests/QrStage.test.tsx` (Vitest + happy-dom) covers:
  - placeholder states (empty/error) and real matrix painting onto the texture canvas;
  - default angles/lighting/accent values, slider changes, keyboard arrow/Home handling, accent
    selection, and reset;
  - pointer drag rotation and clamp behaviour;
  - switching 3D ↔ Flat and hiding tilt controls;
  - compare auto-open on artifact arrival, slider updates, manual 3D ↔ Compare, fallback to 3D
    when the artifact is removed;
  - reduced motion (no rAF), normal motion (one initial rAF, first frame reveals only part of the
    matrix), low-power texture budget, missing 2D context fallback (SVG and raster text), and
    offscreen pause (`IntersectionObserver` callback toggling `is-paused`);
  - fullscreen CSS fallback and Escape exit;
  - axe-core audit in 3D and Flat modes.
- Real-browser E2E (`e2e/run_e2e.py`, Chromium and Edge) verifies the rendered app end to end:
  the real-matrix stage, flat preview, exports decode with ZXing-C++, artistic compare/verified
  export, scanner reuse, and zero console errors on desktop and mobile viewports. It does not
  pixel-diff the 3D slab; export decodability is the authoritative scannability check.
- `e2e/measure_perf.py` reproduces the measured performance figures.

## 6. Known limitations and when to revisit

- **No PBR/WebGL effects.** Shadows, glare, and depth are CSS layers driven by two lighting
  variables. This is deliberate (no GPU requirement, small bundle). If true 3D geometry or
  physically based lighting becomes a product requirement, a lazily loaded, capability-gated
  WebGL renderer could be added behind the same verified-artifact contract while keeping flat
  exports and this CSS 3D path as fallback.
- **Browsers without CSS 3D transforms** flatten the slab composition. The real matrix still
  renders; the flat scan copy remains the authoritative preview.
- **Texture resolution** is fixed at 640 px (440 px low power), independent of DPR. At very large
  fullscreen sizes on high-DPI displays the slab texture is upscaled and may look softer than the
  vector flat preview — intentional to bound CPU and memory.
- **Headless / software rendering** in automated measurements differs from real phone GPUs and
  Safari/Firefox. Physical-device visual and performance checks remain outstanding (see
  [known limitations](../known-limitations.md)).
- **Colour accents are decorative.** The stage never offers colour QR encoding or capacity
  claims; see the colour-code research note
  ([`docs/research/phase-5-colour-codes.md`](../research/phase-5-colour-codes.md)).
