import type { JsonValue } from "@get-bb/plugin-sdk";
import type { BbInteraction, BbResolution } from "../bb/bb-adapter.js";
import { decisionButtons, resolutionFor } from "./approval.js";
import { listDataOf } from "./list-data.js";

/**
 * The answer of a button, and the bb call that sends it
 * (design/interaction-list.md, "The interface of the list"): an approval
 * takes `resolve`, an input request with list data takes `respond`.
 */
export type Answer =
  | { call: "resolve"; resolution: BbResolution }
  | { call: "respond"; value: JsonValue };

/**
 * The labels of the buttons in the item of an interaction, in their order
 * (design/interaction-list.md, "Actions on each item"): the decisions of an
 * approval, or the buttons of the list data of an input request. The other
 * kinds have none. The place of a label is the `buttonNumber` of `press`.
 */
export function buttonLabels(interaction: BbInteraction): string[] {
  if (interaction.payload.kind === "approval") {
    return decisionButtons(interaction).map((button) => button.label);
  }
  return listDataOf(interaction).buttons.map((button) => button.label);
}

/**
 * The answer of button `buttonNumber` (from 0) of the item of an
 * interaction, or `null` when the item has no such button.
 */
export function answerFor(interaction: BbInteraction, buttonNumber: number): Answer | null {
  if (interaction.payload.kind === "approval") {
    const resolution = resolutionFor(interaction, buttonNumber);
    return resolution ? { call: "resolve", resolution } : null;
  }
  const button = listDataOf(interaction).buttons[buttonNumber];
  return button ? { call: "respond", value: button.value } : null;
}
