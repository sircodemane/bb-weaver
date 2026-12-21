import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { LIST_CHANNEL } from "./channel.js";
import type { List } from "./list.js";

/**
 * The realtime publisher (design/interaction-list.md, "The other adapters"):
 * on each `onChange`, it sends the full list of items to each connected
 * window. bb does not keep the signal, so a window that reconnects reads the
 * items again with the RPC `items`.
 */
export function publishChanges(bb: BbPluginApi, list: List): void {
  list.onChange((items) => bb.realtime.publish(LIST_CHANNEL, items));
}
