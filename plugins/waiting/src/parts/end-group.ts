import type { BbInteraction } from "../bb/bb-adapter.js";

/**
 * What an end of an interaction does to its item: the item leaves, or it
 * becomes an "Interrupted" notice.
 */
export type EndGroup = "leaves" | "interrupted";

/**
 * The ends of a question or an approval of an agent where the item leaves:
 * the person or the asker ended it (design/interaction-list.md, "When bb ends
 * an interaction"). bb keeps a text in English for most ends, and can change
 * it in a new version. So the list knows only these, and matches them
 * exactly. Each other end makes an "Interrupted" notice.
 */
const ENDS_WHERE_THE_ITEM_LEAVES: ReadonlySet<string> = new Set([
  "Thread stopped by user request",
  "The agent stopped waiting for this answer",
  "thread-deleted",
]);

/**
 * Sorts the end of an interaction (design/interaction-list.md, "When bb ends
 * an interaction"). `interaction` is the interaction as bb reads it again
 * after its end, or `null` when bb finds none (HTTP 404: the thread was
 * deleted).
 */
export function endGroup(interaction: BbInteraction | null): EndGroup {
  if (interaction === null) return "leaves";
  // A plugin request leaves for each end. Only its plugin can make it again.
  // A provider's plugin-defined request has the origin of its agent, and
  // follows the rules of an agent (gap 07).
  if (interaction.origin?.kind === "plugin") return "leaves";
  // An answer: `resolved`, or `resolving` while bb keeps it for the host.
  if (interaction.status !== "interrupted") return "leaves";
  const reason = interaction.statusReason;
  return reason !== null && ENDS_WHERE_THE_ITEM_LEAVES.has(reason) ? "leaves" : "interrupted";
}
