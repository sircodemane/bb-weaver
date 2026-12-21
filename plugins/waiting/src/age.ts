/**
 * The age of an item, as the person sees it: how long it has waited, for
 * example "4 min" (design/interaction-list.md, "Fields of an item").
 *
 * The design gives only minutes. The text for other lengths of time is an
 * open gap (bb-weaver-design, map/gaps/01-the-format-of-the-age.md), so the
 * age stays in minutes until Cody decides.
 */
export function formatAge(since: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  return `${minutes} min`;
}
