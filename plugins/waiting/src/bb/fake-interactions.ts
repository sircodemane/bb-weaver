import type { BbDecision, BbInteraction } from "./bb-adapter.js";

/**
 * Builders of bb interactions, in bb's own shape, for the tests. Each builder
 * fills the fields that the list does not read with plain values.
 */

type Status = BbInteraction["status"];

export interface InteractionOptions {
  id?: string;
  threadId?: string;
  /** The time the interaction opened, in milliseconds since the epoch. */
  createdAt?: number;
  status?: Status;
  /** The decisions that bb offers for an approval. All three when not given. */
  decisions?: BbDecision[];
}

type Approval = Extract<BbInteraction["payload"], { kind: "approval" }>;

let nextId = 1;

function base(options: InteractionOptions) {
  return {
    id: options.id ?? `pint_test${nextId++}`,
    threadId: options.threadId ?? "thr_one",
    createdAt: options.createdAt ?? Date.UTC(2026, 11, 20, 12, 0, 0),
    expiresAt: null,
    status: options.status ?? "pending",
    statusReason: null,
    resolvedAt: null,
  };
}

function provider(options: InteractionOptions) {
  return {
    ...base(options),
    providerId: "claude-code",
    providerRequestId: "req_1",
    providerThreadId: "pthr_1",
    turnId: "turn_1",
  };
}

const noPermissions = { fileSystem: null, network: null };

function approval(subject: Approval["subject"], options: InteractionOptions): BbInteraction {
  return {
    ...provider(options),
    payload: {
      kind: "approval",
      availableDecisions: options.decisions ?? ["allow_once", "allow_for_session", "deny"],
      reason: null,
      subject,
    },
    resolution: null,
  };
}

export function commandApproval(command: string, options: InteractionOptions = {}): BbInteraction {
  return approval(
    { kind: "command", itemId: "item_1", command, cwd: null, actions: [], sessionGrant: null },
    options,
  );
}

export function permissionApproval(
  toolName: string | null,
  options: InteractionOptions = {},
): BbInteraction {
  return approval(
    { kind: "permission_grant", itemId: "item_1", permissions: noPermissions, toolName },
    options,
  );
}

export function toolUseApproval(tool: string, options: InteractionOptions = {}): BbInteraction {
  return approval(
    {
      kind: "tool_use",
      itemId: "item_1",
      tool,
      presentation: { icon: { glyph: "wrench" }, label: { pending: "Use", completed: "Used" } },
    },
    options,
  );
}

export function fileChangeApproval(options: InteractionOptions = {}): BbInteraction {
  return approval(
    { kind: "file_change", itemId: "item_1", sessionGrant: null, writeScope: null },
    options,
  );
}

export function planApproval(plan: string, options: InteractionOptions = {}): BbInteraction {
  return approval({ kind: "plan", itemId: "item_1", plan, planFilePath: null }, options);
}

export function question(prompts: string[], options: InteractionOptions = {}): BbInteraction {
  return {
    ...provider(options),
    payload: {
      kind: "user_question",
      questions: prompts.map((prompt, index) => ({
        id: `q${index}`,
        prompt,
        allowFreeText: true,
        multiSelect: false,
        required: true,
      })),
    },
    resolution: null,
  };
}

/** A request of a plugin (`bb.ui.requestInput`). */
export function pluginRequest(title: string, options: InteractionOptions = {}): BbInteraction {
  return {
    ...base(options),
    origin: { kind: "plugin", pluginId: "some-plugin", rendererId: "form" },
    payload: { kind: "plugin", title, data: {} },
    resolution: null,
    turnId: null,
  };
}

/** A provider's plugin-defined request, for example an MCP server's request for input. */
export function providerRequest(title: string, options: InteractionOptions = {}): BbInteraction {
  return {
    ...provider(options),
    payload: { kind: "provider-claude-code/mcp-elicitation", title, data: {} },
    resolution: null,
  };
}
