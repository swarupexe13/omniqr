import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { main } from '../src/cli';

describe('cli.ts', () => {
  let stdout: string;
  let stderr: string;
  let workDir: string;

  beforeEach(async () => {
    stdout = '';
    stderr = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      stdout += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr += String(chunk);
      return true;
    });
    workDir = await mkdtemp(join(tmpdir(), 'omniqr-cli-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(workDir, { recursive: true, force: true });
  });

  it('prints usage and exits 1 without a command', async () => {
    const code = await main([]);
    expect(code).toBe(1);
    expect(stdout).toMatch(/Usage:/);
  });

  it('prints usage and exits 0 for help', async () => {
    expect(await main(['help'])).toBe(0);
    expect(stdout).toMatch(/omniqr encode/);
  });

  it('fails for an unknown command', async () => {
    expect(await main(['teleport'])).toBe(1);
    expect(stderr).toMatch(/Unknown command/);
  });

  it('fails when encode has no payload', async () => {
    expect(await main(['encode'])).toBe(1);
    expect(stderr).toMatch(/Missing payload/);
  });

  it('encodes SVG to stdout by default', async () => {
    const code = await main(['encode', 'https://example.com/stdout']);
    expect(code).toBe(0);
    expect(stdout).toMatch(/^<\?xml/);
    expect(stdout).toContain('<svg');
  });

  it('encodes SVG to a file with --out', async () => {
    const outFile = join(workDir, 'qr.svg');
    const code = await main(['encode', 'file output', '--out', outFile]);
    expect(code).toBe(0);
    const svg = await readFile(outFile, 'utf8');
    expect(svg).toContain('<svg');
    expect(stderr).toMatch(/Wrote SVG/);
  });

  it('encodes PNG to the default filename and reports the path', async () => {
    const outFile = join(workDir, 'omniqr.png');
    const code = await main(['encode', 'png default out', '--format', 'png', '--out', outFile]);
    expect(code).toBe(0);
    const bytes = await readFile(outFile);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(stderr).toMatch(/Wrote PNG/);
  });

  it('decodes an encoded PNG back to the original payload', async () => {
    const outFile = join(workDir, 'round-trip.png');
    expect(await main(['encode', 'cli end to end', '--format', 'png', '--out', outFile])).toBe(0);

    stdout = '';
    expect(await main(['decode', outFile])).toBe(0);
    expect(stdout).toBe('cli end to end\n');
  });

  it('fails with a clear message for a missing image file', async () => {
    const code = await main(['decode', join(workDir, 'nope.png')]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/Could not read image file/);
  });

  it('fails for a valid PNG without a QR code', async () => {
    // Encode a payload, then corrupt the pixel data region by re-encoding a solid image.
    const { encodePng } = await import('../src/png');
    const solid = encodePng({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(200) });
    const outFile = join(workDir, 'blank.png');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(outFile, solid);

    expect(await main(['decode', outFile])).toBe(1);
    expect(stderr).toMatch(/No readable QR code/);
  });

  it('rejects invalid option values', async () => {
    expect(await main(['encode', 'x', '--format', 'gif'])).toBe(1);
    expect(stderr).toMatch(/Invalid --format/);

    expect(await main(['encode', 'x', '--ec', 'Z'])).toBe(1);
    expect(stderr).toMatch(/Invalid --ec/);

    expect(await main(['encode', 'x', '--size', '10'])).toBe(1);
    expect(stderr).toMatch(/Invalid --size/);

    expect(await main(['encode', 'x', '--size', 'big'])).toBe(1);
    expect(stderr).toMatch(/Invalid --size/);
  });

  it('frames encode writes frame files and a manifest, then decode restores the payload', async () => {
    const outDir = join(workDir, 'frames-out');
    const code = await main([
      'frames',
      'encode',
      'https://example.com/cli-frames',
      '--out-dir',
      outDir,
      '--parity',
      '2',
    ]);
    expect(code).toBe(0);
    expect(stderr).toMatch(/3 frames \(1 data \+ 2 parity\)/);

    const { readFile } = await import('node:fs/promises');
    const manifest = await readFile(join(outDir, 'frames.txt'), 'utf8');
    expect(manifest.trim().split('\n')).toHaveLength(3);

    stdout = '';
    expect(await main(['frames', 'decode', join(outDir, 'frames.txt')])).toBe(0);
    expect(stdout).toBe('https://example.com/cli-frames\n');
  });

  it('frames decode recovers a dropped frame and reports it', async () => {
    const outDir = join(workDir, 'frames-loss');
    expect(await main(['frames', 'encode', 'z'.repeat(2500), '--out-dir', outDir])).toBe(0);

    const { readFile, writeFile } = await import('node:fs/promises');
    const lines = (await readFile(join(outDir, 'frames.txt'), 'utf8')).trim().split('\n');
    const withoutFirst = lines.filter((_, index) => index !== 0);
    const partial = join(workDir, 'partial.txt');
    await writeFile(partial, withoutFirst.join('\n'), 'utf8');

    stdout = '';
    stderr = '';
    expect(await main(['frames', 'decode', partial])).toBe(0);
    expect(stdout).toBe(`${'z'.repeat(2500)}\n`);
    expect(stderr).toMatch(/Recovered 1 frame\(s\) from parity/);
  });

  it('frames encode rejects a missing out-dir and bad parity', async () => {
    expect(await main(['frames', 'encode', 'x'])).toBe(1);
    expect(stderr).toMatch(/Missing --out-dir/);

    expect(await main(['frames', 'encode', 'x', '--out-dir', workDir, '--parity', '9'])).toBe(1);
    expect(stderr).toMatch(/Invalid --parity/);
  });

  it('bulk generates one code per CSV row', async () => {
    const csvFile = join(workDir, 'links.csv');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(csvFile, 'https://example.com/bulk-1\nhttps://example.com/bulk-2\n', 'utf8');

    const outDir = join(workDir, 'bulk-out');
    expect(await main(['bulk', csvFile, '--out-dir', outDir])).toBe(0);
    expect(stderr).toMatch(/Wrote 2 codes/);

    const { readdir } = await import('node:fs/promises');
    const files = await readdir(outDir);
    expect(files).toContain('code-001.svg');
    expect(files).toContain('code-002.svg');
  });

  it('bulk honours --header, --column, and --name-column', async () => {
    const csvFile = join(workDir, 'named.csv');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      csvFile,
      'title,url\nMenu,https://example.com/menu\nTicket,https://example.com/ticket\n',
      'utf8',
    );

    const outDir = join(workDir, 'named-out');
    expect(
      await main([
        'bulk',
        csvFile,
        '--out-dir',
        outDir,
        '--header',
        '--column',
        '1',
        '--name-column',
        '0',
      ]),
    ).toBe(0);

    const { readdir } = await import('node:fs/promises');
    const files = await readdir(outDir);
    expect(files).toContain('Menu.svg');
    expect(files).toContain('Ticket.svg');
  });

  it('bulk fails clearly for a missing file and for empty payloads', async () => {
    expect(await main(['bulk', join(workDir, 'nope.csv'), '--out-dir', workDir])).toBe(1);
    expect(stderr).toMatch(/Could not read CSV file/);

    const csvFile = join(workDir, 'empty.csv');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(csvFile, ',\n,\n', 'utf8');
    expect(await main(['bulk', csvFile, '--out-dir', workDir])).toBe(1);
    expect(stderr).toMatch(/No payloads found/i);
  });

  it('honours the error correction flag end to end', async () => {
    const outFile = join(workDir, 'ec-h.png');
    expect(
      await main(['encode', 'ec flag test', '--format', 'png', '--ec', 'H', '--out', outFile]),
    ).toBe(0);

    stdout = '';
    expect(await main(['decode', outFile])).toBe(0);
    expect(stdout).toBe('ec flag test\n');
  });
});
