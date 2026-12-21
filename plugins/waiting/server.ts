// weaver-waiting: the interaction list (design/interaction-list.md in bb-weaver-design).
//
// The factory only wires the parts: the real adapters at the two internal
// seams (bb and storage), the list, and the thin adapters around the list.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createBbAdapter } from "./src/bb/bb-adapter.js";
import { waitingCli } from "./src/cli.js";
import { createList } from "./src/list.js";
import { publishChanges } from "./src/realtime.js";
import { registerRpc } from "./src/rpc.js";
import { createSqliteStore } from "./src/store/store.js";
import { registerMakeNotice } from "./src/tool.js";

export default async function plugin(bb: BbPluginApi) {
  const list = createList({
    bb: createBbAdapter(bb),
    store: createSqliteStore(bb),
  });

  bb.cli.register(waitingCli(list));
  registerMakeNotice(bb, list);
  registerRpc(bb, list);
  publishChanges(bb, list);
}
