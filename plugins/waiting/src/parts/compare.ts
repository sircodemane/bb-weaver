/**
 * Compares the copy of a thread with the interactions that bb has open now
 * (design/interaction-list.md, "Inside the list").
 *
 * - `opened`: the open interactions that are not in the copy.
 * - `ended`: the rows of the copy that bb no longer has open.
 */
export function compare<Row extends { interactionId: string }, Open extends { id: string }>(
  copy: readonly Row[],
  openNow: readonly Open[],
): { opened: Open[]; ended: Row[] } {
  const inCopy = new Set(copy.map((row) => row.interactionId));
  const openIds = new Set(openNow.map((interaction) => interaction.id));
  return {
    opened: openNow.filter((interaction) => !inCopy.has(interaction.id)),
    ended: copy.filter((row) => !openIds.has(row.interactionId)),
  };
}
