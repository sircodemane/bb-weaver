import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { useState } from "react";
import type { Item } from "../item.js";
import type { PressResult } from "../list.js";
import type { rpcContract } from "../rpc.js";
import { ItemView } from "./item-view.js";
import { TITLE } from "./names.js";
import { useList } from "./use-list.js";
import { useNow } from "./use-now.js";

export interface ListViewProps {
  /** The thread on the screen, or `null` on a page with no thread. */
  thisThreadId: string | null;
}

/**
 * The list view (design/interaction-list.md, "The app part"): the header
 * with the count of all items, then the items. The list scrolls. It has no
 * filters and no limit.
 */
export function ListView({ thisThreadId }: ListViewProps) {
  const items = useList();
  const now = useNow();
  const navigate = useBbNavigate();
  const rpc = useRpc<typeof rpcContract>();
  // One item at a time is expanded (design/interaction-list.md, "Expand").
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // A second click closes the expanded item.
  function toggleExpand(item: Item) {
    setExpandedId((current) => (current === item.id ? null : item.id));
  }

  function open(item: Item) {
    navigate.toThread(item.threadId);
    // For a notice, `open` removes it. A failure leaves the item in the list,
    // where the person sees it.
    rpc.call("open", { itemId: item.id }).catch(() => {});
  }

  // The notice leaves with the next list from the server. A failure leaves
  // the item in the list, where the person sees it.
  function clear(item: Item) {
    rpc.call("clear", { itemId: item.id }).catch(() => {});
  }

  // The app gives only the place of the button: the list finds its value.
  async function press(item: Item, buttonNumber: number): Promise<PressResult> {
    try {
      return await rpc.call("press", { itemId: item.id, buttonNumber });
    } catch (error) {
      // The answer did not reach bb, so the item stays and shows why.
      return { status: "error", message: error instanceof Error ? error.message : String(error) };
    }
  }

  // An expanded item closes when the item leaves the list, for example after
  // the answer (design/interaction-list.md, "Expand"). It stays closed if bb
  // sends the item back later.
  if (expandedId !== null && items !== null && !items.some((each) => each.id === expandedId)) {
    setExpandedId(null);
  }

  if (items === null) return null;
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border px-4 py-2">
        <h2 className="text-sm font-medium text-foreground">{headerText(items.length)}</h2>
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">Nothing waits for you.</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items.map((item) => (
            <ItemView
              key={item.id}
              item={item}
              isThisThread={item.threadId === thisThreadId}
              now={now}
              isExpanded={item.id === expandedId}
              onOpen={open}
              onClear={clear}
              onToggleExpand={toggleExpand}
              onPress={press}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The header of the list: the name and the count (design/interaction-list.md, "A long list"). */
function headerText(count: number): string {
  return `${TITLE} · ${count}`;
}
