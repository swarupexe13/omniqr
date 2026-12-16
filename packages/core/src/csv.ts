/**
 * Minimal RFC 4180-style CSV parser for the bulk command.
 *
 * Supports quoted fields, doubled quotes inside quoted fields, embedded
 * newlines inside quotes, and CRLF or LF line endings. It is deliberately
 * small: no type inference, no delimiters other than comma, no BOM handling
 * beyond stripping a leading one.
 */

export class CsvError extends Error {}

/**
 * Strips path separators and control characters from an untrusted,
 * CSV-provided name so it can be used as a safe file name. Shared by the CLI
 * bulk command and the web bulk generator.
 */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'code';
  const cleaned = base
    .replace(/[^\w.\-() ]+/g, '_')
    .trim()
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'code';
}

export function parseCsv(text: string): string[][] {
  const input = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;

  const endField = (): void => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };

  const endRow = (): void => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (char === ',') {
      endField();
      continue;
    }

    if (char === '\r') {
      if (input[i + 1] === '\n') i++;
      endRow();
      continue;
    }

    if (char === '\n') {
      endRow();
      continue;
    }

    field += char;
    fieldStarted = true;
  }

  // Flush the final row unless the file ended with a newline (empty trailing row).
  if (fieldStarted || row.length > 0 || field !== '') {
    endRow();
  }

  const meaningful = rows.filter((r) => !(r.length === 1 && r[0] === ''));
  if (meaningful.length === 0) {
    throw new CsvError('The CSV file is empty.');
  }
  return meaningful;
}
