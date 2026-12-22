// @vitest-environment jsdom
import type { ExperimentalThreadActionTabProps } from "@get-bb/plugin-sdk/app";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InsideList } from "./src/app/inside-list.js";
import { LIST_CHANNEL } from "./src/channel.js";
import type { Item } from "./src/item.js";

const app = await loadPluginApp(() => import("./app.js"));

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: "pint_q",
    threadId: "thr_one",
    project: "bb-weaver",
    threadTitle: "Add the sync",
    parentThreadTitle: null,
    kind: "Question",
    since: "2026-12-20T12:00:00.000Z",
    text: "Which database?",
    buttons: [],
    ...overrides,
  };
}

/** The item of a command approval, as the list gives it. */
function commandItem(command: string, overrides: Partial<Item> = {}): Item {
  const [first = ""] = command.split("\n");
  return item({
    id: "pint_c",
    kind: "Approval",
    text: first === command ? command : `${first}…`,
    buttons: ["Allow once", "Allow for session", "Deny"],
    ...overrides,
  });
}

/** The navigation page: the list as a page, and its entry. */
const page = () => {
  const registration = app.navPanels[0];
  if (!registration) throw new Error("The plugin registers no navPanel.");
  return registration;
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the page Waiting for you", () => {
  it("shows the count and each item on two lines, the oldest first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 12, 4, 30));
    const items = [
      item({
        id: "pint_q",
        threadTitle: "Fix the docs",
        since: "2026-12-20T10:00:00.000Z",
      }),
      item({
        id: "pint_c",
        threadId: "thr_child",
        threadTitle: "Write the sync",
        parentThreadTitle: "Build the list",
        kind: "Approval",
        since: "2026-12-20T12:00:00.000Z",
        text: "npm test -- --watch",
      }),
    ];

    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => items } });

    expect(await slot.findByRole("heading", { name: "Waiting for you · 2" })).toBeTruthy();
    const rows = slot.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/bb-weaver.*Fix the docs.*2h.*Question.*Which database\?/),
      expect.stringMatching(
        /bb-weaver.*Build the list › Write the sync.*4m.*Approval.*npm test -- --watch/,
      ),
    ]);
    expect(slot.inspection.rpcCalls.map((call) => call.method)).toEqual(["items"]);
  });

  it("takes each new list from the realtime channel", async () => {
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [item()] } });
    await slot.findByRole("heading", { name: "Waiting for you · 1" });

    await slot.behavior.emitRealtime(LIST_CHANNEL, [
      item(),
      item({ id: "pint_c", kind: "Approval", text: "npm test" }),
    ]);

    expect(slot.getByRole("heading", { name: "Waiting for you · 2" })).toBeTruthy();
    await slot.behavior.emitRealtime(LIST_CHANNEL, []);
    expect(slot.getByRole("heading", { name: "Waiting for you · 0" })).toBeTruthy();
    expect(slot.getByText("Nothing waits for you.")).toBeTruthy();
    expect(slot.inspection.rpcCalls.map((call) => call.method)).toEqual(["items"]);
  });

  it("reads the items again after a reconnect", async () => {
    let onServer = [item()];
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => onServer } });
    await slot.findByRole("heading", { name: "Waiting for you · 1" });

    await slot.behavior.setRealtimeConnectionState("reconnecting");
    // A signal that bb sent while the window was disconnected is lost.
    onServer = [];
    await slot.behavior.setRealtimeConnectionState("connected");

    expect(await slot.findByRole("heading", { name: "Waiting for you · 0" })).toBeTruthy();
    expect(slot.inspection.rpcCalls.map((call) => call.method)).toEqual(["items", "items"]);
  });

  it("Open shows the thread of the item and calls the RPC open", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [item({ id: "pint_q", threadId: "thr_one" })], open: () => null } },
    );

    (await slot.findByRole("button", { name: "Open Add the sync" })).click();

    expect(slot.inspection.navigateCalls).toEqual([
      expect.objectContaining({ method: "toThread", threadId: "thr_one" }),
    ]);
    await vi.waitFor(() =>
      expect(slot.inspection.rpcCalls.at(-1)).toMatchObject({
        method: "open",
        input: { itemId: "pint_q" },
      }),
    );
  });
});

