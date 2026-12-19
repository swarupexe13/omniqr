import { DEFAULT_IMAGE_CONFIG, renderArtisticQr, type RgbaImage } from '@omniqr/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return {
    ...actual,
    triggerDownload: vi.fn(),
    downloadBytes: vi.fn(),
  };
});

import {
  ArtisticImageError,
  decodeArtisticImage,
  isSupportedArtisticImage,
  MAX_ARTISTIC_IMAGE_BYTES,
  validateArtisticImageFile,
} from '../src/lib/artisticImage';
import {
  buildArtisticSvg,
  exportArtisticQr,
  rasterToPngBlob,
  renderArtisticForExport,
  type ArtisticArtifact,
} from '../src/lib/artisticExport';
import { downloadBytes, triggerDownload } from '../src/lib/download';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

/** A valid 1×1 PNG as a Blob so jsPDF can embed the exported data URL. */
function tinyPngBlob(): Blob {
  const binary = atob(TINY_PNG_BASE64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: 'image/png' });
}

function makeImage(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = 200;
    data[index * 4 + 1] = 120;
    data[index * 4 + 2] = 60;
    data[index * 4 + 3] = 255;
  }
  return { width, height, data };
}

function makeArtifact(payload = 'artistic export check'): ArtisticArtifact {
  const image = makeImage(4, 4);
  const result = renderArtisticQr({
    payload,
    errorCorrectionLevel: 'M',
    image,
    config: DEFAULT_IMAGE_CONFIG,
    preset: 'clean',
    targetSize: 512,
  });
  return { payload, encrypted: false, image, preset: result.preset, result };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('artisticImage helpers', () => {
  it('accepts PNG, JPEG, and WebP files (including extension-only files) and rejects others', () => {
    expect(isSupportedArtisticImage(new File(['x'], 'a.png', { type: 'image/png' }))).toBe(true);
    expect(isSupportedArtisticImage(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBe(true);
    expect(isSupportedArtisticImage(new File(['x'], 'a.webp', { type: 'image/webp' }))).toBe(true);
    expect(isSupportedArtisticImage(new File(['x'], 'photo.JPEG', { type: '' }))).toBe(true);
    expect(isSupportedArtisticImage(new File(['x'], 'notes.txt', { type: 'text/plain' }))).toBe(
      false,
    );
    expect(isSupportedArtisticImage(new File(['x'], 'anim.gif', { type: 'image/gif' }))).toBe(
      false,
    );
    expect(isSupportedArtisticImage(new File(['x'], 'file.png', { type: 'image/svg+xml' }))).toBe(
      false,
    );
  });

  it('validates type, non-empty content, and the 5 MB local limit with clear messages', () => {
    expect(() =>
      validateArtisticImageFile(new File(['hello'], 'notes.txt', { type: 'text/plain' })),
    ).toThrow(ArtisticImageError);
    expect(() =>
      validateArtisticImageFile(new File(['hello'], 'notes.txt', { type: 'text/plain' })),
    ).toThrow(/PNG, JPEG, or WebP/i);

    expect(() =>
      validateArtisticImageFile(new File([], 'empty.png', { type: 'image/png' })),
    ).toThrow(/empty/i);

    expect(() =>
      validateArtisticImageFile(
        new File([new Uint8Array(MAX_ARTISTIC_IMAGE_BYTES + 1)], 'huge.png', {
          type: 'image/png',
        }),
      ),
    ).toThrow(/larger than 5 MB/i);

    expect(() =>
      validateArtisticImageFile(new File([new Uint8Array(64)], 'small.png', { type: 'image/png' })),
    ).not.toThrow();
  });

  it('rejects unsupported files before any decode work', async () => {
    await expect(
      decodeArtisticImage(new File(['x'], 'notes.txt', { type: 'text/plain' })),
    ).rejects.toBeInstanceOf(ArtisticImageError);
  });

  it('downscales the longest edge to 512 px and returns RGBA pixels', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 1024, height: 512, close }),
    );
    const pixels = new Uint8ClampedArray(512 * 256 * 4).fill(128);
    const drawImage = vi.fn();
    const getImageData = vi.fn(() => ({ data: pixels }));
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage, getImageData })),
    };
    const originalCreateElement = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((
      tagName: string,
      options?: ElementCreationOptions,
    ) => {
      if (tagName.toLowerCase() === 'canvas') return fakeCanvas as unknown as HTMLCanvasElement;
      return originalCreateElement(tagName, options);
    }) as typeof document.createElement);

    try {
      const decoded = await decodeArtisticImage(
        new File([new Uint8Array(16)], 'cover.png', { type: 'image/png' }),
      );
      expect(decoded.width).toBe(512);
      expect(decoded.height).toBe(256);
      expect(decoded.data).toBeInstanceOf(Uint8ClampedArray);
      expect(decoded.data.length).toBe(512 * 256 * 4);
      expect(fakeCanvas.width).toBe(512);
      expect(fakeCanvas.height).toBe(256);
      expect(drawImage).toHaveBeenCalledTimes(1);
      expect(getImageData).toHaveBeenCalledWith(0, 0, 512, 256);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      createSpy.mockRestore();
    }
  });

  it('surfaces a clear error when the browser cannot decode the selected image', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('unsupported')));
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
    const originalImage = globalThis.Image;

    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      width = 0;
      height = 0;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage as unknown as typeof Image);

    try {
      await expect(
        decodeArtisticImage(new File([new Uint8Array(16)], 'broken.png', { type: 'image/png' })),
      ).rejects.toThrow(/could not be read/i);
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      vi.stubGlobal('Image', originalImage);
    }
  });
});

