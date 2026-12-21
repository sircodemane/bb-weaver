import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { KIND_LABELS, type Item } from "./item.js";
import type { List, PressResult } from "./list.js";

const itemSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  project: z.string(),
  threadTitle: z.string(),
  parentThreadTitle: z.string().nullable(),
  kind: z.enum(KIND_LABELS),
  since: z.string(),
  text: z.string(),
  buttons: z.array(z.string()),
}) satisfies z.ZodType<Item>;

const pressResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done") }),
  z.object({ status: z.literal("error"), message: z.string() }),
]) satisfies z.ZodType<PressResult>;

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
  clear: {
    input: z.object({ itemId: z.string() }).strict(),
    output: z.null(),
  },
  // The app gives only the place of the button. The list finds its value.
  press: {
    input: z.object({ itemId: z.string(), buttonNumber: z.number().int().min(0) }).strict(),
    output: pressResultSchema,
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
    // A notice that already left is no error: the list the app gets next
    // shows that it is gone.
    async clear({ itemId }) {
      await list.clear(itemId);
      return null;
    },
    press: ({ itemId, buttonNumber }) => list.press(itemId, buttonNumber),
  });
}
