import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

import {
  ERROR_CORRECTION_LEVELS,
  MultiFrameError,
  OmniQrError,
  type ErrorCorrectionLevel,
} from '@omniqr/core';

import { generateBulkFromRows, DEFAULT_BULK_OPTIONS } from './bulk';
import { decodeImage, encodePayload, type OutputFormat } from './commands';
import { parseCsv } from './csv';
import { decodeFramesFromTexts, encodeFramesToFiles } from './frames';

const USAGE = `OmniQR CLI — encode and decode QR codes locally.

Usage:
  omniqr encode <payload> [options]        Encode text into a QR code
  omniqr decode <image.png>                Decode the first QR code in a PNG image
  omniqr frames encode <payload> [opts]    Split text into multiple QR frames
  omniqr frames decode <frames.txt> [opt]  Reassemble frames into the payload
  omniqr bulk <file.csv> [options]         Generate one QR code per CSV row
  omniqr help                              Show this help

Encode options:
  --format <svg|png>   Output format (default: svg)
  --ec <L|M|Q|H>       Error correction level (default: M)
  --size <pixels>      PNG target size, 64-4096 (default: 1024)
  --out <file>         Output file (SVG defaults to stdout; PNG defaults to omniqr.png)

Frames options (encode):
  --parity <n>         Parity frames for recovery, 1-4 (default: 1)
  --out-dir <dir>      Directory for frame files (required)
  Plus --format, --ec, --size as above. Writes frame-01... and frames.txt.

Frames options (decode):
  --out <file>         Write binary payloads here (text payloads print to stdout)

Bulk options:
  --out-dir <dir>      Output directory (required)
  --column <n>         Zero-based payload column (default: 0)
  --name-column <n>    Zero-based column used for file names (optional)
  --header             Skip the first row (header)
  --format, --ec, --size, --max-codes as above (default max: 500)

Decode:
  Prints the decoded text to stdout. Exits non-zero when no readable
  QR code is present or the file cannot be read.

Everything runs locally; no content leaves your machine.`;

const PNG_DEFAULT_OUT = 'omniqr.png';
const MIN_PNG_SIZE = 64;
const MAX_PNG_SIZE = 4096;

class CliUsageError extends Error {}

function isOutputFormat(value: string): value is OutputFormat {
  return value === 'svg' || value === 'png';
}

function isErrorCorrectionLevel(value: string): value is ErrorCorrectionLevel {
  return (ERROR_CORRECTION_LEVELS as readonly string[]).includes(value);
}

export async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;

  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return command === undefined ? 1 : 0;
  }

  try {
    switch (command) {
      case 'encode':
        return await runEncode(rest);
      case 'decode':
        return await runDecode(rest);
      case 'frames': {
        const [subcommand, ...subRest] = rest;
        if (subcommand === 'encode') return await runFramesEncode(subRest);
        if (subcommand === 'decode') return await runFramesDecode(subRest);
        throw new CliUsageError('Usage: omniqr frames encode|decode ...');
      }
      case 'bulk':
        return await runBulk(rest);
      default:
        throw new CliUsageError(`Unknown command: ${command}`);
    }
  } catch (error: unknown) {
    if (error instanceof CliUsageError) {
      process.stderr.write(`${error.message}\n\n${USAGE}\n`);
      return 1;
    }
    if (error instanceof MultiFrameError || error instanceof OmniQrError) {
      process.stderr.write(`error: ${error.message}\n`);
      return 1;
    }
    if (error instanceof Error && error.message !== '') {
      process.stderr.write(`error: ${error.message}\n`);
      return 1;
    }
    process.stderr.write('error: unexpected failure\n');
    return 1;
  }
}

