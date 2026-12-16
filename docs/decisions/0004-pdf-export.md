# ADR 0004: PDF export as vector rectangles

- Status: Accepted
- Date: 2026-12-16

## Context

Phase 1B leaves one gap: PDF export for print workflows. A QR code in a PDF can be embedded as a
raster image or drawn as vector rectangles. Raster embedding needs canvas rasterisation, image
encoding, and loses crispness when scaled. Vector drawing needs neither and matches how the SVG
export already works.

## Decision

- Use `jspdf` (`4.x`, MIT) as a lazily loaded dependency of the web app only.
- Draw each dark module as a filled rectangle (`doc.rect(..., 'F')`) on a centred A4 page with the
  standard four-module quiet zone; default printed edge is 60 mm.
- Emit uncompressed content streams: the vector content is small, and the raw PDF stays
  inspectable. Tests count drawn rectangles and verify module geometry (uniform size, quiet-zone
  offset, centring) directly from the file bytes.
- The PDF contains no payload text, no metadata beyond what jsPDF adds by default, and no links.

## Consequences

- PDF output is deterministic for a given matrix and code size.
- jsPDF is only imported when the user exports, so the initial bundle is unaffected.
- jsPDF's coordinate output uses PostScript points in PDF's y-up space; tests convert with
  72/25.4 rather than assuming millimetre units.
- If jsPDF becomes a maintenance concern, the drawing logic is isolated in
  `apps/web/src/lib/pdfExport.ts` and can target any PDF writer.
