import { createContext, useContext, type ReactNode } from "react";

/**
 * "Inside the list" (design/interaction-list.md, "The row and the expanded
 * chat"). bb draws the context row of a thread also in the expanded chat of
 * an item, in the same React tree as the chat (bb 0.52.0). The item view puts
 * this context around its chat, and the row "Waiting for you" draws nothing
 * when it finds it. Thus the list never opens inside its own item.
 */
const InsideListContext = createContext(false);

/** Marks its children as drawn inside an item of the list. */
export function InsideList({ children }: { children: ReactNode }) {
  return <InsideListContext.Provider value={true}>{children}</InsideListContext.Provider>;
}

/** Whether the caller is drawn inside an item of the list. */
export function useInsideList(): boolean {
  return useContext(InsideListContext);
}
