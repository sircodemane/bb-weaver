import type {
  BbDecision,
  BbInteraction,
  BbPermissions,
  BbResolution,
  BbToolCall,
} from "../bb/bb-adapter.js";

/**
 * The parts of an approval that the item uses: its decision buttons, the
 * answer of each button, and its tool call (design/waiting-list.md,
 * "Actions on each item" and "The interface of the list").
 */

type Approval = Extract<BbInteraction["payload"], { kind: "approval" }>;
type Subject = Approval["subject"];

/** One decision button: the decision that it sends, and its label. */
export interface DecisionButton {
  decision: BbDecision;
  label: string;
}

/** The labels of bb's three decisions. */
const DECISION_LABELS: Readonly<Record<BbDecision, string>> = {
  allow_once: "Allow once",
  allow_for_session: "Allow for session",
  deny: "Deny",
};

/** The approval of an interaction that gets decision buttons: each one but a plan. */
function answerableApproval(interaction: BbInteraction): Approval | null {
  const payload = interaction.payload;
  if (payload.kind !== "approval" || payload.subject.kind === "plan") return null;
  return payload;
}

/**
 * The decision buttons of an interaction: for an approval for a command, a
 * tool or a file change, one for each decision in its `availableDecisions`,
 * in the order of bb. The providers of bb 0.52.0 list them as "Allow once",
 * "Allow for session", "Deny". The other kinds have none. The place of a
 * button in this list is its `buttonNumber`.
 */
export function decisionButtons(interaction: BbInteraction): DecisionButton[] {
  const approval = answerableApproval(interaction);
  if (!approval) return [];
  return [...new Set(approval.availableDecisions)].map((decision) => ({
    decision,
    label: DECISION_LABELS[decision],
  }));
}

/**
 * The `grantedPermissions` that bb's own approval form sends for the
 * decision, so that a decision in the list grants the same
 * (design/waiting-list.md, "The interface of the list", the table of
 * `grantedPermissions`):
 *
 * - a command or a file change: `null` for `allow_once`, its `sessionGrant`
 *   for `allow_for_session`;
 * - a tool (`permission_grant`): a copy of its `permissions` for both;
 * - each other subject: `null`, as bb's form sends.
 */
function grantedPermissions(subject: Subject, decision: BbDecision): BbPermissions | null {
  if (subject.kind === "permission_grant") return copyPermissions(subject.permissions);
  const hasSessionGrant = subject.kind === "command" || subject.kind === "file_change";
  if (decision === "allow_for_session" && hasSessionGrant) return subject.sessionGrant;
  return null;
}

/** bb's form copies the permissions: the network only when it is enabled. */
function copyPermissions(permissions: BbPermissions): BbPermissions {
  return {
    network: permissions.network?.enabled === true ? { enabled: true } : null,
    fileSystem: permissions.fileSystem
      ? { read: [...permissions.fileSystem.read], write: [...permissions.fileSystem.write] }
      : null,
  };
}

/**
 * The answer for decision button `buttonNumber` of an approval, as
 * `interactions.resolve` takes it, or `null` when the item has no such button.
 */
export function resolutionFor(
  interaction: BbInteraction,
  buttonNumber: number,
): BbResolution | null {
  const approval = answerableApproval(interaction);
  const decision = decisionButtons(interaction)[buttonNumber]?.decision;
  if (!approval || !decision) return null;
  if (decision === "deny") return { decision };
  return { decision, grantedPermissions: grantedPermissions(approval.subject, decision) };
}

/**
 * The tool call that a `permission_grant` or `file_change` approval names
 * (`subject.itemId`), from the tool calls that bb found. `undefined` for the
 * other kinds, and when bb did not find it (design/waiting-list.md, "The
 * tool call of an approval").
 */
export function toolCallOf(
  interaction: BbInteraction,
  toolCalls: Readonly<Record<string, BbToolCall>>,
): BbToolCall | undefined {
  const itemId = toolCallItemId(interaction);
  return itemId === null ? undefined : toolCalls[itemId];
}

/**
 * The ID of the tool call in the timeline that a `permission_grant` or
 * `file_change` approval names (`subject.itemId`). `null` for the other
 * kinds: a `tool_use` has its own presentation.
 */
export function toolCallItemId(interaction: BbInteraction): string | null {
  const payload = interaction.payload;
  if (payload.kind !== "approval") return null;
  const subject = payload.subject;
  const named = subject.kind === "permission_grant" || subject.kind === "file_change";
  return named ? subject.itemId : null;
}
