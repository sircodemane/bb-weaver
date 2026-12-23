import type { BbPluginApi, JsonValue } from "@get-bb/plugin-sdk";
import { toolCallItemId } from "../parts/approval.js";

/**
 * One interaction, in bb's own shape. bb does not export the type, so it is
 * taken from the result of `interactions.get`.
 */
export type BbInteraction = Awaited<
  ReturnType<BbPluginApi["sdk"]["threads"]["interactions"]["get"]>
>;

/** The answer to an interaction, in bb's own shape (`interactions.resolve`). */
export type BbResolution = Parameters<
  BbPluginApi["sdk"]["threads"]["interactions"]["resolve"]
>[0]["resolution"];

/** The permissions that a tool approval asks for, and that an answer grants. */
export type BbPermissions = Extract<
  Extract<BbInteraction["payload"], { kind: "approval" }>["subject"],
  { kind: "permission_grant" }
>["permissions"];

/** A decision on an approval: `allow_once`, `allow_for_session` or `deny`. */
export type BbDecision = Extract<
  BbInteraction["payload"],
  { kind: "approval" }
>["availableDecisions"][number];

/**
 * bb's presentation of a tool call of the timeline (design/waiting-list.md,
 * "The tool call of an approval"): its label while it waits ("Writing file")
 * and its one-line title (the file path), or `null` when bb gives none.
 */
export interface BbToolCall {
  label: string;
  title: string | null;
}

/** A thread as the list reads it: its names and its interactions. */
export interface BbThread {
  threadId: string;
  /** The name of the project of the thread. */
  project: string;
  threadTitle: string;
  /** The title of the parent thread, for a child thread. Otherwise `null`. */
  parentThreadTitle: string | null;
  /** The interactions that bb lists for the thread: the status `pending` or `resolving`. */
  interactions: BbInteraction[];
  /**
   * The tool calls of the timeline that the open `permission_grant` and
   * `file_change` approvals name, by their item ID (`subject.itemId`). A tool
   * call that bb did not find is missing. It can hold more tool calls.
   */
  toolCalls: Record<string, BbToolCall>;
}

/** A `turn/started` event of the timeline of a thread. */
export interface BbTurnStart {
  /** When the turn started, in milliseconds since the epoch. */
  createdAt: number;
  /** For a turn of a subagent: the tool call that runs it. Otherwise `null`. */
  parentToolCallId: string | null;
}

/** The events that the bb adapter gives to the list. */
export interface BbEvents {
  /** The plugin started. */
  start(): Promise<void>;
  /** bb told that the thread changed, or that it has a new interaction. */
  threadChanged(threadId: string): Promise<void>;
  /** A turn of the thread started from idle, for any cause (`thread.active`). */
  turnStarted(threadId: string): Promise<void>;
}

/**
 * The seam between the list and bb: the reads, the answers and the events
 * that the list needs from bb (design/waiting-list.md, "Inside the list").
 * A change of a bb route changes only the adapters of this seam.
 */
export interface BbAdapter {
  /**
   * The IDs of all threads with an open interaction, in all projects. Hidden
   * threads and archived threads are included.
   */
  threadsWithOpenInteractions(): Promise<string[]>;
  /** The thread, or `null` when bb finds no thread (HTTP 404). */
  readThread(threadId: string): Promise<BbThread | null>;
  /**
   * The interaction, also after its end, with its status, its status reason
   * and `resolvedAt` (`interactions.get`). `null` when bb finds none (HTTP
   * 404), for example in a deleted thread.
   */
  readInteraction(threadId: string, interactionId: string): Promise<BbInteraction | null>;
  /**
   * The `turn/started` events of the thread (`threads.events.list`), the
   * newest first, also the turns of subagents. It reads the timeline one page
   * at a time, only as far as the caller iterates. It gives no events when bb
   * finds no thread (HTTP 404).
   */
  turnStarts(threadId: string): AsyncIterable<BbTurnStart>;
  /**
   * Answers an interaction of an agent (`interactions.resolve`). Throws when
   * bb refuses the answer, for example HTTP 409 for a different answer.
   */
  resolve(threadId: string, interactionId: string, resolution: BbResolution): Promise<void>;
  /**
   * Answers an input request of a plugin with `value` (`interactions.respond`).
   * Throws when bb refuses the answer, for example HTTP 409 when the request
   * is no longer pending.
   */
  respond(threadId: string, interactionId: string, value: JsonValue): Promise<void>;
  /** Gives the events of bb to the list. The list calls it once. */
  listen(events: BbEvents): void;
}