async function runEncode(args: readonly string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      format: { type: 'string' },
      ec: { type: 'string' },
      size: { type: 'string' },
      out: { type: 'string' },
    },
  });

  const payload = positionals.join(' ');
  if (positionals.length === 0) {
    throw new CliUsageError('Missing payload. Usage: omniqr encode <payload>');
  }

  const format = values.format ?? 'svg';
  if (!isOutputFormat(format)) {
    throw new CliUsageError(`Invalid --format: ${format}. Use svg or png.`);
  }

  const errorCorrectionLevel = values.ec ?? 'M';
  if (!isErrorCorrectionLevel(errorCorrectionLevel)) {
    throw new CliUsageError(`Invalid --ec: ${values.ec ?? ''}. Use L, M, Q, or H.`);
  }

  const sizeText = values.size ?? '1024';
  const size = Number(sizeText);
  if (!Number.isInteger(size) || size < MIN_PNG_SIZE || size > MAX_PNG_SIZE) {
    throw new CliUsageError(
      `Invalid --size: ${sizeText}. Use a whole number from ${MIN_PNG_SIZE} to ${MAX_PNG_SIZE}.`,
    );
  }

  const result = encodePayload(payload, { format, errorCorrectionLevel, size });

  if (format === 'svg' && (values.out === undefined || values.out === '')) {
    process.stdout.write(new TextDecoder().decode(result.bytes));
    return 0;
  }

  const outFile = values.out && values.out !== '' ? values.out : PNG_DEFAULT_OUT;
  await writeFile(outFile, result.bytes);
  process.stderr.write(`Wrote ${result.format.toUpperCase()} to ${outFile}\n`);
  return 0;
}

async function runDecode(args: readonly string[]): Promise<number> {
  const { positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {},
  });

  const imageFile = positionals[0];
  if (imageFile === undefined) {
    throw new CliUsageError('Missing image path. Usage: omniqr decode <image.png>');
  }
  if (positionals.length > 1) {
    throw new CliUsageError(`Unexpected extra argument: ${positionals[1]}`);
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(imageFile));
  } catch {
    throw new Error(`Could not read image file: ${imageFile}`);
  }

  let decoded: ReturnType<typeof decodeImage>;
  try {
    decoded = decodeImage(bytes);
  } catch {
    throw new Error(`Could not decode PNG image: ${imageFile}`);
  }

  if (decoded === null) {
    process.stderr.write(`No readable QR code found in ${imageFile}\n`);
    return 1;
  }

  process.stdout.write(`${decoded.text}\n`);
  return 0;
}

function parseSize(values: { size?: string }, fallback: number): number {
  const sizeText = values.size ?? String(fallback);
  const size = Number(sizeText);
  if (!Number.isInteger(size) || size < MIN_PNG_SIZE || size > MAX_PNG_SIZE) {
    throw new CliUsageError(
      `Invalid --size: ${sizeText}. Use a whole number from ${MIN_PNG_SIZE} to ${MAX_PNG_SIZE}.`,
    );
  }
  return size;
}

function parseFormat(values: { format?: string }, fallback: OutputFormat): OutputFormat {
  const format = values.format ?? fallback;
  if (!isOutputFormat(format)) {
    throw new CliUsageError(`Invalid --format: ${format}. Use svg or png.`);
  }
  return format;
}

function parseEc(values: { ec?: string }): ErrorCorrectionLevel {
  const level = values.ec ?? 'M';
  if (!isErrorCorrectionLevel(level)) {
    throw new CliUsageError(`Invalid --ec: ${values.ec ?? ''}. Use L, M, Q, or H.`);
  }
  return level;
}

function parseColumn(values: { column?: string }, flag: string): number {
  const text = values.column;
  if (text === undefined) return 0;
  const column = Number(text);
  if (!Number.isInteger(column) || column < 0) {
    throw new CliUsageError(`Invalid ${flag}: ${text}. Use a whole number 0 or greater.`);
  }
  return column;
}

async function runFramesEncode(args: readonly string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      parity: { type: 'string' },
      format: { type: 'string' },
      ec: { type: 'string' },
      size: { type: 'string' },
      'out-dir': { type: 'string' },
    },
  });

  const payload = positionals.join(' ');
  if (positionals.length === 0) {
    throw new CliUsageError(
      'Missing payload. Usage: omniqr frames encode <payload> --out-dir <dir>',
    );
  }

  const parityText = values.parity ?? '1';
  const parity = Number(parityText);
  if (!Number.isInteger(parity) || parity < 1 || parity > 4) {
    throw new CliUsageError(`Invalid --parity: ${parityText}. Use a whole number from 1 to 4.`);
  }

  const outDir = values['out-dir'];
  if (outDir === undefined || outDir === '') {
    throw new CliUsageError('Missing --out-dir. Frame files need a directory.');
  }

  const result = await encodeFramesToFiles(payload, outDir, {
    parityFrames: parity,
    errorCorrectionLevel: parseEc(values),
    format: parseFormat(values, 'svg'),
    size: parseSize(values, 512),
  });

  process.stderr.write(
    `Wrote ${result.frameCount} frames (${result.dataFrameCount} data + ${result.parityFrameCount} parity) plus ${result.textFile} to ${outDir}\n`,
  );
  return 0;
}

