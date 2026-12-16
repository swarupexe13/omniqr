import { afterEach, beforeAll, vi } from 'vitest';
import indexedDB from 'fake-indexeddb';

beforeAll(() => {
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
