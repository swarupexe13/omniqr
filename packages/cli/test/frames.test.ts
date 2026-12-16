import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { decodeFramesFromTexts, encodeFramesToFiles } from '../src/frames';

describe('frames.ts', () => {
  let workDir: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'omniqr-frames-'));
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it('writes one SVG per frame plus a text manifest', async () => {
    const result = await encodeFramesToFiles('https://example.com/frames', workDir);

    expect(result.dataFrameCount).toBe(1);
    expect(result.parityFrameCount).toBe(1);
    // Names are zero-padded to the width of the total frame count.
    expect(result.frameFiles).toEqual(['frame-1.svg', 'frame-2.svg']);

    const svg = await readFile(join(workDir, 'frame-1.svg'), 'utf8');
    expect(svg).toContain('<svg');

    const manifest = await readFile(join(workDir, 'frames.txt'), 'utf8');
    expect(manifest.trim().split('\n')).toHaveLength(2);
  });

  it('splits large payloads into multiple data frames with zero-padded names', async () => {
    const payload = 'x'.repeat(2500);
    const result = await encodeFramesToFiles(payload, workDir, {
      parityFrames: 1,
      errorCorrectionLevel: 'M',
      format: 'svg',
      size: 512,
    });

    expect(result.dataFrameCount).toBe(3);
    expect(result.frameCount).toBe(4);
    expect(result.frameFiles).toEqual(['frame-1.svg', 'frame-2.svg', 'frame-3.svg', 'frame-4.svg']);
  });

  it('writes PNG frames when requested', async () => {
    const result = await encodeFramesToFiles('png frames', workDir, {
      parityFrames: 1,
      errorCorrectionLevel: 'M',
      format: 'png',
      size: 256,
    });

    const bytes = await readFile(join(workDir, result.frameFiles[0]!));
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('round-trips a payload through the text manifest', async () => {
    const payload = 'multi-frame CLI round trip';
    await encodeFramesToFiles(payload, workDir);
    const manifest = await readFile(join(workDir, 'frames.txt'), 'utf8');

    const decoded = await decodeFramesFromTexts(manifest);
    expect(decoded.text).toBe(payload);
    expect(decoded.recoveredFrames).toBe(0);
  });

  it('recovers a dropped frame from the manifest', async () => {
    const payload = 'y'.repeat(2500);
    await encodeFramesToFiles(payload, workDir);
    const lines = (await readFile(join(workDir, 'frames.txt'), 'utf8')).trim().split('\n');
    // Drop the first data frame; parity must rebuild it.
    const withoutLoss = lines.filter((_, index) => index !== 0);

    const decoded = await decodeFramesFromTexts(withoutLoss.join('\n'));
    expect(decoded.text).toBe(payload);
    expect(decoded.recoveredFrames).toBe(1);
  });

  it('reports binary payloads as bytes with null text', async () => {
    const payload = new Uint8Array([0xff, 0xfe, 0x00, 0x80]);
    // encodeFramesToFiles takes a string; encode the raw bytes via the
    // manifest path directly to exercise the binary branch.
    const { encodeDataToFrameStrings, DEFAULT_MULTI_FRAME_OPTIONS } = await import('@omniqr/core');
    const encoded = await encodeDataToFrameStrings(payload, DEFAULT_MULTI_FRAME_OPTIONS);
    await import('node:fs/promises').then((fs) =>
      fs.writeFile(join(workDir, 'frames.txt'), `${encoded.frameStrings.join('\n')}\n`, 'utf8'),
    );

    const manifest = await readFile(join(workDir, 'frames.txt'), 'utf8');
    const decoded = await decodeFramesFromTexts(manifest);
    expect(decoded.text).toBeNull();
    expect(decoded.bytes).toEqual(payload);
  });
});
