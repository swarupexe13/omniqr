# Evaluation: measured performance of the redesigned web app

All figures below were produced by [`e2e/measure_perf.py`](../../e2e/measure_perf.py) against the
**production build** (`apps/web/dist`, served locally by `vite preview`) on the development
machine. They are reproducible observations from one environment, not field data or guarantees.

## 1. Environment and method

- **Browser:** headless Chromium `159.0.8154.6` via Playwright (`channel=chromium`).
- **Viewport:** 1440×900, `device_scale_factor=1`, locale `en-US`, `color_scheme=dark`.
- **Server:** local `vite preview` on loopback (`http://127.0.0.1:<free port>`), so network
  latency is effectively zero; timings reflect compute, parse, style, layout, and paint only.
- **Host:** Windows development machine reporting `navigator.hardwareConcurrency = 12`
  (12 logical threads). Headless Chromium is software-rendered/composited according to its
  normal headless configuration; WebGL was **not** used by the application.
- **No cache warming across load samples:** each of the 5 load samples uses a fresh browser
  context.

Reproduce:

```bash
npm run build
python e2e/measure_perf.py --json perf.json
# optional: --channel msedge, --base-url http://127.0.0.1:5173
```

The script:

1. reads every built asset, records raw size, and computes gzip level-9 size (static servers
   normally use similar gzip/brotli compression);
2. for `/` and `/unlock.html`, opens 5 fresh contexts, waits for network idle and the first
   heading, and records Navigation Timing, First Contentful Paint, and JS heap via
   `performance.memory`;
3. under `reduced_motion="reduce"`, types a URL into the content field and measures via rAF
   until the verified preview image exists and the slab canvas contains dark QR modules
   (5 runs); reads the computed animation names;
4. under normal motion, records the slab canvas pixel signature, re-types the payload 3 times,
   and measures when the first dark pixels appear and when the canvas signature matches the
   fully drawn matrix;
5. samples `requestAnimationFrame` deltas for 1500 ms while the idle stage float animation runs;
6. opens a context with `hardwareConcurrency = 2` and `deviceMemory = 2` to verify the low-power
   path.

Caveats: reduced-motion timings are quantised by rAF (~16.7 ms at 60 Hz) and include the entire
input → encode → independent decode verification → React render → canvas paint path. `load`
events here are local-loopback numbers and exclude real network transfer; FCP includes webfont
loading/swap depending on timing.

## 2. Build output and code splitting

Vite production build: **308 modules transformed**, build time ~0.6 s. Hashed assets under
`apps/web/dist/assets`:

### Initial JavaScript and CSS

| Entry                      | File                                           | Raw bytes   | gzip-9 bytes |
| -------------------------- | ---------------------------------------------- | ----------- | ------------ |
| `index.html` (studio)      | `main-*.js`                                    | 164,604     | 42,951       |
| `index.html` (studio)      | `pwa-*.js` (shared core + React runtime chunk) | 474,651     | 155,616      |
| `index.html` (studio)      | `pwa-*.css` (full design system)               | 101,145     | 20,094       |
| **Initial total (index)**  |                                                | **740,400** | **218,661**  |
| `unlock.html`              | `unlock-*.js`                                  | 4,966       | 1,867        |
| `unlock.html`              | shared `pwa-*.js`                              | 474,651     | 155,616      |
| `unlock.html`              | shared `pwa-*.css`                             | 101,145     | 20,094       |
| **Initial total (unlock)** |                                                | **580,762** | **177,577**  |

The unlock page ships only a ~5 kB entry on top of the shared chunk and stylesheet; it does not
load the studio UI.

### Lazy chunks (loaded on demand)

| Chunk (feature)                              | Raw bytes | gzip-9 bytes | When loaded            |
| -------------------------------------------- | --------- | ------------ | ---------------------- |
| `html2canvas-*.js` (artistic export path)    | 199,219   | 45,607       | Artistic raster export |
| `jspdf.es.min-*.js` (PDF export)             | 398,545   | 127,793      | PDF export only        |
| `index.es-*.js` (PDF support chunk)          | 151,456   | 48,484       | PDF export only        |
| `purify.es-*.js` (sanitisation for PDF path) | 30,468    | 12,055       | PDF export only        |

The initial studio load does **not** fetch html2canvas, jsPDF, or DOMPurify. The interactive 3D
stage adds **no third-party dependency** and no WebGL chunk; it is part of `main` and the core
shared chunk.

### Fonts

15 language-subset `woff2` variable font files are emitted (Space Grotesk, Inter, JetBrains
Mono). An English UI fetches only the three Latin subsets actually used on first load:

| Font                            | File                                       | Raw / transfer bytes |
| ------------------------------- | ------------------------------------------ | -------------------- |
| Inter Variable (Latin)          | `inter-latin-wght-normal-*.woff2`          | 48,368               |
| JetBrains Mono Variable (Latin) | `jetbrains-mono-latin-wght-normal-*.woff2` | 40,404               |
| Space Grotesk Variable (Latin)  | `space-grotesk-latin-wght-normal-*.woff2`  | 22,288               |
| **Total fetched fonts**         |                                            | **111,060**          |

All fonts are served same-origin from the app bundle (no Google Fonts/CDN); `woff2` is already
compressed. Other language subsets (Latin-ext, Cyrillic, Greek, Vietnamese) are emitted but
only requested when page text needs them.

### Observed network requests on first load (navigation timing `transferSize`)

