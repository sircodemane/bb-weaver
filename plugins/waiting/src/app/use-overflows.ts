import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * Whether the text in `ref` is wider than its box, so the item cuts it. It
 * measures only while `measure` is true: a text that shows in full never
 * overflows. bb's side panel can change width, so it measures again at each
 * resize.
 */
export function useOverflows(ref: RefObject<HTMLElement | null>, measure: boolean): boolean {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!measure || !element) return;
    const check = () => setOverflows(element.scrollWidth > element.clientWidth);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, measure]);
  return overflows;
}
