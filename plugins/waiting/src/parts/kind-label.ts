import type { BbInteraction } from "../bb/bb-adapter.js";
import type { KindLabel } from "../item.js";

/**
 * The label of the kind of an interaction (design/interaction-list.md, "Items").
 */
export function kindLabel(interaction: BbInteraction): KindLabel {
  const payload = interaction.payload;
  if (payload.kind === "approval") {
    return payload.subject.kind === "plan" ? "Plan" : "Approval";
  }
  if (payload.kind === "user_question") return "Question";
  // A plugin request, or a provider's plugin-defined request.
  return "Input request";
}
