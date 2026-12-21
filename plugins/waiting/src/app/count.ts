import type { ExperimentalBadge } from "@get-bb/plugin-sdk/app";
import { useList } from "./use-list.js";

/**
 * The count that shows before the person opens the list: the number of
 * items, notices included (design/interaction-list.md, "Where the list
 * shows"). It is 0 until the first list arrives.
 */
export function useCount(): number {
  return useList()?.length ?? 0;
}

/** The count on the entry of the page in bb's navigation. No count when the list is empty. */
export function useCountBadge(): ExperimentalBadge | null {
  const count = useCount();
  if (count === 0) return null;
  return { count, label: count === 1 ? "1 item waits for you" : `${count} items wait for you` };
}
