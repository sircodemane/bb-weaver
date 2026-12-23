import { createFakePluginHost, makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BbInteraction } from "./src/bb/bb-adapter.js";
import { LIST_CHANNEL } from "./src/channel.js";
import {
  commandApproval,
  fileChangeApproval,
  permissionApproval,
  question,
} from "./src/bb/fake-interactions.js";
import plugin from "./server.js";

/** The fields of bb's thread DTO that the plugin reads. */
interface ThreadRow {
  id: string;
  title: string | null;
  titleFallback?: string | null;
  projectId?: string;
  parentThreadId?: string | null;
  hasPendingInteraction?: boolean;
}

/** A small bb behind the fake SDK: threads, projects and interactions. */
function createBbState() {
  const threads = new Map<string, ThreadRow>();
  const interactions: BbInteraction[] = [];
  /** The timeline: rows of `item/started` and `turn/started` events, in the order of `seq`. */
  const events: Array<{ threadId: string; seq: number; createdAt: number; type: string; data: unknown }> = [];
  /**
   * The agent starts a tool call: bb writes an `item/started` event. When a
   * file change approval opens, bb's server writes a second item with the
   * same ID, the type "fileChange" and no presentation.
   */
  const startToolCall = (
    threadId: string,
    item: { id: string; label?: string; title?: string; type?: "toolCall" | "fileChange" },
  ) => {
    const presentation =
      item.label === undefined
        ? undefined
        : {
            icon: { glyph: "search" },
            label: { pending: item.label, completed: `${item.label} done` },
            ...(item.title === undefined ? {} : { title: item.title }),
          };
    events.push({
      threadId,
      seq: events.length + 1,
      createdAt: Date.UTC(2026, 11, 20, 12, 0),
      type: "item/started",
      data: {
        providerThreadId: "pthr_1",
        item:
          item.type === "fileChange"
            ? { id: item.id, type: "fileChange", changes: [], status: "pending", approvalStatus: "waiting_for_approval" }
            : { id: item.id, type: "toolCall", ...(presentation ? { presentation } : {}) },
      },
    });
  };
  /** A turn starts: bb writes a `turn/started` event. A subagent's turn has a `parentToolCallId`. */
  const startTurn = (threadId: string, createdAt: number, parentToolCallId?: string) => {
    events.push({
      threadId,
      seq: events.length + 1,
      createdAt,
      type: "turn/started",
      data: {
        threadId,
        providerThreadId: "pthr_1",
        scope: { kind: "thread" },
        ...(parentToolCallId === undefined ? {} : { parentToolCallId }),
      },
    });
  };
  const projects = new Map([["prj_weaver", { id: "prj_weaver", name: "bb-weaver" }]]);

  const notFound = () => Object.assign(new Error("Not found"), { status: 404 });
  const dto = (row: ThreadRow) => ({
    titleFallback: null,
    projectId: "prj_weaver",
    parentThreadId: null,
    ...row,
    hasPendingInteraction: interactions.some(
      (each) => each.threadId === row.id && each.status === "pending",
    ),
  });

  /** While true, each read of the timeline fails, as when bb is busy. */
  const timeline = { failing: false };

  return {
    threads,
    interactions,
    startToolCall,
    startTurn,
    timeline,
    sdk: {
      threads: {
        events: {
          list: (args: {
            threadId: string;
            types?: string[];
            order?: "asc" | "desc";
            limit?: number;
            beforeSeq?: number;
          }) => {
            if (timeline.failing) throw Object.assign(new Error("bb is busy"), { status: 503 });
            const limit = args.limit ?? 100;
            if (limit > 100) throw Object.assign(new Error("limit too large"), { status: 400 });
            const rows = events.filter(
              (row) =>
                row.threadId === args.threadId &&
                (!args.types || args.types.includes(row.type)) &&
                (args.beforeSeq === undefined || row.seq < args.beforeSeq),
            );
            if (args.order === "desc") rows.reverse();
            return rows.slice(0, limit).map((row) => ({ ...row, id: `evt_${row.seq}`, scope: { kind: "thread" } }));
          },
        },
        list: (args: { limit: number; offset?: number }) => {
          const offset = args.offset ?? 0;
          return [...threads.values()].slice(offset, offset + args.limit).map(dto);
        },
        get: ({ threadId }: { threadId: string }) => {
          const row = threads.get(threadId);
          if (!row) throw notFound();
          return dto(row);
        },
        interactions: {
          resolve: ({ interactionId, resolution }: { interactionId: string; resolution: unknown }) => {
            const interaction = interactions.find((each) => each.id === interactionId);
            if (!interaction) throw notFound();
            if (interaction.status !== "pending") {
              throw Object.assign(new Error("Interaction already resolved"), { status: 409 });
            }
            interaction.status = "resolved";
            interaction.resolution = resolution as never;
            return interaction;
          },
          // bb returns an interaction also after its end, with no filter on
          // the status.
          get: ({ threadId, interactionId }: { threadId: string; interactionId: string }) => {
            const interaction = interactions.find(
              (each) => each.id === interactionId && each.threadId === threadId,
            );
            if (!threads.has(threadId) || !interaction) throw notFound();
            return interaction;
          },
          list: ({ threadId }: { threadId: string }) => {
            if (!threads.has(threadId)) throw notFound();
            return interactions.filter(
              (each) =>
                each.threadId === threadId &&
                (each.status === "pending" || each.status === "resolving"),
            );
          },
        },
      },
      projects: {
        get: ({ projectId }: { projectId: string }) => {
          const project = projects.get(projectId);
          if (!project) throw notFound();
          return project;
        },
      },
    },
  };
}

