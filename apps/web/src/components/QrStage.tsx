import {
  buildQrPath,
  createQrLayout,
  QR_BACKGROUND,
  QR_FOREGROUND,
  type QrMatrix,
  type QrRaster,
  type RgbaImage,
} from '@omniqr/core';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import { cn } from '../lib/cn';
import {
  CubeIcon,
  GridIcon,
  MaximizeIcon,
  MinimizeIcon,
  RotateCcwIcon,
  SlidersIcon,
} from './icons';

export interface StageCompareData {
  readonly cover: RgbaImage;
  readonly raster: QrRaster;
}

interface QrStageProps {
  /** Real encoded matrix for classic / structured codes. */
  readonly matrix?: QrMatrix | null;
  /** Verified raster for artistic codes. */
  readonly raster?: QrRaster | null;
  /** When provided, enables the before/after canvas comparison view. */
  readonly compare?: StageCompareData | null;
}

type ViewMode = '3d' | 'flat' | 'compare';
type AccentId = 'violet' | 'cyan' | 'emerald' | 'amber';

const ACCENTS: readonly { id: AccentId; label: string; hex: string }[] = [
  { id: 'violet', label: 'Violet stage accent', hex: '#7665ff' },
  { id: 'cyan', label: 'Cyan stage accent', hex: '#32d9e6' },
  { id: 'emerald', label: 'Emerald stage accent', hex: '#34d399' },
  { id: 'amber', label: 'Amber stage accent', hex: '#f5b455' },
];

const DEFAULT_VIEW = { rx: 14, ry: -18, light: 0.74, accent: 'violet' as AccentId, compare: 50 };
const MIN_TILT = -60;
const MAX_TILT = 60;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    onChange();
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

function detectLowPower(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const fewCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  return Boolean(coarse || fewCores || lowMemory);
}

function get2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

function drawClassicTexture(
  ctx: CanvasRenderingContext2D,
  matrix: QrMatrix,
  size: number,
  progress: number,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = QR_BACKGROUND;
  ctx.fillRect(0, 0, size, size);

  const total = matrix.size + 8;
  const cell = Math.max(1, Math.floor(size / total));
  const offset = Math.floor((size - cell * total) / 2);
  const maxDiagonal = Math.max(1, (matrix.size - 1) * 2);
  const revealWindow = 0.78;
  const reveal = progress >= 1 ? 1 : easeOutCubic(progress) * revealWindow;

  ctx.fillStyle = QR_FOREGROUND;
  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row];
    if (!line) continue;
    for (let col = 0; col < matrix.size; col += 1) {
      if (line[col] !== 1) continue;
      if (progress < 1) {
        const threshold = ((row + col) / maxDiagonal) * revealWindow * 0.94;
        if (threshold > reveal) continue;
      }
      ctx.fillRect(offset + (col + 4) * cell, offset + (row + 4) * cell, cell, cell);
    }
  }
}

function drawRasterTexture(
  ctx: CanvasRenderingContext2D,
  raster: QrRaster,
  size: number,
  progress: number,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = QR_BACKGROUND;
  ctx.fillRect(0, 0, size, size);

  const source = document.createElement('canvas');
  source.width = raster.width;
  source.height = raster.height;
  const sourceCtx = get2dContext(source);
  if (!sourceCtx) return;
  sourceCtx.putImageData(
    new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height),
    0,
    0,
  );

  const visible = progress >= 1 ? raster.height : Math.max(1, Math.ceil(raster.height * progress));
  const destHeight = (visible / raster.height) * size;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, raster.width, visible, 0, 0, size, Math.min(size, destHeight));
}

function paintRgbaSquare(
  canvas: HTMLCanvasElement,
  image: { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray },
  size: number,
): void {
  const ctx = get2dContext(canvas);
  if (!ctx) return;
  canvas.width = size;
  canvas.height = size;

  const source = document.createElement('canvas');
  source.width = image.width;
  source.height = image.height;
  const sourceCtx = get2dContext(source);
  if (!sourceCtx) return;
  sourceCtx.putImageData(
    new ImageData(new Uint8ClampedArray(image.data), image.width, image.height),
    0,
    0,
  );

  ctx.fillStyle = QR_BACKGROUND;
  ctx.fillRect(0, 0, size, size);
  const scale = Math.min(size / image.width, size / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, (size - drawWidth) / 2, (size - drawHeight) / 2, drawWidth, drawHeight);
}

