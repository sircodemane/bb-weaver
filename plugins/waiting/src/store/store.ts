import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { KindLabel } from "../item.js";

/**
 * One row of the copy of the open interactions (the `open_interactions`
 * table): an open interaction that the list shows.
 */
export interface OpenInteractionRow {
  interactionId: string;
  threadId: string;
  kind: KindLabel;
  textLine: string;
  /** When the interaction opened (`createdAt`), in milliseconds since the epoch. */
  openedAt: number;
}

/**
 * The seam between the list and its storage (design/interaction-list.md,
 * "The storage"). The list keeps its notices and its copy of the open
 * interactions here. Each later ticket adds the reads and writes of the
 * table that it needs.
 */
export interface Store {
  /** Runs `work` as one transaction: all its writes land, or none of them. */
  transaction<T>(work: () => T): T;
  /** All rows of the copy. */
  openInteractions(): OpenInteractionRow[];
  /** The rows of the copy of one thread. */
  openInteractionsOf(threadId: string): OpenInteractionRow[];
  /** Adds the row, or replaces the row of the same interaction. */
  writeOpenInteraction(row: OpenInteractionRow): void;
  removeOpenInteraction(interactionId: string): void;
}

/**
 * The migrations of the plugin's SQLite database, in order. The index of a
 * statement is its migration ID, so this list is append-only: never edit or
 * reorder a statement that shipped. Each later ticket appends its tables.
 */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE open_interactions (
    interaction_id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    text_line TEXT NOT NULL,
    opened_at INTEGER NOT NULL
  )`,
  `CREATE INDEX open_interactions_thread_id ON open_interactions (thread_id)`,
];

interface OpenInteractionColumns {
  interaction_id: string;
  thread_id: string;
  kind: KindLabel;
  text_line: string;
  opened_at: number;
}

function fromColumns(record: OpenInteractionColumns): OpenInteractionRow {
  return {
    interactionId: record.interaction_id,
    threadId: record.thread_id,
    kind: record.kind,
    textLine: record.text_line,
    openedAt: record.opened_at,
  };
}

/**
 * The real adapter: the SQLite database of the plugin. Each call asks bb for
 * the database again: bb closes the handle at a reload, and `database()`
 * then opens a new one.
 */
export function createSqliteStore(bb: BbPluginApi): Store {
  bb.storage.migrate(bb.storage.database(), [...MIGRATIONS]);
  const db = () => bb.storage.database();

  return {
    transaction: (work) => db().transaction(work)(),
    openInteractions: () =>
      db()
        .prepare<[], OpenInteractionColumns>("SELECT * FROM open_interactions")
        .all()
        .map(fromColumns),
    openInteractionsOf: (threadId) =>
      db()
        .prepare<[string], OpenInteractionColumns>(
          "SELECT * FROM open_interactions WHERE thread_id = ?",
        )
        .all(threadId)
        .map(fromColumns),
    writeOpenInteraction(row) {
      db()
        .prepare(
          `INSERT OR REPLACE INTO open_interactions
             (interaction_id, thread_id, kind, text_line, opened_at)
           VALUES (@interactionId, @threadId, @kind, @textLine, @openedAt)`,
        )
        .run(row);
    },
    removeOpenInteraction(interactionId) {
      db().prepare("DELETE FROM open_interactions WHERE interaction_id = ?").run(interactionId);
    },
  };
}
