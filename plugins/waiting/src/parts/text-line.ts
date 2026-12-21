import type { BbInteraction, BbToolCall } from "../bb/bb-adapter.js";
import { listDataOf } from "./list-data.js";

/**
 * The one text line of the item of an interaction
 * (design/interaction-list.md, "Fields of an item"). `toolCall` is the tool
 * call of a `permission_grant` or `file_change` approval, when the list found
 * it in the timeline ("The tool call of an approval").
 */
export function textLine(interaction: BbInteraction, toolCall?: BbToolCall): string {
  const payload = interaction.payload;
  if (payload.kind === "approval") {
    const subject = payload.subject;
    switch (subject.kind) {
      case "command":
        return oneLine(subject.command);
      case "permission_grant":
        return nameAndTitle(subject.toolName ?? "Permissions", toolCall?.title ?? null);
      case "tool_use":
        // A tool use has its own presentation: the list reads no tool call.
        return nameAndTitle(subject.tool, subject.presentation.title ?? null);
      case "file_change":
        return toolCall ? nameAndTitle(toolCall.label, toolCall.title) : "Edit files";
      case "plan":
        return oneLine(subject.plan);
    }
  }
  if (payload.kind === "user_question") {
    const [first, ...others] = payload.questions;
    const prompt = oneLine(first?.prompt ?? "");
    return others.length > 0 ? `${prompt}  +${others.length} more` : prompt;
  }
  // A plugin request: the text of its list data, or else its title. A
  // provider's plugin-defined request has no list data.
  return oneLine(listDataOf(interaction).text ?? payload.title);
}

/**
 * The most characters of one line. The view cuts the line again to the width
 * of the item; this bound only keeps the copy and the CLI output small.
 */
const MAX_LENGTH = 200;

/** The name, then the title after two spaces, on one line. Only the name when there is no title. */
function nameAndTitle(name: string, title: string | null): string {
  const cleanTitle = title?.trim() ?? "";
  return oneLine(cleanTitle.length > 0 ? `${name.trim()}  ${cleanTitle}` : name);
}

/** The first line of `text`, with "…" when the text goes on after it. */
export function oneLine(text: string): string {
  const trimmed = text.trim();
  const end = trimmed.search(/\r?\n/);
  const line = end === -1 ? trimmed : trimmed.slice(0, end).trimEnd();
  const cut = end !== -1 || line.length > MAX_LENGTH;
  return cut ? `${line.slice(0, MAX_LENGTH - 1)}…` : line;
}
