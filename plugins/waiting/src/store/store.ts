import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { KindLabel } from "../item.js";

/**
 * One row of the copy of the open interactions (the `open_interactions`
 * table): an open interaction that the list shows, or an answered one that
 * bb has not ended yet.
 */
export interface OpenInteractionRow {
  interactionId: string;
  threadId: string;
  kind: KindLabel;
  textLine: string;
  /** When the interaction opened (`createdAt`), in milliseconds since the epoch. */
  openedAt: number;
  /**
   * The person answered, and bb has the status `resolving`: bb has not sent
   * the answer to the agent yet. The list does not show the row. It reads the
   * interaction again at each sync of its thread, until bb ends it
   * (design/interaction-list.md, "What the list keeps").
   */
  answered: boolean;
}

/** What made a notice (design/interaction-list.md, "Notices"). */
export type NoticeCause = "agent" | "interrupted";

/**
 * One row of the `notices` table: the one notice of a thread
 * (design/interaction-list.md, "The storage").
 */
export interface NoticeRow {
  threadId: string;
  cause: NoticeCause;
  /** The text line: the summary of `make_notice`, or the text of the interrupted item. */
  text: string;
  /** For an "Interrupted" notice: when the interaction of the text opened. Otherwise `null`. */
  textOpenedAt: number | null;
  /** For an "Interrupted" notice: the count of the other interrupted interactions. */
  moreCount: number;
  /** The start of the age, in milliseconds since the epoch. */
  createdAt: number;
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
  /** All notices. */
  notices(): NoticeRow[];
  /** The notice of the thread, or `null` when it has none. */
  noticeOf(threadId: string): NoticeRow | null;
  /** Adds the notice, or replaces the notice of the same thread. */
  writeNotice(row: NoticeRow): void;
  removeNotice(threadId: string): void;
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
  `CREATE TABLE notices (
    thread_id TEXT PRIMARY KEY,
    cause TEXT NOT NULL,
    text TEXT NOT NULL,
    text_opened_at INTEGER,
    more_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  // Gap 08: an answered interaction stays in the copy until bb ends it.
  `ALTER TABLE open_interactions ADD COLUMN answered INTEGER NOT NULL DEFAULT 0`,
];

interface OpenInteractionColumns {
  interaction_id: string;
  thread_id: string;
  kind: KindLabel;
  text_line: string;
  opened_at: number;
  /** SQLite has no boolean: 1 or 0. */
  answered: number;
}

function fromColumns(record: OpenInteractionColumns): OpenInteractionRow {
  return {
    interactionId: record.interaction_id,
    threadId: record.thread_id,
    kind: record.kind,
    textLine: record.text_line,
    openedAt: record.opened_at,
    answered: record.answered === 1,
  };
}

interface NoticeColumns {
  thread_id: string;
  cause: NoticeCause;
  text: string;
  text_opened_at: number | null;
  more_count: number;
  created_at: number;
}

function noticeFromColumns(record: NoticeColumns): NoticeRow {
  return {
    threadId: record.thread_id,
    cause: record.cause,
    text: record.text,
    textOpenedAt: record.text_opened_at,
    moreCount: record.more_count,
    createdAt: record.created_at,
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
             (interaction_id, thread_id, kind, text_line, opened_at, answered)
           VALUES (@interactionId, @threadId, @kind, @textLine, @openedAt, @answered)`,
        )
        .run({ ...row, answered: row.answered ? 1 : 0 });
    },
    removeOpenInteraction(interactionId) {
      db().prepare("DELETE FROM open_interactions WHERE interaction_id = ?").run(interactionId);
    },
    notices: () =>
      db().prepare<[], NoticeColumns>("SELECT * FROM notices").all().map(noticeFromColumns),
    noticeOf(threadId) {
      const record = db()
        .prepare<[string], NoticeColumns>("SELECT * FROM notices WHERE thread_id = ?")
        .get(threadId);
      return record ? noticeFromColumns(record) : null;
    },
    writeNotice(row) {
      db()
        .prepare(
          `INSERT OR REPLACE INTO notices
             (thread_id, cause, text, text_opened_at, more_count, created_at)
           VALUES (@threadId, @cause, @text, @textOpenedAt, @moreCount, @createdAt)`,
        )
        .run(row);
    },
    removeNotice(threadId) {
      db().prepare("DELETE FROM notices WHERE thread_id = ?").run(threadId);
    },
  };
}
