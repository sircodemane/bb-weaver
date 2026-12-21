import { formatAge } from "../age.js";
import type { Item } from "../item.js";

export interface ItemViewProps {
  item: Item;
  /** The item belongs to the thread on the screen. */
  isThisThread: boolean;
  now: number;
  onOpen(item: Item): void;
}

/**
 * One item, on two lines (design/interaction-list.md, "A long list"): the
 * project, the thread and the age; then the kind and the text.
 */
export function ItemView({ item, isThisThread, now, onOpen }: ItemViewProps) {
  const thread = item.parentThreadTitle
    ? `${item.parentThreadTitle} › ${item.threadTitle}`
    : item.threadTitle;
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
        <button
          type="button"
          className="shrink-0 rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Open ${item.threadTitle}`}
          onClick={() => onOpen(item)}
        >
          Open
        </button>
      </div>
    </li>
  );
}
