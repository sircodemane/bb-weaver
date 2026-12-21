import type { JsonValue } from "@get-bb/plugin-sdk";
import type {
  BbAdapter,
  BbEvents,
  BbInteraction,
  BbResolution,
  BbThread,
  BbToolCall,
  BbTurnStart,
} from "./bb-adapter.js";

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
  /** The agent starts a tool call: bb writes it to the timeline of the thread. */
  startToolCall(threadId: string, toolCall: BbToolCall & { id: string }): void;
  /**
   * A turn starts: bb writes a `turn/started` event to the timeline of the
   * thread, with the next `seq`. It sends no event, as while the plugin is not
   * loaded. `createdAt` is now by default. Returns the `seq` of the event.
   */
  writeTurnStart(threadId: string, options?: TurnStartOptions): number;
  /**
   * The person edits a sent message: bb deletes the events of the timeline
   * from `seq` on. The next events use these `seq` again.
   */
  editMessage(threadId: string, seq: number): void;
  /** Opens the interaction in its thread. It sends no event. */
  open(interaction: BbInteraction): void;
  /** Answers the interaction from any surface. It sends no event. */
  answer(interactionId: string, resolution?: BbResolution): void;
  /** The answer that bb keeps for the interaction, or `null` while it has none. */
  resolutionOf(interactionId: string): BbResolution | null;
  /**
   * The value that the plugin got as the answer of its input request, from
   * `respond`, or `undefined` while it got none.
   */
  submittedValueOf(interactionId: string): JsonValue | undefined;
  /** bb keeps the answer until the host connects (status `resolving`). */
  answerWhileHostAway(interactionId: string): void;
  /**
   * bb ends the interaction that nobody answered (status `interrupted`), with
   * its status reason. It sends no event. By default, `resolvedAt` is the current time.
   */
  interrupt(interactionId: string, statusReason: string, options?: InterruptOptions): void;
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
  /**
   * A turn of the thread starts from idle: bb writes its `turn/started`
   * event, and sends `thread.active`.
   */
  startTurn(threadId: string): Promise<void>;
}

export interface InterruptOptions {
  /** The time of the end that bb keeps, or `null` when it keeps none. */
  resolvedAt?: number | null;
}

export interface TurnStartOptions {
  createdAt?: number;
  /** For a turn of a subagent: the tool call that runs it. */
  parentToolCallId?: string;
}

