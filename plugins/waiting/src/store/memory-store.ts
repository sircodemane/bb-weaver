import type { Store } from "./store.js";

/**
 * A store in memory, for the tests of the list. It keeps the same data as the
 * SQLite store. Each later ticket adds its table here as plain data.
 */
export function createMemoryStore(): Store {
  return {
    transaction: (work) => work(),
  };
}
