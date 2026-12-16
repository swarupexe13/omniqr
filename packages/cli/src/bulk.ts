import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  createClassicQr,
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  renderQrSvg,
  type ErrorCorrectionLevel,
} from '@omniqr/core';

import { encodePng } from './png';

export interface BulkOptions {
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly format: 'svg' | 'png';
  readonly size: number;
  /** Zero-based column index holding the payload (default 0). */
  readonly payloadColumn: number;
  /** Zero-based column index holding a file-name hint; optional. */
  readonly nameColumn: number | null;
  /** Skip the first row (header). */
  readonly skipHeader: boolean;
  /** Maximum number of codes to generate (bounded to protect the machine). */
  readonly maxCodes: number;
}

export const DEFAULT_BULK_OPTIONS: BulkOptions = {
  errorCorrectionLevel: 'M',
  format: 'svg',
  size: 512,
  payloadColumn: 0,
  nameColumn: null,
  skipHeader: false,
  maxCodes: 500,
};

export interface BulkResult {
  readonly outDir: string;
  readonly files: readonly string[];
  readonly skipped: readonly number[];
}

/** Strips path separators and control characters from a CSV-provided name. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'code';
  const cleaned = base
    .replace(/[^\w.\-() ]+/g, '_')
    .trim()
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'code';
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

export async function generateBulkFromRows(
  rows: readonly (readonly string[])[],
  outDir: string,
  options: BulkOptions = DEFAULT_BULK_OPTIONS,
): Promise<BulkResult> {
  const dataRows = options.skipHeader ? rows.slice(1) : rows;
  const payloads = dataRows.map((row) => row[options.payloadColumn] ?? '');
  const nonEmpty = payloads.filter((payload) => payload.length > 0).length;

  if (nonEmpty === 0) {
    throw new Error(`No payloads found in column ${options.payloadColumn}.`);
  }
  if (nonEmpty > options.maxCodes) {
    throw new Error(
      `${nonEmpty} payloads exceed the maximum of ${options.maxCodes} codes. Narrow the input or raise --max-codes.`,
    );
  }

  await mkdir(outDir, { recursive: true });

  const extension = options.format === 'svg' ? 'svg' : 'png';
  const desiredNames: string[] = [];
  payloads.forEach((payload, index) => {
    if (payload.length === 0) return;
    const hint = options.nameColumn !== null ? (dataRows[index]?.[options.nameColumn] ?? '') : '';
    const base =
      hint.trim().length > 0
        ? sanitizeFileName(hint)
        : `code-${String(index + 1).padStart(3, '0')}`;
    desiredNames.push(`${base}.${extension}`);
  });

  const names = uniqueNames(desiredNames, new Set());

  const files: string[] = [];
  const skipped: number[] = [];
  let fileIndex = 0;

  for (let rowIndex = 0; rowIndex < payloads.length; rowIndex++) {
    const payload = payloads[rowIndex]!;
    if (payload.length === 0) {
      skipped.push(rowIndex + 1);
      continue;
    }

    const matrix = createClassicQr(payload, { errorCorrectionLevel: options.errorCorrectionLevel });
    const name = names[fileIndex]!;

    if (options.format === 'svg') {
      const svg = renderQrSvg(matrix, {
        margin: 4,
        foreground: QR_FOREGROUND,
        background: QR_BACKGROUND,
        targetSize: 1024,
        title: 'OmniQR bulk code',
        description: 'A standard QR code generated locally with the OmniQR CLI.',
      });
      await writeFile(join(outDir, name), svg, 'utf8');
    } else {
      const raster = rasterizeQr(matrix, {
        margin: 4,
        foreground: QR_FOREGROUND,
        background: QR_BACKGROUND,
        targetSize: options.size,
      });
      const png = encodePng({
        width: raster.width,
        height: raster.height,
        data: Uint8Array.from(raster.data),
      });
      await writeFile(join(outDir, name), png);
    }

    files.push(name);
    fileIndex++;
  }

  return { outDir, files, skipped };
}
