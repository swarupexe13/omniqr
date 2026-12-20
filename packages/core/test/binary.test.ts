import { describe, expect, it } from 'vitest';

import {
  base64urlDecode,
  base64urlEncode,
  BinaryError,
  chunkFile,
  createClassicQr,
  decodeFrameFromText,
  DEFAULT_BINARY_OPTIONS,
  deserializeBinaryFrame,
  maxPayloadBytesPerChunk,
  reassembleChunks,
  serializeBinaryFrame,
  sha256,
} from '../src';

describe('binary.ts — OmniQR Binary', () => {
  describe('maxPayloadBytesPerChunk', () => {
    it('returns positive values for all error correction levels', () => {
      for (const level of ['L', 'M', 'Q', 'H'] as const) {
        const cap = maxPayloadBytesPerChunk(level);
        expect(cap).toBeGreaterThan(0);
        expect(cap).toBeLessThan(3000);
      }
    });

    it('returns higher capacity for lower error correction', () => {
      expect(maxPayloadBytesPerChunk('L')).toBeGreaterThan(maxPayloadBytesPerChunk('M'));
      expect(maxPayloadBytesPerChunk('M')).toBeGreaterThan(maxPayloadBytesPerChunk('Q'));
      expect(maxPayloadBytesPerChunk('Q')).toBeGreaterThan(maxPayloadBytesPerChunk('H'));
    });
  });

  describe('base64urlEncode/decode', () => {
    it('round-trips arbitrary bytes', () => {
      const bytes = new Uint8Array([0, 1, 2, 255, 128, 64, 32, 16, 8, 4, 2, 1]);
      const encoded = base64urlEncode(bytes);
      expect(encoded).not.toContain('+');
      expect(encoded).not.toContain('/');
      expect(encoded).not.toContain('=');
      const decoded = base64urlDecode(encoded);
      expect(decoded).toEqual(bytes);
    });

    it('handles empty bytes', () => {
      const encoded = base64urlEncode(new Uint8Array([]));
      expect(encoded).toBe('');
      expect(base64urlDecode('')).toEqual(new Uint8Array([]));
    });
  });

  describe('serializeBinaryFrame/deserializeBinaryFrame', () => {
    it('round-trips a valid frame', () => {
      const payload = new TextEncoder().encode('test payload');
      const fileHash = new Uint8Array(32).fill(1);
      const chunkHash = new Uint8Array(32).fill(2);

      const frame = {
        header: {
          version: 1,
          flags: 0,
          chunkIndex: 5,
          totalChunks: 10,
          chunkLength: payload.length,
        },
        payload,
        fileHash,
        chunkHash,
      };

      const serialized = serializeBinaryFrame(frame);
      const deserialized = deserializeBinaryFrame(serialized);

      expect(deserialized.header.version).toBe(1);
      expect(deserialized.header.flags).toBe(0);
      expect(deserialized.header.chunkIndex).toBe(5);
      expect(deserialized.header.totalChunks).toBe(10);
      expect(deserialized.header.chunkLength).toBe(payload.length);
      expect(deserialized.payload).toEqual(payload);
      expect(deserialized.fileHash).toEqual(fileHash);
      expect(deserialized.chunkHash).toEqual(chunkHash);
    });

    it('rejects invalid magic', () => {
      const bad = new Uint8Array([0x00, 0x00, 0x00, 0x00, 1, 0, 0, 0, 0, 0, 0, 0]);
      expect(() => deserializeBinaryFrame(bad)).toThrow(BinaryError);
    });

    it('rejects unsupported version', () => {
      const bytes = serializeBinaryFrame({
        header: { version: 99, flags: 0, chunkIndex: 0, totalChunks: 1, chunkLength: 0 },
        payload: new Uint8Array(0),
        fileHash: new Uint8Array(32),
        chunkHash: new Uint8Array(32),
      });
      expect(() => deserializeBinaryFrame(bytes)).toThrow(BinaryError);
    });
  });

  describe('sha256', () => {
    it('produces deterministic 32-byte hashes', async () => {
      const data = new TextEncoder().encode('hello world');
      const hash = await sha256(data);
      expect(hash.length).toBe(32);

      const hash2 = await sha256(data);
      expect(hash2).toEqual(hash);
    });

    it('produces different hashes for different inputs', async () => {
      const h1 = await sha256(new TextEncoder().encode('a'));
      const h2 = await sha256(new TextEncoder().encode('b'));
      expect(h1).not.toEqual(h2);
    });
  });

  describe('chunkFile', () => {
    it.each(['L', 'M', 'Q', 'H'] as const)(
      'fits full %s frames with UTF-8 metadata',
      async (level) => {
        const data = new Uint8Array(maxPayloadBytesPerChunk(level) * 2).fill(234);
        const file = new File([data], '\u753b'.repeat(65) + '.png', { type: 'image/png' });
        const frames = await chunkFile(file, {
          ...DEFAULT_BINARY_OPTIONS,
          errorCorrectionLevel: level,
          compress: false,
        });
        expect(frames).toHaveLength(3);
        for (const frame of frames) {
          const text = base64urlEncode(serializeBinaryFrame(frame));
          expect(createClassicQr(text, { errorCorrectionLevel: level })).toBeTruthy();
        }
        expect((await reassembleChunks(frames)).data).toEqual(data);
      },
    );

    it('applies the frame limit after compression', async () => {
      const file = new File(['a'.repeat(10000)], 'notes.txt');
      const frames = await chunkFile(file, { ...DEFAULT_BINARY_OPTIONS, maxChunks: 1 });
      expect(frames).toHaveLength(1);
      expect((await reassembleChunks(frames)).data.length).toBe(10000);
    });

    it('chunks a small file into one chunk', async () => {
      const content = new TextEncoder().encode('Hello, World!');
      const file = new File([content], 'test.txt', { type: 'text/plain' });

      const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS);
      expect(chunks.length).toBe(1);
      expect(chunks[0]!.header.chunkIndex).toBe(0);
      expect(chunks[0]!.header.totalChunks).toBe(1);
      expect(chunks[0]!.header.flags & 0x01).toBe(1); // last chunk flag
    });

    it('chunks a larger file into multiple chunks', async () => {
      const maxPayload = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxPayload * 2 + 100);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }
      const file = new File([content], 'large.bin', { type: 'application/octet-stream' });

      const chunks = await chunkFile(file, {
        ...DEFAULT_BINARY_OPTIONS,
        compress: false,
      });
      expect(chunks.length).toBeGreaterThan(1);
      expect(chunks[chunks.length - 1]!.header.flags & 0x01).toBe(1); // last
      expect(chunks[0]!.header.flags & 0x01).toBe(0); // not last
    });

    it('rejects empty files', async () => {
      const file = new File([], 'empty.txt', { type: 'text/plain' });
      await expect(chunkFile(file)).rejects.toThrow(BinaryError);
    });

    it('rejects oversized files', async () => {
      const content = new Uint8Array(1025);
      const file = new File([content], 'big.bin', { type: 'application/octet-stream' });
      await expect(
        chunkFile(file, { ...DEFAULT_BINARY_OPTIONS, maxFileSize: 1024 }),
      ).rejects.toThrow(BinaryError);
    });
  });

  describe('reassembleChunks', () => {
    it('reassembles a small file correctly', async () => {
      const content = new TextEncoder().encode('Hello, World! This is a test file.');
      const file = new File([content], 'test.txt', { type: 'text/plain' });

      const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS);
      const result = await reassembleChunks(chunks);

      expect(result.metadata.name).toBe('test.txt');
      expect(result.metadata.size).toBe(content.length);
      expect(result.metadata.type).toBe('text/plain');
      expect(result.data).toEqual(content);
    });

    it('reassembles a larger file correctly', async () => {
      const maxPayload = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxPayload * 3 + 500);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }
      const file = new File([content], 'large.bin', { type: 'application/octet-stream' });

      const chunks = await chunkFile(file, {
        ...DEFAULT_BINARY_OPTIONS,
        compress: false,
      });
      const result = await reassembleChunks(chunks);

      expect(result.metadata.name).toBe('large.bin');
      expect(result.metadata.size).toBe(content.length);
      expect(result.data).toEqual(content);
    });

    it('reassembles a compressible multi-chunk file', async () => {
      const maxPayload = maxPayloadBytesPerChunk('M');
      // Highly compressible content spanning multiple chunks before compression.
      const content = new Uint8Array(maxPayload * 2 + 100).fill(0x61); // 'a' repeated
      const file = new File([content], 'repeat.bin', { type: 'application/octet-stream' });

      const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS); // compress: true

      if (typeof CompressionStream !== 'undefined') {
        // The repetitive payload must compress into a single chunk, and the
        // header must report the post-compression count (regression guard).
        expect(chunks.length).toBe(1);
        expect(chunks[0]!.header.flags & 0x02).toBe(0x02); // compressed flag
      }

      const result = await reassembleChunks(chunks);
      expect(result.metadata.name).toBe('repeat.bin');
      expect(result.metadata.size).toBe(content.length);
      expect(result.data).toEqual(content);
    });

    it('rejects chunks from different files', async () => {
      const content1 = new TextEncoder().encode('File one content here');
      const content2 = new TextEncoder().encode('File two content here');
      const file1 = new File([content1], 'one.txt', { type: 'text/plain' });
      const file2 = new File([content2], 'two.txt', { type: 'text/plain' });

      const chunks1 = await chunkFile(file1, DEFAULT_BINARY_OPTIONS);
      const chunks2 = await chunkFile(file2, DEFAULT_BINARY_OPTIONS);

      // Mix chunks from two different files
      const mixed = [chunks1[0]!, chunks2[0]!];
      await expect(reassembleChunks(mixed)).rejects.toThrow(BinaryError);
    });

    it('rejects missing chunks', async () => {
      const maxPayload = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxPayload * 3 + 500);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }
      const file = new File([content], 'test.txt', { type: 'text/plain' });
      const chunks = await chunkFile(file, {
        ...DEFAULT_BINARY_OPTIONS,
        compress: false,
      });

      // Remove the middle chunk
      const incomplete = chunks.filter((_, i) => i !== 1);
      await expect(reassembleChunks(incomplete)).rejects.toThrow(BinaryError);
    });

    it('rejects tampered chunk data', async () => {
      const content = new TextEncoder().encode('test tamper detection');
      const file = new File([content], 'test.txt', { type: 'text/plain' });
      const chunks = await chunkFile(file, DEFAULT_BINARY_OPTIONS);

      // Tamper with first chunk payload
      const tampered = [...chunks];
      tampered[0]!.payload[0]! ^= 0xff;
      await expect(reassembleChunks(tampered)).rejects.toThrow(BinaryError);
    });
  });

  describe('decodeFrameFromText', () => {
    it('decodes a base64url-encoded frame', () => {
      const payload = new TextEncoder().encode('round trip test');
      const frame = {
        header: {
          version: 1,
          flags: 0,
          chunkIndex: 0,
          totalChunks: 1,
          chunkLength: payload.length,
        },
        payload,
        fileHash: new Uint8Array(32).fill(7),
        chunkHash: new Uint8Array(32).fill(8),
      };

      const serialized = serializeBinaryFrame(frame);
      const base64 = base64urlEncode(serialized);
      const decoded = decodeFrameFromText(base64);

      expect(decoded.header.chunkIndex).toBe(0);
      expect(decoded.payload).toEqual(payload);
    });
  });
});
