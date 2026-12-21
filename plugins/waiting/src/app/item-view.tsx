import { ThreadChat } from "@get-bb/plugin-sdk/app";
import { useRef, useState } from "react";
import { formatAge } from "../age.js";
import type { Item } from "../item.js";
import type { PressResult } from "../list.js";
import { InsideList } from "./inside-list.js";
import { useOverflows } from "./use-overflows.js";

export interface ItemViewProps {
  item: Item;
  /** The item belongs to the thread on the screen. */
  isThisThread: boolean;
  now: number;
  /** The item shows bb's chat of its thread. */
  isExpanded: boolean;
  onOpen(item: Item): void;
  /** Expands the item, or closes it when it is expanded. */
  onToggleExpand(item: Item): void;
  /** Sends the answer of the button at `buttonNumber` (from 0). */
  onPress(item: Item, buttonNumber: number): Promise<PressResult>;
}

/**
 * One item, on two lines (design/interaction-list.md, "A long list"): the
 * project, the thread and the age; then the kind and the text. An expanded
 * item also shows bb's chat of its thread ("Expand"). A command approval also
 * has its decision buttons, and Show all when its command is cut ("Actions
 * on each item").
 */
export function ItemView({
  item,
  isThisThread,
  now,
  isExpanded,
  onOpen,
  onToggleExpand,
  onPress,
}: ItemViewProps) {
  const [showAll, setShowAll] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const overflows = useOverflows(textRef, !showAll);
  // Show all is for a command that is longer than one line: the list cut it
  // at a line break or at its length, or the item cuts it at its width.
  const canShowAll =
    item.fullCommand !== null && (item.fullCommand !== item.text || overflows || showAll);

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
        <span className="w-24 shrink-0 self-start whitespace-nowrap text-muted-foreground">
          {item.kind}
        </span>
        {showAll && item.fullCommand !== null ? (
          <span className="min-w-[8rem] flex-1 basis-0 whitespace-pre-wrap break-words text-foreground">
            {item.fullCommand}
          </span>
        ) : (
          <span
            ref={textRef}
            className="min-w-[8rem] flex-1 basis-0 truncate text-foreground"
            title={item.text}
          >
            {item.text}
          </span>
        )}
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1">
          {canShowAll ? (
            <button
              type="button"
              className={ACTION_BUTTON_CLASS}
              aria-expanded={showAll}
              onClick={() => setShowAll((shown) => !shown)}
            >
              Show all
            </button>
          ) : null}
          {item.buttons.map((label, buttonNumber) => (
            <button
              key={label}
              type="button"
              className={DECISION_BUTTON_CLASS}
              aria-label={`${label} ${item.threadTitle}`}
              disabled={sending}
              onClick={() => void press(buttonNumber)}
            >
              {label}
            </button>
          ))}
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

/** The style of the decision buttons: an answer, so they stand out from the actions. */
const DECISION_BUTTON_CLASS =
  "shrink-0 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
