import { describe, expect, it } from "vitest";
import { compare } from "./compare.js";

const row = (interactionId: string) => ({ interactionId });
const open = (id: string) => ({ id });

describe("compare", () => {
  it("finds no change when the copy holds exactly the open interactions", () => {
    expect(compare([row("a"), row("b")], [open("b"), open("a")])).toEqual({
      opened: [],
      ended: [],
    });
  });

  it("finds each open interaction that the copy does not hold as opened", () => {
    expect(compare([row("a")], [open("a"), open("b")])).toEqual({
      opened: [open("b")],
      ended: [],
    });
  });

  it("finds each interaction of the copy that is no longer open as ended", () => {
    expect(compare([row("a"), row("b")], [open("b")])).toEqual({
      opened: [],
      ended: [row("a")],
    });
  });

  it("finds both in one compare", () => {
    expect(compare([row("a")], [open("b")])).toEqual({
      opened: [open("b")],
      ended: [row("a")],
    });
  });

  it("finds everything as opened for an empty copy, and everything as ended when nothing is open", () => {
    expect(compare([], [open("a")])).toEqual({ opened: [open("a")], ended: [] });
    expect(compare([row("a")], [])).toEqual({ opened: [], ended: [row("a")] });
  });
});