describe('artisticExport helpers', () => {
  it('wraps a PNG data URL in a standalone SVG document with explicit dimensions', () => {
    const svg = buildArtisticSvg('data:image/png;base64,AAAA', 512, 512);
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('width="512" height="512"');
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="OmniQR artistic QR code"');
    expect(svg).toContain('href="data:image/png;base64,AAAA"');
  });

  it('re-renders and independently re-verifies the artifact at the export size', () => {
    const artifact = makeArtifact();
    const rendered = renderArtisticForExport(artifact, 512);

    expect(rendered.verified).toBe(true);
    expect(rendered.payload).toBe(artifact.payload);
    expect(rendered.raster.width).toBe(512);
    expect(rendered.raster.height).toBe(512);
    expect(rendered.errorCorrectionLevel).toBe(artifact.result.errorCorrectionLevel);
  });

  it('fails honestly with no download when the browser cannot rasterise a PNG', async () => {
    const artifact = makeArtifact();
    // happy-dom exposes a canvas with no 2D context, mirroring a browser
    // without canvas support.
    await expect(rasterToPngBlob(artifact.result.raster)).rejects.toThrow(
      /PNG export is not available/i,
    );
    await expect(exportArtisticQr(artifact, 'png', 512)).rejects.toThrow(
      /PNG export is not available/i,
    );
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(downloadBytes).not.toHaveBeenCalled();
  });

  it('exports a freshly verified PNG, SVG, and PDF through the download helpers', async () => {
    class FakeImageData {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      readonly colorSpace = 'srgb';
      constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    }
    vi.stubGlobal('ImageData', FakeImageData as unknown as typeof ImageData);

    const putImageData = vi.fn();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ putImageData } as unknown as CanvasRenderingContext2D);
    const toBlobSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback: BlobCallback) => {
        callback(tinyPngBlob());
      });
    const artifact = makeArtifact();

    try {
      await exportArtisticQr(artifact, 'png', 512);
      expect(putImageData).toHaveBeenCalledTimes(1);
      expect(triggerDownload).toHaveBeenCalledWith(expect.any(Blob), 'omniqr-artistic-512.png');

      await exportArtisticQr(artifact, 'svg', 512);
      expect(downloadBytes).toHaveBeenCalledTimes(1);
      const [svgBytes, svgName, svgMime] = vi.mocked(downloadBytes).mock.calls[0]!;
      expect(svgName).toBe('omniqr-artistic.svg');
      expect(svgMime).toBe('image/svg+xml;charset=utf-8');
      const svgText = new TextDecoder().decode(svgBytes);
      expect(svgText).toContain('<svg');
      expect(svgText).toContain('data:image/png;base64,');

      await exportArtisticQr(artifact, 'pdf', 512);
      expect(downloadBytes).toHaveBeenCalledTimes(2);
      const [pdfBytes, pdfName, pdfMime] = vi.mocked(downloadBytes).mock.calls[1]!;
      expect(pdfName).toBe('omniqr-artistic.pdf');
      expect(pdfMime).toBe('application/pdf');
      expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe('%PDF-');
    } finally {
      getContextSpy.mockRestore();
      toBlobSpy.mockRestore();
    }
  });
});
