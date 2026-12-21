import type { BbAdapter } from "./bb/bb-adapter.js";

/**
 * When the last turn of the thread started, in milliseconds since the epoch,
 * or `null` when the thread has no turn (design/interaction-list.md, "The
 * notice and the next turn"). It reads the last `turn/started` event of the
 * thread from the timeline, and leaves out the turns of subagents (events
 * with a `parentToolCallId`).
 *
 * It gives a time, not a `seq`: bb uses a `seq` again after the person edits
 * a sent message.
 */
export async function lastTurnStartedAt(
  bb: Pick<BbAdapter, "turnStarts">,
  threadId: string,
): Promise<number | null> {
  for await (const event of bb.turnStarts(threadId)) {
    // A turn of a subagent is not a turn of the thread.
    if (event.parentToolCallId !== null) continue;
    return event.createdAt;
  }
  return null;
}
