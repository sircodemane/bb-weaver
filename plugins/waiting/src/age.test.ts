import { describe, expect, it } from "vitest";
import { formatAge } from "./age.js";

// Noon UTC, so that the date of the start is the same in each time zone from
// UTC-11 to UTC+11.
const since = "2026-12-20T12:00:00.000Z";
const start = Date.parse(since);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const ageAfter = (elapsed: number) => formatAge(since, start + elapsed, "en-US");

describe("formatAge", () => {
  it('is "now" for less than 1 minute', () => {
    expect(ageAfter(0)).toBe("now");
    expect(ageAfter(59 * SECOND)).toBe("now");
  });

  it("is minutes and m for less than 1 hour, rounded down", () => {
    expect(ageAfter(MINUTE)).toBe("1m");
    expect(ageAfter(4 * MINUTE + 59 * SECOND)).toBe("4m");
    expect(ageAfter(59 * MINUTE + 59 * SECOND)).toBe("59m");
  });

  it("is hours and h for less than 1 day", () => {
    expect(ageAfter(HOUR)).toBe("1h");
    expect(ageAfter(3 * HOUR + 59 * MINUTE)).toBe("3h");
    expect(ageAfter(DAY - SECOND)).toBe("23h");
  });

  it("is days and d for less than 1 week", () => {
    expect(ageAfter(DAY)).toBe("1d");
    expect(ageAfter(WEEK - SECOND)).toBe("6d");
  });

  it("is weeks and w for less than 5 weeks", () => {
    expect(ageAfter(WEEK)).toBe("1w");
    expect(ageAfter(5 * WEEK - SECOND)).toBe("4w");
  });

  it("is the short month and the day of the start, from 5 weeks", () => {
    expect(ageAfter(5 * WEEK)).toBe("Dec 20");
    expect(ageAfter(60 * WEEK)).toBe("Dec 20");
  });

  it('is "now" when the start is in the future, for a clock that is a bit wrong', () => {
    expect(ageAfter(-5 * MINUTE)).toBe("now");
  });
});