export function createFakeBb(): FakeBb {
  const threads = new Map<string, Required<Omit<FakeThread, "parentId">> & FakeThread>();
  const interactions: BbInteraction[] = [];
  const toolCalls = new Map<string, Record<string, BbToolCall>>();
  /**
   * The `turn/started` events of each thread, with their `seq`. The list
   * never sees the `seq`: bb uses it again after an edit of a sent message.
   */
  const timelines = new Map<string, (BbTurnStart & { seq: number })[]>();
  let events: BbEvents | undefined;
  let heldRead: Promise<void> | undefined;
  const failingReads = new Set<string>();
  /** The values that the plugins got from `respond`, by interaction. */
  const submittedValues = new Map<string, JsonValue>();

  function listening(): BbEvents {
    if (!events) throw new Error("The list does not listen to the events of bb.");
    return events;
  }

  function find(interactionId: string): BbInteraction {
    const interaction = interactions.find((each) => each.id === interactionId);
    if (!interaction) throw new Error(`The fake bb has no interaction ${interactionId}.`);
    return interaction;
  }

  function setStatus(
    interactionId: string,
    status: BbInteraction["status"],
    resolution: BbResolution | null = null,
  ) {
    const interaction = find(interactionId);
    interaction.status = status;
    interaction.resolvedAt = Date.now();
    interaction.resolution = resolution as BbInteraction["resolution"];
  }

  /** An error as bb's SDK throws it for a refused request. */
  function httpError(status: number, message: string): Error {
    return Object.assign(new Error(message), { status });
  }

  return {
    addThread(thread) {
      threads.set(thread.id, {
        project: "bb-weaver",
        title: `Title of ${thread.id}`,
        ...thread,
      });
    },
    startToolCall(threadId, { id, label, title }) {
      toolCalls.set(threadId, { ...toolCalls.get(threadId), [id]: { label, title } });
    },
    writeTurnStart,
    editMessage(threadId, seq) {
      timelines.set(
        threadId,
        (timelines.get(threadId) ?? []).filter((event) => event.seq < seq),
      );
    },
    open(interaction) {
      if (!threads.has(interaction.threadId)) {
        throw new Error(`The fake bb has no thread ${interaction.threadId}.`);
      }
      interactions.push(structuredClone(interaction));
    },
    answer: (interactionId, resolution = { decision: "allow_once", grantedPermissions: null }) =>
      setStatus(interactionId, "resolved", resolution),
    resolutionOf: (interactionId) =>
      (find(interactionId).resolution as BbResolution | null) ?? null,
    submittedValueOf: (interactionId) => submittedValues.get(interactionId),
    answerWhileHostAway: (interactionId) => setStatus(interactionId, "resolving"),
    interrupt(interactionId, statusReason, { resolvedAt = Date.now() } = {}) {
      const interaction = find(interactionId);
      interaction.status = "interrupted";
      interaction.statusReason = statusReason;
      interaction.resolvedAt = resolvedAt;
    },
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
    startTurn(threadId) {
      writeTurnStart(threadId);
      return listening().turnStarted(threadId);
    },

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
    async readInteraction(threadId, interactionId) {
      // bb finds no interaction (HTTP 404) in a deleted thread.
      if (!threads.has(threadId)) return null;
      const interaction = interactions.find(
        (each) => each.id === interactionId && each.threadId === threadId,
      );
      return interaction ? structuredClone(interaction) : null;
    },
    async *turnStarts(threadId) {
      // bb finds no thread (HTTP 404): no events.
      if (!threads.has(threadId)) return;
      const newestFirst = [...(timelines.get(threadId) ?? [])].sort((a, b) => b.seq - a.seq);
      for (const { createdAt, parentToolCallId } of newestFirst) {
        yield { createdAt, parentToolCallId };
      }
    },
    // bb's rules (design/interaction-list.md, "The interface of the list"):
    // a pending interaction takes the answer; a second, equal answer returns
    // it; a different answer gets HTTP 409.
    async resolve(threadId, interactionId, resolution) {
      const interaction = interactions.find(
        (each) => each.id === interactionId && each.threadId === threadId,
      );
      if (!interaction || !threads.has(threadId)) {
        throw httpError(404, `bb has no interaction ${interactionId}.`);
      }
      if (interaction.status !== "pending") {
        if (JSON.stringify(interaction.resolution) === JSON.stringify(resolution)) return;
        throw httpError(409, `The interaction ${interactionId} already has a different answer.`);
      }
      const payload = interaction.payload;
      if (
        payload.kind !== "approval" ||
        !("decision" in resolution) ||
        !payload.availableDecisions.includes(resolution.decision)
      ) {
        throw httpError(400, `The interaction ${interactionId} does not take this answer.`);
      }
      setStatus(interactionId, "resolved", resolution);
    },
    // bb's rules for a request of a plugin (bb 0.52.0,
    // `respondToPluginInteraction`): only a pending request takes an answer.
    async respond(threadId, interactionId, value) {
      const interaction = interactions.find(
        (each) => each.id === interactionId && each.threadId === threadId,
      );
      if (!interaction || !threads.has(threadId)) {
        throw httpError(404, `bb has no interaction ${interactionId}.`);
      }
      if (interaction.origin?.kind !== "plugin") {
        throw httpError(400, "Plugin interaction expected");
      }
      if (interaction.status !== "pending") {
        throw httpError(409, `The interaction ${interactionId} is not pending.`);
      }
      interaction.status = "resolved";
      interaction.resolvedAt = Date.now();
      interaction.resolution = { kind: "plugin_submitted" };
      submittedValues.set(interactionId, structuredClone(value));
    },
    listen(listener) {
      events = listener;
    },
  };

  function writeTurnStart(
    threadId: string,
    { createdAt = Date.now(), parentToolCallId }: TurnStartOptions = {},
  ): number {
    const timeline = timelines.get(threadId) ?? [];
    const seq = Math.max(0, ...timeline.map((event) => event.seq)) + 1;
    timelines.set(threadId, [
      ...timeline,
      { seq, createdAt, parentToolCallId: parentToolCallId ?? null },
    ]);
    return seq;
  }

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
      toolCalls: { ...toolCalls.get(threadId) },
    };
  }
}
