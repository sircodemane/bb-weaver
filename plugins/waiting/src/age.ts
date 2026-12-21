const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * The text of the age of an item: how long it has waited, in the short
 * format of a relative time that bb uses in its app, rounded down
 * (design/interaction-list.md, "The text of the age"). bb 0.52.0 does not
 * give this format to plugins, so this is a copy of the rule.
 *
 * `since` is the start of the age, as an ISO 8601 time. `locale` is only for
 * the tests: the date uses the local format of the server by default.
 */
export function formatAge(since: string, now: number, locale?: string): string {
  const start = Date.parse(since);
  const elapsed = Math.max(0, now - start);
  if (elapsed < MINUTE) return "now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`;
  if (elapsed < 5 * WEEK) return `${Math.floor(elapsed / WEEK)}w`;
  return new Date(start).toLocaleDateString(locale, { month: "short", day: "numeric" });
}
