import type { BbInteraction } from "../bb/bb-adapter.js";

/**
 * What an end of an interaction does to its item: the item leaves, or it
 * becomes an "Interrupted" notice.
 */
export type EndGroup = "leaves" | "interrupted";

/**
 * The ends of an interaction of an agent where the item leaves:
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
 * Sorts the end of an interaction by its origin (design/interaction-list.md,
 * "When bb ends an interaction"). `interaction` is the interaction as bb
 * reads it again after its end, or `null` when bb finds none (HTTP 404: the
 * thread was deleted). The list does not ask for an answer that bb still
 * sends (`resolving`): that row only gets the mark "answered".
 */
export function endGroup(interaction: BbInteraction | null): EndGroup {
  if (interaction === null) return "leaves";
  // Origin `plugin`: a plugin request leaves for each end. Only its plugin
  // can make it again. Each other interaction has the origin `provider`: an
  // interaction of an agent, also a plugin-defined request of the provider
  // (gap 07).
  if (interaction.origin?.kind === "plugin") return "leaves";
  // An answer that bb sent (`resolved`).
  if (interaction.status !== "interrupted") return "leaves";
  const reason = interaction.statusReason;
  return reason !== null && ENDS_WHERE_THE_ITEM_LEAVES.has(reason) ? "leaves" : "interrupted";
}
