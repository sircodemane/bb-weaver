import { ThreadChat } from "@get-bb/plugin-sdk/app";
import { formatAge } from "../age.js";
import type { Item } from "../item.js";
import { InsideList } from "./inside-list.js";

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
}

/**
 * One item, on two lines (design/interaction-list.md, "A long list"): the
 * project, the thread and the age; then the kind and the text. An expanded
 * item also shows bb's chat of its thread ("Expand").
 */
export function ItemView({
  item,
  isThisThread,
  now,
  isExpanded,
  onOpen,
  onToggleExpand,
}: ItemViewProps) {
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
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <span className="w-24 shrink-0 whitespace-nowrap text-muted-foreground">{item.kind}</span>
        <span className="min-w-0 flex-1 truncate text-foreground" title={item.text}>
          {item.text}
        </span>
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
