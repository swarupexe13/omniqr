import { PNG } from 'pngjs';

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  /** RGBA pixel data, four bytes per pixel, row-major. */
  readonly data: Uint8Array;
}

/**
 * Encodes RGBA pixels as a PNG file's bytes. Uses pngjs (MIT), a plain
 * Node PNG codec with no transitive dependencies.
 */
export function encodePng(image: RgbaImage): Uint8Array {
  const expected = image.width * image.height * 4;
  if (image.data.length !== expected) {
    throw new Error(
      `PNG data length ${image.data.length} does not match ${image.width}x${image.height} RGBA.`,
    );
  }
  // @types/pngjs types sync.write as accepting a full PNG instance; the
  // runtime accepts the documented { width, height, data } options object.
  const png = PNG.sync.write({
    width: image.width,
    height: image.height,
    data: Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength),
  } as unknown as PNG);
  return new Uint8Array(png.buffer, png.byteOffset, png.byteLength);
}

/**
 * Decodes PNG bytes into RGBA pixels. pngjs normalises every PNG colour
 * type to RGBA, so the result is always four bytes per pixel.
 */
export function decodePng(bytes: Uint8Array): RgbaImage {
  const png = PNG.sync.read(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  return {
    width: png.width,
    height: png.height,
    data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.byteLength),
  };
}