describe("Expand on an item of the list Waiting for you", () => {
  /** The chat of a thread, as bb draws it in an expanded item. */
  const chats = (slot: { queryAllByTestId(id: string): HTMLElement[] }) =>
    slot.queryAllByTestId("bb-thread-chat").map((chat) => chat.dataset.threadId);

  it("shows bb's chat of the thread of the item, inside the item", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [item({ threadId: "thr_one", threadTitle: "Add the sync" })] } },
    );

    const expand = await slot.findByRole("button", { name: "Expand Add the sync" });
    expect(chats(slot)).toEqual([]);
    expand.click();

    await vi.waitFor(() => expect(chats(slot)).toEqual(["thr_one"]));
    const [only] = slot.getAllByRole("listitem");
    expect(only?.querySelector("[data-testid=bb-thread-chat]")).toBeTruthy();
    expect(expand.textContent).toBe("Collapse");
    expect(expand.getAttribute("aria-label")).toBe("Collapse Add the sync");
    expect(expand.getAttribute("aria-expanded")).toBe("true");
  });

  it("expands one item at a time: expanding an item closes the expanded item", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      {
        rpc: {
          items: () => [
            item({ id: "pint_q", threadId: "thr_one", threadTitle: "Add the sync" }),
            item({ id: "pint_c", threadId: "thr_two", threadTitle: "Fix the docs" }),
          ],
        },
      },
    );

    (await slot.findByRole("button", { name: "Expand Add the sync" })).click();
    await vi.waitFor(() => expect(chats(slot)).toEqual(["thr_one"]));
    slot.getByRole("button", { name: "Expand Fix the docs" }).click();

    await vi.waitFor(() => expect(chats(slot)).toEqual(["thr_two"]));
    expect(
      slot.getByRole("button", { name: "Expand Add the sync" }).getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("closes the expanded item at a second click, on Collapse", async () => {
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [item()] } });

    (await slot.findByRole("button", { name: "Expand Add the sync" })).click();
    await vi.waitFor(() => expect(chats(slot)).toEqual(["thr_one"]));
    slot.getByRole("button", { name: "Collapse Add the sync" }).click();

    await vi.waitFor(() => expect(chats(slot)).toEqual([]));
    const button = slot.getByRole("button", { name: "Expand Add the sync" });
    expect(button.textContent).toBe("Expand");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the expanded item when the item leaves the list", async () => {
    const answered = item({ id: "pint_q", threadId: "thr_one", threadTitle: "Add the sync" });
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [answered] } });
    (await slot.findByRole("button", { name: "Expand Add the sync" })).click();
    await vi.waitFor(() => expect(chats(slot)).toEqual(["thr_one"]));

    await slot.behavior.emitRealtime(LIST_CHANNEL, []);
    expect(chats(slot)).toEqual([]);
    // The item does not open again if bb sends it back later.
    await slot.behavior.emitRealtime(LIST_CHANNEL, [answered]);

    expect(chats(slot)).toEqual([]);
  });

  it("does not expand an item of the thread on the screen, which already shows its forms", async () => {
    const slot = renderSlot(
      tab(),
      { threadId: "thr_here", environment: null, params: null },
      {
        rpc: {
          items: () => [
            item({ id: "pint_here", threadId: "thr_here", threadTitle: "This one" }),
            item({ id: "pint_other", threadId: "thr_other", threadTitle: "Another one" }),
          ],
        },
      },
    );

    expect(await slot.findByRole("button", { name: "Expand Another one" })).toBeTruthy();
    expect(slot.queryByRole("button", { name: "Expand This one" })).toBeNull();
    expect(slot.getByRole("button", { name: "Open This one" })).toBeTruthy();
  });
});

