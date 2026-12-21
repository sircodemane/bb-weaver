/**
 * The labels of the kinds of an item, as the person sees them
 * (design/interaction-list.md, "Items" and "A notice in the list").
 */
export const KIND_LABELS = [
  "Approval",
  "Plan",
  "Question",
  "Input request",
  "Notice",
  "Interrupted",
] as const;

/** The label of the kind of an item. */
export type KindLabel = (typeof KIND_LABELS)[number];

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
  /**
   * The labels of the buttons in the item, in their order. `press` takes the
   * place of a button in this list. The values stay in the list.
   */
  buttons: string[];
  /**
   * For a command approval, the full command, which Show all shows. The text
   * line cuts it to one line. `null` for the other kinds.
   */
  fullCommand: string | null;
}