function QrFallbackSvg({ matrix }: { readonly matrix: QrMatrix }) {
  const layout = createQrLayout(matrix, {
    margin: 4,
    targetSize: 1024,
    foreground: QR_FOREGROUND,
    background: QR_BACKGROUND,
  });
  const path = buildQrPath(matrix, layout);
  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="qr-slab-texture"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <rect width={layout.width} height={layout.height} fill={layout.background} />
      <path d={path} fill={layout.foreground} shapeRendering="crispEdges" />
    </svg>
  );
}

/**
 * Decorative, honest placeholder shown in the stage chamber whenever no
 * verified code exists yet. The accessible text lives in the flat proof dock
 * (`PreviewPlaceholder`) so there is only one preview name on the page.
 */
export function StagePlaceholder({ state }: { readonly state: 'empty' | 'error' }) {
  const isError = state === 'error';
  const lit = useMemo(() => (isError ? [0, 4, 8] : [0, 1, 3, 5, 6, 8]), [isError]);
  return (
    <div className={cn('stage-empty', isError && 'is-error')} aria-hidden="true">
      {isError ? (
        <div className="stage-empty-rings">
          <div className="stage-empty-glyph">
            {Array.from({ length: 9 }, (_, index) => (
              <span key={index} className={lit.includes(index) ? 'is-lit' : undefined} />
            ))}
          </div>
        </div>
      ) : (
        <svg viewBox="0 0 300 196" className="prism" fill="none">
          <defs>
            <linearGradient id="prism-edge" x2="1" y2="1">
              <stop stopColor="#78fff8" />
              <stop offset=".46" stopColor="#b9aaff" />
              <stop offset="1" stopColor="#7754ff" />
            </linearGradient>
            <linearGradient id="prism-face" x2=".8" y2="1">
              <stop stopColor="#5954bc" />
              <stop offset="1" stopColor="#201450" />
            </linearGradient>
          </defs>
          <g stroke="url(#prism-edge)">
            <ellipse cx="150" cy="125" rx="141" ry="46" strokeDasharray="2 6" opacity=".55" />
            {[46, 23, 0].map((dy) => (
              <g key={dy} transform={`translate(150 ${76 + dy}) scale(1 .56) rotate(45)`}>
                <rect
                  x="-79"
                  y="-79"
                  width="158"
                  height="158"
                  rx="18"
                  fill={dy === 0 ? 'url(#prism-face)' : '#6345ff'}
                  fillOpacity={dy === 0 ? 1 : 0.25}
                  strokeWidth="2"
                />
                <rect x="-75" y="-75" width="150" height="150" rx="15" opacity=".4" />
              </g>
            ))}
          </g>
          <g transform="translate(150 76) scale(1 .56) rotate(45) translate(-54 -54)">
            {[
              '111010111',
              '101000101',
              '111011111',
              '000001000',
              '101110101',
              '000100010',
              '111011011',
              '101001010',
              '111010110',
            ].map((row, y) =>
              Array.from(
                row,
                (bit, x) =>
                  bit === '1' && (
                    <rect
                      key={y * 9 + x}
                      x={12 * x}
                      y={12 * y}
                      width="10"
                      height="10"
                      rx="2"
                      fill={x + y < 8 ? '#f9faff' : '#79fafa'}
                    />
                  ),
              ),
            )}
          </g>
          <path
            stroke="#97faff"
            strokeWidth="2"
            d="M39 41h12m-6-6v12m202 5h8m-4-4v8M67 164h8m-4-4v8"
          />
        </svg>
      )}
      <p className="stage-empty-title">
        {isError ? 'Nothing was generated' : 'Chamber standing by'}
      </p>
      <p className="stage-empty-text">
        {isError
          ? 'Check the highlighted field and try again.'
          : 'Add content to see your code in 3D.'}
      </p>
    </div>
  );
}

/**
 * Interactive preview chamber. Renders the *actual* encoded matrix (or the
 * verified artistic raster) onto a CSS-3D slab using Canvas 2D — no WebGL, no
 * placeholder imagery. Exports never read from this component.
 */
