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
        buttons: [],
        fullCommand: null,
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

  describe("the decision buttons of a command approval", () => {
    it("has one button for each decision that bb offers, in bb's order", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { createdAt: 1 }));
      bb.open(commandApproval("npm run build", { createdAt: 2, decisions: ["deny", "allow_once"] }));

      await bb.start();

      expect((await list.items()).map((item) => item.buttons)).toEqual([
        ["Allow once", "Allow for session", "Deny"],
        ["Allow once", "Deny"],
      ]);
    });

    it("gives no buttons to the other kinds", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      const others = [
        permissionApproval("WebFetch"),
        toolUseApproval("fetch"),
        fileChangeApproval(),
        planApproval("Add the sync"),
        question(["Which database?"]),
        pluginRequest("Merge the docs branch?"),
      ];
      for (const interaction of others) bb.open(interaction);

      await bb.start();

      expect((await list.items()).map((item) => item.buttons)).toEqual(others.map(() => []));
    });
  });

  describe("the full command, for Show all", () => {
    it("gives the full command of a command approval, and none for the other kinds", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test \\\n  -- --watch", { createdAt: 1 }));
      bb.open(question(["Which database?"], { createdAt: 2 }));

      await bb.start();

      expect((await list.items()).map((item) => [item.text, item.fullCommand])).toEqual([
        ["npm test \\…", "npm test \\\n  -- --watch"],
        ["Which database?", null],
      ]);
    });
  });

  describe("press", () => {
    it.each([
      [0, "Allow once", { decision: "allow_once", grantedPermissions: null }],
      [1, "Allow for session", { decision: "allow_for_session", grantedPermissions: null }],
      [2, "Deny", { decision: "deny" }],
    ])("button %i (%s) sends its decision to bb, and the item leaves at once", async (number, _label, resolution) => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { id: "pint_c", threadId: "thr_one" }));
      await bb.start();

      expect(await list.press("pint_c", number)).toEqual({ status: "done" });

      expect(bb.resolutionOf("pint_c")).toEqual(resolution);
      // bb sent no event yet: the sync of `press` removed the item.
      expect(await list.items()).toEqual([]);
    });

    it("takes the place of the button among the decisions that bb offers", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { id: "pint_c", decisions: ["deny", "allow_once"] }));
      await bb.start();

      expect(await list.press("pint_c", 1)).toEqual({ status: "done" });

      expect(bb.resolutionOf("pint_c")).toEqual({ decision: "deny" });
    });

    it("sends nothing for a button that the item does not have", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { id: "pint_c", decisions: ["allow_once", "deny"] }));
      await bb.start();

      expect(await list.press("pint_c", 2)).toEqual({
        status: "error",
        message: expect.any(String),
      });

      expect(bb.resolutionOf("pint_c")).toBeNull();
      expect((await list.items()).map((item) => item.id)).toEqual(["pint_c"]);
    });

    it("sends nothing for an item with no buttons, or an item that is not in the list", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(question(["Which database?"], { id: "pint_q" }));
      await bb.start();

      expect(await list.press("pint_q", 0)).toMatchObject({ status: "error" });
      expect(await list.press("pint_gone", 0)).toMatchObject({ status: "error" });

      expect(bb.resolutionOf("pint_q")).toBeNull();
    });

    it("keeps the item and returns bb's error when bb refuses the answer", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { id: "pint_c", threadId: "thr_one" }));
      await bb.start();
      // Someone denied it on another surface; the list did not sync yet.
      bb.answer("pint_c", { decision: "deny" });

      expect(await list.press("pint_c", 0)).toEqual({
        status: "error",
        message: "The interaction pint_c already has a different answer.",
      });

      expect((await list.items()).map((item) => item.id)).toEqual(["pint_c"]);
    });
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