async function runFramesDecode(args: readonly string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      out: { type: 'string' },
    },
  });

  const framesFile = positionals[0];
  if (framesFile === undefined) {
    throw new CliUsageError('Missing frames file. Usage: omniqr frames decode <frames.txt>');
  }

  let frameText: string;
  try {
    frameText = await readFile(framesFile, 'utf8');
  } catch {
    throw new Error(`Could not read frames file: ${framesFile}`);
  }

  const result = await decodeFramesFromTexts(frameText);

  if (result.text !== null && (values.out === undefined || values.out === '')) {
    process.stdout.write(`${result.text}\n`);
    if (result.recoveredFrames > 0) {
      process.stderr.write(`Recovered ${result.recoveredFrames} frame(s) from parity.\n`);
    }
    return 0;
  }

  const outFile = values.out && values.out !== '' ? values.out : 'omniqr-payload.bin';
  await writeFile(outFile, result.bytes);
  process.stderr.write(
    `Wrote binary payload (${result.bytes.length} bytes) to ${outFile}` +
      (result.recoveredFrames > 0
        ? `; recovered ${result.recoveredFrames} frame(s) from parity.`
        : '.\n'),
  );
  return 0;
}

async function runBulk(args: readonly string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      'out-dir': { type: 'string' },
      column: { type: 'string' },
      'name-column': { type: 'string' },
      header: { type: 'boolean', default: false },
      format: { type: 'string' },
      ec: { type: 'string' },
      size: { type: 'string' },
      'max-codes': { type: 'string' },
    },
  });

  const csvFile = positionals[0];
  if (csvFile === undefined) {
    throw new CliUsageError('Missing CSV file. Usage: omniqr bulk <file.csv> --out-dir <dir>');
  }
  if (positionals.length > 1) {
    throw new CliUsageError(`Unexpected extra argument: ${positionals[1]}`);
  }

  const outDir = values['out-dir'];
  if (outDir === undefined || outDir === '') {
    throw new CliUsageError('Missing --out-dir. Bulk codes need a directory.');
  }

  const maxCodesText = values['max-codes'] ?? String(DEFAULT_BULK_OPTIONS.maxCodes);
  const maxCodes = Number(maxCodesText);
  if (!Number.isInteger(maxCodes) || maxCodes < 1 || maxCodes > 5000) {
    throw new CliUsageError(
      `Invalid --max-codes: ${maxCodesText}. Use a whole number from 1 to 5000.`,
    );
  }

  const nameColumnText = values['name-column'];
  const nameColumn =
    nameColumnText === undefined ? null : parseColumn({ column: nameColumnText }, '--name-column');

  let csvText: string;
  try {
    csvText = await readFile(csvFile, 'utf8');
  } catch {
    throw new Error(`Could not read CSV file: ${csvFile}`);
  }

  const rows = parseCsv(csvText);
  const result = await generateBulkFromRows(rows, outDir, {
    ...DEFAULT_BULK_OPTIONS,
    errorCorrectionLevel: parseEc(values),
    format: parseFormat(values, 'svg'),
    size: parseSize(values, 512),
    payloadColumn: parseColumn(values, '--column'),
    nameColumn,
    skipHeader: values.header === true,
    maxCodes,
  });

  process.stderr.write(
    `Wrote ${result.files.length} codes to ${outDir}` +
      (result.skipped.length > 0
        ? `; skipped ${result.skipped.length} empty row(s): ${result.skipped.join(', ')}`
        : '') +
      '\n',
  );
  return 0;
}

// Entry point: only when executed directly, never when imported by tests.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
