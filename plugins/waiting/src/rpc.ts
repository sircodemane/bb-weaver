import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { KIND_LABELS, type Item } from "./item.js";
import type { List } from "./list.js";

const itemSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  project: z.string(),
  threadTitle: z.string(),
  parentThreadTitle: z.string().nullable(),
  kind: z.enum(KIND_LABELS),
  since: z.string(),
  text: z.string(),
}) satisfies z.ZodType<Item>;

/**
 * The RPC for the app part (design/interaction-list.md, "The other
 * adapters"). The app imports only the type of this contract.
 */
export const rpcContract = defineRpcContract({
  items: {
    input: z.null(),
    output: z.array(itemSchema),
  },
  open: {
    input: z.object({ itemId: z.string() }).strict(),
    output: z.null(),
  },
});

/** The RPC adapter: each method calls the same call of the list. */
export function registerRpc(bb: BbPluginApi, list: List): void {
  bb.rpc.register(rpcContract, {
    items: () => list.items(),
    async open({ itemId }) {
      await list.open(itemId);
      return null;
    },
  });
}
