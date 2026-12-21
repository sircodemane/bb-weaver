import type { JsonValue } from "@get-bb/plugin-sdk";
import type { BbDecision, BbInteraction, BbPermissions } from "./bb-adapter.js";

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
  /** The ID of the tool call that an approval names (`subject.itemId`). */
  itemId?: string;
  /** The permissions that a tool approval asks for. None when not given. */
  permissions?: BbPermissions;
  /** The session grant of a command or a file change. `null` when not given. */
  sessionGrant?: BbPermissions | null;
  /** The data of an input request. An empty object when not given. */
  data?: JsonValue;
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

const noPermissions: BbPermissions = { fileSystem: null, network: null };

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
    {
      kind: "command",
      itemId: options.itemId ?? "item_1",
      command,
      cwd: null,
      actions: [],
      sessionGrant: options.sessionGrant ?? null,
    },
    options,
  );
}

export function permissionApproval(
  toolName: string | null,
  options: InteractionOptions = {},
): BbInteraction {
  return approval(
    {
      kind: "permission_grant",
      itemId: options.itemId ?? "item_1",
      permissions: options.permissions ?? noPermissions,
      toolName,
    },
    options,
  );
}

export function toolUseApproval(
  tool: string,
  options: InteractionOptions & { title?: string } = {},
): BbInteraction {
  return approval(
    {
      kind: "tool_use",
      itemId: options.itemId ?? "item_1",
      tool,
      presentation: {
        icon: { glyph: "wrench" },
        label: { pending: "Use", completed: "Used" },
        ...(options.title === undefined ? {} : { title: options.title }),
      },
    },
    options,
  );
}

export function fileChangeApproval(options: InteractionOptions = {}): BbInteraction {
  return approval(
    {
      kind: "file_change",
      itemId: options.itemId ?? "item_1",
      sessionGrant: options.sessionGrant ?? null,
      writeScope: null,
    },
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
    payload: { kind: "plugin", title, data: options.data ?? {} },
    resolution: null,
    turnId: null,
  };
}

/** A provider's plugin-defined request, for example an MCP server's request for input. */
export function providerRequest(title: string, options: InteractionOptions = {}): BbInteraction {
  return {
    ...provider(options),
    payload: { kind: "provider-claude-code/mcp-elicitation", title, data: options.data ?? {} },
    resolution: null,
  };
}
