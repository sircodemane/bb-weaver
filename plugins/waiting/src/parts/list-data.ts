import type { JsonValue } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { BbInteraction } from "../bb/bb-adapter.js";

/** One button of the list data: its label, and the answer that it sends. */
export interface ListButton {
  label: string;
  value: JsonValue;
}

/**
 * What the list takes from the list data of an input request
 * (design/interaction-list.md, "The seam for other plugins").
 */
export interface ListData {
  /** The text line of the item, or `null` for the title of the request. */
  text: string | null;
  /** The buttons in the item, in their order. */
  buttons: ListButton[];
}

/** The most buttons that list data can have. */
const MAX_BUTTONS = 4;

/**
 * The format of the list data, version 1 (design/interaction-list.md, "The
 * format of the list data"). Other keys are allowed, and the list ignores
 * them.
 */
const listDataSchema = z.object({
  version: z.literal(1),
  text: z.string().optional(),
  buttons: z
    .array(
      z.object({
        label: z.string().min(1),
        // Any JSON value, also `null`. The key itself is necessary.
        value: z.json(),
      }),
    )
    .max(MAX_BUTTONS)
    .optional(),
});

/**
 * The text and the buttons from the list data, under the key
 * `interactionList` of the data of an input request, or the default
 * (design/interaction-list.md, "The format of the list data"). When one field
 * breaks its rule, the list ignores all of the list data.
 */
export function readListData(requestData: JsonValue): ListData {
  if (typeof requestData !== "object" || requestData === null || Array.isArray(requestData)) {
    return defaultListData();
  }
  const parsed = listDataSchema.safeParse(requestData.interactionList);
  if (!parsed.success) return defaultListData();
  return {
    text: parsed.data.text ?? null,
    buttons: (parsed.data.buttons ?? []).map(({ label, value }) => ({
      label,
      value: value as JsonValue,
    })),
  };
}

/**
 * The list data of an interaction. Only a request of a plugin has list data.
 * A provider's plugin-defined request, for example an MCP server's request
 * for input, uses the default (design/interaction-list.md, "The seam for
 * other plugins"), also when its data has the key.
 */
export function listDataOf(interaction: BbInteraction): ListData {
  const payload = interaction.payload;
  if (interaction.origin?.kind !== "plugin" || payload.kind !== "plugin") {
    return defaultListData();
  }
  return readListData(payload.data);
}

/** With no valid list data: the title of the request, and no buttons. */
function defaultListData(): ListData {
  return { text: null, buttons: [] };
}
