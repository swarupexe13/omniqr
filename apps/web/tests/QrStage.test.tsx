import { createClassicQr, rasterizeQr } from '@omniqr/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axeCore from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QrStage, StagePlaceholder } from '../src/components/QrStage';

const matrix = createClassicQr('https://example.com/3d-stage');
const raster = rasterizeQr(matrix, { targetSize: 64 });

interface Stub2DContext {
  clearRect: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  putImageData: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  fillStyle: string;
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: 'low' | 'medium' | 'high';
}

function createStubContext(): Stub2DContext {
  return {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    putImageData: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
  };
}

function stubCanvasContext(context: Stub2DContext | null): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => context) as unknown as HTMLCanvasElement['getContext'],
  );
}

function stubMatchMedia(matcher: (query: string) => boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matcher(query),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
}

class FakeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

const originalHardwareConcurrency = Object.getOwnPropertyDescriptor(
  navigator,
  'hardwareConcurrency',
);
const originalDeviceMemory = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');

function setNavigatorProfile(hardwareConcurrency: number, deviceMemory: number): void {
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    value: hardwareConcurrency,
    configurable: true,
  });
  Object.defineProperty(navigator, 'deviceMemory', { value: deviceMemory, configurable: true });
}

function restoreNavigatorProfile(): void {
  if (originalHardwareConcurrency) {
    Object.defineProperty(navigator, 'hardwareConcurrency', originalHardwareConcurrency);
  } else {
    Reflect.deleteProperty(navigator, 'hardwareConcurrency');
  }
  if (originalDeviceMemory) {
    Object.defineProperty(navigator, 'deviceMemory', originalDeviceMemory);
  } else {
    Reflect.deleteProperty(navigator, 'deviceMemory');
  }
}

let rafMock: ReturnType<typeof vi.fn>;
let cancelRafMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  setNavigatorProfile(8, 8);
  stubMatchMedia(() => false);
  rafMock = vi.fn(() => 1);
  cancelRafMock = vi.fn();
  vi.stubGlobal('requestAnimationFrame', rafMock);
  vi.stubGlobal('cancelAnimationFrame', cancelRafMock);
  vi.stubGlobal('ImageData', FakeImageData);
});

afterEach(() => {
  vi.unstubAllGlobals();
  restoreNavigatorProfile();
});

