import type { BbAdapter } from "./bb/bb-adapter.js";
import type { Item } from "./item.js";
import type { Store } from "./store/store.js";

/** The result of `press`: the answer was sent, or bb refused it. */
export type PressResult = { status: "done" } | { status: "error"; message: string };

/**
 * The interaction list: the deep module of the plugin
 * (design/interaction-list.md, "The interface of the list"). All rules of the
 * list are inside it. The CLI, the RPC, the tool and the realtime publisher
 * only call this interface.
 */
export interface List {
  /** All items, the oldest first. */
  items(): Promise<Item[]>;
  /** Calls `listener` with the new items after each change. Returns a call that stops it. */
  onChange(listener: (items: Item[]) => void): () => void;
  /** Makes the notice of the thread, or replaces a notice from `make_notice`. */
  addNotice(threadId: string, summary: string): Promise<void>;
  /** Removes the notice of the item. For an interaction, it does nothing. */
  open(itemId: string): Promise<void>;
  /** Removes the notice of the item. */
  clear(itemId: string): Promise<void>;
  /** Sends the answer of button `buttonNumber` (from 0) of the item to bb. */
  press(itemId: string, buttonNumber: number): Promise<PressResult>;
}

export interface ListParts {
  bb: BbAdapter;
  store: Store;
}

export function createList(_parts: ListParts): List {
  const listeners = new Set<(items: Item[]) => void>();

  return {
    items: async () => [],
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    addNotice: async () => notBuilt("addNotice"),
    open: async () => notBuilt("open"),
    clear: async () => notBuilt("clear"),
    press: async () => notBuilt("press"),
  };
}

function notBuilt(call: string): never {
  throw new Error(`The list call "${call}" is not built yet.`);
}
