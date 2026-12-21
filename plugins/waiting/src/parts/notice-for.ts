import type { NoticeRow } from "../store/store.js";

/** An interaction of the thread that bb interrupted, as the list found it. */
export interface InterruptedEnd {
  /** The text line of its item, from the copy. */
  textLine: string;
  /** When the interaction opened, in milliseconds since the epoch. */
  openedAt: number;
  /**
   * When bb ended it (`resolvedAt`), or when the list found the end if bb
   * gives no time. In milliseconds since the epoch.
   */
  endedAt: number;
}

/**
 * The notice of the thread after bb interrupted the interactions `ended`
 * (design/interaction-list.md, "An "Interrupted" notice"). A thread has at
 * most one notice:
 *
 * - The text is the text line of the interaction that opened first, and the
 *   count of the others shows as "+N more".
 * - The age starts at the earliest end.
 * - An "Interrupted" notice replaces a notice from `make_notice`.
 *
 * The list can find the ends in one sync or in different syncs: the result
 * is the same. With no ends, the notice of the thread stays as it is.
 */
export function noticeFor(
  thread: { threadId: string; notice: NoticeRow | null },
  ended: readonly InterruptedEnd[],
): NoticeRow | null {
  let notice = thread.notice;
  for (const end of ended) {
    if (notice === null || notice.cause !== "interrupted" || notice.textOpenedAt === null) {
      notice = {
        threadId: thread.threadId,
        cause: "interrupted",
        text: end.textLine,
        textOpenedAt: end.openedAt,
        moreCount: 0,
        createdAt: end.endedAt,
      };
      continue;
    }
    const openedFirst = end.openedAt < notice.textOpenedAt;
    notice = {
      ...notice,
      text: openedFirst ? end.textLine : notice.text,
      textOpenedAt: openedFirst ? end.openedAt : notice.textOpenedAt,
      moreCount: notice.moreCount + 1,
      createdAt: Math.min(notice.createdAt, end.endedAt),
    };
  }
  return notice;
}
