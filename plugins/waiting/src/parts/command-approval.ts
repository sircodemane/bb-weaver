import type { BbDecision, BbInteraction, BbResolution } from "../bb/bb-adapter.js";

/**
 * The parts of an approval for a command that the item shows: its decision
 * buttons and its full command (design/interaction-list.md, "Actions on each
 * item"). Only this kind gets them.
 */

/** One decision button: the decision that it sends, and its label. */
export interface DecisionButton {
  decision: BbDecision;
  label: string;
}

/**
 * bb's three decisions with their labels, in the order of the buttons:
 * "Allow once", "Allow for session", "Deny". This is the order in which the
 * providers of bb 0.52.0 list them in `availableDecisions`.
 */
const DECISION_BUTTONS: readonly DecisionButton[] = [
  { decision: "allow_once", label: "Allow once" },
  { decision: "allow_for_session", label: "Allow for session" },
  { decision: "deny", label: "Deny" },
];

/** The subject of an approval for a command, or `null` for each other kind. */
function commandSubject(interaction: BbInteraction) {
  const payload = interaction.payload;
  if (payload.kind !== "approval" || payload.subject.kind !== "command") return null;
  return { subject: payload.subject, availableDecisions: payload.availableDecisions };
}

/**
 * The decision buttons of an interaction: for a command approval, one for
 * each decision in its `availableDecisions`, in the order of
 * `DECISION_BUTTONS`. The other kinds have none. The place of a button in
 * this list is its `buttonNumber`.
 */
export function decisionButtons(interaction: BbInteraction): DecisionButton[] {
  const approval = commandSubject(interaction);
  if (!approval) return [];
  const offered = new Set(approval.availableDecisions);
  return DECISION_BUTTONS.filter((button) => offered.has(button.decision));
}

/**
 * The resolution that bb takes for a decision on a command approval. A
 * command approval grants no permissions, so it sends `null`.
 */
export function resolutionFor(decision: BbDecision): BbResolution {
  return decision === "deny" ? { decision } : { decision, grantedPermissions: null };
}

/** The full command of a command approval, for Show all. `null` for the other kinds. */
export function fullCommand(interaction: BbInteraction): string | null {
  return commandSubject(interaction)?.subject.command.trim() ?? null;
}
