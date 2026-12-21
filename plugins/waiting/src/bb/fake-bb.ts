import type { BbAdapter, BbEvents, BbInteraction, BbThread } from "./bb-adapter.js";

export interface FakeThread {
  id: string;
  project?: string;
  title?: string;
  /** The ID of the parent thread, for a child thread. */
  parentId?: string;
}

/**
 * A fake bb in memory, for the tests of the list. It holds threads and their
 * interactions, and it sends the events that the real adapter gives.
 */
export interface FakeBb extends BbAdapter {
  addThread(thread: FakeThread): void;
  /** Opens the interaction in its thread. It sends no event. */
  open(interaction: BbInteraction): void;
  /** Answers the interaction from any surface. It sends no event. */
  answer(interactionId: string): void;
  /** bb keeps the answer until the host connects (status `resolving`). */
  answerWhileHostAway(interactionId: string): void;
  /** Deletes the thread: bb then finds no thread (HTTP 404). */
  deleteThread(threadId: string): void;
  /**
   * The next `readThread` reads the state of bb at once, but returns it only
   * after the call that this returns. For the tests of syncs that overlap.
   */
  holdNextRead(): () => void;
  /** Each `readThread` of the thread fails, as when bb is not reachable. */
  failReadsOf(threadId: string): void;

  /** The plugin starts: resolves when the list is done with the start. */
  start(): Promise<void>;
  /** bb tells the list that the thread changed. */
  changeThread(threadId: string): Promise<void>;
}

export function createFakeBb(): FakeBb {
  const threads = new Map<string, Required<Omit<FakeThread, "parentId">> & FakeThread>();
  const interactions: BbInteraction[] = [];
  let events: BbEvents | undefined;
  let heldRead: Promise<void> | undefined;
  const failingReads = new Set<string>();

  function listening(): BbEvents {
    if (!events) throw new Error("The list does not listen to the events of bb.");
    return events;
  }

  function setStatus(interactionId: string, status: BbInteraction["status"]) {
    const interaction = interactions.find((each) => each.id === interactionId);
    if (!interaction) throw new Error(`The fake bb has no interaction ${interactionId}.`);
    interaction.status = status;
    interaction.resolvedAt = Date.now();
  }

  return {
    addThread(thread) {
      threads.set(thread.id, {
        project: "bb-weaver",
        title: `Title of ${thread.id}`,
        ...thread,
      });
    },
    open(interaction) {
      if (!threads.has(interaction.threadId)) {
        throw new Error(`The fake bb has no thread ${interaction.threadId}.`);
      }
      interactions.push(structuredClone(interaction));
    },
    answer: (interactionId) => setStatus(interactionId, "resolved"),
    answerWhileHostAway: (interactionId) => setStatus(interactionId, "resolving"),
    deleteThread(threadId) {
      threads.delete(threadId);
    },
    holdNextRead() {
      let release!: () => void;
      heldRead = new Promise((resolve) => {
        release = resolve;
      });
      return release;
    },
    failReadsOf(threadId) {
      failingReads.add(threadId);
    },

    start: () => listening().start(),
    changeThread: (threadId) => listening().threadChanged(threadId),

    async threadsWithOpenInteractions() {
      const withOpen = interactions
        .filter((each) => each.status === "pending" && threads.has(each.threadId))
        .map((each) => each.threadId);
      return [...new Set(withOpen)];
    },
    async readThread(threadId): Promise<BbThread | null> {
      const hold = heldRead;
      heldRead = undefined;
      if (failingReads.has(threadId)) throw new Error(`bb failed to read ${threadId}.`);
      const result = readNow(threadId);
      await hold;
      return result;
    },
    listen(listener) {
      events = listener;
    },
  };

  function readNow(threadId: string): BbThread | null {
    const thread = threads.get(threadId);
    if (!thread) return null;
    const parent = thread.parentId ? threads.get(thread.parentId) : undefined;
    return {
      threadId,
      project: thread.project,
      threadTitle: thread.title,
      parentThreadTitle: parent?.title ?? null,
      interactions: interactions
        .filter(
          (each) =>
            each.threadId === threadId &&
            (each.status === "pending" || each.status === "resolving"),
        )
        .map((each) => structuredClone(each)),
    };
  }
}
