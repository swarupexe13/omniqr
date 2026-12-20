import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { prepareZXingModule } from 'zxing-wasm/reader';
import { afterEach, beforeAll, vi } from 'vitest';
import indexedDB from 'fake-indexeddb';

beforeAll(() => {
  // Use the matching reader shipped with the package, even in a DOM environment.
  const reader = createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm');
  prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(readFileSync(reader)).buffer } });
  global.indexedDB = indexedDB;
});

afterEach(async () => {
  if (typeof indexedDB !== 'undefined' && indexedDB.databases) {
    const dbs = await indexedDB.databases();
    for (const db of dbs) {
      if (db.name) {
        indexedDB.deleteDatabase(db.name);
      }
    }
  }
  vi.clearAllMocks();
});
