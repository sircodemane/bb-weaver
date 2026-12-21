import type { OpenInteractionRow, Store } from "./store.js";

/**
 * A store in memory, for the tests of the list. It keeps the same data as the
 * SQLite store. Each later ticket adds its table here as plain data.
 */
export function createMemoryStore(): Store {
  const openInteractions = new Map<string, OpenInteractionRow>();

  return {
    transaction(work) {
      const saved = new Map(openInteractions);
      try {
        return work();
      } catch (error) {
        openInteractions.clear();
        for (const [id, row] of saved) openInteractions.set(id, row);
        throw error;
      }
    },
    openInteractions: () => [...openInteractions.values()].map((row) => ({ ...row })),
    openInteractionsOf: (threadId) =>
      [...openInteractions.values()]
        .filter((row) => row.threadId === threadId)
        .map((row) => ({ ...row })),
    writeOpenInteraction(row) {
      openInteractions.set(row.interactionId, { ...row });
    },
    removeOpenInteraction(interactionId) {
      openInteractions.delete(interactionId);
    },
  };
}
