import type { BbAdapter, BbInteraction, BbThread } from "./bb/bb-adapter.js";
import type { Item } from "./item.js";
import { compare } from "./parts/compare.js";
import { answerFor, decisionButtons, toolCallOf } from "./parts/approval.js";
import { kindLabel } from "./parts/kind-label.js";
import { textLine } from "./parts/text-line.js";
import type { OpenInteractionRow, Store } from "./store/store.js";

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
  /** Removes the notice of the item. */
  clear(itemId: string): Promise<void>;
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
    return store
      .openInteractions()
      .flatMap((row) => {
        const threadNames = names.get(row.threadId);
        const interaction = lastRead.get(row.interactionId);
        // A thread that the list did not read since the plugin started has no
        // names yet. Its sync at the start adds them.
        return threadNames && interaction ? [toItem(row, threadNames, interaction)] : [];
      })
      .sort((a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
  }

  /** The sync that runs or waits last, for each thread. */
  const lastSyncs = new Map<string, Promise<void>>();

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
    const before = JSON.stringify(currentItems());
    const thread = await bb.readThread(threadId);
    if (thread) writeThread(thread);
    // bb finds no thread (HTTP 404): the thread was deleted.
    else removeThread(threadId);
    const after = currentItems();
    if (JSON.stringify(after) === before) return;
    for (const listener of listeners) listener(after);
  }

  function removeThread(threadId: string): void {
    names.delete(threadId);
    store.transaction(() => {
      for (const row of store.openInteractionsOf(threadId)) {
        store.removeOpenInteraction(row.interactionId);
        lastRead.delete(row.interactionId);
      }
    });
  }

  /** Writes the changes of the thread to the copy. */
  function writeThread(thread: BbThread): void {
    const threadId = thread.threadId;
    names.set(threadId, {
      project: thread.project,
      threadTitle: thread.threadTitle,
      parentThreadTitle: thread.parentThreadTitle,
    });
    const openNow = thread.interactions.filter((each) => each.status === "pending");
    const copy = store.openInteractionsOf(threadId);
    const { ended } = compare(copy, openNow);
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
        });
      }
      // For now, each end of an interaction makes its item leave.
      for (const row of ended) store.removeOpenInteraction(row.interactionId);
    });
    for (const row of ended) lastRead.delete(row.interactionId);
    for (const interaction of openNow) lastRead.set(interaction.id, interaction);
  }

  bb.listen({
    // When the plugin starts: each thread with an open interaction, and each
    // thread in the copy (design/interaction-list.md, "When the list syncs").
    async start() {
      const copyThreads = store.openInteractions().map((row) => row.threadId);
      const openThreads = await bb.threadsWithOpenInteractions();
      const failures: unknown[] = [];
      for (const threadId of new Set([...openThreads, ...copyThreads])) {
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
  });

  return {
    items: async () => currentItems(),
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    addNotice: async () => notBuilt("addNotice"),
    // For an interaction, `open` does nothing. The list has no notices yet:
    // `open` removes the notice of the item when notices come.
    open: async () => {},
    clear: async () => notBuilt("clear"),
    press,
  };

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
    try {
      await bb.resolve(interaction.threadId, interaction.id, answer);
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
    buttons: decisionButtons(interaction).map((button) => button.label),
  };
}

function notBuilt(call: string): never {
  throw new Error(`The list call "${call}" is not built yet.`);
}
