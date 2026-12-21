import type { BbAdapter, BbInteraction, BbThread } from "./bb/bb-adapter.js";
import type { Item } from "./item.js";
import { lastTurnStartedAt } from "./last-turn.js";
import { compare } from "./parts/compare.js";
import { toolCallOf } from "./parts/approval.js";
import { answerFor, buttonLabels } from "./parts/buttons.js";
import { endGroup } from "./parts/end-group.js";
import { kindLabel } from "./parts/kind-label.js";
import { noticeFor, type InterruptedEnd } from "./parts/notice-for.js";
import { oneLine, textLine } from "./parts/text-line.js";
import type { NoticeRow, OpenInteractionRow, Store } from "./store/store.js";

/** The result of `press`: the answer was sent, or bb refused it. */
export type PressResult = { status: "done" } | { status: "error"; message: string };

/**
 * The interaction list: the deep module of the plugin
 * (design/interaction-list.md, "The interface of the list"). All rules of the
 * list are inside it. The CLI, the RPC, the tool and the realtime publisher
 * only call this interface.
 */
export interface List {
  /** All items, the oldest first. */
  items(): Promise<Item[]>;
  /** Calls `listener` with the new items after each change. Returns a call that stops it. */
  onChange(listener: (items: Item[]) => void): () => void;
  /** Makes the notice of the thread, or replaces a notice from `make_notice`. */
  addNotice(threadId: string, summary: string): Promise<void>;
  /** Removes the notice of the item. For an interaction, it does nothing. */
  open(itemId: string): Promise<void>;
  /**
   * Removes the notice of the item. Returns `false` when the item is not a
   * notice of the list, for example an interaction or an item that left.
   */
  clear(itemId: string): Promise<boolean>;
  /** Sends the answer of button `buttonNumber` (from 0) of the item to bb. */
  press(itemId: string, buttonNumber: number): Promise<PressResult>;
}

export interface ListParts {
  bb: BbAdapter;
  store: Store;
}

/** The names of a thread for its items. The list reads them again at each sync. */
type ThreadNames = Pick<BbThread, "project" | "threadTitle" | "parentThreadTitle">;