describe("the buttons of an input request with list data", () => {
  it("shows the buttons of the plugin, also two with the same label, and a click sends its place", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const request = item({
      id: "pint_r",
      kind: "Input request",
      text: "Merge the docs branch into main?",
      buttons: ["Merge", "Merge", "Reject"],
    });
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [request], press: () => ({ status: "done" }) } },
    );

    const merges = await slot.findAllByRole("button", { name: "Merge Add the sync" });
    expect(merges).toHaveLength(2);
    expect(slot.getByRole("button", { name: "Reject Add the sync" })).toBeTruthy();
    // The list has no Cancel button of its own.
    expect(slot.queryByRole("button", { name: /Cancel/ })).toBeNull();
    merges[1]?.click();

    await vi.waitFor(() =>
      expect(slot.inspection.rpcCalls.at(-1)).toMatchObject({
        method: "press",
        input: { itemId: "pint_r", buttonNumber: 1 },
      }),
    );
    // No warning of React: each button has its own key, also with the same label.
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe("the decision buttons of a command approval", () => {
  it("shows one button for each decision, and a click sends it at once with its place", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      {
        rpc: {
          items: () => [commandItem("npm test", { buttons: ["Allow once", "Deny"] })],
          press: () => ({ status: "done" }),
        },
      },
    );

    const deny = await slot.findByRole("button", { name: "Deny Add the sync" });
    expect(slot.getByRole("button", { name: "Allow once Add the sync" }).textContent).toBe(
      "Allow once",
    );
    expect(slot.queryByRole("button", { name: /Allow for session/ })).toBeNull();
    deny.click();

    await vi.waitFor(() =>
      expect(slot.inspection.rpcCalls.at(-1)).toMatchObject({
        method: "press",
        input: { itemId: "pint_c", buttonNumber: 1 },
      }),
    );
    expect(slot.queryByRole("alert")).toBeNull();
  });

  it("keeps the item and shows the error when bb refuses the answer", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      {
        rpc: {
          items: () => [commandItem("npm test")],
          press: () => ({
            status: "error",
            message: "The interaction already has a different answer.",
          }),
        },
      },
    );

    (await slot.findByRole("button", { name: "Allow once Add the sync" })).click();

    const alert = await slot.findByRole("alert");
    expect(alert.textContent).toContain("The interaction already has a different answer.");
    expect(slot.getAllByRole("listitem")).toHaveLength(1);
  });

  it("shows the error when the RPC call itself fails", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      {
        rpc: {
          items: () => [commandItem("npm test")],
          press: () => {
            throw new Error("The plugin is not running.");
          },
        },
      },
    );

    (await slot.findByRole("button", { name: "Deny Add the sync" })).click();

    expect((await slot.findByRole("alert")).textContent).toContain("The plugin is not running.");
  });
});

describe("a notice in the list Waiting for you", () => {
  const notice = () =>
    item({
      id: "notice:thr_one",
      kind: "Notice",
      text: "The sync is done; all tests pass.",
    });

  it("shows the label Notice and the summary, with Expand, Open and Clear", async () => {
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [notice()] } });

    const [row] = await slot.findAllByRole("listitem");
    expect(row?.textContent).toMatch(/Notice.*The sync is done; all tests pass\./);
    expect(
      slot.getAllByRole("button").map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Clear Add the sync", "Expand Add the sync", "Open Add the sync"]);
  });

  it("Clear calls the RPC clear, not press", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [notice()], clear: () => null } },
    );

    (await slot.findByRole("button", { name: "Clear Add the sync" })).click();

    await vi.waitFor(() =>
      expect(slot.inspection.rpcCalls.map((call) => [call.method, call.input])).toEqual([
        ["items", null],
        ["clear", { itemId: "notice:thr_one" }],
      ]),
    );
    expect(slot.inspection.navigateCalls).toEqual([]);
  });

  it("Expand shows the chat of the thread, and calls no RPC: the notice stays", async () => {
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [notice()] } });

    (await slot.findByRole("button", { name: "Expand Add the sync" })).click();

    await vi.waitFor(() => expect(slot.queryAllByTestId("bb-thread-chat")).toHaveLength(1));
    expect(slot.inspection.rpcCalls.map((call) => call.method)).toEqual(["items"]);
  });

  it("gives Clear to an Interrupted notice too, and not to an interaction", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      {
        rpc: {
          items: () => [
            item({ id: "notice:thr_one", kind: "Interrupted", text: "npm test" }),
            item({ id: "pint_q", threadId: "thr_two", threadTitle: "Fix the docs" }),
          ],
        },
      },
    );

    expect(await slot.findByRole("button", { name: "Clear Add the sync" })).toBeTruthy();
    expect(slot.queryByRole("button", { name: "Clear Fix the docs" })).toBeNull();
  });
});

