import {
  buildQrPath,
  createQrLayout,
  QR_BACKGROUND,
  QR_FOREGROUND,
  type QrMatrix,
} from '@omniqr/core';

interface QrArtworkProps {
  readonly matrix: QrMatrix;
}

export function QrArtwork({ matrix }: QrArtworkProps) {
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
      role="img"
      aria-label="Generated QR code preview"
      className="block h-auto w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width={layout.width} height={layout.height} fill={layout.background} />
      <path d={path} fill={layout.foreground} shapeRendering="crispEdges" />
    </svg>
  );
}
