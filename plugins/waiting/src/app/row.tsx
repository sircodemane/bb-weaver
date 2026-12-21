import {
  experimental_Icon as Icon,
  experimental_ThreadContextCardRow as ThreadContextCardRow,
  experimental_useAppPanel,
  experimental_usePanelTabs,
  experimental_usePluginId,
  type ExperimentalThreadContextCardProps,
  type ExperimentalThreadContextSegmentInput,
  type ExperimentalThreadContextSegmentProps,
} from "@get-bb/plugin-sdk/app";
import { useCount } from "./count.js";
import { useInsideList } from "./inside-list.js";
import { ICON, TITLE, WAITING_TAB } from "./names.js";

/**
 * A click on the row opens the list in the side panel of the thread, in the
 * tab "Waiting for you". A second click closes the tab
 * (design/interaction-list.md, "On a thread screen").
 */
function useToggleTab(): () => void {
  const panel = experimental_useAppPanel();
  const panelTabs = experimental_usePanelTabs();
  const pluginId = experimental_usePluginId();
  const open = panelTabs.tabs.find(
    (tab) =>
      tab.detail.kind === "plugin" &&
      tab.detail.pluginId === pluginId &&
      tab.detail.tab.id === WAITING_TAB.id,
  );
  const showing = open !== undefined && panelTabs.open && panelTabs.selectedKey === open.key;
  return () => {
    if (showing) panel.closeTab(open.key);
    else panel.openTab({ tab: WAITING_TAB, title: TITLE });
  };
}

/**
 * The row shows only when the list has items, and never in the expanded chat
 * of an item (see `InsideList`). bb asks for each thread.
 */
export function useRowVisible(_input: ExperimentalThreadContextSegmentInput): boolean {
  const insideList = useInsideList();
  const count = useCount();
  return !insideList && count > 0;
}

/**
 * The row in the context row above the message box: in a narrow pane, and
 * in a thread that shows inside a panel. bb hides it with `useRowVisible`.
 * In the expanded chat of an item, it also draws nothing itself.
 */
export function WaitingBannerRow(_props: ExperimentalThreadContextSegmentProps) {
  const insideList = useInsideList();
  const count = useCount();
  const toggle = useToggleTab();
  if (insideList) return null;
  return (
    <button
      type="button"
      className="flex min-w-0 items-center gap-1.5 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={toggle}
    >
      <Icon name={ICON} className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{TITLE}</span>
      <span className="shrink-0 tabular-nums text-foreground">{count}</span>
    </button>
  );
}

/**
 * The row in the thread context card, in a wide pane. It does not show when
 * the list is empty, nor in the expanded chat of an item.
 */
export function WaitingCardRow(_props: ExperimentalThreadContextCardProps) {
  const insideList = useInsideList();
  const count = useCount();
  const toggle = useToggleTab();
  if (insideList || count === 0) return null;
  return (
    <ThreadContextCardRow
      icon={ICON}
      label={TITLE}
      trailing={<span className="tabular-nums">{count}</span>}
      onClick={toggle}
    />
  );
}