describe("a long text of an approval", () => {
  it("stays cut with …, with no Show all; Expand shows all of it, and the buttons show", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [commandItem("npm test \\\n  -- --watch")] } },
    );

    expect(await slot.findByText("npm test \\…")).toBeTruthy();

    expect(slot.queryByRole("button", { name: /Show all/ })).toBeNull();
    expect(slot.getByRole("button", { name: "Expand Add the sync" })).toBeTruthy();
    expect(slot.getByRole("button", { name: "Deny Add the sync" })).toBeTruthy();
  });

  it("has no decision buttons on an item that has none", async () => {
    const slot = renderSlot(page(), { subPath: "" }, { rpc: { items: () => [item()] } });

    await slot.findByRole("button", { name: "Open Add the sync" });

    expect(slot.queryByRole("button", { name: /Allow|Deny/ })).toBeNull();
  });
});

describe("the plugin in Extensions", () => {
  it("has the name Waiting for you, the same text as the tab and the header of the list", () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "package.json"), "utf8"));

    expect(pkg.bb.name).toBe("Waiting for you");
    expect(page().title).toBe(pkg.bb.name);
  });
});

describe("the entry Waiting for you in bb's navigation", () => {
  /** Draws what the badge hook of the entry returns, as bb's navigation does. */
  function Badge() {
    const useBadge = page().experimental_useBadge;
    if (!useBadge) throw new Error("The entry has no badge hook.");
    return <output>{JSON.stringify(useBadge())}</output>;
  }

  it("shows the count of the items", async () => {
    const slot = renderSlot(
      { component: Badge },
      {},
      { rpc: { items: () => [item(), item({ id: "pint_c" })] } },
    );

    expect(await slot.findByText(/"count":2/)).toBeTruthy();
    expect(JSON.parse(slot.getByRole("status").textContent ?? "")).toEqual({
      count: 2,
      label: "2 items wait for you",
    });
  });

  it("shows no count when the list is empty", async () => {
    const slot = renderSlot({ component: Badge }, {}, { rpc: { items: () => [item()] } });
    await slot.findByText(/"count":1/);

    await slot.behavior.emitRealtime(LIST_CHANNEL, []);

    expect(slot.getByRole("status").textContent).toBe("null");
  });
});

/** The tab "Waiting for you" in the side panel of a thread. */
const tab = () => {
  const registration = app.tabs.find((each) => each.id === "waiting");
  if (registration?.context.kind !== "thread") {
    throw new Error("The plugin registers no thread tab `waiting`.");
  }
  return registration as typeof registration & {
    component: ComponentType<ExperimentalThreadActionTabProps>;
  };
};

describe("the tab Waiting for you in the side panel of a thread", () => {
  it("is a thread tab with the name Waiting for you", () => {
    expect(tab()).toMatchObject({ context: { kind: "thread" }, title: "Waiting for you" });
  });

  it("keeps the items of the thread on the screen, with the mark this thread", async () => {
    const items = [
      item({ id: "pint_here", threadId: "thr_here", threadTitle: "This one" }),
      item({ id: "pint_other", threadId: "thr_other", threadTitle: "Another one" }),
    ];

    const slot = renderSlot(
      tab(),
      { threadId: "thr_here", environment: null, params: null },
      { rpc: { items: () => items } },
    );

    const [here, other] = await slot.findAllByRole("listitem");
    expect(here?.textContent).toMatch(/This one.*this thread/);
    expect(other?.textContent).toMatch(/Another one/);
    expect(other?.textContent).not.toMatch(/this thread/);
  });
});

