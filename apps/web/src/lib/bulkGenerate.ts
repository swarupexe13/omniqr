import {
  createClassicQr,
  createZipArchive,
  QR_BACKGROUND,
  QR_FOREGROUND,
  renderQrSvg,
  sanitizeFileName,
  type ErrorCorrectionLevel,
  type ZipEntry,
} from '@omniqr/core';

/**
 * Bulk generation for the web app: turns CSV rows into a ZIP of SVG QR codes
 * plus a manifest mapping file names to payloads. SVG-only in v1 (crisp for
 * the URL-heavy payloads bulk files usually carry); PNG bulk can follow.
 */

export const BULK_MAX_CODES = 500;

export interface BulkGenerateOptions {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  /** Zero-based column index holding the payload. */
  readonly payloadColumn: number;
  /** Zero-based column index holding a file-name hint, or null. */
  readonly nameColumn: number | null;
  /** Skip the first row (header). */
  readonly skipHeader: boolean;
}

export interface BulkGenerateResult {
  readonly zip: Uint8Array;
  readonly fileCount: number;
  /** 1-based row numbers skipped because their payload cell was empty. */
  readonly skipped: readonly number[];
}

function uniqueNames(desired: string[], taken: Set<string>): string[] {
  const used = new Set(taken);
  return desired.map((name) => {
    let candidate = name;
    let counter = 2;
    while (used.has(candidate)) {
      const dot = name.lastIndexOf('.');
      candidate =
        dot > 0 ? `${name.slice(0, dot)}-${counter}${name.slice(dot)}` : `${name}-${counter}`;
      counter++;
    }
    used.add(candidate);
    return candidate;
  });
}

export async function generateBulkZip(
  rows: readonly (readonly string[])[],
  options: BulkGenerateOptions,
): Promise<BulkGenerateResult> {
  const dataRows = options.skipHeader ? rows.slice(1) : rows;
  const payloads = dataRows.map((row) => row[options.payloadColumn] ?? '');

  const nonEmpty = payloads.filter((payload) => payload.length > 0);
  if (nonEmpty.length === 0) {
    throw new Error(`No payloads found in column ${options.payloadColumn + 1}.`);
  }
  if (nonEmpty.length > BULK_MAX_CODES) {
    throw new Error(
      `${nonEmpty.length} payloads exceed the maximum of ${BULK_MAX_CODES} codes per archive.`,
    );
  }

  const desiredNames: string[] = [];
  payloads.forEach((payload, index) => {
    if (payload.length === 0) return;
    const hint = options.nameColumn !== null ? (dataRows[index]?.[options.nameColumn] ?? '') : '';
    const base =
      hint.trim().length > 0
        ? sanitizeFileName(hint)
        : `code-${String(index + 1).padStart(3, '0')}`;
    desiredNames.push(`${base}.svg`);
  });

  const names = uniqueNames(desiredNames, new Set());

  const entries: ZipEntry[] = [];
  const manifestLines: string[] = ['file,payload'];
  const skipped: number[] = [];
  let fileIndex = 0;

  for (let rowIndex = 0; rowIndex < payloads.length; rowIndex++) {
    const payload = payloads[rowIndex]!;
    if (payload.length === 0) {
      skipped.push(rowIndex + 1);
      continue;
    }

    const matrix = createClassicQr(payload, {
      errorCorrectionLevel: options.errorCorrectionLevel,
    });
    const svg = renderQrSvg(matrix, {
      margin: 4,
      foreground: QR_FOREGROUND,
      background: QR_BACKGROUND,
      targetSize: 1024,
      title: 'OmniQR bulk code',
      description: 'A standard QR code generated locally with OmniQR.',
    });

    const name = names[fileIndex]!;
    entries.push({ name, bytes: new TextEncoder().encode(svg) });
    // RFC 4180 quoting for the manifest so payloads with commas stay intact.
    const quoted =
      payload.includes(',') || payload.includes('"')
        ? `"${payload.replaceAll('"', '""')}"`
        : payload;
    manifestLines.push(`${name},${quoted}`);
    fileIndex++;
  }

  entries.push({
    name: 'manifest.csv',
    bytes: new TextEncoder().encode(`${manifestLines.join('\n')}\n`),
  });

  return {
    zip: createZipArchive(entries),
    fileCount: entries.length - 1,
    skipped,
  };
}
