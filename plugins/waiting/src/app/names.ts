import type { ExperimentalTabReference } from "@get-bb/plugin-sdk/app";

/** The text of the entry, the page, the row and the tab. */
export const TITLE = "Waiting for you";

/** The icon of the entry, the page, the row and the tab: the branding icon of the plugin. */
export const ICON = "Hourglass";

/** The ID of the page, the tab and the thread context item. */
export const WAITING_ID = "waiting";

/**
 * The tab of the list in the side panel of a thread. It is an action tab, so
 * the person can close it: a second click on the row closes it
 * (design/interaction-list.md, "On a thread screen").
 */
export const WAITING_TAB = {
  id: WAITING_ID,
  context: { kind: "thread" },
  availability: "action",
} as const satisfies ExperimentalTabReference;
