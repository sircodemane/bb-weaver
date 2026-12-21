// weaver-waiting, the app part (design/interaction-list.md, "Where the list
// shows" and "The app part"). The entry only registers the parts.
import {
  definePluginApp,
  type ExperimentalThreadActionTabProps,
  type PluginNavPanelProps,
} from "@get-bb/plugin-sdk/app";
import { useCountBadge } from "./src/app/count.js";
import { ListView } from "./src/app/list-view.js";
import { ICON, TITLE, WAITING_ID, WAITING_TAB } from "./src/app/names.js";
import { useRowVisible, WaitingBannerRow, WaitingCardRow } from "./src/app/row.js";

export default definePluginApp((app) => {
  app.slots.navPanel({
    id: WAITING_ID,
    title: TITLE,
    icon: ICON,
    path: WAITING_ID,
    component: WaitingPage,
    experimental_useBadge: useCountBadge,
  });

  app.slots.experimental_tab({
    ...WAITING_TAB,
    title: TITLE,
    icon: ICON,
    component: WaitingTab,
    layout: "flush",
  });

  app.slots.experimental_threadContextItem({
    id: WAITING_ID,
    title: TITLE,
    // Above the rows that bb puts in the card: bb's first group is "1_thread".
    group: "0_waiting",
    card: { row: WaitingCardRow },
    banner: { summary: WaitingBannerRow, useVisible: useRowVisible },
  });
});

/** The list as a page. No thread is on the screen. */
function WaitingPage(_props: PluginNavPanelProps) {
  return <ListView thisThreadId={null} />;
}

/** The list in the side panel of a thread. The thread of the pane is on the screen. */
function WaitingTab({ threadId }: ExperimentalThreadActionTabProps) {
  return <ListView thisThreadId={threadId} />;
}
