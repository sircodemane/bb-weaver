import type { BbPluginApi } from "@get-bb/plugin-sdk";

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

/** A decision on an approval: `allow_once`, `allow_for_session` or `deny`. */
export type BbDecision = Extract<
  BbInteraction["payload"],
  { kind: "approval" }
>["availableDecisions"][number];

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
}

/** The events that the bb adapter gives to the list. */
export interface BbEvents {
  /** The plugin started. */
  start(): Promise<void>;
  /** bb told that the thread changed, or that it has a new interaction. */
  threadChanged(threadId: string): Promise<void>;
}

/**
 * The seam between the list and bb: the reads, the answers and the events
 * that the list needs from bb (design/interaction-list.md, "Inside the list").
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
   * Answers an interaction of an agent (`interactions.resolve`). Throws when
   * bb refuses the answer, for example HTTP 409 for a different answer.
   */
  resolve(threadId: string, interactionId: string, resolution: BbResolution): Promise<void>;
  /** Gives the events of bb to the list. The list calls it once. */
  listen(events: BbEvents): void;
}

/** The size of a page of `threads.list`. */
const PAGE_SIZE = 200;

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
        const [project, parentThreadTitle] = await Promise.all([
          bb.sdk.projects.get({ projectId: thread.projectId }),
          parentTitle(thread.parentThreadId),
        ]);
        return {
          threadId,
          project: project.name,
          threadTitle: displayTitle(thread),
          parentThreadTitle,
          interactions,
        };
      } catch (error) {
        // A deleted thread, or a thread of a deleted project.
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async resolve(threadId, interactionId, resolution) {
      await bb.sdk.threads.interactions.resolve({ threadId, interactionId, resolution });
    },

    listen(events) {
      bb.events.on("interaction.pending", ({ thread }) => events.threadChanged(thread.id));
      bb.events.on("experimental_thread.events", ({ thread }) =>
        events.threadChanged(thread.id),
      );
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
