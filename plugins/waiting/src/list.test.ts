import { describe, expect, it } from "vitest";
import { createFakeBb } from "./bb/fake-bb.js";
import {
  commandApproval,
  fileChangeApproval,
  permissionApproval,
  planApproval,
  pluginRequest,
  providerRequest,
  question,
  toolUseApproval,
} from "./bb/fake-interactions.js";
import { createList } from "./list.js";
import { createMemoryStore } from "./store/memory-store.js";

function setup() {
  const bb = createFakeBb();
  const store = createMemoryStore();
  const list = createList({ bb, store });
  return { bb, store, list };
}

describe("the interaction list", () => {
  it("has no items when bb has no interactions and no notices are kept", async () => {
    const { bb, list } = setup();

    await bb.start();

    expect(await list.items()).toEqual([]);
  });

  it("shows an open interaction of a thread as an item when the plugin starts", async () => {
    const { bb, list } = setup();
    bb.addThread({ id: "thr_one", project: "bb-weaver", title: "Add the sync" });
    bb.open(
      question(["Which database?"], {
        id: "pint_q",
        threadId: "thr_one",
        createdAt: Date.UTC(2026, 11, 20, 12, 0, 0),
      }),
    );

    await bb.start();

    expect(await list.items()).toEqual([
      {
        id: "pint_q",
        threadId: "thr_one",
        project: "bb-weaver",
        threadTitle: "Add the sync",
        parentThreadTitle: null,
        kind: "Question",
        since: "2026-12-20T12:00:00.000Z",
        text: "Which database?",
      },
    ]);
  });

  it("labels the items of all four kinds", async () => {
    const { bb, list } = setup();
    bb.addThread({ id: "thr_one" });
    const interactions = [
      commandApproval("npm test"),
      permissionApproval("WebFetch"),
      toolUseApproval("fetch"),
      fileChangeApproval(),
      planApproval("Add the sync"),
      question(["Which database?"]),
      pluginRequest("Merge the docs branch?"),
      providerRequest("The MCP server asks for a token"),
    ];
    interactions.forEach((interaction, index) => {
      interaction.createdAt = Date.UTC(2026, 11, 20, 12, index);
      bb.open(interaction);
    });

    await bb.start();

    expect((await list.items()).map((item) => [item.kind, item.text])).toEqual([
      ["Approval", "npm test"],
      ["Approval", "WebFetch"],
      ["Approval", "fetch"],
      ["Approval", "Edit files"],
      ["Plan", "Add the sync"],
      ["Question", "Which database?"],
      ["Input request", "Merge the docs branch?"],
      ["Input request", "The MCP server asks for a token"],
    ]);
  });

  it("shows the title of the parent thread for a child thread", async () => {
    const { bb, list } = setup();
    bb.addThread({ id: "thr_parent", title: "Build the list" });
    bb.addThread({ id: "thr_child", title: "Write the sync", parentId: "thr_parent" });
    bb.open(question(["Which database?"], { threadId: "thr_child" }));

    await bb.start();

    const [item] = await list.items();
    expect(item).toMatchObject({
      threadTitle: "Write the sync",
      parentThreadTitle: "Build the list",
    });
  });

  it("puts the oldest item first, across threads and projects", async () => {
    const { bb, list } = setup();
    bb.addThread({ id: "thr_one", project: "bb-weaver" });
    bb.addThread({ id: "thr_two", project: "bb-weaver-design" });
    const at = (minute: number) => ({ createdAt: Date.UTC(2026, 11, 20, 12, minute) });
    bb.open(question(["Third?"], { threadId: "thr_one", ...at(30) }));
    bb.open(question(["First?"], { threadId: "thr_two", ...at(10) }));
    bb.open(question(["Second?"], { threadId: "thr_one", ...at(20) }));

    await bb.start();

    expect((await list.items()).map((item) => item.text)).toEqual([
      "First?",
      "Second?",
      "Third?",
    ]);
  });

  describe("the sync of a thread", () => {
    async function startedWithOneThread() {
      const parts = setup();
      parts.bb.addThread({ id: "thr_one" });
      await parts.bb.start();
      return parts;
    }

    it("shows a new interaction when bb tells that its thread changed", async () => {
      const { bb, list } = await startedWithOneThread();

      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      expect((await list.items()).map((item) => item.id)).toEqual(["pint_q"]);
    });

    it("removes the item when the interaction is answered from any surface", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      bb.answer("pint_q");
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([]);
    });

    it("removes the item when bb keeps the answer until the host connects (resolving)", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      bb.answerWhileHostAway("pint_q");
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([]);
    });

    it("keeps the other items of the thread when one leaves", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      bb.open(commandApproval("npm test", { id: "pint_c", threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      bb.answer("pint_q");
      await bb.changeThread("thr_one");

      expect((await list.items()).map((item) => item.id)).toEqual(["pint_c"]);
    });

    it("removes the items of a thread when bb finds no thread (HTTP 404)", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      bb.deleteThread("thr_one");
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([]);
    });

    it("runs the syncs of one thread one after the other, so an older read never wins", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));

      // The first sync reads bb while the question is open, and waits.
      const release = bb.holdNextRead();
      const first = bb.changeThread("thr_one");
      // Then the person answers, and bb tells the list again.
      bb.answer("pint_q");
      const second = bb.changeThread("thr_one");
      await new Promise((resolve) => setTimeout(resolve, 0));
      release();
      await Promise.all([first, second]);

      expect(await list.items()).toEqual([]);
    });

    it("reads the names again at each sync", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      bb.addThread({ id: "thr_one", title: "A better title" });
      await bb.changeThread("thr_one");

      expect((await list.items())[0]?.threadTitle).toBe("A better title");
    });
  });

  describe("after a restart of the plugin", () => {
    it("shows the items of the copy again", async () => {
      const { bb, store } = setup();
      bb.addThread({ id: "thr_one", title: "Add the sync" });
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.start();

      const afterRestart = createList({ bb, store });
      await bb.start();

      expect(await afterRestart.items()).toMatchObject([
        { id: "pint_q", threadTitle: "Add the sync" },
      ]);
    });

    it("removes an item that was answered while the plugin was not loaded", async () => {
      const { bb, store } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.start();

      bb.answer("pint_q");
      const afterRestart = createList({ bb, store });
      await bb.start();

      expect(await afterRestart.items()).toEqual([]);
    });

    it("syncs the other threads when bb fails to read one, then fails the start", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.addThread({ id: "thr_two" });
      bb.open(question(["One?"], { threadId: "thr_one", createdAt: 1 }));
      bb.open(question(["Two?"], { threadId: "thr_two", createdAt: 2 }));
      bb.failReadsOf("thr_one");

      await expect(bb.start()).rejects.toThrow();

      expect((await list.items()).map((item) => item.text)).toEqual(["Two?"]);
    });

    it("removes the items of a thread deleted while the plugin was not loaded", async () => {
      const { bb, store } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(question(["Which database?"], { threadId: "thr_one" }));
      await bb.start();

      bb.deleteThread("thr_one");
      const afterRestart = createList({ bb, store });
      await bb.start();

      expect(await afterRestart.items()).toEqual([]);
      expect(store.openInteractions()).toEqual([]);
    });
  });

  describe("onChange", () => {
    it("calls the listener with the new items after a change", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      await bb.start();
      const calls: string[][] = [];
      list.onChange((items) => calls.push(items.map((item) => item.id)));

      bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
      await bb.changeThread("thr_one");
      bb.answer("pint_q");
      await bb.changeThread("thr_one");

      expect(calls).toEqual([["pint_q"], []]);
    });

    it("does not call the listener when a sync changes nothing", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(question(["Which database?"], { threadId: "thr_one" }));
      await bb.start();
      let calls = 0;
      list.onChange(() => calls++);

      await bb.changeThread("thr_one");

      expect(calls).toBe(0);
    });

    it("stops calling the listener after the call that it returned", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      await bb.start();
      let calls = 0;
      const stop = list.onChange(() => calls++);

      stop();
      bb.open(question(["Which database?"], { threadId: "thr_one" }));
      await bb.changeThread("thr_one");

      expect(calls).toBe(0);
    });
  });
});