/** A type of the events of the timeline, as `threads.events.list` takes it. */
type TimelineEventType = NonNullable<
  Parameters<BbPluginApi["sdk"]["threads"]["events"]["list"]>[0]["types"]
>[number];

/** The size of a page of `threads.list`. */
const PAGE_SIZE = 200;

/** The size of a page of `threads.events.list`: bb allows 100 at most. */
const PAGE_SIZE_EVENTS = 100;

/**
 * How long before its approval the list still looks for a tool call. bb
 * writes it about 30 ms before (bb 0.52.0); this leaves a wide margin.
 */
const TOOL_CALL_LEAD_MS = 5 * 60 * 1000;

/** A bound on the pages of the timeline that one sync reads. */
const MAX_TIMELINE_PAGES = 10;

/** The real adapter: the bb SDK and the bb events. */
export function createBbAdapter(bb: BbPluginApi): BbAdapter {
  async function parentTitle(parentThreadId: string | null): Promise<string | null> {
    if (parentThreadId === null) return null;
    try {
      return displayTitle(await bb.sdk.threads.get({ threadId: parentThreadId }));
    } catch (error) {
      // The parent thread was deleted: the item shows no parent.
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * The tool calls that the `permission_grant` and `file_change` approvals of
   * the thread name (design/waiting-list.md, "The tool call of an
   * approval"). It reads the `item/started` events of the timeline, the
   * newest first, one page at a time. It stops when it found each tool call,
   * at the start of the timeline, or at events much older than the oldest
   * approval: bb writes a tool call just before its approval. When bb fails
   * to read the timeline, it gives the tool calls that it found until then:
   * the text then uses its fallback, and the item stays.
   */
  async function readToolCalls(
    threadId: string,
    interactions: BbInteraction[],
  ): Promise<Record<string, BbToolCall>> {
    const wanted = new Map<string, number>();
    for (const interaction of interactions) {
      const itemId = toolCallItemId(interaction);
      if (itemId !== null) wanted.set(itemId, interaction.createdAt);
    }
    const found: Record<string, BbToolCall> = {};
    if (wanted.size === 0) return found;
    const oldestUseful = Math.min(...wanted.values()) - TOOL_CALL_LEAD_MS;

    let pages = 0;
    try {
      for await (const rows of timelinePages(threadId, "item/started")) {
        for (const row of rows) {
          if (row.type !== "item/started") continue;
          const item = row.data.item;
          if (!wanted.has(item.id)) continue;
          // The newest event of an item that has a presentation wins. Skip an
          // event with no presentation, and continue the search: for a file
          // change, bb's server writes a second item with the same ID and no
          // presentation when the approval opens. When no event has a
          // presentation, the text uses its fallback.
          const presentation = "presentation" in item ? item.presentation : undefined;
          if (!presentation) continue;
          found[item.id] = {
            label: presentation.label.pending,
            title: presentation.title ?? null,
          };
          wanted.delete(item.id);
        }
        pages += 1;
        if (wanted.size === 0 || pages >= MAX_TIMELINE_PAGES) break;
        const last = rows.at(-1);
        if (last && last.createdAt < oldestUseful) break;
      }
    } catch {
      // bb failed to read the timeline: keep the tool calls found until then.
    }
    return found;
  }

  /**
   * The events of one type in the timeline of the thread
   * (`threads.events.list`), the newest first, one page at a time. It reads
   * the next page only when the caller asks for it, and stops at the start
   * of the timeline. Each page has at least one event.
   */
  async function* timelinePages(threadId: string, type: TimelineEventType) {
    let beforeSeq: number | undefined;
    for (;;) {
      const rows = await bb.sdk.threads.events.list({
        threadId,
        types: [type],
        order: "desc",
        limit: PAGE_SIZE_EVENTS,
        ...(beforeSeq === undefined ? {} : { beforeSeq }),
      });
      const last = rows.at(-1);
      if (!last) return;
      yield rows;
      if (rows.length < PAGE_SIZE_EVENTS) return;
      beforeSeq = last.seq;
    }
  }

  return {
    async threadsWithOpenInteractions() {
      const ids: string[] = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        // `includeHidden: true` adds the hidden threads. With no `archived`
        // value, the archived threads are in the result too.
        const page = await bb.sdk.threads.list({ includeHidden: true, limit: PAGE_SIZE, offset });
        for (const thread of page) {
          if (thread.hasPendingInteraction) ids.push(thread.id);
        }
        if (page.length < PAGE_SIZE) return ids;
      }
    },

    async readThread(threadId) {
      try {
        const interactions = await bb.sdk.threads.interactions.list({ threadId });
        const thread = await bb.sdk.threads.get({ threadId });
        const [project, parentThreadTitle, toolCalls] = await Promise.all([
          bb.sdk.projects.get({ projectId: thread.projectId }),
          parentTitle(thread.parentThreadId),
          readToolCalls(threadId, interactions),
        ]);
        return {
          threadId,
          project: project.name,
          threadTitle: displayTitle(thread),
          parentThreadTitle,
          interactions,
          toolCalls,
        };
      } catch (error) {
        // A deleted thread, or a thread of a deleted project.
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async readInteraction(threadId, interactionId) {
      try {
        return await bb.sdk.threads.interactions.get({ threadId, interactionId });
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async *turnStarts(threadId) {
      try {
        for await (const rows of timelinePages(threadId, "turn/started")) {
          for (const row of rows) {
            if (row.type !== "turn/started") continue;
            yield { createdAt: row.createdAt, parentToolCallId: row.data.parentToolCallId ?? null };
          }
        }
      } catch (error) {
        // A deleted thread has no turns.
        if (isNotFound(error)) return;
        throw error;
      }
    },

    async resolve(threadId, interactionId, resolution) {
      await bb.sdk.threads.interactions.resolve({ threadId, interactionId, resolution });
    },

    async respond(threadId, interactionId, value) {
      await bb.sdk.threads.interactions.respond({ threadId, interactionId, value });
    },

    listen(events) {
      bb.events.on("interaction.pending", ({ thread }) => events.threadChanged(thread.id));
      bb.events.on("experimental_thread.events", ({ thread }) =>
        events.threadChanged(thread.id),
      );
      // bb sends it when a turn starts from idle, for each cause.
      bb.events.on("thread.active", ({ thread }) => events.turnStarted(thread.id));
      // A service starts after the factory. It runs the start once, and then
      // stops. If the start throws, bb runs it again with backoff. But during
      // the update of the plugin, bb instead puts the plugin in the status
      // "error" (bb 0.52.0, `onServiceSettled` with `stabilizingPluginIds`).
      bb.background.service("start-sync", { start: () => events.start() });
    },
  };
}

/**
 * The title that bb shows for a thread. The same rule as bb's
 * `experimental_threadDisplayTitle`, without the experimental API.
 */
function displayTitle(thread: { id: string; title: string | null; titleFallback: string | null }) {
  if (thread.title !== null && thread.title.trim().length > 0) return thread.title;
  if (thread.titleFallback !== null && thread.titleFallback.trim().length > 0) {
    return thread.titleFallback;
  }
  return `Thread ${thread.id.slice(0, 8)}`;
}

/** bb answers HTTP 404: the thread or the project does not exist. */
function isNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && "status" in error && error.status === 404;
}
