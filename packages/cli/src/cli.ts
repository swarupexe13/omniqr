import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

import { ERROR_CORRECTION_LEVELS, OmniQrError, type ErrorCorrectionLevel } from '@omniqr/core';

import { decodeImage, encodePayload, type OutputFormat } from './commands';

const USAGE = `OmniQR CLI — encode and decode QR codes locally.

Usage:
  omniqr encode <payload> [options]   Encode text into a QR code
  omniqr decode <image.png>           Decode the first QR code in a PNG image
  omniqr help                         Show this help

Encode options:
  --format <svg|png>   Output format (default: svg)
  --ec <L|M|Q|H>       Error correction level (default: M)
  --size <pixels>      PNG target size, 64-4096 (default: 1024)
  --out <file>         Output file (SVG defaults to stdout; PNG defaults to omniqr.png)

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
      default:
        throw new CliUsageError(`Unknown command: ${command}`);
    }
  } catch (error: unknown) {
    if (error instanceof CliUsageError) {
      process.stderr.write(`${error.message}\n\n${USAGE}\n`);
      return 1;
    }
    if (error instanceof OmniQrError) {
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

// Entry point: only when executed directly, never when imported by tests.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
