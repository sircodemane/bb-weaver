import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import type { Item } from "../item.js";
import type { rpcContract } from "../rpc.js";
import { ItemView } from "./item-view.js";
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

  function open(item: Item) {
    navigate.toThread(item.threadId);
    // For a notice, `open` removes it. A failure leaves the item in the list,
    // where the person sees it.
    rpc.call("open", { itemId: item.id }).catch(() => {});
  }

  if (items === null) return null;
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border px-4 py-2">
        <h2 className="text-sm font-medium text-foreground">{countText(items.length)}</h2>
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
              onOpen={open}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function countText(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}
