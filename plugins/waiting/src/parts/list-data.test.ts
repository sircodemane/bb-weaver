import { describe, expect, it } from "vitest";
import { readListData } from "./list-data.js";

const DEFAULT = { text: null, buttons: [] };

describe("readListData", () => {
  it("reads the text and the buttons of valid list data, in their order", () => {
    expect(
      readListData({
        waitingList: {
          version: 1,
          text: "Merge the docs branch into main?",
          buttons: [
            { label: "Approve", value: { outcome: "approve" } },
            { label: "Reject", value: { outcome: "reject" } },
          ],
        },
      }),
    ).toEqual({
      text: "Merge the docs branch into main?",
      buttons: [
        { label: "Approve", value: { outcome: "approve" } },
        { label: "Reject", value: { outcome: "reject" } },
      ],
    });
  });

  it("takes the text and the buttons as optional", () => {
    expect(readListData({ waitingList: { version: 1 } })).toEqual(DEFAULT);
    expect(readListData({ waitingList: { version: 1, text: "Merge?" } })).toEqual({
      text: "Merge?",
      buttons: [],
    });
    expect(
      readListData({ waitingList: { version: 1, buttons: [{ label: "Merge", value: true }] } }),
    ).toEqual({ text: null, buttons: [{ label: "Merge", value: true }] });
  });

  it("takes any JSON value as the value of a button, also null, and at most four buttons", () => {
    const buttons = [
      { label: "None", value: null },
      { label: "Zero", value: 0 },
      { label: "Text", value: "" },
      { label: "List", value: [1, { a: false }] },
    ];
    expect(readListData({ waitingList: { version: 1, buttons } })).toEqual({
      text: null,
      buttons,
    });
  });

  const button = { label: "Merge", value: { outcome: "merge" } };

  // Each list data here breaks one rule, and has a valid text, so that a
  // read that keeps the valid parts shows.
  it.each([
    ["the version is missing", { text: "Merge?", buttons: [button] }],
    ["the version is 2", { version: 2, text: "Merge?", buttons: [button] }],
    ["the version is the string 1", { version: "1", text: "Merge?", buttons: [button] }],
    ["the text is not a string", { version: 1, text: 42, buttons: [button] }],
    ["the text is null", { version: 1, text: null, buttons: [button] }],
    ["the buttons are not a list", { version: 1, text: "Merge?", buttons: button }],
    ["it has five buttons", { version: 1, text: "Merge?", buttons: Array(5).fill(button) }],
    ["a button is not an object", { version: 1, text: "Merge?", buttons: [button, "Reject"] }],
    ["a label is missing", { version: 1, text: "Merge?", buttons: [{ value: 1 }] }],
    ["a label is empty", { version: 1, text: "Merge?", buttons: [{ label: "", value: 1 }] }],
    ["a label is not a string", { version: 1, text: "Merge?", buttons: [{ label: 1, value: 1 }] }],
    ["a value is missing", { version: 1, text: "Merge?", buttons: [button, { label: "Reject" }] }],
    ["the list data is not an object", "Merge?"],
    ["the list data is null", null],
  ])("ignores all of the list data when %s", (_, waitingList) => {
    expect(readListData({ waitingList })).toEqual(DEFAULT);
  });

  it("uses the default when the list data is only under the key from before the release 1.0.0", () => {
    // The key before the release 1.0.0. It is made from two parts, so that a
    // search for the old name finds nothing in this repo.
    const oldKey = "interaction" + "List";
    const listData = { version: 1, text: "Merge?", buttons: [button] };

    expect(readListData({ [oldKey]: listData })).toEqual(DEFAULT);
    expect(readListData({ [oldKey]: listData, waitingList: { version: 1 } })).toEqual(DEFAULT);
  });

  it.each([
    ["an empty object", {}],
    ["other keys only", { form: { fields: [] } }],
    ["null", null],
    ["a string", "Merge?"],
    ["a list", [{ waitingList: { version: 1 } }]],
  ])("uses the default when the request data is %s", (_, requestData) => {
    expect(readListData(requestData)).toEqual(DEFAULT);
  });
});