- Studio: `pwa-*.js` 156,409 B, `main-*.js` 43,265 B, CSS 20,499 B, three fonts
  (~48.7 + 40.7 + 22.6 kB), `favicon.svg` 788 B, `theme-init.js` 680 B — matches the gzip-9
  figures plus headers, confirming lazy chunks are not fetched initially.
- Unlock page: shared JS 156,409 B, CSS 20,499 B, `unlock-*.js` 2,156 B, three fonts, favicon,
  `theme-init.js`.

## 3. Initial load timings (median of 5 fresh contexts)

| Metric                                      | Studio `/`             | Unlock `/unlock.html` |
| ------------------------------------------- | ---------------------- | --------------------- |
| TTFB (local preview)                        | 4.1 ms                 | 3.3 ms                |
| DOMContentLoaded (min / median / max)       | 83.7 / 91.6 / 92.0 ms  | 61.8 / 71.4 / 82.8 ms |
| Load event (min / median / max)             | 86.9 / 99.0 / 108.7 ms | 62.2 / 80.5 / 94.3 ms |
| First Contentful Paint (min / median / max) | 204 / 228 / 240 ms     | 116 / 156 / 168 ms    |
| JS heap after load (median)                 | 5.16 MB                | 4.54 MB               |

Interpretation: on a local production preview the shell parses and loads in ~100 ms and paints
its first content at ~230 ms (studio) / ~155 ms (unlock page). Most of FCP is stylesheet parse
and font/image paint rather than JavaScript execution (DCL ≈ load ≈ ~90 ms).

## 4. Generation and 3D stage interaction

### 4.1 Reduced motion: input → verified preview + slab texture

In a context emulating `prefers-reduced-motion: reduce`, the script enters
`https://omniqr.studio/perf/reduced?run=N`, waits until the flat preview element exists and the
slab texture canvas contains dark modules, measured across animation frames:

| Run        | Preview visible | Slab texture painted |
| ---------- | --------------- | -------------------- |
| 1          | 136.5 ms        | 136.5 ms             |
| 2          | 63.9 ms         | 63.9 ms              |
| 3          | 60.1 ms         | 60.1 ms              |
| 4          | 50.5 ms         | 50.5 ms              |
| 5          | 61.3 ms         | 61.3 ms              |
| **Median** | **61.3 ms**     | **61.3 ms**          |

The flat preview and the slab texture become visible in the same frame, as expected: reduced
motion paints the final matrix synchronously (no rAF assembly). The first sample is the slowest
(initial font/style/JS settling); subsequent runs are 50–64 ms. Computed styles confirm
`animation-name: none` for both the slab and ambient layers while the motion query matches.

### 4.2 Normal motion: real-data assembly

Warm-up generation establishes the expected fully drawn canvas signature; the payload is then
re-entered three times (cleared between trials) and the script records when the first dark
module appears and when the canvas signature equals the complete matrix:

| Trial | First visible slab pixels | All modules drawn | Nominal animation duration |
| ----- | ------------------------- | ----------------- | -------------------------- |
| 1     | 84.4 ms                   | 369.3 ms          | 520 ms                     |
| 2     | 120.1 ms                  | 403.1 ms          | 520 ms                     |
| 3     | 131.7 ms                  | 420.2 ms          | 520 ms                     |

First pixels appear within ~5–8 frames of input (encode + independent decode verification +
React commit + first assembled paint). Every module is on the slab at 369–420 ms, before the
520 ms nominal budget, because the reveal maps module diagonal position onto the first 78% of
the progress window. The measured full-draw time includes encode/verify time before the first
animation frame.

### 4.3 Idle frame pacing

With the generated stage on screen and its ambient slab float running, 1500 ms of rAF sampling
recorded:

- 90 frames in 1500 ms → **60.0 fps** average;
- median frame interval **16.7 ms**, p95 **17.0 ms**, max **17.0 ms**;
- **0** frames slower than 25 ms.

Because the ambient float is a compositor-driven CSS transform animation (not a JS loop), the
main thread stays idle between frames in this measurement. JS heap after generation measured
**19.67 MB** (`performance.memory`), compared with 5.16 MB on initial load.

### 4.4 Low-power profile

With `hardwareConcurrency = 2` and `deviceMemory = 2` injected before page scripts:

- the stage element carries `is-low-power`;
- the slab texture canvas is **440×440** instead of 640×640 (52.7% fewer pixels);
- ambient float animation is paused and slab shadow layers are reduced by CSS;
- the assembly duration is shortened from 520 ms to 360 ms.

## 5. What is not measured / limitations of these numbers

- **Physical devices were not tested.** No phone, tablet, Safari, Firefox, or Edge-mobile runtime
  measurements exist yet; headless Chromium on a 12-thread desktop with loopback networking is
  not representative of low-end mobile CPUs, high-DPR displays, or real network latency.
- **Memory is a single heap snapshot**, not a leak or long-session stress profile. The stage
  disposes animation frames/listeners/observers on cleanup by code inspection and unit tests,
  but no automated heap-growth test runs over repeated generations.
- **CSS compositing cost** (blur/glow/shadow and `preserve-3d`) is measured indirectly through
  frame pacing at 1440×900 DPR 1 only; 4K or high-DPR compositing may cost more.
- **No Lighthouse/WebPageTest/CrUX field data** was collected; the app makes no network calls,
  so third-party requests are absent.
- **Bundle sizes** include the pre-existing core (QR encoder, jsQR decoder, Argon2id, noble
  ciphers, multi-frame/binary transfer code) in the shared `pwa` chunk; the redesign added the
  self-hosted fonts and CSS rather than new JS libraries.
