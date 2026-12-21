import type { BbAdapter } from "./bb/bb-adapter.js";

/**
 * Whether a turn of the thread started after `time`, in milliseconds since
 * the epoch (design/interaction-list.md, "The notice and the next turn"). It
 * reads the last `turn/started` event of the thread from the timeline, and
 * leaves out the turns of subagents (events with a `parentToolCallId`).
 *
 * The list uses it for each notice when the plugin starts. The design also
 * uses it before the list makes an "Interrupted" notice for an end that it
 * found at start: that caller passes the time of the end.
 */
export async function turnStartedAfter(
  bb: Pick<BbAdapter, "turnStarts">,
  threadId: string,
  time: number,
): Promise<boolean> {
  for await (const event of bb.turnStarts(threadId)) {
    // A turn of a subagent is not a turn of the thread.
    if (event.parentToolCallId !== null) continue;
    // Times, not `seq`: bb uses a `seq` again after the person edits a sent
    // message.
    return event.createdAt > time;
  }
  return false;
}
