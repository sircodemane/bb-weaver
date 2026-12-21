import type { BbPluginApi } from "@get-bb/plugin-sdk";

/**
 * The seam between the list and bb: the reads, the answers and the events
 * that the list needs from bb (design/interaction-list.md, "Inside the list").
 * A change of a bb route changes only the adapters of this seam.
 *
 * It is empty now. Each later ticket adds the calls it needs, for example the
 * open interactions of a thread and the `interaction.pending` event.
 */
export interface BbAdapter {}

/** The real adapter: the bb SDK and the bb events. */
export function createBbAdapter(_bb: BbPluginApi): BbAdapter {
  return {};
}
