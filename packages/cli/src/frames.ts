import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  createClassicQr,
  decodeFramesToData,
  DEFAULT_MULTI_FRAME_OPTIONS,
  encodeDataToFrameStrings,
  QR_BACKGROUND,
  QR_FOREGROUND,
  rasterizeQr,
  renderQrSvg,
  type ErrorCorrectionLevel,
} from '@omniqr/core';

import { encodePng } from './png';

export interface FramesEncodeOptions {
  readonly parityFrames: number;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly format: 'svg' | 'png';
  readonly size: number;
}

export const DEFAULT_FRAMES_OPTIONS: FramesEncodeOptions = {
  parityFrames: 1,
  errorCorrectionLevel: 'M',
  format: 'svg',
  size: 512,
};

export interface FramesEncodeResult {
  readonly outDir: string;
  readonly frameFiles: readonly string[];
  readonly textFile: string;
  readonly frameCount: number;
  readonly dataFrameCount: number;
  readonly parityFrameCount: number;
}

/**
 * Splits a payload into multi-frame QR codes and writes each frame as a file
 * plus a text manifest with the frame strings for later reassembly.
 */
export async function encodeFramesToFiles(
  payload: string,
  outDir: string,
  options: FramesEncodeOptions = DEFAULT_FRAMES_OPTIONS,
): Promise<FramesEncodeResult> {
  const encoded = await encodeDataToFrameStrings(new TextEncoder().encode(payload), {
    ...DEFAULT_MULTI_FRAME_OPTIONS,
    parityFrames: options.parityFrames,
  });

  await mkdir(outDir, { recursive: true });

  const extension = options.format === 'svg' ? 'svg' : 'png';
  const width = String(encoded.frameCount).length;
  const frameFiles: string[] = [];

  for (let index = 0; index < encoded.frameStrings.length; index++) {
    const frameString = encoded.frameStrings[index]!;
    const matrix = createClassicQr(frameString, {
      errorCorrectionLevel: options.errorCorrectionLevel,
    });
    const name = `frame-${String(index + 1).padStart(width, '0')}.${extension}`;

    if (options.format === 'svg') {
      const svg = renderQrSvg(matrix, {
        margin: 4,
        foreground: QR_FOREGROUND,
        background: QR_BACKGROUND,
        targetSize: 1024,
        title: `OmniQR frame ${index + 1} of ${encoded.frameCount}`,
        description: 'A multi-frame OmniQR code generated locally with the OmniQR CLI.',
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

    frameFiles.push(name);
  }

  const textFile = 'frames.txt';
  await writeFile(join(outDir, textFile), `${encoded.frameStrings.join('\n')}\n`, 'utf8');

  return {
    outDir,
    frameFiles,
    textFile,
    frameCount: encoded.frameCount,
    dataFrameCount: encoded.dataFrameCount,
    parityFrameCount: encoded.parityFrameCount,
  };
}

export interface FramesDecodeResult {
  readonly text: string | null;
  readonly bytes: Uint8Array;
  readonly frameCount: number;
  readonly recoveredFrames: number;
}

/**
 * Reassembles a payload from frame texts (one per line). Returns the payload
 * as UTF-8 text when it is valid UTF-8, otherwise as raw bytes.
 */
export async function decodeFramesFromTexts(frameText: string): Promise<FramesDecodeResult> {
  const lines = frameText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const decoded = await decodeFramesToData(lines, DEFAULT_MULTI_FRAME_OPTIONS);

  let text: string | null;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(decoded.data);
  } catch {
    text = null;
  }

  return {
    text,
    bytes: decoded.data,
    frameCount: decoded.frameCount,
    recoveredFrames: decoded.recoveredFrames,
  };
}