export function createList({ bb, store }: ListParts): List {
  const listeners = new Set<(items: Item[]) => void>();
  const names = new Map<string, ThreadNames>();
  /**
   * The last read of each open interaction, as bb gave it. The buttons and
   * the answers come from it. Like the names, the list reads it again at
   * each sync, also after a restart.
   */
  const lastRead = new Map<string, BbInteraction>();

  function currentItems(): Item[] {
    // A thread that the list did not read since the plugin started has no
    // names yet. Its sync at the start adds them.
    // An answered row is not shown: its item left at the answer.
    const shownRows = store.openInteractions().filter((row) => !row.answered);
    const interactionItems = shownRows.flatMap((row) => {
      const threadNames = names.get(row.threadId);
      const interaction = lastRead.get(row.interactionId);
      return threadNames && interaction ? [toItem(row, threadNames, interaction)] : [];
    });
    const noticeItems = store.notices().flatMap((row) => {
      const threadNames = names.get(row.threadId);
      return threadNames ? [toNoticeItem(row, threadNames)] : [];
    });
    return [...interactionItems, ...noticeItems].sort(
      (a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id),
    );
  }

  /** The items that the listeners got last, as JSON. */
  let publishedJson = JSON.stringify([]);

  /** Tells the listeners, when the items changed since they got them last. */
  function publish(): void {
    const items = currentItems();
    const json = JSON.stringify(items);
    if (json === publishedJson) return;
    publishedJson = json;
    for (const listener of listeners) listener(items);
  }

  /** The sync that runs or waits last, for each thread. */
  const lastSyncs = new Map<string, Promise<void>>();
  /** The threads that the list synced since the plugin started. */
  const syncedSinceStart = new Set<string>();
  /**
   * When the list last got `thread.active` for each thread, in milliseconds
   * since the epoch. A sync that reads bb while a turn starts uses it.
   */
  const turnSeenAt = new Map<string, number>();

  /**
   * The sync of a thread (design/interaction-list.md, "The sync of a thread").
   * It waits for the sync before it of the same thread. Otherwise a sync with
   * an older read of bb could finish last, and bring back an item that left.
   */
  function syncThread(threadId: string): Promise<void> {
    const previous = lastSyncs.get(threadId) ?? Promise.resolve();
    const sync = previous.catch(() => {}).then(() => runSync(threadId));
    lastSyncs.set(threadId, sync);
    void sync
      .catch(() => {})
      .then(() => {
        if (lastSyncs.get(threadId) === sync) lastSyncs.delete(threadId);
      });
    return sync;
  }

  async function runSync(threadId: string): Promise<void> {
    const thread = await bb.readThread(threadId);
    // bb finds no thread (HTTP 404): the thread was deleted.
    if (!thread) {
      removeThread(threadId);
      publish();
      return;
    }
    const openNow = thread.interactions.filter((each) => each.status === "pending");
    // The rows that are no longer pending: the ends, and the answered rows
    // that bb has not ended yet.
    const { ended: notPending } = compare(store.openInteractionsOf(threadId), openNow);
    const { answered, interrupted } = await readEnds(threadId, notPending);
    const lastTurn = await lastTurnOf(threadId, interrupted);
    writeThread(thread, openNow, notPending, answered, interrupted, lastTurn);
    syncedSinceStart.add(threadId);
    publish();
  }

  /**
   * The start of the last turn of the thread that the list knows of, or
   * `null` (design/interaction-list.md, "The notice and the next turn"). A
   * notice and an end before it are of a turn that the person already went
   * back to.
   *
   * bb does not replay the `thread.active` events that the plugin did not get
   * while it was not loaded. So the first sync of a thread since the start
   * reads the last turn from the timeline, when it has a notice or an end to
   * check. This first sync can come from the start, or from an event of bb
   * that reaches the thread before the start does.
   */
  async function lastTurnOf(
    threadId: string,
    interrupted: readonly InterruptedEnd[],
  ): Promise<number | null> {
    const seen = turnSeenAt.get(threadId) ?? null;
    const needsTimeline =
      !syncedSinceStart.has(threadId) &&
      (interrupted.length > 0 || store.noticeOf(threadId) !== null);
    if (!needsTimeline) return seen;
    const fromTimeline = await lastTurnStartedAt(bb, threadId);
    if (seen === null) return fromTimeline;
    return fromTimeline === null ? seen : Math.max(seen, fromTimeline);
  }

  /**
   * Reads again each row of the copy that is no longer pending
   * (design/interaction-list.md, "The sync of a thread", step 5): bb returns
   * it with its status and its status reason.
   *
   * - `answered`: the rows that bb still has as `resolving`. bb has not sent
   *   the answer yet. They get the mark "answered", and make no end.
   * - `interrupted`: the ends that make an "Interrupted" notice
   *   ("When bb ends an interaction"). An answer that bb could not send is
   *   one of them: its status reason is the text of the error.
   *
   * Each other row ended, and leaves the copy. If a read fails, the sync fails
   * and writes nothing, so the next sync finds the end again.
   */
  async function readEnds(
    threadId: string,
    notPending: readonly OpenInteractionRow[],
  ): Promise<{ answered: OpenInteractionRow[]; interrupted: InterruptedEnd[] }> {
    const foundAt = Date.now();
    const reads = await Promise.all(
      notPending.map((row) => bb.readInteraction(threadId, row.interactionId)),
    );
    const answered: OpenInteractionRow[] = [];
    const interrupted: InterruptedEnd[] = [];
    notPending.forEach((row, index) => {
      const interaction = reads[index] ?? null;
      if (interaction?.status === "resolving") {
        answered.push(row);
        return;
      }
      if (interaction === null || endGroup(interaction) === "leaves") return;
      // bb 0.52.0 sets `resolvedAt` at each end. If a later bb does not, the
      // age starts when the list found the end.
      const endedAt = interaction.resolvedAt ?? foundAt;
      interrupted.push({ textLine: row.textLine, openedAt: row.openedAt, endedAt });
    });
    return { answered, interrupted };
  }

  /** The thread was deleted: its items leave, also its notice. */
  function removeThread(threadId: string): void {
    names.delete(threadId);
    const rows = store.openInteractionsOf(threadId);
    store.transaction(() => {
      for (const row of rows) store.removeOpenInteraction(row.interactionId);
      store.removeNotice(threadId);
    });
    for (const row of rows) lastRead.delete(row.interactionId);
  }

  /**
   * Removes the notice of the thread, and tells the listeners. Returns
   * `false` when the thread has no notice.
   */
  function removeNoticeOfThread(threadId: string): boolean {
    if (store.noticeOf(threadId) === null) return false;
    store.removeNotice(threadId);
    publish();
    return true;
  }

  /**
   * Removes the notice that the item names. Returns `false` when the item is
   * not a notice of the list, for example an interaction.
   */
  function removeNoticeOfItem(itemId: string): boolean {
    const threadId = noticeThreadId(itemId);
    return threadId !== null && removeNoticeOfThread(threadId);
  }

  /**
   * Writes the changes of the thread to the copy and to its notice, in one
   * transaction. Of the rows that are no longer pending, the answered rows
   * stay with the mark "answered", and the others leave. A notice and an end
   * from before `lastTurn` leave (see `lastTurnOf`).
   */
  function writeThread(
    thread: BbThread,
    openNow: readonly BbInteraction[],
    notPending: readonly OpenInteractionRow[],
    answered: readonly OpenInteractionRow[],
    interrupted: readonly InterruptedEnd[],
    lastTurn: number | null,
  ): void {
    const threadId = thread.threadId;
    names.set(threadId, {
      project: thread.project,
      threadTitle: thread.threadTitle,
      parentThreadTitle: thread.parentThreadTitle,
    });
    const copy = store.openInteractionsOf(threadId);
    const beforeLastTurn = (time: number) => lastTurn !== null && lastTurn > time;
    store.transaction(() => {
      // Each open interaction, also one already in the copy: a later sync can
      // find its tool call, and then its text line changes. A sync that does
      // not find the tool call keeps the text line that the copy has.
      for (const interaction of openNow) {
        const toolCall = toolCallOf(interaction, thread.toolCalls);
        const kept = copy.find((row) => row.interactionId === interaction.id);
        store.writeOpenInteraction({
          interactionId: interaction.id,
          threadId,
          kind: kindLabel(interaction),
          textLine: kept && !toolCall ? kept.textLine : textLine(interaction, toolCall),
          openedAt: interaction.createdAt,
          answered: false,
        });
      }
      const answeredIds = new Set(answered.map((row) => row.interactionId));
      for (const row of notPending) {
        if (answeredIds.has(row.interactionId)) {
          store.writeOpenInteraction({ ...row, answered: true });
        } else {
          store.removeOpenInteraction(row.interactionId);
        }
      }
      // Read in the transaction: the agent can make a notice while the list
      // reads bb. That notice is newer than the last turn, so it stays.
      const current = store.noticeOf(threadId);
      const keptNotice = current !== null && beforeLastTurn(current.createdAt) ? null : current;
      if (keptNotice !== current) store.removeNotice(threadId);
      const notice = noticeFor(
        { threadId, notice: keptNotice },
        interrupted.filter((end) => !beforeLastTurn(end.endedAt)),
      );
      if (notice !== null && notice !== keptNotice) store.writeNotice(notice);
    });
    // An answered row has no item, so `press` finds nothing for it.
    for (const row of notPending) lastRead.delete(row.interactionId);
    for (const interaction of openNow) lastRead.set(interaction.id, interaction);
  }

  bb.listen({
    // When the plugin starts: each thread with an open interaction, each
    // thread in the copy, and each thread with a notice
    // (design/interaction-list.md, "When the list syncs").
    async start() {
      const copyThreads = store.openInteractions().map((row) => row.threadId);
      const noticeThreads = store.notices().map((row) => row.threadId);
      const openThreads = await bb.threadsWithOpenInteractions();
      const failures: unknown[] = [];
      for (const threadId of new Set([...openThreads, ...copyThreads, ...noticeThreads])) {
        await syncThread(threadId).catch((error: unknown) => failures.push(error));
      }
      if (failures.length > 0) {
        throw new AggregateError(
          failures,
          `The sync failed for ${failures.length} of the threads at the start.`,
        );
      }
    },
    threadChanged: (threadId) => syncThread(threadId),
    // A new turn of the thread, for any cause, removes its notice
    // (design/interaction-list.md, "The notice and the next turn").
    async turnStarted(threadId) {
      turnSeenAt.set(threadId, Date.now());
      removeNoticeOfThread(threadId);
    },
  });

  return {
    items: async () => currentItems(),
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    addNotice,
    // For an interaction, `open` does nothing.
    async open(itemId) {
      removeNoticeOfItem(itemId);
    },
    clear: async (itemId) => removeNoticeOfItem(itemId),
    press,
  };

  /**
   * Makes the notice of the thread from `make_notice`, or replaces its notice
   * from `make_notice` (design/interaction-list.md, "The interface of the
   * list"). An "Interrupted" notice stays: the interrupted interaction needs
   * the person more. Then the list syncs the thread, for its names.
   */
  async function addNotice(threadId: string, summary: string): Promise<void> {
    if (store.noticeOf(threadId)?.cause !== "interrupted") {
      store.writeNotice({
        threadId,
        cause: "agent",
        text: oneLine(summary),
        textOpenedAt: null,
        moreCount: 0,
        createdAt: Date.now(),
      });
    }
    // The notice is kept. If this sync fails, the next sync of the thread
    // shows it.
    await syncThread(threadId).catch(() => publish());
  }

  /**
   * Sends the answer of the button to bb, then syncs the thread so the item
   * leaves at once (design/interaction-list.md, "The interface of the list").
   * The item stays when bb refuses the answer.
   */
  async function press(itemId: string, buttonNumber: number): Promise<PressResult> {
    const interaction = lastRead.get(itemId);
    if (!interaction) return refused("This item is no longer in the list.");
    const answer = answerFor(interaction, buttonNumber);
    if (!answer) return refused("This item has no such button.");
    const { threadId, id } = interaction;
    try {
      if (answer.call === "resolve") await bb.resolve(threadId, id, answer.resolution);
      else await bb.respond(threadId, id, answer.value);
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error));
    }
    // bb has the answer. If this sync fails, the next event of the thread
    // removes the item.
    await syncThread(interaction.threadId).catch(() => {});
    return { status: "done" };
  }
}

