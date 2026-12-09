import { env } from '../config/env.js';
import { createMemoryStore } from './memoryStore.js';
import { createMysqlStore } from './mysqlStore.js';

export async function createDataStore(modeOverride = null) {
  const mode = (modeOverride || env.dbMode || 'mysql').toLowerCase();
  const store = mode === 'memory' ? createMemoryStore() : createMysqlStore();
  await store.init();
  return store;
}