describe("bb waiting list", () => {
  let dispose: (() => Promise<void>) | undefined;
  afterEach(async () => {
    vi.useRealTimers();
    await dispose?.();
    dispose = undefined;
  });

  async function loadPlugin(state = createBbState()) {
    const { bb, harness } = createFakePluginHost({
      pluginId: "weaver-waiting",
      sdk: state.sdk as never,
    });
    dispose = () => harness.lifecycle.dispose();
    await plugin(bb);
    const listJson = async () => {
      const result = await harness.behavior.runCli(["list", "--json"]);
      expect(result.exitCode).toBe(0);
      return JSON.parse(result.stdout) as Array<Record<string, unknown>>;
    };
    /** bb sends an event about the thread, as on the server. */
    const emit = async (
      event: "interaction.pending" | "experimental_thread.events" | "thread.active",
      threadId: string,
    ) => {
      const thread = state.sdk.threads.get({ threadId });
      const payload =
        event === "interaction.pending"
          ? { thread, interaction: state.interactions.at(-1) }
          : event === "thread.active"
            ? { thread }
            : { thread, sequence: 1 };
      const { errors } = await harness.emitThreadEvent(event, payload as never);
      expect(errors).toEqual([]);
    };
    const start = async () => {
      await harness.runService("start-sync").done;
    };
    return { harness, state, listJson, emit, start };
  }

  it("gives the items to the app with the RPC `items`", async () => {
    const { harness, state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
    await emit("interaction.pending", "thr_one");

    const items = await harness.behavior.callRpc("items", null);

    expect(items).toEqual(await listJson());
    expect(items).toMatchObject([{ id: "pint_q", text: "Which database?" }]);
  });

  it("keeps an interaction in the list after the RPC `open`", async () => {
    const { harness, state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
    await emit("interaction.pending", "thr_one");

    expect(await harness.behavior.callRpc("open", { itemId: "pint_q" })).toBeNull();

    expect((await listJson()).map((item) => item.id)).toEqual(["pint_q"]);
  });

  it("answers a command approval with the RPC `press`, and the item leaves", async () => {
    const { harness, state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(commandApproval("npm test", { id: "pint_c", threadId: "thr_one" }));
    await emit("interaction.pending", "thr_one");
    expect((await listJson())[0]).toMatchObject({
      buttons: ["Allow once", "Allow for session", "Deny"],
    });

    const result = await harness.behavior.callRpc("press", { itemId: "pint_c", buttonNumber: 2 });

    expect(result).toEqual({ status: "done" });
    expect(harness.sdk.callsTo("threads.interactions.resolve")).toEqual([
      [{ threadId: "thr_one", interactionId: "pint_c", resolution: { decision: "deny" } }],
    ]);
    expect(await listJson()).toEqual([]);
  });

  it("returns bb's error from the RPC `press`, and keeps the item", async () => {
    const { harness, state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    const interaction = commandApproval("npm test", { id: "pint_c", threadId: "thr_one" });
    state.interactions.push(interaction);
    await emit("interaction.pending", "thr_one");
    // Answered on another surface; bb sent no event yet.
    interaction.status = "resolved";

    const result = await harness.behavior.callRpc("press", { itemId: "pint_c", buttonNumber: 0 });

    expect(result).toEqual({ status: "error", message: "Interaction already resolved" });
    expect((await listJson()).map((item) => item.id)).toEqual(["pint_c"]);
  });

  describe("the tool call of an approval, from the timeline", () => {
    it("shows bb's title for a tool approval, and the label and title for a file change", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.startToolCall("thr_one", { id: "call_grep", label: "Searching files", title: "TODO" });
      state.startToolCall("thr_one", { id: "call_write", label: "Writing file", title: "notes.md" });
      state.interactions.push(
        permissionApproval("Grep", { threadId: "thr_one", itemId: "call_grep", createdAt: 1 }),
        fileChangeApproval({ threadId: "thr_one", itemId: "call_write", createdAt: 2 }),
      );

      await emit("interaction.pending", "thr_one");

      expect((await listJson()).map((item) => item.text)).toEqual([
        "Grep  TODO",
        "Writing file  notes.md",
      ]);
    });

    it("skips bb's own item of a file change approval, which has no presentation", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      // The provider's tool call, then the item that bb's server writes with the same ID.
      state.startToolCall("thr_one", { id: "call_write", label: "Writing file", title: "notes.md" });
      state.startToolCall("thr_one", { id: "call_write", type: "fileChange" });
      state.interactions.push(fileChangeApproval({ threadId: "thr_one", itemId: "call_write" }));

      await emit("interaction.pending", "thr_one");

      expect((await listJson()).map((item) => item.text)).toEqual(["Writing file  notes.md"]);
    });

    it("reads earlier pages of the timeline until it finds the tool call", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.startToolCall("thr_one", { id: "call_grep", label: "Searching files", title: "TODO" });
      for (let index = 0; index < 250; index++) {
        state.startToolCall("thr_one", { id: `call_other_${index}`, label: "Reading file" });
      }
      state.interactions.push(permissionApproval("Grep", { threadId: "thr_one", itemId: "call_grep" }));

      await emit("interaction.pending", "thr_one");

      expect((await listJson()).map((item) => item.text)).toEqual(["Grep  TODO"]);
    });

    it("shows the fallback text when the tool call has no presentation", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.startToolCall("thr_one", { id: "call_write" });
      state.interactions.push(fileChangeApproval({ threadId: "thr_one", itemId: "call_write" }));

      await emit("interaction.pending", "thr_one");

      expect((await listJson()).map((item) => item.text)).toEqual(["Edit files"]);
    });

    it("shows the tool name with its buttons when bb fails to read the timeline", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.interactions.push(permissionApproval("Grep", { threadId: "thr_one", itemId: "call_grep" }));
      state.timeline.failing = true;

      await emit("interaction.pending", "thr_one");

      expect(await listJson()).toMatchObject([{ text: "Grep", buttons: ["Allow once", "Allow for session", "Deny"] }]);
    });

    it("keeps the text of a tool call that it found, when a later read of the timeline fails", async () => {
      const { state, listJson, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.startToolCall("thr_one", { id: "call_grep", label: "Searching files", title: "TODO" });
      state.interactions.push(permissionApproval("Grep", { threadId: "thr_one", itemId: "call_grep" }));
      await emit("interaction.pending", "thr_one");

      state.timeline.failing = true;
      await emit("experimental_thread.events", "thr_one");

      expect((await listJson()).map((item) => item.text)).toEqual(["Grep  TODO"]);
    });

    it("does not read the timeline of a thread with no tool or file-change approval", async () => {
      const { harness, state, emit } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      state.interactions.push(
        question(["Which database?"], { threadId: "thr_one" }),
        commandApproval("npm test", { threadId: "thr_one" }),
      );

      await emit("interaction.pending", "thr_one");

      expect(harness.sdk.callsTo("threads.events.list")).toEqual([]);
    });
  });

  it("publishes the full list on one realtime channel at each change", async () => {
    const { harness, state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.threads.set("thr_two", { id: "thr_two", title: "Fix the docs" });
    const first = question(["Which database?"], { id: "pint_q", threadId: "thr_one" });
    state.interactions.push(first);
    await emit("interaction.pending", "thr_one");
    state.interactions.push(commandApproval("npm test", { id: "pint_c", threadId: "thr_two" }));
    await emit("interaction.pending", "thr_two");
    const fullList = await listJson();
    first.status = "resolved";
    await emit("experimental_thread.events", "thr_one");

    const signals = harness.inspection.realtimeSignals;
    expect(signals.map((signal) => signal.channel)).toEqual([LIST_CHANNEL, LIST_CHANNEL, LIST_CHANNEL]);
    expect(signals[1]?.payload).toEqual(fullList);
    expect(signals[2]?.payload).toEqual(await listJson());
  });

  it("registers the command `bb waiting`", async () => {
    const { harness } = await loadPlugin();

    expect(harness.registrations.cli?.name).toBe("waiting");
  });

  it("says that nothing waits when the list is empty", async () => {
    const { harness, start } = await loadPlugin();
    await start();

    const result = await harness.behavior.runCli(["list"]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("Nothing waits for you.");
  });

  it("prints [] with --json when the list is empty", async () => {
    const { listJson, start } = await loadPlugin();
    await start();

    expect(await listJson()).toEqual([]);
  });

  it("shows an interaction after bb sends interaction.pending", async () => {
    const { state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(
      question(["Which database?"], {
        id: "pint_q",
        threadId: "thr_one",
        createdAt: Date.UTC(2026, 11, 20, 12, 0),
      }),
    );

    await emit("interaction.pending", "thr_one");

    expect(await listJson()).toEqual([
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

  it("removes the item after the answer, on experimental_thread.events", async () => {
    const { state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    const interaction = question(["Which database?"], { threadId: "thr_one" });
    state.interactions.push(interaction);
    await emit("interaction.pending", "thr_one");
    expect(await listJson()).toHaveLength(1);

    interaction.status = "resolved";
    await emit("experimental_thread.events", "thr_one");

    expect(await listJson()).toEqual([]);
  });

  it("makes an Interrupted notice when bb interrupts a question, and keeps it across a reload", async () => {
    const state = createBbState();
    const { harness, listJson, emit } = await loadPlugin(state);
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    const interaction = question(["Which database?"], { id: "pint_q", threadId: "thr_one" });
    state.interactions.push(interaction);
    await emit("interaction.pending", "thr_one");

    // bb 0.52.0 sets `resolvedAt` at each end (`updatePendingInteractionTerminalState`).
    Object.assign(interaction, {
      status: "interrupted",
      statusReason: "Host daemon restarted while awaiting user interaction",
      resolvedAt: Date.UTC(2026, 11, 21, 9, 5),
    });
    await emit("experimental_thread.events", "thr_one");

    const interrupted = {
      kind: "Interrupted",
      text: "Which database?",
      since: "2026-12-21T09:05:00.000Z",
    };
    expect(await listJson()).toMatchObject([interrupted]);
    expect(harness.sdk.callsTo("threads.interactions.get")).toEqual([
      [{ threadId: "thr_one", interactionId: "pint_q" }],
    ]);

    const reloaded = (await harness.lifecycle.reload(plugin)).harness;
    dispose = () => reloaded.lifecycle.dispose();
    await reloaded.runService("start-sync").done;
    const result = await reloaded.behavior.runCli(["list", "--json"]);
    expect(JSON.parse(result.stdout)).toMatchObject([interrupted]);
  });

  it("keeps an answered row in plugin storage, and makes a notice when bb could not send the answer (gap 08)", async () => {
    const state = createBbState();
    const { harness, listJson, emit } = await loadPlugin(state);
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    const interaction = commandApproval("npm test", { id: "pint_c", threadId: "thr_one" });
    state.interactions.push(interaction);
    await emit("interaction.pending", "thr_one");

    // bb sets `resolving` first for each answer.
    interaction.status = "resolving";
    await emit("experimental_thread.events", "thr_one");
    expect(await listJson()).toEqual([]);

    const reloaded = (await harness.lifecycle.reload(plugin)).harness;
    dispose = () => reloaded.lifecycle.dispose();
    Object.assign(interaction, {
      status: "interrupted",
      statusReason: "Failed to deliver the answer: provider exited",
      resolvedAt: Date.UTC(2026, 11, 21, 9, 7),
    });
    await reloaded.runService("start-sync").done;

    const result = await reloaded.behavior.runCli(["list", "--json"]);
    expect(JSON.parse(result.stdout)).toMatchObject([
      { kind: "Interrupted", text: "npm test", since: "2026-12-21T09:07:00.000Z" },
    ]);
  });

  it("at the start, reads all threads of all projects, hidden and archived ones too", async () => {
    const { harness, state, listJson, start } = await loadPlugin();
    state.threads.set("thr_quiet", { id: "thr_quiet", title: "Nothing open" });
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(question(["Which database?"], { threadId: "thr_one" }));

    await start();

    const [args] = harness.sdk.callsTo("threads.list")[0] as [Record<string, unknown>];
    expect(args).toMatchObject({ includeHidden: true });
    expect(args).not.toHaveProperty("archived");
    expect(args).not.toHaveProperty("projectId");
    expect((await listJson()).map((item) => item.threadTitle)).toEqual(["Add the sync"]);
    // Only the thread with an open interaction is read.
    expect(harness.sdk.callsTo("threads.interactions.list")).toEqual([[{ threadId: "thr_one" }]]);
  });

  it("at the start, reads every page of threads", async () => {
    const { state, listJson, start } = await loadPlugin();
    for (let index = 0; index < 450; index++) {
      state.threads.set(`thr_${index}`, { id: `thr_${index}`, title: `Thread ${index}` });
    }
    state.interactions.push(question(["Last?"], { threadId: "thr_449" }));

    await start();

    expect((await listJson()).map((item) => item.threadTitle)).toEqual(["Thread 449"]);
  });

  it("shows the parent thread of a child thread, and bb's fallback title", async () => {
    const { state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_parent", { id: "thr_parent", title: "Build the list" });
    state.threads.set("thr_child", {
      id: "thr_child",
      title: null,
      titleFallback: "Write the sync",
      parentThreadId: "thr_parent",
    });
    state.interactions.push(question(["Which database?"], { threadId: "thr_child" }));

    await emit("interaction.pending", "thr_child");

    expect(await listJson()).toMatchObject([
      { threadTitle: "Write the sync", parentThreadTitle: "Build the list" },
    ]);
  });

  it("removes the items of a thread when bb finds no thread (HTTP 404)", async () => {
    const { state, listJson, emit } = await loadPlugin();
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(question(["Which database?"], { threadId: "thr_one" }));
    await emit("interaction.pending", "thr_one");
    expect(await listJson()).toHaveLength(1);
    const thread = state.sdk.threads.get({ threadId: "thr_one" });

    state.threads.delete("thr_one");
    // bb still sends the event with the thread it had.
    state.sdk.threads.get = () => thread;
    await emit("experimental_thread.events", "thr_one");

    expect(await listJson()).toEqual([]);
  });

  it("keeps the items in plugin storage across a reload", async () => {
    const state = createBbState();
    const { harness, emit } = await loadPlugin(state);
    state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
    state.interactions.push(question(["Which database?"], { id: "pint_q", threadId: "thr_one" }));
    await emit("interaction.pending", "thr_one");

    const reloaded = (await harness.lifecycle.reload(plugin)).harness;
    dispose = () => reloaded.lifecycle.dispose();
    await reloaded.runService("start-sync").done;

    const result = await reloaded.behavior.runCli(["list", "--json"]);
    expect(JSON.parse(result.stdout).map((item: { id: string }) => item.id)).toEqual(["pint_q"]);
  });

  it("prints each item on two lines: the project, the thread and the age; then the kind and the text", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 12, 4, 30));
    const { harness, state, emit } = await loadPlugin();
    state.threads.set("thr_parent", { id: "thr_parent", title: "Build the list" });
    state.threads.set("thr_child", {
      id: "thr_child",
      title: "Write the sync",
      parentThreadId: "thr_parent",
    });
    state.threads.set("thr_two", { id: "thr_two", title: "Fix the docs" });
    state.interactions.push(
      commandApproval("npm test -- --watch", {
        threadId: "thr_child",
        createdAt: Date.UTC(2026, 11, 20, 12, 0),
      }),
      question(["Which database?"], {
        threadId: "thr_two",
        createdAt: Date.UTC(2026, 11, 20, 10, 0),
      }),
    );
    await emit("interaction.pending", "thr_child");
    await emit("interaction.pending", "thr_two");

    const result = await harness.behavior.runCli(["list"]);

    expect(result.stdout).toBe(
      [
        "bb-weaver  Fix the docs  2h",
        "Question       Which database?",
        "",
        "bb-weaver  Build the list › Write the sync  4m",
        "Approval       npm test -- --watch",
      ].join("\n"),
    );
  });

  describe("the tool make_notice", () => {
    /** The tool as the plugin registered it. */
    const makeNotice = (harness: Awaited<ReturnType<typeof loadPlugin>>["harness"]) => {
      const tool = harness.registrations.agentTools.find((each) => each.name === "make_notice");
      if (!tool) throw new Error("The plugin registers no tool make_notice.");
      return tool;
    };

    it("has one required field, summary", async () => {
      const { harness } = await loadPlugin();

      const schema = makeNotice(harness).inputSchema as {
        properties: Record<string, unknown>;
        required: string[];
      };

      expect(Object.keys(schema.properties)).toEqual(["summary"]);
      expect(schema.required).toEqual(["summary"]);
      await expect(harness.behavior.callAgentTool("make_notice", {})).rejects.toThrow();
    });

    it("tells the agent what a notice is, when to call it, and when not to", async () => {
      const { harness } = await loadPlugin();

      const { description } = makeNotice(harness);

      expect(description).toMatch(/waiting list/);
      expect(description).toMatch(/finished a task/);
      expect(description).toMatch(/short chat reply/);
      expect(description).toMatch(/ask .*question/);
      expect(description).toMatch(/child thread that works for its parent agent/);
    });

    it("is given to every thread, also a child thread", async () => {
      const { harness } = await loadPlugin();

      for (const parentThreadId of [null, "thr_parent"]) {
        const context = makePluginAgentConfigurationContext({ thread: { parentThreadId } });
        const { tools } = await harness.behavior.resolveAgentConfiguration(context);
        expect(tools.map((tool) => tool.name)).toContain("make_notice");
      }
    });

    it("makes a notice of the thread of the call, and returns at once", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.UTC(2026, 11, 21, 9, 30));
      const { harness, state, listJson } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });

      const result = await harness.behavior.callAgentTool(
        "make_notice",
        { summary: "The sync is done; all tests pass." },
        { threadId: "thr_one" },
      );

      expect(result).toMatch(/waiting list/);
      // The tool opens no form: a form would detach the call, and bb would
      // start a new turn with its result.
      expect(harness.inspection.pendingInteractions).toEqual([]);
      expect(await listJson()).toEqual([
        {
          id: expect.any(String),
          threadId: "thr_one",
          project: "bb-weaver",
          threadTitle: "Add the sync",
          parentThreadTitle: null,
          kind: "Notice",
          since: "2026-12-21T09:30:00.000Z",
          text: "The sync is done; all tests pass.",
          buttons: [],
        },
      ]);
    });

    it("never starts a turn: it only reads bb", async () => {
      const { harness, state } = await loadPlugin();
      state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });

      await harness.behavior.callAgentTool(
        "make_notice",
        { summary: "Done." },
        { threadId: "thr_one" },
      );

      const reads = [
        "threads.get",
        "threads.list",
        "threads.interactions.list",
        "threads.events.list",
        "projects.get",
      ];
      expect(harness.sdk.calls.map((call) => call.path).filter((path) => !reads.includes(path)))
        .toEqual([]);
    });
  });

  describe("notices", () => {
    async function withNotice() {
      const loaded = await loadPlugin();
      loaded.state.threads.set("thr_one", { id: "thr_one", title: "Add the sync" });
      await loaded.harness.behavior.callAgentTool(
        "make_notice",
        { summary: "The sync is done." },
        { threadId: "thr_one" },
      );
      const [notice] = await loaded.listJson();
      if (!notice) throw new Error("make_notice made no notice.");
      return { ...loaded, noticeId: notice.id as string };
    }

    it("the RPC clear removes the notice", async () => {
      const { harness, listJson, noticeId } = await withNotice();

      expect(await harness.behavior.callRpc("clear", { itemId: noticeId })).toBeNull();

      expect(await listJson()).toEqual([]);
    });

    it("the RPC open removes the notice", async () => {
      const { harness, listJson, noticeId } = await withNotice();

      await harness.behavior.callRpc("open", { itemId: noticeId });

      expect(await listJson()).toEqual([]);
    });

    it("bb waiting clear <item-id> removes the notice, with --json output", async () => {
      const { harness, listJson, noticeId } = await withNotice();

      const result = await harness.behavior.runCli(["clear", noticeId, "--json"]);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({ itemId: noticeId, cleared: true });
      expect(await listJson()).toEqual([]);
    });

    it("bb waiting clear says so when the item is not a notice", async () => {
      const { harness, listJson } = await withNotice();

      const result = await harness.behavior.runCli(["clear", "pint_q"]);

      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toMatch(/pint_q/);
      expect(await listJson()).toHaveLength(1);
    });

    it("a new turn of the thread removes the notice (thread.active)", async () => {
      const { listJson, emit } = await withNotice();

      await emit("thread.active", "thr_one");

      expect(await listJson()).toEqual([]);
    });

    it("keeps the notice in plugin storage across a reload", async () => {
      const { harness, noticeId } = await withNotice();

      const reloaded = (await harness.lifecycle.reload(plugin)).harness;
      dispose = () => reloaded.lifecycle.dispose();
      await reloaded.runService("start-sync").done;

      const result = await reloaded.behavior.runCli(["list", "--json"]);
      expect(JSON.parse(result.stdout)).toMatchObject([
        { id: noticeId, kind: "Notice", text: "The sync is done." },
      ]);
    });

    describe("after a reload, it reads the last turn of the thread from the timeline", () => {
      const AT_NOTICE = Date.UTC(2026, 11, 21, 9, 30);

      async function reloadAfterTurn(parentToolCallId?: string) {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(AT_NOTICE);
        const { harness, state } = await withNotice();
        state.startTurn("thr_one", AT_NOTICE + 60_000, parentToolCallId);

        const reloaded = (await harness.lifecycle.reload(plugin)).harness;
        dispose = () => reloaded.lifecycle.dispose();
        await reloaded.runService("start-sync").done;
        const result = await reloaded.behavior.runCli(["list", "--json"]);
        return (JSON.parse(result.stdout) as Array<{ text: string }>).map((item) => item.text);
      }

      it("removes the notice when a turn started after it", async () => {
        expect(await reloadAfterTurn()).toEqual([]);
      });

      it("keeps the notice when only a subagent started a turn after it", async () => {
        expect(await reloadAfterTurn("call_subagent")).toEqual(["The sync is done."]);
      });
    });

    it("prints a notice in bb waiting list", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.UTC(2026, 11, 21, 9, 30));
      const { harness } = await withNotice();

      const result = await harness.behavior.runCli(["list"]);

      expect(result.stdout).toBe(
        ["bb-weaver  Add the sync  now", "Notice         The sync is done."].join("\n"),
      );
    });
  });
});
