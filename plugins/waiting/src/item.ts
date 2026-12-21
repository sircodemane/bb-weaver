/**
 * The label of the kind of an item, as the person sees it
 * (design/interaction-list.md, "Items" and "A notice in the list").
 */
export type KindLabel =
  | "Approval"
  | "Plan"
  | "Question"
  | "Input request"
  | "Notice"
  | "Interrupted";

/**
 * One item of the interaction list: one open interaction, or one notice
 * (design/interaction-list.md, "Fields of an item").
 */
export interface Item {
  /** The ID of the item. The callers pass it back to `open`, `clear` and `press`. */
  id: string;
  threadId: string;
  /** The name of the project of the thread. */
  project: string;
  threadTitle: string;
  /** The title of the parent thread, for a child thread. Otherwise `null`. */
  parentThreadTitle: string | null;
  kind: KindLabel;
  /** The start of the age, as an ISO time. The age is the time since then. */
  since: string;
  /** The one text line of the item. */
  text: string;
}
