import type { QrRaster } from '@omniqr/core';
import { useEffect, useRef } from 'react';

import { cn } from '../lib/cn';

interface RasterArtworkProps {
  readonly raster: QrRaster;
  readonly label: string;
  readonly className?: string;
}

/**
 * Draws the verified raster pixels directly into a canvas so the preview shows
 * the exact image that exports are built from. Plain SVG would lose the
 * embedded artwork.
 */
export function RasterArtwork({ raster, label, className }: RasterArtworkProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = raster.width;
    canvas.height = raster.height;
    try {
      const context = canvas.getContext('2d');
      if (!context) return;
      context.putImageData(
        new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height),
        0,
        0,
      );
    } catch {
      // The canvas is purely presentational; export re-renders and verifies.
    }
  }, [raster]);

  return (
    <canvas
      ref={canvasRef}
      width={raster.width}
      height={raster.height}
      role="img"
      aria-label={label}
      className={cn('block h-auto w-full', className)}
    />
  );
}