export function QrStage({ matrix = null, raster = null, compare = null }: QrStageProps) {
  const reducedMotion = useReducedMotion();
  const [lowPower] = useState(detectLowPower);
  const textureSize = lowPower ? 440 : 640;

  const [view, setView] = useState<ViewMode>(() => (compare ? 'compare' : '3d'));
  const [rx, setRx] = useState(DEFAULT_VIEW.rx);
  const [ry, setRy] = useState(DEFAULT_VIEW.ry);
  const [light, setLight] = useState(DEFAULT_VIEW.light);
  const [accent, setAccent] = useState<AccentId>(DEFAULT_VIEW.accent);
  const [comparePos, setComparePos] = useState(DEFAULT_VIEW.compare);
  const [interacting, setInteracting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [textureFailed, setTextureFailed] = useState(false);
  const [lastCompare, setLastCompare] = useState(Boolean(compare));

  const chamberRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const textureRef = useRef<HTMLCanvasElement>(null);
  const compareBeforeRef = useRef<HTMLCanvasElement>(null);
  const compareAfterRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    rx: number;
    ry: number;
  } | null>(null);
  const finishAssemblyRef = useRef<() => void>(() => undefined);
  const compareSliderId = useId();

  const hasContent = Boolean(matrix || raster);
  const accentHex = ACCENTS.find((entry) => entry.id === accent)?.hex ?? '#7665ff';

  // When a verified artistic artifact arrives, reveal the before/after compare
  // view once; when it goes away, fall back to 3D. Adjusting state during render
  // avoids an extra effect pass and matches React's "derive from props" pattern.
  if (Boolean(compare) !== lastCompare) {
    setLastCompare(Boolean(compare));
    if (compare) {
      setView('compare');
    } else if (view === 'compare') {
      setView('3d');
    }
  }

  const finishAssembly = useCallback(() => {
    finishAssemblyRef.current();
  }, []);

  // Paint the real matrix / raster onto the slab texture. Progressive module
  // assembly is derived from the generated data, runs once for <= 520 ms, is
  // immediately interruptible, and is skipped for reduced motion.
  useEffect(() => {
    if (!hasContent) return;
    const canvas = textureRef.current;
    if (!canvas) return;
    const ctx = get2dContext(canvas);
    if (!ctx) {
      setTextureFailed(true);
      return;
    }
    setTextureFailed(false);

    const draw = (progress: number) => {
      if (matrix) drawClassicTexture(ctx, matrix, textureSize, progress);
      else if (raster) drawRasterTexture(ctx, raster, textureSize, progress);
    };

    if (reducedMotion) {
      draw(1);
      finishAssemblyRef.current = () => undefined;
      return;
    }

    let cancelled = false;
    let raf = 0;
    const startedAt =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const duration = lowPower ? 360 : 520;

    finishAssemblyRef.current = () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      draw(1);
      finishAssemblyRef.current = () => undefined;
    };

    draw(0);
    const step = () => {
      if (cancelled) return;
      const now =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      const progress = Math.min(1, (now - startedAt) / duration);
      draw(progress);
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      } else {
        draw(1);
        finishAssemblyRef.current = () => undefined;
      }
    };
    raf = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
    };
  }, [matrix, raster, textureSize, lowPower, reducedMotion, hasContent]);

  // Pause ambient motion while the chamber is offscreen or the tab is hidden.
  useEffect(() => {
    const element = chamberRef.current;
    if (!element) return;
    let intersecting = true;
    const update = () => {
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      setPaused(!intersecting || hidden);
    };
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          intersecting = entry ? entry.isIntersecting : true;
          update();
        },
        { threshold: 0.05 },
      );
      observer.observe(element);
    }
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  // Sync real fullscreen state (CSS class covers browsers without the API).
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  // Before/after canvases only render while the compare view is visible.
  useEffect(() => {
    if (view !== 'compare' || !compare) return;
    if (compareBeforeRef.current) paintRgbaSquare(compareBeforeRef.current, compare.cover, 560);
    if (compareAfterRef.current) paintRgbaSquare(compareAfterRef.current, compare.raster, 560);
  }, [view, compare]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (view !== '3d') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    finishAssembly();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a progressive enhancement.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      rx,
      ry,
    };
    setInteracting(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    setRy(clamp(Math.round(drag.ry + dx * 0.45), MIN_TILT, MAX_TILT));
    setRx(clamp(Math.round(drag.rx - dy * 0.4), MIN_TILT, MAX_TILT));
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setInteracting(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore capture errors.
    }
  }

  function handleStageKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (view !== '3d') return;
    const step = event.shiftKey ? 10 : 4;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      finishAssembly();
      setRy((value) => clamp(value - step, MIN_TILT, MAX_TILT));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      finishAssembly();
      setRy((value) => clamp(value + step, MIN_TILT, MAX_TILT));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      finishAssembly();
      setRx((value) => clamp(value + step, MIN_TILT, MAX_TILT));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      finishAssembly();
      setRx((value) => clamp(value - step, MIN_TILT, MAX_TILT));
    } else if (event.key === 'Home' || event.key === '0') {
      event.preventDefault();
      finishAssembly();
      setRx(DEFAULT_VIEW.rx);
      setRy(DEFAULT_VIEW.ry);
    }
  }

  function selectView(next: ViewMode) {
    finishAssembly();
    setView(next);
    dragRef.current = null;
    setInteracting(false);
  }

  function resetView() {
    finishAssembly();
    setRx(DEFAULT_VIEW.rx);
    setRy(DEFAULT_VIEW.ry);
    setLight(DEFAULT_VIEW.light);
    setAccent(DEFAULT_VIEW.accent);
    setComparePos(DEFAULT_VIEW.compare);
  }

  async function toggleFullscreen() {
    const element = chamberRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (typeof element.requestFullscreen === 'function') {
        await element.requestFullscreen();
        return;
      }
    } catch {
      // Fall through to the CSS fixed-position fullscreen fallback.
    }
    setFullscreen((value) => !value);
  }

  const chamberStyle = {
    '--stage-accent': accentHex,
    '--rx': rx,
    '--ry': ry,
    '--light-level': light,
    '--light-x': `${clamp(50 + ry * 1.1, 8, 92)}%`,
    '--light-y': `${clamp(35 - rx * 1.2, 8, 92)}%`,
    '--light-angle': `${135 - ry * 1.2}deg`,
  } as CSSProperties;

  const compareStyle = { '--compare-pos': `${comparePos}%` } as CSSProperties;
  const hudLabel = compare
    ? view === 'compare'
      ? 'Verified raster · compare'
      : view === 'flat'
        ? 'Verified raster · flat'
        : 'Verified raster · 3D'
    : matrix
      ? `Live matrix · ${matrix.size} × ${matrix.size}`
      : 'Live preview';

  const stageLabel =
    view === 'compare'
      ? 'Before and after comparison: original artwork and verified QR code.'
      : view === 'flat'
        ? 'Flat preview of the QR code. The scan-ready copy sits beside the chamber.'
        : 'Interactive 3D QR stage. Drag, or use the arrow keys, to rotate the real matrix. Press 0 to reset the view.';

  return (
    <div
      ref={chamberRef}
      className={cn('qr-chamber', fullscreen && 'is-fullscreen')}
      style={chamberStyle}
    >
      {view === 'compare' && compare ? (
        <div className="qr-stage is-compare" role="group" aria-label={stageLabel}>
          <span className="qr-stage-hud" aria-hidden="true">
            <span className="qr-stage-hud-dot" />
            {hudLabel}
          </span>
          <div className="artistic-compare">
            <div className="artistic-compare-frame" style={compareStyle}>
              <canvas ref={compareBeforeRef} aria-hidden="true" />
              <canvas ref={compareAfterRef} className="compare-after" aria-hidden="true" />
              <div className="artistic-compare-divider" aria-hidden="true" />
              <div className="artistic-compare-tags" aria-hidden="true">
                <span className="artistic-compare-tag">Original artwork</span>
                <span className="artistic-compare-tag">Verified QR</span>
              </div>
            </div>
            <div className="artistic-compare-slider">
              <label htmlFor={compareSliderId} className="sr-only">
                Compare original artwork with the verified QR code
              </label>
              <span aria-hidden="true">Original ↔ QR</span>
              <input
                id={compareSliderId}
                type="range"
                min={0}
                max={100}
                step={1}
                value={comparePos}
                onChange={(event) => setComparePos(Number(event.target.value))}
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={stageRef}
          className={cn(
            'qr-stage',
            view === 'flat' && 'is-flat',
            interacting && 'is-interacting',
            paused && 'is-paused',
            lowPower && 'is-low-power',
          )}
          role="group"
          aria-label={stageLabel}
          tabIndex={view === '3d' ? 0 : -1}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={handleStageKeyDown}
        >
          <div className="qr-stage-ambient" aria-hidden="true" />
          <span className="qr-stage-hud" aria-hidden="true">
            <span className="qr-stage-hud-dot" />
            {hudLabel}
          </span>
          <div className="qr-stage-scene" aria-hidden="true">
            <span className="qr-stage-ring" />
            <span className="qr-stage-ring qr-stage-ring--b" />
            <div className="qr-slab-float">
              <div className="qr-slab">
                <canvas
                  ref={textureRef}
                  className="qr-slab-texture"
                  width={textureSize}
                  height={textureSize}
                  aria-hidden="true"
                  style={textureFailed ? { display: 'none' } : undefined}
                />
                {textureFailed && matrix ? <QrFallbackSvg matrix={matrix} /> : null}
                {textureFailed && !matrix ? (
                  <div className="grid h-full w-full place-items-center bg-white p-4 text-center font-mono text-[10px] uppercase tracking-widest text-[#334155]">
                    Use the flat scan-ready preview
                  </div>
                ) : null}
                <div className="qr-slab-shade" />
                <div className="qr-slab-glare" />
              </div>
            </div>
          </div>
          <span className="qr-stage-hint" aria-hidden="true">
            {view === '3d' ? 'Drag to orbit · arrows to tilt' : 'Flat view · geometry locked'}
          </span>
        </div>
      )}

      <div className="stage-deck">
        <div className="stage-deck-row">
          <div className="stage-segmented" role="group" aria-label="Preview geometry">
            <button
              type="button"
              className="stage-seg-btn"
              aria-pressed={view === '3d'}
              onClick={() => selectView('3d')}
            >
              <CubeIcon className="size-3" />
              3D
            </button>
            <button
              type="button"
              className="stage-seg-btn"
              aria-pressed={view === 'flat'}
              onClick={() => selectView('flat')}
            >
              <GridIcon className="size-3" />
              Flat
            </button>
            {compare ? (
              <button
                type="button"
                className="stage-seg-btn"
                aria-pressed={view === 'compare'}
                onClick={() => selectView('compare')}
              >
                <SlidersIcon className="size-3" />
                Compare
              </button>
            ) : null}
          </div>

          <span className="stage-deck-spacer" />

          <div className="accent-group" role="group" aria-label="Stage accent (decorative)">
            <span className="accent-label" aria-hidden="true">
              Accent
            </span>
            {ACCENTS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`accent-swatch accent-swatch--${entry.id}`}
                aria-label={entry.label}
                aria-pressed={accent === entry.id}
                title={`${entry.label} — decorative only, exports stay black and white`}
                onClick={() => setAccent(entry.id)}
              />
            ))}
          </div>

          <button type="button" className="stage-deck-btn" onClick={resetView}>
            <RotateCcwIcon className="size-3.5" />
            Reset view
          </button>
          <button
            type="button"
            className="stage-deck-btn"
            aria-pressed={fullscreen}
            onClick={() => void toggleFullscreen()}
          >
            {fullscreen ? (
              <MinimizeIcon className="size-3.5" />
            ) : (
              <MaximizeIcon className="size-3.5" />
            )}
            {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        </div>

        {view === '3d' ? (
          <div className="stage-sliders">
            <label className="stage-slider">
              <span className="stage-slider-label">
                Horizontal
                <output>{ry}°</output>
              </span>
              <input
                className="stage-range"
                type="range"
                min={MIN_TILT}
                max={MAX_TILT}
                step={1}
                value={ry}
                onChange={(event) => {
                  finishAssembly();
                  setRy(Number(event.target.value));
                }}
              />
            </label>
            <label className="stage-slider">
              <span className="stage-slider-label">
                Vertical
                <output>{rx}°</output>
              </span>
              <input
                className="stage-range"
                type="range"
                min={MIN_TILT}
                max={MAX_TILT}
                step={1}
                value={rx}
                onChange={(event) => {
                  finishAssembly();
                  setRx(Number(event.target.value));
                }}
              />
            </label>
            <label className="stage-slider">
              <span className="stage-slider-label">
                Lighting
                <output>{Math.round(light * 100)}%</output>
              </span>
              <input
                className="stage-range"
                type="range"
                min={0.2}
                max={1}
                step={0.01}
                value={light}
                onChange={(event) => setLight(Number(event.target.value))}
              />
            </label>
          </div>
        ) : null}

        <p className="stage-deck-note">
          {view === 'compare'
            ? 'Compare uses the exact verified raster exports are rendered from. Drag the slider over the artwork.'
            : view === 'flat'
              ? 'Flat geometry for inspection. The scan-ready copy is sampled from the same verified code.'
              : 'Stage accent, lighting, and tilt are decorative only — every export is flat, black and white, and independently decoded.'}
        </p>
      </div>
    </div>
  );
}
