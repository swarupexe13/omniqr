import { describe, expect, it } from 'vitest';

import {
  createClassicQr,
  createQrLayout,
  MIN_QUIET_ZONE_MODULES,
  OmniQrError,
  rasterizeQr,
  renderQrSvg,
} from '../src';

describe('QR layout and rendering', () => {
  const matrix = createClassicQr('https://example.com/render-check');

  it('centres the QR and preserves a compliant quiet zone at an exact target size', () => {
    const layout = createQrLayout(matrix, { targetSize: 1024, margin: 4 });
    const leftQuietZone = layout.offsetX / layout.moduleSize;
    const topQuietZone = layout.offsetY / layout.moduleSize;

    expect(layout.width).toBe(1024);
    expect(layout.height).toBe(1024);
    expect(layout.moduleSize).toBeGreaterThan(0);
    expect(leftQuietZone).toBeGreaterThanOrEqual(MIN_QUIET_ZONE_MODULES);
    expect(topQuietZone).toBeGreaterThanOrEqual(MIN_QUIET_ZONE_MODULES);
  });

  it('renders a standalone SVG without embedding the payload as metadata', () => {
    const sensitivePayload = 'A private note that must not appear in SVG metadata';
    const privateMatrix = createClassicQr(sensitivePayload);
    const svg = renderQrSvg(privateMatrix, {
      targetSize: 512,
      title: 'Private & personal',
    });

    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).toContain('Private &amp; personal');
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).not.toContain(sensitivePayload);
  });

  it('rejects colours that could inject markup or reduce scanner contrast', () => {
    expect(() =>
      renderQrSvg(matrix, {
        foreground: 'red" onload="alert(1)',
      }),
    ).toThrowError(OmniQrError);
  });

  it('rejects a quiet zone below the required four modules', () => {
    expect(() => createQrLayout(matrix, { margin: 3 })).toThrowError(OmniQrError);
  });

  it('produces RGBA buffers with the requested dimensions', () => {
    const raster = rasterizeQr(matrix, { targetSize: 320 });
    expect(raster.data).toHaveLength(320 * 320 * 4);
    expect(raster.data[3]).toBe(255);
  });
});
