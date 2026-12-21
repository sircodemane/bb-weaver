import type { BbPluginApi } from "@get-bb/plugin-sdk";

/**
 * The seam between the list and its storage (design/interaction-list.md,
 * "The storage"). The list keeps its notices and its copy of the open
 * interactions here. Each later ticket adds the reads and writes of the
 * table that it needs.
 */
export interface Store {
  /** Runs `work` as one transaction: all its writes land, or none of them. */
  transaction<T>(work: () => T): T;
}

/**
 * The migrations of the plugin's SQLite database, in order. The index of a
 * statement is its migration ID, so this list is append-only: never edit or
 * reorder a statement that shipped. Each later ticket appends its tables.
 */
export const MIGRATIONS: readonly string[] = [];

/** The real adapter: the SQLite database of the plugin. */
export function createSqliteStore(bb: BbPluginApi): Store {
  const db = bb.storage.database();
  bb.storage.migrate(db, [...MIGRATIONS]);
  return {
    transaction: (work) => db.transaction(work)(),
  };
}