describe("the page has no thread on the screen", () => {
  it("marks no item with this thread", async () => {
    const slot = renderSlot(
      page(),
      { subPath: "" },
      { rpc: { items: () => [item()] }, context: { threadId: "thr_one" } },
    );

    const [only] = await slot.findAllByRole("listitem");
    expect(only?.textContent).not.toMatch(/this thread/);
  });
});

/** The row "Waiting for you" on a thread screen: in the card, and in the context row. */
const row = () => {
  const registration = app.threadContextItems.find((each) => each.id === "waiting");
  if (!registration) throw new Error("The plugin registers no thread context item `waiting`.");
  return registration;
};

/** The side panel of the thread, with the tab of the list open and selected. */
const panelWithTheTab = {
  open: true,
  selectedKey: "tab-waiting",
  tabs: [
    {
      key: "tab-waiting",
      title: "Waiting for you",
      status: null,
      closable: true,
      detail: {
        kind: "plugin" as const,
        pluginId: "test-plugin",
        tab: { id: "waiting", context: { kind: "thread" as const }, availability: "action" as const },
        params: null,
      },
    },
  ],
};

const threadProps = { threadId: "thr_here", projectId: "prj_weaver", environment: null };

describe("the row Waiting for you in the thread context card", () => {
  const cardRow = () => {
    const card = row().card;
    if (card?.kind !== "row") throw new Error("The item has no card row.");
    return card;
  };

  it("is above the rows that bb puts in the card", () => {
    expect(row().group < "1_thread").toBe(true);
  });

  it("shows Waiting for you and the count", async () => {
    const slot = renderSlot(cardRow(), threadProps, {
      rpc: { items: () => [item(), item({ id: "pint_c" })] },
    });

    const button = await slot.findByRole("button", { name: /Waiting for you/ });
    expect(button.textContent).toMatch(/Waiting for you.*2/);
  });

  it("does not show when the list is empty", async () => {
    const slot = renderSlot(cardRow(), threadProps, { rpc: { items: () => [] } });
    await vi.waitFor(() => expect(slot.inspection.rpcCalls).toHaveLength(1));

    expect(slot.container.textContent).toBe("");
  });

  it("opens the list in a side-panel tab named Waiting for you", async () => {
    const slot = renderSlot(cardRow(), threadProps, {
      rpc: { items: () => [item()] },
      experimental_panel: { openTab: () => true },
    });

    (await slot.findByRole("button", { name: /Waiting for you/ })).click();

    expect(slot.inspection.experimental_panelCalls).toEqual([
      {
        method: "openTab",
        options: {
          tab: { id: "waiting", context: { kind: "thread" }, availability: "action" },
          title: "Waiting for you",
        },
      },
    ]);
  });

  it("closes the tab at a second click", async () => {
    const slot = renderSlot(cardRow(), threadProps, {
      rpc: { items: () => [item()] },
      experimental_panel: { closeTab: () => true },
      experimental_panelTabs: panelWithTheTab,
    });

    (await slot.findByRole("button", { name: /Waiting for you/ })).click();

    expect(slot.inspection.experimental_panelCalls).toEqual([
      { method: "closeTab", key: "tab-waiting" },
    ]);
  });

  it("selects the tab when it is open behind another tab", async () => {
    const slot = renderSlot(cardRow(), threadProps, {
      rpc: { items: () => [item()] },
      experimental_panel: { openTab: () => true },
      experimental_panelTabs: { ...panelWithTheTab, selectedKey: "tab-info" },
    });

    (await slot.findByRole("button", { name: /Waiting for you/ })).click();

    expect(slot.inspection.experimental_panelCalls.map((call) => call.method)).toEqual(["openTab"]);
  });
});

