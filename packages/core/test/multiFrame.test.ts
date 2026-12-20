import { describe, expect, it } from 'vitest';

import {
  base64urlDecode,
  base64urlEncode,
  decodeFramesToData,
  encodeDataToFrameStrings,
  DEFAULT_MULTI_FRAME_OPTIONS,
  deserializeMultiFrame,
  encodeDataToQrMatrices,
  maxPayloadBytesPerChunk,
  MultiFrameError,
  serializeMultiFrame,
} from '../src';

describe('multiFrame.ts — OmniQR Multi-Frame', () => {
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

  describe('serializeMultiFrame/deserializeMultiFrame', () => {
    it('round-trips a valid frame', () => {
      const payload = new TextEncoder().encode('test frame payload');
      const frame = {
        frameType: 0,
        frameIndex: 3,
        totalFrames: 10,
        payload,
      };

      const serialized = serializeMultiFrame(frame);
      const deserialized = deserializeMultiFrame(serialized);

      expect(deserialized.frameType).toBe(0);
      expect(deserialized.frameIndex).toBe(3);
      expect(deserialized.totalFrames).toBe(10);
      expect(deserialized.payload).toEqual(payload);
    });

    it('handles parity frames', () => {
      const payload = new Uint8Array([1, 2, 3, 4, 5]);
      const frame = {
        frameType: 1,
        frameIndex: 0,
        totalFrames: 5,
        payload,
      };

      const serialized = serializeMultiFrame(frame);
      const deserialized = deserializeMultiFrame(serialized);

      expect(deserialized.frameType).toBe(1);
      expect(deserialized.frameIndex).toBe(0);
      expect(deserialized.payload).toEqual(payload);
    });

    it('rejects invalid magic', () => {
      const bad = new Uint8Array([0x00, 0x00, 0x00, 0x00, 1, 0, 0, 0, 0, 0, 0, 0]);
      expect(() => deserializeMultiFrame(bad)).toThrow(MultiFrameError);
    });

    it('rejects unsupported version', () => {
      const frame = {
        frameType: 0,
        frameIndex: 0,
        totalFrames: 1,
        payload: new Uint8Array([1]),
      };
      const serialized = serializeMultiFrame(frame);
      // Corrupt the version byte
      serialized[4] = 99;
      expect(() => deserializeMultiFrame(serialized)).toThrow(MultiFrameError);
    });

    it('rejects invalid frame type', () => {
      const serialized = serializeMultiFrame({
        frameType: 0,
        frameIndex: 0,
        totalFrames: 1,
        payload: new Uint8Array([1]),
      });
      serialized[5] = 99;
      expect(() => deserializeMultiFrame(serialized)).toThrow(MultiFrameError);
    });

    it('rejects CRC mismatch', () => {
      const frame = {
        frameType: 0,
        frameIndex: 0,
        totalFrames: 1,
        payload: new Uint8Array([1, 2, 3]),
      };
      const serialized = serializeMultiFrame(frame);
      // Corrupt a payload byte (offset 18 = start of payload for 3-byte payload)
      serialized[18] = (serialized[18] as number) ^ 0xff;
      expect(() => deserializeMultiFrame(serialized)).toThrow(MultiFrameError);
    });
  });

  describe('encodeDataToQrMatrices', () => {
    it('encodes small data into a single frame', async () => {
      const content = new TextEncoder().encode('Hello, World!');
      const result = await encodeDataToQrMatrices(content, DEFAULT_MULTI_FRAME_OPTIONS);

      expect(result.matrices.length).toBe(result.dataFrameCount + result.parityFrameCount);
      expect(result.dataFrameCount).toBe(1);
      expect(result.parityFrameCount).toBe(1);
      expect(result.totalPayloadBytes).toBe(content.length);
    });

    it('encodes larger data into multiple frames', async () => {
      const maxChunk = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxChunk * 2 + 50);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }

      const result = await encodeDataToQrMatrices(content, DEFAULT_MULTI_FRAME_OPTIONS);

      expect(result.matrices.length).toBeGreaterThan(1);
      expect(result.dataFrameCount).toBeGreaterThan(1);
      expect(result.totalPayloadBytes).toBe(content.length);
    });

    it('generates parity frames', async () => {
      const content = new Uint8Array(maxPayloadBytesPerChunk('M') * 3);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }

      const options = { ...DEFAULT_MULTI_FRAME_OPTIONS, parityFrames: 2 };
      const result = await encodeDataToQrMatrices(content, options);

      expect(result.parityFrameCount).toBe(2);
      expect(result.frameCount).toBe(result.dataFrameCount + 2);
      expect(result.matrices.length).toBe(result.frameCount);
    });

    it('rejects empty data', async () => {
      await expect(encodeDataToQrMatrices(new Uint8Array(0))).rejects.toThrow(MultiFrameError);
    });
  });

  describe('encodeDataToFrameStrings', () => {
    it('does not silently truncate a missing last data frame', async () => {
      const result = await encodeDataToFrameStrings(new Uint8Array(2500));
      await expect(
        decodeFramesToData(result.frameStrings.filter((_, i) => i !== 1)),
      ).rejects.toThrow(MultiFrameError);
    });
    it('fits a full high-recovery frame', async () => {
      const result = await encodeDataToQrMatrices(new Uint8Array(1000), {
        ...DEFAULT_MULTI_FRAME_OPTIONS,
        errorCorrectionLevel: 'H',
      });
      expect(result.dataFrameCount).toBe(2);
    });

    it('produces one base64url string per frame, data frames first', async () => {
      const content = new TextEncoder().encode('multi-frame string round-trip');
      const result = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);

      expect(result.frameStrings.length).toBe(result.frameCount);
      expect(result.dataFrameCount).toBe(1);
      expect(result.parityFrameCount).toBe(1);
      expect(result.totalPayloadBytes).toBe(content.length);

      // Every string decodes as base64url and validates as a frame
      for (const text of result.frameStrings) {
        const frame = deserializeMultiFrame(base64urlDecode(text));
        expect([0, 1]).toContain(frame.frameType);
      }
    });

    it('round-trips through decodeFramesToData', async () => {
      const content = new TextEncoder().encode('frame strings must reassemble exactly');
      const result = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);

      const decoded = await decodeFramesToData(result.frameStrings, DEFAULT_MULTI_FRAME_OPTIONS);
      expect(decoded.data).toEqual(content);
      expect(decoded.recoveredFrames).toBe(0);
    });

    it('round-trips large data with parity recovery', async () => {
      const content = new Uint8Array(3500);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }
      const result = await encodeDataToFrameStrings(content, DEFAULT_MULTI_FRAME_OPTIONS);

      // Drop one data frame and recover it from parity
      const withLoss = result.frameStrings.filter((_, i) => i !== 0);
      const decoded = await decodeFramesToData(withLoss, DEFAULT_MULTI_FRAME_OPTIONS);
      expect(decoded.data).toEqual(content);
      expect(decoded.recoveredFrames).toBe(1);
    });

    it('rejects empty data', async () => {
      await expect(encodeDataToFrameStrings(new Uint8Array(0))).rejects.toThrow(MultiFrameError);
    });
  });

  describe('decodeFramesToData', () => {
    it('decodes a single frame correctly', async () => {
      const content = new TextEncoder().encode('Hello, World!');
      const payload = content;
      const frame = serializeMultiFrame({
        frameType: 0,
        frameIndex: 0,
        totalFrames: 1,
        payload,
      });
      const base64 = base64urlEncode(frame);

      const decoded = await decodeFramesToData([base64], DEFAULT_MULTI_FRAME_OPTIONS);
      expect(decoded.data).toEqual(content);
      expect(decoded.frameCount).toBe(1);
      expect(decoded.recoveredFrames).toBe(0);
    });

    it('decodes multiple frames in order', async () => {
      const maxChunk = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxChunk * 2 + 100);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }

      const frameStrings = [];
      const numChunks = Math.ceil(content.length / maxChunk);
      for (let i = 0; i < numChunks; i++) {
        const chunk = content.slice(i * maxChunk, (i + 1) * maxChunk);
        const frame = serializeMultiFrame({
          frameType: 0,
          frameIndex: i,
          totalFrames: numChunks,
          payload: chunk,
        });
        frameStrings.push(base64urlEncode(frame));
      }

      const decoded = await decodeFramesToData(frameStrings, DEFAULT_MULTI_FRAME_OPTIONS);
      expect(decoded.data).toEqual(content);
      expect(decoded.frameCount).toBe(numChunks);
      expect(decoded.recoveredFrames).toBe(0);
    });

    it('recovers from missing frames using parity', async () => {
      const maxChunk = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxChunk * 2 + 100);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }

      const options = { ...DEFAULT_MULTI_FRAME_OPTIONS, maxChunkSize: maxChunk, parityFrames: 1 };
      const result = await encodeDataToQrMatrices(content, options);

      const frameStrings = [];
      for (let i = 0; i < result.dataFrameCount; i++) {
        const chunk = content.slice(i * maxChunk, (i + 1) * maxChunk);
        const frame = serializeMultiFrame({
          frameType: 0,
          frameIndex: i,
          totalFrames: result.frameCount,
          payload: chunk,
        });
        frameStrings.push(base64urlEncode(frame));
      }

      // Build parity frame
      const dataChunks = [];
      for (let i = 0; i < result.dataFrameCount; i++) {
        dataChunks.push(content.slice(i * maxChunk, (i + 1) * maxChunk));
      }
      // XOR parity
      const maxChunkSize = Math.max(...dataChunks.map((c) => c.length));
      const parityChunk = new Uint8Array(maxChunkSize).fill(0);
      for (const chunk of dataChunks) {
        for (let i = 0; i < chunk.length; i++) {
          parityChunk[i]! ^= chunk[i]!;
        }
      }
      const parityFrame = serializeMultiFrame({
        frameType: 1,
        frameIndex: 0,
        totalFrames: result.frameCount,
        payload: parityChunk,
      });
      frameStrings.push(base64urlEncode(parityFrame));

      // Remove one data frame (simulate loss)
      const remaining = frameStrings.filter((_, i) => i !== 1);

      const decoded = await decodeFramesToData(remaining, DEFAULT_MULTI_FRAME_OPTIONS);
      expect(decoded.data).toEqual(content);
      expect(decoded.recoveredFrames).toBe(1);
    });

    it('rejects too many missing frames', async () => {
      const maxChunk = maxPayloadBytesPerChunk('M');
      const content = new Uint8Array(maxChunk * 3);
      for (let i = 0; i < content.length; i++) {
        content[i] = i % 256;
      }

      const options = { ...DEFAULT_MULTI_FRAME_OPTIONS, maxChunkSize: maxChunk, parityFrames: 1 };
      const result = await encodeDataToQrMatrices(content, options);

      const frameStrings = [];
      for (let i = 0; i < result.dataFrameCount; i++) {
        const chunk = content.slice(i * maxChunk, (i + 1) * maxChunk);
        const frame = serializeMultiFrame({
          frameType: 0,
          frameIndex: i,
          totalFrames: result.frameCount,
          payload: chunk,
        });
        frameStrings.push(base64urlEncode(frame));
      }

      // Remove two data frames but only have one parity
      const remaining = frameStrings.filter((_, i) => i !== 0 && i !== 2);

      await expect(decodeFramesToData(remaining, DEFAULT_MULTI_FRAME_OPTIONS)).rejects.toThrow(
        MultiFrameError,
      );
    });

    it('rejects frames with inconsistent totalFrames', async () => {
      const content = new TextEncoder().encode('test');
      const result = await encodeDataToQrMatrices(content, DEFAULT_MULTI_FRAME_OPTIONS);

      const frameStrings = [];
      for (let i = 0; i < result.dataFrameCount; i++) {
        const chunk = content.slice(
          i * maxPayloadBytesPerChunk('M'),
          (i + 1) * maxPayloadBytesPerChunk('M'),
        );
        const frame = serializeMultiFrame({
          frameType: 0,
          frameIndex: i,
          totalFrames: result.frameCount,
          payload: chunk,
        });
        frameStrings.push(base64urlEncode(frame));
      }

      // Create a frame with different totalFrames
      const badFrame = serializeMultiFrame({
        frameType: 0,
        frameIndex: 0,
        totalFrames: 999,
        payload: new Uint8Array([1]),
      });
      frameStrings.push(base64urlEncode(badFrame));

      await expect(decodeFramesToData(frameStrings, DEFAULT_MULTI_FRAME_OPTIONS)).rejects.toThrow(
        MultiFrameError,
      );
    });
  });

  describe('encode/decode round-trip', () => {
    it('round-trips various data sizes', async () => {
      const sizes = [1, 10, 100, 1000, 5000];
      for (const size of sizes) {
        const content = new Uint8Array(size);
        for (let i = 0; i < size; i++) {
          content[i] = i % 256;
        }

        const result = await encodeDataToQrMatrices(content, DEFAULT_MULTI_FRAME_OPTIONS);
        expect(result.totalPayloadBytes).toBe(size);
        expect(result.dataFrameCount).toBeGreaterThanOrEqual(1);

        const frameStrings = [];
        const chunkSize = maxPayloadBytesPerChunk('M');
        const numChunks = Math.ceil(size / chunkSize);
        for (let i = 0; i < numChunks; i++) {
          const chunk = content.slice(i * chunkSize, (i + 1) * chunkSize);
          const frame = serializeMultiFrame({
            frameType: 0,
            frameIndex: i,
            totalFrames: numChunks,
            payload: chunk,
          });
          frameStrings.push(base64urlEncode(frame));
        }

        const decoded = await decodeFramesToData(frameStrings, DEFAULT_MULTI_FRAME_OPTIONS);
        expect(decoded.data).toEqual(content);
      }
    });
  });
});