describe('QrStage', () => {
  it('renders placeholder guidance for empty and error states', () => {
    const view = render(<StagePlaceholder state="empty" />);
    expect(screen.getByText('Chamber standing by')).toBeTruthy();
    expect(view.container.querySelector('.stage-empty')).not.toBeNull();
    expect(view.container.querySelector('.stage-empty.is-error')).toBeNull();

    view.rerender(<StagePlaceholder state="error" />);
    expect(screen.getByText('Nothing was generated')).toBeTruthy();
    expect(view.container.querySelector('.stage-empty.is-error')).not.toBeNull();
  });

  it('renders the real matrix on the 3D slab and responds to controls and keyboard tilt', async () => {
    const user = userEvent.setup();
    const ctx = createStubContext();
    stubCanvasContext(ctx);
    const { container } = render(<QrStage matrix={matrix} />);

    const stage = screen.getByRole('group', { name: /interactive 3d qr stage/i });
    expect(stage.classList.contains('qr-stage')).toBe(true);
    expect(stage.getAttribute('tabindex')).toBe('0');
    expect(ctx.fillRect).toHaveBeenCalled();

    const texture = container.querySelector('canvas.qr-slab-texture') as HTMLCanvasElement;
    expect(texture.width).toBe(640);
    expect(texture.height).toBe(640);

    const geometry = screen.getByRole('group', { name: 'Preview geometry' });
    expect(geometry.querySelector('[aria-pressed="true"]')?.textContent).toMatch(/3D/);
    expect(screen.queryByRole('button', { name: /^Compare$/ })).toBeNull();

    const horizontal = screen.getByRole('slider', { name: /horizontal/i }) as HTMLInputElement;
    const vertical = screen.getByRole('slider', { name: /vertical/i }) as HTMLInputElement;
    const lighting = screen.getByRole('slider', { name: /lighting/i }) as HTMLInputElement;
    expect(horizontal.value).toBe('-18');
    expect(vertical.value).toBe('14');
    expect(lighting.value).toBe('0.74');
    expect(screen.getByText('74%')).toBeTruthy();

    fireEvent.change(horizontal, { target: { value: '30' } });
    expect(screen.getByText('30°')).toBeTruthy();

    fireEvent.keyDown(stage, { key: 'ArrowRight' });
    expect(screen.getByText('34°')).toBeTruthy();
    fireEvent.keyDown(stage, { key: 'ArrowDown' });
    expect(screen.getByText('10°')).toBeTruthy();

    fireEvent.change(lighting, { target: { value: '0.5' } });
    expect(screen.getByText('50%')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cyan stage accent' }));
    expect(
      screen.getByRole('button', { name: 'Cyan stage accent' }).getAttribute('aria-pressed'),
    ).toBe('true');
    const chamber = container.querySelector('.qr-chamber') as HTMLElement;
    expect(chamber.style.getPropertyValue('--stage-accent')).toBe('#32d9e6');

    await user.click(screen.getByRole('button', { name: /reset view/i }));
    expect(screen.getByText('-18°')).toBeTruthy();
    expect(screen.getByText('14°')).toBeTruthy();
    expect(screen.getByText('74%')).toBeTruthy();
    expect(chamber.style.getPropertyValue('--stage-accent')).toBe('#7665ff');

    fireEvent.keyDown(stage, { key: 'Home' });
    expect(screen.getByText('-18°')).toBeTruthy();
  });

  it('switches to flat inspection and back without exposing tilt controls', async () => {
    const user = userEvent.setup();
    stubCanvasContext(createStubContext());
    const { container } = render(<QrStage matrix={matrix} />);

    await user.click(screen.getByRole('button', { name: 'Flat' }));

    const flat = screen.getByRole('group', { name: /flat preview of the qr code/i });
    expect(flat.classList.contains('is-flat')).toBe(true);
    expect(screen.getByRole('button', { name: 'Flat' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '3D' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('slider', { name: /horizontal/i })).toBeNull();
    expect(screen.getByText('Flat view · geometry locked')).toBeTruthy();
    expect(container.querySelector('.qr-chamber')?.className).not.toContain('undefined');

    await user.click(screen.getByRole('button', { name: '3D' }));
    expect(screen.getByRole('group', { name: /interactive 3d qr stage/i })).toBeTruthy();
    expect(screen.getByRole('slider', { name: /horizontal/i })).toBeTruthy();
  });

  it('drags to orbit the slab with pointer events', () => {
    stubCanvasContext(createStubContext());
    render(<QrStage matrix={matrix} />);
    const stage = screen.getByRole('group', { name: /interactive 3d qr stage/i });

    fireEvent.pointerDown(stage, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    expect(stage.classList.contains('is-interacting')).toBe(true);
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 140, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 1 });

    expect(stage.classList.contains('is-interacting')).toBe(false);
    expect(screen.getByText('0°')).toBeTruthy();
    expect(screen.getByText('22°')).toBeTruthy();
  });

  it('auto-opens compare view when verified artistic data arrives and falls back to 3D', async () => {
    const user = userEvent.setup();
    stubCanvasContext(createStubContext());
    const cover = { width: 2, height: 2, data: new Uint8ClampedArray(16).fill(255) };

    const { rerender, container } = render(
      <QrStage matrix={matrix} raster={raster} compare={null} />,
    );
    expect(screen.getByRole('group', { name: /interactive 3d qr stage/i })).toBeTruthy();

    rerender(<QrStage matrix={matrix} raster={raster} compare={{ cover, raster }} />);

    expect(screen.getByRole('group', { name: /before and after comparison/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Compare$/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    const slider = screen.getByRole('slider', {
      name: /compare original artwork with the verified qr code/i,
    }) as HTMLInputElement;
    expect(slider.value).toBe('50');
    fireEvent.change(slider, { target: { value: '72' } });
    const frame = container.querySelector('.artistic-compare-frame') as HTMLElement;
    expect(frame.style.getPropertyValue('--compare-pos')).toBe('72%');

    await user.click(screen.getByRole('button', { name: '3D' }));
    expect(screen.getByRole('group', { name: /interactive 3d qr stage/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^Compare$/ }));
    expect(screen.getByRole('group', { name: /before and after comparison/i })).toBeTruthy();

    rerender(<QrStage matrix={matrix} raster={raster} compare={null} />);
    expect(screen.getByRole('group', { name: /interactive 3d qr stage/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Compare$/ })).toBeNull();
  });

  it('skips the progressive assembly animation under reduced motion', () => {
    stubMatchMedia((query) => query.includes('prefers-reduced-motion'));
    const ctx = createStubContext();
    stubCanvasContext(ctx);
    render(<QrStage matrix={matrix} />);

    expect(rafMock).not.toHaveBeenCalled();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(1);
  });

  it('runs one short requestAnimationFrame assembly otherwise', () => {
    const ctx = createStubContext();
    stubCanvasContext(ctx);
    render(<QrStage matrix={matrix} />);

    expect(rafMock).toHaveBeenCalledTimes(1);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    // The first animation frame reveals only the opening corner, not the full matrix.
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(0);
    expect(ctx.fillRect.mock.calls.length).toBeLessThan(20);
  });

  it('reduces the texture budget and skips ambient animation on low-power devices', () => {
    setNavigatorProfile(2, 2);
    stubCanvasContext(createStubContext());
    const { container } = render(<QrStage matrix={matrix} />);

    const stage = screen.getByRole('group', { name: /interactive 3d qr stage/i });
    expect(stage.classList.contains('is-low-power')).toBe(true);
    const texture = container.querySelector('canvas.qr-slab-texture') as HTMLCanvasElement;
    expect(texture.width).toBe(440);
    expect(texture.height).toBe(440);
  });

  it('falls back to a decorative SVG when canvas 2D is unavailable', () => {
    stubCanvasContext(null);
    const { container } = render(<QrStage matrix={matrix} />);

    const canvas = container.querySelector('canvas.qr-slab-texture') as HTMLCanvasElement;
    expect(canvas.style.display).toBe('none');
    const fallback = container.querySelector('svg.qr-slab-texture');
    expect(fallback).not.toBeNull();
    expect(fallback?.getAttribute('aria-hidden')).toBe('true');

    const rasterView = render(<QrStage raster={raster} />);
    expect(rasterView.getByText('Use the flat scan-ready preview')).toBeTruthy();
  });

  it('pauses ambient motion while the chamber is offscreen', () => {
    let observerCallback: IntersectionObserverCallback | null = null;
    class FakeIntersectionObserver {
      observe(): void {
        // Registration is enough; the test drives the callback directly.
      }
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    vi.stubGlobal('IntersectionObserver', function (callback: IntersectionObserverCallback) {
      observerCallback = callback;
      return new FakeIntersectionObserver();
    } as unknown as typeof IntersectionObserver);
    stubCanvasContext(createStubContext());
    render(<QrStage matrix={matrix} />);

    const stage = screen.getByRole('group', { name: /interactive 3d qr stage/i });
    expect(stage.classList.contains('is-paused')).toBe(false);
    expect(observerCallback).not.toBeNull();

    act(() => {
      observerCallback?.(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(stage.classList.contains('is-paused')).toBe(true);

    act(() => {
      observerCallback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(stage.classList.contains('is-paused')).toBe(false);
  });

  it('passes an automated accessibility audit in 3D and flat modes', async () => {
    const user = userEvent.setup();
    stubCanvasContext(createStubContext());
    const { container } = render(<QrStage matrix={matrix} />);

    const audit = async () => {
      const results = await axeCore.run(container);
      return results.violations.map(
        (violation) => `${violation.id}: ${violation.help} — ${violation.nodes.length} node(s)`,
      );
    };

    expect(await audit()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Flat' }));
    expect(await audit()).toEqual([]);
  });

  it('uses the CSS fullscreen fallback when the Fullscreen API is unavailable', async () => {
    const user = userEvent.setup();
    stubCanvasContext(createStubContext());
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen');
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      value: undefined,
      configurable: true,
    });
    try {
      const { container } = render(<QrStage matrix={matrix} />);
      const chamber = container.querySelector('.qr-chamber') as HTMLElement;

      await user.click(screen.getByRole('button', { name: /^Fullscreen$/ }));
      expect(chamber.classList.contains('is-fullscreen')).toBe(true);
      const exit = screen.getByRole('button', { name: /exit fullscreen/i });
      expect(exit.getAttribute('aria-pressed')).toBe('true');

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(chamber.classList.contains('is-fullscreen')).toBe(false);
      expect(screen.getByRole('button', { name: /^Fullscreen$/ })).toBeTruthy();
    } finally {
      if (original) {
        Object.defineProperty(Element.prototype, 'requestFullscreen', original);
      } else {
        Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
      }
    }
  });
});
