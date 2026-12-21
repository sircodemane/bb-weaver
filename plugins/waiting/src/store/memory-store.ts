import type { NoticeRow, OpenInteractionRow, Store } from "./store.js";

/**
 * A store in memory, for the tests of the list. It keeps the same data as the
 * SQLite store. Each later ticket adds its table here as plain data.
 */
export function createMemoryStore(): Store {
  const openInteractions = new Map<string, OpenInteractionRow>();
  const notices = new Map<string, NoticeRow>();

  return {
    transaction(work) {
      const savedInteractions = new Map(openInteractions);
      const savedNotices = new Map(notices);
      try {
        return work();
      } catch (error) {
        restore(openInteractions, savedInteractions);
        restore(notices, savedNotices);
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
    notices: () => [...notices.values()].map((row) => ({ ...row })),
    noticeOf(threadId) {
      const row = notices.get(threadId);
      return row ? { ...row } : null;
    },
    writeNotice(row) {
      notices.set(row.threadId, { ...row });
    },
    removeNotice(threadId) {
      notices.delete(threadId);
    },
  };
}

function restore<T>(table: Map<string, T>, saved: Map<string, T>): void {
  table.clear();
  for (const [key, row] of saved) table.set(key, row);
}
