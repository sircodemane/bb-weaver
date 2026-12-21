import { describe, expect, it } from "vitest";
import type { NoticeRow } from "../store/store.js";
import { noticeFor, type InterruptedEnd } from "./notice-for.js";

const MINUTE = 60 * 1000;
const at = (minute: number) => Date.UTC(2026, 11, 21, 9, minute);

function end(textLine: string, openedMinute: number, endedMinute: number): InterruptedEnd {
  return { textLine, openedAt: at(openedMinute), endedAt: at(endedMinute) };
}

const noNotice = { threadId: "thr_one", notice: null };

describe("noticeFor", () => {
  it("makes an Interrupted notice with the text line, aged from the end", () => {
    expect(noticeFor(noNotice, [end("npm test", 0, 5)])).toEqual({
      threadId: "thr_one",
      cause: "interrupted",
      text: "npm test",
      textOpenedAt: at(0),
      moreCount: 0,
      createdAt: at(5),
    });
  });

  it("gives the text line of the interaction that opened first, and +N more for the others", () => {
    const notice = noticeFor(noNotice, [
      end("Second", 2, 10),
      end("First", 1, 10),
      end("Third", 3, 10),
    ]);

    expect(notice).toMatchObject({ text: "First", textOpenedAt: at(1), moreCount: 2 });
  });

  it("ages the notice from the earliest end", () => {
    const notice = noticeFor(noNotice, [end("First", 1, 12), end("Second", 2, 8)]);

    expect(notice?.createdAt).toBe(at(8));
  });

  describe("when the thread already has an Interrupted notice", () => {
    const interrupted: NoticeRow = {
      threadId: "thr_one",
      cause: "interrupted",
      text: "npm test",
      textOpenedAt: at(5),
      moreCount: 1,
      createdAt: at(20),
    };
    const thread = { threadId: "thr_one", notice: interrupted };

    it("counts the new end, and keeps the text when the new interaction opened later", () => {
      expect(noticeFor(thread, [end("Later", 6, 30)])).toEqual({
        ...interrupted,
        moreCount: 2,
      });
    });

    it("takes the text line of a new interaction that opened earlier", () => {
      expect(noticeFor(thread, [end("Earlier", 4, 30)])).toMatchObject({
        text: "Earlier",
        textOpenedAt: at(4),
        moreCount: 2,
      });
    });

    it("moves the age earlier when it finds an earlier end later", () => {
      expect(noticeFor(thread, [end("Later", 6, 15)])?.createdAt).toBe(at(15));
      expect(noticeFor(thread, [end("Later", 6, 25)])?.createdAt).toBe(at(20));
    });
  });

  it("gives the same notice when it finds the ends in one sync or in different syncs", () => {
    const ends = [end("B", 2, 9), end("A", 1, 12), end("C", 3, 7)];

    const inOne = noticeFor(noNotice, ends);
    let inMany: NoticeRow | null = null;
    for (const each of ends) inMany = noticeFor({ threadId: "thr_one", notice: inMany }, [each]);

    expect(inMany).toEqual(inOne);
    expect(inOne).toMatchObject({ text: "A", moreCount: 2, createdAt: at(7) });
  });

  it("replaces a notice from make_notice: the interrupted interaction needs the person more", () => {
    const agentNotice: NoticeRow = {
      threadId: "thr_one",
      cause: "agent",
      text: "The sync is done.",
      textOpenedAt: null,
      moreCount: 0,
      createdAt: at(1),
    };

    expect(noticeFor({ threadId: "thr_one", notice: agentNotice }, [end("npm test", 0, 5)])).toEqual(
      noticeFor(noNotice, [end("npm test", 0, 5)]),
    );
  });

  it("keeps the notice of the thread as it is when no interaction was interrupted", () => {
    const agentNotice: NoticeRow = {
      threadId: "thr_one",
      cause: "agent",
      text: "The sync is done.",
      textOpenedAt: null,
      moreCount: 0,
      createdAt: at(1) + MINUTE,
    };

    expect(noticeFor({ threadId: "thr_one", notice: agentNotice }, [])).toBe(agentNotice);
    expect(noticeFor(noNotice, [])).toBeNull();
  });
});