function refused(message: string): PressResult {
  return { status: "error", message };
}

function toItem(
  row: OpenInteractionRow,
  threadNames: ThreadNames,
  interaction: BbInteraction,
): Item {
  return {
    id: row.interactionId,
    threadId: row.threadId,
    ...threadNames,
    kind: row.kind,
    since: new Date(row.openedAt).toISOString(),
    text: row.textLine,
    buttons: buttonLabels(interaction),
  };
}

/** The prefix of the ID of a notice item. A thread has at most one notice. */
const NOTICE_ID_PREFIX = "notice:";

function noticeItemId(threadId: string): string {
  return `${NOTICE_ID_PREFIX}${threadId}`;
}

/** The thread of a notice item ID, or `null` for another ID. */
function noticeThreadId(itemId: string): string | null {
  return itemId.startsWith(NOTICE_ID_PREFIX) ? itemId.slice(NOTICE_ID_PREFIX.length) : null;
}

/** The item of a notice (design/interaction-list.md, "A notice in the list"). */
function toNoticeItem(row: NoticeRow, threadNames: ThreadNames): Item {
  const more = row.moreCount > 0 ? `  +${row.moreCount} more` : "";
  return {
    id: noticeItemId(row.threadId),
    threadId: row.threadId,
    ...threadNames,
    kind: row.cause === "agent" ? "Notice" : "Interrupted",
    since: new Date(row.createdAt).toISOString(),
    text: `${row.text}${more}`,
    // Open and Clear call `open` and `clear`, not `press`.
    buttons: [],
  };
}
