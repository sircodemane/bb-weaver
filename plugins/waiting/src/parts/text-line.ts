import type { BbInteraction } from "../bb/bb-adapter.js";

/**
 * The one text line of the item of an interaction
 * (design/interaction-list.md, "Fields of an item").
 */
export function textLine(interaction: BbInteraction): string {
  const payload = interaction.payload;
  if (payload.kind === "approval") {
    const subject = payload.subject;
    switch (subject.kind) {
      case "command":
        return oneLine(subject.command);
      case "permission_grant":
        return oneLine(subject.toolName ?? "Permissions");
      case "tool_use":
        return oneLine(subject.tool);
      case "file_change":
        return "Edit files";
      case "plan":
        return oneLine(subject.plan);
    }
  }
  if (payload.kind === "user_question") {
    const [first, ...others] = payload.questions;
    const prompt = oneLine(first?.prompt ?? "");
    return others.length > 0 ? `${prompt}  +${others.length} more` : prompt;
  }
  // A plugin request, or a provider's plugin-defined request.
  return oneLine(payload.title);
}

/**
 * The most characters of one line. The view cuts the line again to the width
 * of the item; this bound only keeps the copy and the CLI output small.
 */
const MAX_LENGTH = 200;

/** The first line of `text`, with "…" when the text goes on after it. */
function oneLine(text: string): string {
  const trimmed = text.trim();
  const end = trimmed.search(/\r?\n/);
  const line = end === -1 ? trimmed : trimmed.slice(0, end).trimEnd();
  const cut = end !== -1 || line.length > MAX_LENGTH;
  return cut ? `${line.slice(0, MAX_LENGTH - 1)}…` : line;
}
