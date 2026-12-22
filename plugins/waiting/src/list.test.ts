import { afterEach, describe, expect, it, vi } from "vitest";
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
  type InteractionOptions,
} from "./bb/fake-interactions.js";
import { createList } from "./list.js";
import { createMemoryStore } from "./store/memory-store.js";

function setup() {
  const bb = createFakeBb();
  const store = createMemoryStore();
  const list = createList({ bb, store });
  return { bb, store, list };
}

describe("the waiting list", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

  describe("the tool call of an approval", () => {
    it("shows the title of the tool call of a tool approval, and the label and title for a file change", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.startToolCall("thr_one", { id: "call_grep", label: "Searching files", title: "TODO" });
      bb.startToolCall("thr_one", {
        id: "call_write",
        label: "Writing file",
        title: "D:\\projects\\notes.md",
      });
      bb.open(permissionApproval("Grep", { itemId: "call_grep", createdAt: 1 }));
      bb.open(fileChangeApproval({ itemId: "call_write", createdAt: 2 }));

      await bb.start();

      expect((await list.items()).map((item) => item.text)).toEqual([
        "Grep  TODO",
        "Writing file  D:\\projects\\notes.md",
      ]);
    });

    it("updates the text when a later sync finds the tool call", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(fileChangeApproval({ itemId: "call_write" }));
      await bb.start();
      expect((await list.items()).map((item) => item.text)).toEqual(["Edit files"]);

      bb.startToolCall("thr_one", { id: "call_write", label: "Writing file", title: "notes.md" });
      await bb.changeThread("thr_one");

      expect((await list.items()).map((item) => item.text)).toEqual(["Writing file  notes.md"]);
    });
  });

  describe("the decision buttons of an approval", () => {
    it("has one button for each decision that bb offers, in bb's order", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { createdAt: 1 }));
      bb.open(commandApproval("npm run build", { createdAt: 2, decisions: ["deny", "allow_once"] }));

      await bb.start();

      expect((await list.items()).map((item) => item.buttons)).toEqual([
        ["Allow once", "Allow for session", "Deny"],
        ["Deny", "Allow once"],
      ]);
    });

    it("gives the buttons to an approval for a command, a tool or a file change", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      const approvals = [
        commandApproval("npm test"),
        permissionApproval("WebFetch", { decisions: ["allow_once", "deny"] }),
        toolUseApproval("fetch"),
        fileChangeApproval(),
      ];
      approvals.forEach((interaction, index) => {
        interaction.createdAt = index;
        bb.open(interaction);
      });

      await bb.start();

      expect((await list.items()).map((item) => item.buttons)).toEqual([
        ["Allow once", "Allow for session", "Deny"],
        ["Allow once", "Deny"],
        ["Allow once", "Allow for session", "Deny"],
        ["Allow once", "Allow for session", "Deny"],
      ]);
    });

    it("gives no buttons to a plan, a question or an input request", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      const others = [
        planApproval("Add the sync"),
        question(["Which database?"]),
        pluginRequest("Merge the docs branch?"),
        providerRequest("The MCP server asks for a token"),
      ];
      for (const interaction of others) bb.open(interaction);

      await bb.start();

      expect((await list.items()).map((item) => item.buttons)).toEqual(others.map(() => []));
    });
  });

  describe("the list data of an input request", () => {
    const listData = {
      waitingList: {
        version: 1,
        text: "Merge the docs branch into main?",
        buttons: [
          { label: "Approve", value: { outcome: "approve" } },
          { label: "Reject", value: { outcome: "reject" } },
        ],
      },
    };

    it("shows the text and the buttons of the list data, in their order", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(pluginRequest("Merge?", { data: listData }));

      await bb.start();

      expect((await list.items()).map((item) => [item.text, item.buttons])).toEqual([
        ["Merge the docs branch into main?", ["Approve", "Reject"]],
      ]);
    });

    it("uses the default for a provider's plugin-defined request, also with list data", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(providerRequest("The MCP server asks for a token", { data: listData }));

      await bb.start();

      expect((await list.items()).map((item) => [item.text, item.buttons])).toEqual([
        ["The MCP server asks for a token", []],
      ]);
    });

    it("sends the value of the pressed button as the answer, and the item leaves at once", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(pluginRequest("Merge?", { id: "pint_r", data: listData }));
      await bb.start();

      expect(await list.press("pint_r", 1)).toEqual({ status: "done" });

      expect(bb.submittedValueOf("pint_r")).toEqual({ outcome: "reject" });
      // bb sent no event yet: the sync of `press` removed the item.
      expect(await list.items()).toEqual([]);
    });

    it("sends nothing for a request with no valid list data, or for a button it does not have", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(pluginRequest("Merge?", { id: "pint_none", createdAt: 1 }));
      bb.open(pluginRequest("Merge?", { id: "pint_r", createdAt: 2, data: listData }));
      await bb.start();

      expect(await list.press("pint_none", 0)).toMatchObject({ status: "error" });
      expect(await list.press("pint_r", 2)).toMatchObject({ status: "error" });

      expect(bb.submittedValueOf("pint_none")).toBeUndefined();
      expect(bb.submittedValueOf("pint_r")).toBeUndefined();
      expect((await list.items()).map((item) => item.id)).toEqual(["pint_none", "pint_r"]);
    });

    it("keeps the item and returns bb's error when bb refuses the answer", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(pluginRequest("Merge?", { id: "pint_r", data: listData }));
      await bb.start();
      // The person answered it in the plugin's form; the list did not sync yet.
      bb.answer("pint_r");

      expect(await list.press("pint_r", 0)).toEqual({
        status: "error",
        message: "The interaction pint_r is not pending.",
      });

      expect((await list.items()).map((item) => item.id)).toEqual(["pint_r"]);
    });
  });

  describe("press", () => {
    const sessionGrant = { fileSystem: { read: ["D:\\projects"], write: [] }, network: null };
    const permissions = { fileSystem: null, network: { enabled: true } };
    const approvalFor = {
      "a command": (options: InteractionOptions) => commandApproval("npm test", options),
      "a file change": (options: InteractionOptions) => fileChangeApproval(options),
      "a tool": (options: InteractionOptions) => permissionApproval("WebFetch", options),
    };

    // The values of bb's own approval form (design/waiting-list.md, "The
    // interface of the list", the table of `grantedPermissions`).
    it.each([
      ["a command", 0, { decision: "allow_once", grantedPermissions: null }],
      ["a command", 1, { decision: "allow_for_session", grantedPermissions: sessionGrant }],
      ["a command", 2, { decision: "deny" }],
      ["a file change", 0, { decision: "allow_once", grantedPermissions: null }],
      ["a file change", 1, { decision: "allow_for_session", grantedPermissions: sessionGrant }],
      ["a file change", 2, { decision: "deny" }],
      ["a tool", 0, { decision: "allow_once", grantedPermissions: permissions }],
      ["a tool", 1, { decision: "allow_for_session", grantedPermissions: permissions }],
      ["a tool", 2, { decision: "deny" }],
    ] as const)(
      "on an approval for %s, button %i sends the answer of bb's form, and the item leaves at once",
      async (kind, number, resolution) => {
        const { bb, list } = setup();
        bb.addThread({ id: "thr_one" });
        const options = { id: "pint_a", threadId: "thr_one", sessionGrant, permissions };
        bb.open(approvalFor[kind](options));
        await bb.start();

        expect(await list.press("pint_a", number)).toEqual({ status: "done" });

        expect(bb.resolutionOf("pint_a")).toEqual(resolution);
        // bb sent no event yet: the sync of `press` removed the item.
        expect(await list.items()).toEqual([]);
      },
    );

    it("copies the permissions as bb's form does: network only when it is enabled", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      const asked = {
        fileSystem: { read: ["D:\\projects"], write: ["D:\\projects\\notes.md"] },
        network: { enabled: false },
      };
      bb.open(permissionApproval("Read", { id: "pint_a", permissions: asked }));
      await bb.start();

      await list.press("pint_a", 0);

      expect(bb.resolutionOf("pint_a")).toEqual({
        decision: "allow_once",
        grantedPermissions: {
          fileSystem: { read: ["D:\\projects"], write: ["D:\\projects\\notes.md"] },
          network: null,
        },
      });
    });

    it("takes the place of the button among the decisions that bb offers", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      bb.open(commandApproval("npm test", { id: "pint_c", decisions: ["deny", "allow_once"] }));
      await bb.start();

      expect(await list.press("pint_c", 1)).toEqual({ status: "done" });

      expect(bb.resolutionOf("pint_c")).toEqual({
        decision: "allow_once",
        grantedPermissions: null,
      });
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

  describe("notices from make_notice", () => {
    it("shows a notice with the label Notice, the summary, and the age since the call", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one", project: "bb-weaver", title: "Add the sync" });
      await bb.start();

      await list.addNotice("thr_one", "The sync is done; all tests pass.");

      const items = await list.items();
      expect(items).toEqual([
        {
          id: expect.any(String),
          threadId: "thr_one",
          project: "bb-weaver",
          threadTitle: "Add the sync",
          parentThreadTitle: null,
          kind: "Notice",
          since: expect.any(String),
          text: "The sync is done; all tests pass.",
          buttons: [],
        },
      ]);
    });

    it("takes the time of the call as the start of the age, and cuts the summary to one line", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      await bb.start();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.UTC(2026, 11, 21, 9, 30));

      await list.addNotice("thr_one", "The sync is done.\nAll tests pass.");

      expect(await list.items()).toMatchObject([
        { since: "2026-12-21T09:30:00.000Z", text: "The sync is done.…" },
      ]);
    });

    it("keeps one notice for each thread: a new notice replaces the old one", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      await bb.start();

      await list.addNotice("thr_one", "First summary");
      await list.addNotice("thr_one", "Second summary");

      expect((await list.items()).map((item) => item.text)).toEqual(["Second summary"]);
    });

    it("does not replace an Interrupted notice: the interrupted interaction needs the person more", async () => {
      const { bb, store, list } = setup();
      bb.addThread({ id: "thr_one" });
      store.writeNotice({
        threadId: "thr_one",
        cause: "interrupted",
        text: "npm test",
        textOpenedAt: 1,
        moreCount: 1,
        createdAt: 2,
      });
      await bb.start();

      await list.addNotice("thr_one", "The sync is done.");

      expect((await list.items()).map((item) => [item.kind, item.text])).toEqual([
        ["Interrupted", "npm test  +1 more"],
      ]);
    });

    it("puts a notice among the other items, the oldest first, and gives the parent thread", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_parent", title: "Build the list" });
      bb.addThread({ id: "thr_child", title: "Write the sync", parentId: "thr_parent" });
      vi.useFakeTimers({ toFake: ["Date"] });
      bb.open(question(["Older?"], { threadId: "thr_parent", createdAt: Date.UTC(2026, 11, 21, 9) }));
      vi.setSystemTime(Date.UTC(2026, 11, 21, 10));
      await bb.start();
      await list.addNotice("thr_child", "The sync is done.");
      bb.open(question(["Newer?"], { threadId: "thr_parent", createdAt: Date.UTC(2026, 11, 21, 11) }));
      await bb.changeThread("thr_parent");

      expect((await list.items()).map((item) => [item.kind, item.text, item.parentThreadTitle])).toEqual([
        ["Question", "Older?", null],
        ["Notice", "The sync is done.", "Build the list"],
        ["Question", "Newer?", null],
      ]);
    });

    it("calls the listeners with the new items when it adds a notice", async () => {
      const { bb, list } = setup();
      bb.addThread({ id: "thr_one" });
      await bb.start();
      // The list already read the names of the thread.
      await bb.changeThread("thr_one");
      const calls: string[][] = [];
      list.onChange((items) => calls.push(items.map((item) => item.kind)));

      await list.addNotice("thr_one", "The sync is done.");

      expect(calls).toEqual([["Notice"]]);
    });

    describe("when a notice leaves", () => {
      async function withNotice() {
        const parts = setup();
        parts.bb.addThread({ id: "thr_one" });
        parts.bb.addThread({ id: "thr_two" });
        await parts.bb.start();
        await parts.list.addNotice("thr_one", "The sync is done.");
        await parts.list.addNotice("thr_two", "The docs are fixed.");
        const noticeOf = async (threadId: string) => {
          const found = (await parts.list.items()).find((item) => item.threadId === threadId);
          if (!found) throw new Error(`No item for ${threadId}.`);
          return found;
        };
        const texts = async () => (await parts.list.items()).map((item) => item.text);
        return { ...parts, noticeOf, texts };
      }

      it("Open removes the notice", async () => {
        const { list, noticeOf, texts } = await withNotice();

        await list.open((await noticeOf("thr_one")).id);

        expect(await texts()).toEqual(["The docs are fixed."]);
      });

      it("Clear removes the notice", async () => {
        const { list, noticeOf, texts } = await withNotice();

        await list.clear((await noticeOf("thr_one")).id);

        expect(await texts()).toEqual(["The docs are fixed."]);
      });

      it("Clear and Open keep an interaction, and tell no listener", async () => {
        const { bb, list, texts } = await withNotice();
        bb.open(question(["Which database?"], { id: "pint_q", threadId: "thr_one", createdAt: 0 }));
        await bb.changeThread("thr_one");
        let calls = 0;
        list.onChange(() => calls++);

        await list.clear("pint_q");
        await list.open("pint_q");
        await list.clear("notice:thr_gone");

        expect(await texts()).toEqual([
          "Which database?",
          "The sync is done.",
          "The docs are fixed.",
        ]);
        expect(calls).toBe(0);
      });

      it("a new turn of its thread removes the notice (thread.active)", async () => {
        const { bb, list, texts } = await withNotice();
        const calls: string[][] = [];
        list.onChange((items) => calls.push(items.map((item) => item.text)));

        await bb.startTurn("thr_one");

        expect(await texts()).toEqual(["The docs are fixed."]);
        expect(calls).toEqual([["The docs are fixed."]]);
      });

      it("the notice leaves when its thread is deleted", async () => {
        const { bb, store, texts } = await withNotice();

        bb.deleteThread("thr_one");
        await bb.changeThread("thr_one");

        expect(await texts()).toEqual(["The docs are fixed."]);
        expect(store.noticeOf("thr_one")).toBeNull();
      });
    });

    it("shows a kept notice again after a restart of the plugin", async () => {
      const { bb, store, list } = setup();
      bb.addThread({ id: "thr_one", title: "Add the sync" });
      await bb.start();
      await list.addNotice("thr_one", "The sync is done.");

      const afterRestart = createList({ bb, store });
      await bb.start();

      expect(await afterRestart.items()).toMatchObject([
        { kind: "Notice", threadTitle: "Add the sync", text: "The sync is done." },
      ]);
    });
  });

  describe("the notice and the next turn, when the plugin starts", () => {
    const AT_NOTICE = Date.UTC(2026, 11, 21, 9, 30);
    const MINUTE = 60 * 1000;

    /** The agent makes a notice at AT_NOTICE; then the plugin stops. */
    async function noticeThenStop() {
      const parts = setup();
      parts.bb.addThread({ id: "thr_one" });
      vi.useFakeTimers({ toFake: ["Date"] });
      parts.bb.writeTurnStart("thr_one", { createdAt: AT_NOTICE - MINUTE });
      vi.setSystemTime(AT_NOTICE);
      await parts.bb.start();
      await parts.list.addNotice("thr_one", "The sync is done.");
      const restart = async () => {
        const afterRestart = createList({ bb: parts.bb, store: parts.store });
        await parts.bb.start();
        return (await afterRestart.items()).map((item) => item.text);
      };
      return { ...parts, restart };
    }

    it("removes the notice when a turn of its thread started after the notice", async () => {
      const { bb, store, restart } = await noticeThenStop();

      bb.writeTurnStart("thr_one", { createdAt: AT_NOTICE + MINUTE });

      expect(await restart()).toEqual([]);
      expect(store.noticeOf("thr_one")).toBeNull();
    });

    it("keeps the notice when the last turn of its thread started before the notice", async () => {
      const { restart } = await noticeThenStop();

      expect(await restart()).toEqual(["The sync is done."]);
    });

    it("keeps the notice when only a subagent started a turn after it", async () => {
      const { bb, restart } = await noticeThenStop();

      bb.writeTurnStart("thr_one", {
        createdAt: AT_NOTICE + MINUTE,
        parentToolCallId: "call_subagent",
      });

      expect(await restart()).toEqual(["The sync is done."]);
    });

    it("removes the notice when a turn started after it, also when turns of a subagent came later", async () => {
      const { bb, restart } = await noticeThenStop();

      bb.writeTurnStart("thr_one", { createdAt: AT_NOTICE + MINUTE });
      bb.writeTurnStart("thr_one", {
        createdAt: AT_NOTICE + 2 * MINUTE,
        parentToolCallId: "call_subagent",
      });

      expect(await restart()).toEqual([]);
    });

    it("compares times, not seq: a turn after an edit of a sent message uses a seq again", async () => {
      const { bb, restart } = await noticeThenStop();
      // The notice came after the turn with seq 1. The person edits the
      // message of that turn: bb deletes it, and the new turn has seq 1 again.
      bb.editMessage("thr_one", 1);

      const seq = bb.writeTurnStart("thr_one", { createdAt: AT_NOTICE + MINUTE });

      expect(seq).toBe(1);
      expect(await restart()).toEqual([]);
    });

    it("removes the notice of a thread deleted while the plugin was not loaded (HTTP 404)", async () => {
      const { bb, store, restart } = await noticeThenStop();

      bb.deleteThread("thr_one");

      expect(await restart()).toEqual([]);
      expect(store.noticeOf("thr_one")).toBeNull();
    });
  });

  describe("when bb ends an interaction", () => {
    const MINUTE = 60 * 1000;
    const at = (minute: number) => Date.UTC(2026, 11, 21, 9, minute);
    const iso = (minute: number) => new Date(at(minute)).toISOString();
    const HOST_RESTART = "Host daemon restarted while awaiting user interaction";

    async function startedWithOneThread() {
      const parts = setup();
      parts.bb.addThread({ id: "thr_one", project: "bb-weaver", title: "Add the sync" });
      await parts.bb.start();
      const shown = async () =>
        (await parts.list.items()).map((item) => [item.kind, item.text, item.since]);
      return { ...parts, shown };
    }

    it("makes an Interrupted notice when bb interrupts a question of an agent", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([
        {
          id: expect.any(String),
          threadId: "thr_one",
          project: "bb-weaver",
          threadTitle: "Add the sync",
          parentThreadTitle: null,
          kind: "Interrupted",
          since: iso(5),
          text: "Which database?",
          buttons: [],
        },
      ]);
    });

    it("removes the item, with no notice, when the person stops the thread or the agent stops waiting", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q" }));
      bb.open(commandApproval("npm test", { id: "pint_c" }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_q", "Thread stopped by user request");
      bb.interrupt("pint_c", "The agent stopped waiting for this answer");
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([]);
    });

    it("removes the item of a plugin request, with no notice, for each end", async () => {
      const { bb, list } = await startedWithOneThread();
      bb.open(pluginRequest("Merge the docs branch?", { id: "pint_p" }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_p", "server-restarted");
      await bb.changeThread("thr_one");

      expect(await list.items()).toEqual([]);
    });

    it("shows the oldest interrupted interaction and +N more, in one sync or in different syncs", async () => {
      const inOne = await startedWithOneThread();
      const inMany = await startedWithOneThread();
      for (const { bb } of [inOne, inMany]) {
        bb.open(commandApproval("npm test", { id: "pint_c", createdAt: at(2) }));
        bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(1) }));
        bb.open(planApproval("Add the sync", { id: "pint_p", createdAt: at(3) }));
        await bb.changeThread("thr_one");
      }

      for (const id of ["pint_c", "pint_q", "pint_p"]) {
        inOne.bb.interrupt(id, HOST_RESTART, { resolvedAt: at(10) });
      }
      await inOne.bb.changeThread("thr_one");
      for (const id of ["pint_p", "pint_c", "pint_q"]) {
        inMany.bb.interrupt(id, HOST_RESTART, { resolvedAt: at(10) });
        await inMany.bb.changeThread("thr_one");
      }

      const expected = [["Interrupted", "Which database?  +2 more", iso(10)]];
      expect(await inOne.shown()).toEqual(expected);
      expect(await inMany.shown()).toEqual(expected);
    });

    it("keeps the other items of the thread while the notice shows", async () => {
      const { bb, shown } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      bb.open(commandApproval("npm test", { id: "pint_c", createdAt: at(1) }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
      await bb.changeThread("thr_one");

      expect((await shown()).map(([kind, text]) => [kind, text])).toEqual([
        ["Approval", "npm test"],
        ["Interrupted", "Which database?"],
      ]);
    });

    it("moves the age earlier when it finds an earlier end later", async () => {
      const { bb, shown } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(1) }));
      bb.open(commandApproval("npm test", { id: "pint_c", createdAt: at(2) }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_c", HOST_RESTART, { resolvedAt: at(20) });
      await bb.changeThread("thr_one");
      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(10) });
      await bb.changeThread("thr_one");

      expect(await shown()).toEqual([
        ["Interrupted", "Which database?  +1 more", iso(10)],
      ]);
    });

    it("ages the notice from the time the list found the end when bb sets no resolvedAt", async () => {
      const { bb, shown } = await startedWithOneThread();
      vi.useFakeTimers({ toFake: ["Date"] });
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      await bb.changeThread("thr_one");

      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: null });
      vi.setSystemTime(at(30));
      await bb.changeThread("thr_one");

      expect(await shown()).toEqual([
        ["Interrupted", "Which database?", iso(30)],
      ]);
    });

    it("replaces a notice from make_notice, and make_notice does not replace it", async () => {
      const { bb, list, shown } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      await bb.changeThread("thr_one");
      await list.addNotice("thr_one", "The sync is done.");

      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
      await bb.changeThread("thr_one");
      await list.addNotice("thr_one", "The docs are fixed.");

      expect(await shown()).toEqual([
        ["Interrupted", "Which database?", iso(5)],
      ]);
    });

    it("keeps the item and loses no end when the write of the notice fails", async () => {
      const { bb, store, shown } = await startedWithOneThread();
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      await bb.changeThread("thr_one");
      const writeNotice = store.writeNotice;
      store.writeNotice = () => {
        throw new Error("The disk is full.");
      };

      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
      await expect(bb.changeThread("thr_one")).rejects.toThrow("The disk is full.");
      expect((await shown()).map(([kind]) => kind)).toEqual(["Question"]);

      store.writeNotice = writeNotice;
      await bb.changeThread("thr_one");
      expect((await shown()).map(([kind]) => kind)).toEqual(["Interrupted"]);
    });

    it("makes no notice when a new turn starts while the sync reads bb", async () => {
      const { bb, list } = await startedWithOneThread();
      vi.useFakeTimers({ toFake: ["Date"] });
      bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
      await bb.changeThread("thr_one");
      bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });

      // The sync reads bb and waits; then the person tries the thread again.
      const release = bb.holdNextRead();
      const sync = bb.changeThread("thr_one");
      vi.setSystemTime(at(10));
      await bb.startTurn("thr_one");
      release();
      await sync;

      expect(await list.items()).toEqual([]);
    });

    // Gap 08: bb sets `resolving` first for each answer, and can then fail
    // to send the answer to the agent.
    describe("an answer that bb could not send", () => {
      const SEND_ERROR = "Failed to deliver the answer: provider exited";

      it("makes an Interrupted notice when bb could not send the answer", async () => {
        const { bb, shown } = await startedWithOneThread();
        bb.open(commandApproval("npm test", { id: "pint_c", createdAt: at(0) }));
        await bb.changeThread("thr_one");

        bb.answerWhileHostAway("pint_c");
        await bb.changeThread("thr_one");
        expect(await shown()).toEqual([]);

        bb.interrupt("pint_c", SEND_ERROR, { resolvedAt: at(7) });
        await bb.changeThread("thr_one");

        expect(await shown()).toEqual([["Interrupted", "npm test", iso(7)]]);
      });

      it("keeps the answered row hidden while bb sends the answer, and drops it when bb sent it", async () => {
        const { bb, store, shown } = await startedWithOneThread();
        bb.open(commandApproval("npm test", { id: "pint_c" }));
        await bb.changeThread("thr_one");

        bb.answerWhileHostAway("pint_c");
        await bb.changeThread("thr_one");
        await bb.changeThread("thr_one");
        expect(await shown()).toEqual([]);
        expect(store.openInteractions()).toMatchObject([{ interactionId: "pint_c", answered: true }]);

        bb.answer("pint_c");
        await bb.changeThread("thr_one");

        expect(await shown()).toEqual([]);
        expect(store.openInteractions()).toEqual([]);
      });

      it("makes the notice for an answer that bb could not send while the plugin was not loaded", async () => {
        const { bb, store } = await startedWithOneThread();
        bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
        await bb.changeThread("thr_one");
        bb.answerWhileHostAway("pint_q");
        await bb.changeThread("thr_one");

        bb.interrupt("pint_q", SEND_ERROR, { resolvedAt: at(7) });
        const afterRestart = createList({ bb, store });
        await bb.start();

        expect((await afterRestart.items()).map((item) => [item.kind, item.text])).toEqual([
          ["Interrupted", "Which database?"],
        ]);
      });

      it("has no buttons to press for an answered item", async () => {
        const { bb, list } = await startedWithOneThread();
        bb.open(commandApproval("npm test", { id: "pint_c" }));
        await bb.changeThread("thr_one");
        bb.answerWhileHostAway("pint_c");
        await bb.changeThread("thr_one");

        expect(await list.press("pint_c", 0)).toEqual({
          status: "error",
          message: "This item is no longer in the list.",
        });
      });
    });

    describe("an Interrupted notice has the rules of a notice", () => {
      async function interrupted() {
        const parts = await startedWithOneThread();
        parts.bb.open(question(["Which database?"], { id: "pint_q" }));
        await parts.bb.changeThread("thr_one");
        parts.bb.interrupt("pint_q", HOST_RESTART);
        await parts.bb.changeThread("thr_one");
        const [notice] = await parts.list.items();
        if (!notice) throw new Error("No notice.");
        return { ...parts, notice };
      }

      it("Open removes it", async () => {
        const { list, notice } = await interrupted();
        await list.open(notice.id);
        expect(await list.items()).toEqual([]);
      });

      it("Clear removes it", async () => {
        const { list, notice } = await interrupted();
        expect(await list.clear(notice.id)).toBe(true);
        expect(await list.items()).toEqual([]);
      });

      it("a new turn of its thread removes it", async () => {
        const { bb, list } = await interrupted();
        await bb.startTurn("thr_one");
        expect(await list.items()).toEqual([]);
      });

      it("stays after a restart of the plugin", async () => {
        const { bb, store } = await interrupted();
        const afterRestart = createList({ bb, store });
        await bb.start();
        expect((await afterRestart.items()).map((item) => item.kind)).toEqual(["Interrupted"]);
      });
    });

    describe("when the plugin starts", () => {
      /** A question opens at minute 0; then the plugin stops. */
      async function questionThenStop() {
        const parts = await startedWithOneThread();
        parts.bb.writeTurnStart("thr_one", { createdAt: at(0) - MINUTE });
        parts.bb.open(question(["Which database?"], { id: "pint_q", createdAt: at(0) }));
        await parts.bb.changeThread("thr_one");
        const restart = async () => {
          const afterRestart = createList({ bb: parts.bb, store: parts.store });
          await parts.bb.start();
          return { list: afterRestart, items: await afterRestart.items() };
        };
        return { ...parts, restart };
      }

      it("makes an Interrupted notice for an end while the plugin was not loaded", async () => {
        const { bb, restart } = await questionThenStop();

        bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });

        expect((await restart()).items.map((item) => [item.kind, item.text])).toEqual([
          ["Interrupted", "Which database?"],
        ]);
      });

      it("makes no notice for an end earlier than the last turn of its thread", async () => {
        const { bb, restart } = await questionThenStop();

        bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
        bb.writeTurnStart("thr_one", { createdAt: at(10) });

        expect((await restart()).items).toEqual([]);
      });

      it("keeps a notice from make_notice of that later turn", async () => {
        const { bb, restart } = await questionThenStop();
        bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
        bb.writeTurnStart("thr_one", { createdAt: at(10) });
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(at(11));
        const { list } = await restart();

        await list.addNotice("thr_one", "The sync is done.");

        expect((await list.items()).map((item) => [item.kind, item.text])).toEqual([
          ["Notice", "The sync is done."],
        ]);
      });

      it("checks the last turn also when a sync reaches the thread before the start does", async () => {
        const { bb, store } = await questionThenStop();
        bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
        bb.writeTurnStart("thr_one", { createdAt: at(10) });
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(at(11));

        // The agent makes a notice in the later turn, before the start of the
        // plugin reaches its thread.
        const afterRestart = createList({ bb, store });
        await afterRestart.addNotice("thr_one", "The sync is done.");
        await bb.start();

        expect((await afterRestart.items()).map((item) => [item.kind, item.text])).toEqual([
          ["Notice", "The sync is done."],
        ]);
      });

      it("removes an Interrupted notice from before a later turn, and keeps a new end after that turn", async () => {
        const { bb, restart } = await questionThenStop();
        bb.open(commandApproval("npm test", { id: "pint_c", createdAt: at(1) }));
        await bb.changeThread("thr_one");
        bb.interrupt("pint_q", HOST_RESTART, { resolvedAt: at(5) });
        await bb.changeThread("thr_one");

        // While the plugin is not loaded: a new turn, then a new end.
        bb.writeTurnStart("thr_one", { createdAt: at(10) });
        bb.interrupt("pint_c", HOST_RESTART, { resolvedAt: at(15) });

        expect((await restart()).items.map((item) => [item.kind, item.text, item.since])).toEqual([
          ["Interrupted", "npm test", iso(15)],
        ]);
      });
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