describe("the row Waiting for you in the context row above the message box", () => {
  const banner = () => {
    const part = row().banner;
    if (!part) throw new Error("The item has no banner part.");
    return part;
  };

  /** Draws what `useVisible` of the banner returns, as bb does for each thread. */
  function Visible() {
    const useVisible = banner().useVisible;
    if (!useVisible) throw new Error("The banner has no useVisible.");
    return <output>{String(useVisible(threadProps))}</output>;
  }

  const segmentProps = {
    ...threadProps,
    segments: [{ key: "test-plugin/waiting", pluginId: "test-plugin" }],
    isExpanded: false,
    onToggle: () => {},
    toggleRef: () => {},
    collapseRef: () => {},
  };

  it("shows when the list has items", async () => {
    const slot = renderSlot({ component: Visible }, {}, { rpc: { items: () => [item()] } });

    expect(await slot.findByText("true")).toBeTruthy();
  });

  it("is hidden when the list is empty", async () => {
    const slot = renderSlot({ component: Visible }, {}, { rpc: { items: () => [item()] } });
    await slot.findByText("true");

    await slot.behavior.emitRealtime(LIST_CHANNEL, []);

    expect(slot.getByRole("status").textContent).toBe("false");
  });

  it("shows Waiting for you and the count, and a click opens the tab", async () => {
    const slot = renderSlot({ component: banner().summary }, segmentProps, {
      rpc: { items: () => [item(), item({ id: "pint_c" }), item({ id: "pint_p" })] },
      experimental_panel: { openTab: () => true },
    });

    const button = await slot.findByRole("button", { name: /Waiting for you/ });
    expect(button.textContent).toMatch(/Waiting for you.*3/);
    button.click();

    expect(slot.inspection.experimental_panelCalls).toMatchObject([
      { method: "openTab", options: { tab: { id: "waiting" }, title: "Waiting for you" } },
    ]);
  });
});

describe("the row Waiting for you in the expanded chat of an item", () => {
  // bb draws the context row also in the chat of an expanded item, in the same
  // React tree. There the item view puts the context InsideList around it.
  const items = () => [item(), item({ id: "pint_c" })];

  it("is hidden in the context row", async () => {
    const useVisible = row().banner?.useVisible;
    if (!useVisible) throw new Error("The banner has no useVisible.");
    function Visible({ where }: { where: string }) {
      return <output aria-label={where}>{String(useVisible?.(threadProps))}</output>;
    }
    function VisibleOnTheThreadAndInsideTheList() {
      return (
        <>
          <Visible where="on the thread screen" />
          <InsideList>
            <Visible where="inside the list" />
          </InsideList>
        </>
      );
    }

    const slot = renderSlot(
      { component: VisibleOnTheThreadAndInsideTheList },
      {},
      { rpc: { items } },
    );
    // The list has arrived: the row shows on the thread screen.
    await vi.waitFor(() =>
      expect(slot.getByRole("status", { name: "on the thread screen" }).textContent).toBe("true"),
    );

    expect(slot.getByRole("status", { name: "inside the list" }).textContent).toBe("false");
  });

  it("draws nothing in the context row, nor in the card", async () => {
    const banner = row().banner;
    const card = row().card;
    if (!banner || card?.kind !== "row") throw new Error("The item has no banner or card row.");
    const Summary = banner.summary;
    const CardRow = card.component;
    function Rows() {
      return (
        <>
          <Summary
            {...threadProps}
            segments={[]}
            isExpanded={false}
            onToggle={() => {}}
            toggleRef={() => {}}
            collapseRef={() => {}}
          />
          <CardRow {...threadProps} />
        </>
      );
    }
    function RowsOnTheThreadAndInsideTheList() {
      return (
        <>
          <section aria-label="on the thread screen">
            <Rows />
          </section>
          <section aria-label="inside the list">
            <InsideList>
              <Rows />
            </InsideList>
          </section>
        </>
      );
    }

    const slot = renderSlot({ component: RowsOnTheThreadAndInsideTheList }, {}, { rpc: { items } });
    // The list has arrived: both rows show on the thread screen.
    await vi.waitFor(() =>
      expect(
        slot.getByRole("region", { name: "on the thread screen" }).querySelectorAll("button"),
      ).toHaveLength(2),
    );

    expect(slot.getByRole("region", { name: "inside the list" }).textContent).toBe("");
  });
});
