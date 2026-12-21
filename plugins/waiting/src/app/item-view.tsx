import { ThreadChat } from "@get-bb/plugin-sdk/app";
import { useState } from "react";
import { formatAge } from "../age.js";
import { isNotice, type Item } from "../item.js";
import type { PressResult } from "../list.js";
import { InsideList } from "./inside-list.js";

export interface ItemViewProps {
  item: Item;
  /** The item belongs to the thread on the screen. */
  isThisThread: boolean;
  now: number;
  /** The item shows bb's chat of its thread. */
  isExpanded: boolean;
  onOpen(item: Item): void;
  /** Removes the notice of the item. Only a notice has Clear. */
  onClear(item: Item): void;
  /** Expands the item, or closes it when it is expanded. */
  onToggleExpand(item: Item): void;
  /** Sends the answer of the button at `buttonNumber` (from 0). */
  onPress(item: Item, buttonNumber: number): Promise<PressResult>;
}

/**
 * One item, on two lines (design/interaction-list.md, "A long list"): the
 * project, the thread and the age; then the kind and the text. An expanded
 * item also shows bb's chat of its thread ("Expand"). An approval also has
 * its decision buttons, and an input request with list data has the buttons
 * of its plugin ("Actions on each item"). A long text stays cut with
 * "…": Expand shows all of it in bb's form.
 */
export function ItemView({
  item,
  isThisThread,
  now,
  isExpanded,
  onOpen,
  onClear,
  onToggleExpand,
  onPress,
}: ItemViewProps) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A button sends at once, with no step to confirm. If bb refuses the
  // answer, the item stays and shows the error.
  async function press(buttonNumber: number) {
    setSending(true);
    setError(null);
    const result = await onPress(item, buttonNumber);
    setSending(false);
    if (result.status === "error") setError(result.message);
  }

  const thread = item.parentThreadTitle
    ? `${item.parentThreadTitle} › ${item.threadTitle}`
    : item.threadTitle;
  // An item of the thread on the screen does not expand: that thread already
  // shows its forms (design/interaction-list.md, "Expand").
  const canExpand = !isThisThread;
  // A second click on the button closes the expanded item ("Expand").
  const expandText = isExpanded ? "Collapse" : "Expand";
  return (
    <li className="flex flex-col gap-0.5 border-b border-border px-4 py-2 last:border-b-0">
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <span className="max-w-[40%] shrink-0 truncate" title={item.project}>
          {item.project}
        </span>
        <span className="min-w-0 truncate text-foreground" title={thread}>
          {thread}
        </span>
        {isThisThread ? (
          <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px text-[0.6875rem] text-muted-foreground">
            this thread
          </span>
        ) : null}
        <time
          className="ml-auto shrink-0 tabular-nums"
          dateTime={item.since}
          title={new Date(item.since).toLocaleString()}
        >
          {formatAge(item.since, now)}
        </time>
      </div>
      {/* The actions wrap below the text when the item is narrow. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="w-24 shrink-0 whitespace-nowrap text-muted-foreground">
          {item.kind}
        </span>
        <span className="min-w-[8rem] flex-1 basis-0 truncate text-foreground" title={item.text}>
          {item.text}
        </span>
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1">
          {item.buttons.map((label, buttonNumber) => (
            // The place is the identity of a button: list data can give two
            // buttons the same label.
            <button
              key={buttonNumber}
              type="button"
              className={ANSWER_BUTTON_CLASS}
              aria-label={`${label} ${item.threadTitle}`}
              disabled={sending}
              onClick={() => void press(buttonNumber)}
            >
              {label}
            </button>
          ))}
          {/* A notice has Clear, which calls `clear`, not `press`
              (design/interaction-list.md, "A notice in the list"). */}
          {isNotice(item) ? (
            <button
              type="button"
              className={ANSWER_BUTTON_CLASS}
              aria-label={`Clear ${item.threadTitle}`}
              onClick={() => onClear(item)}
            >
              Clear
            </button>
          ) : null}
          {canExpand ? (
            <button
              type="button"
              className={ACTION_BUTTON_CLASS}
              aria-expanded={isExpanded}
              aria-label={`${expandText} ${item.threadTitle}`}
              onClick={() => onToggleExpand(item)}
            >
              {expandText}
            </button>
          ) : null}
          <button
            type="button"
            className={ACTION_BUTTON_CLASS}
            aria-label={`Open ${item.threadTitle}`}
            onClick={() => onOpen(item)}
          >
            Open
          </button>
        </div>
      </div>
      {error !== null ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {canExpand && isExpanded ? (
        <div className="mt-1 h-[min(32rem,60vh)] overflow-hidden rounded-md border border-border">
          <InsideList>
            <ThreadChat threadId={item.threadId} variant="compact" />
          </InsideList>
        </div>
      ) : null}
    </li>
  );
}

/** The style of the action buttons of an item. */
const ACTION_BUTTON_CLASS =
  "shrink-0 rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The style of the buttons that answer: the decisions of an approval, and the
 * buttons of list data. They stand out from the actions.
 */
const ANSWER_BUTTON_CLASS =
  "shrink-0 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
