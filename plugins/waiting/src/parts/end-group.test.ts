import { describe, expect, it } from "vitest";
import type { BbInteraction } from "../bb/bb-adapter.js";
import {
  commandApproval,
  pluginRequest,
  providerRequest,
  question,
} from "../bb/fake-interactions.js";
import { endGroup } from "./end-group.js";

/** The interaction, ended by bb with `status` and `statusReason`. */
function ended(
  interaction: BbInteraction,
  status: BbInteraction["status"],
  statusReason: string | null,
): BbInteraction {
  return { ...interaction, status, statusReason, resolvedAt: Date.UTC(2026, 11, 21) };
}

// The texts of bb 0.52.0 (design/interaction-list.md, "When bb ends an interaction").
const INTERRUPTED_TEXTS = [
  "Thread stopped because the machine was removed",
  "Host daemon restarted while awaiting user interaction",
  "Connection to host was lost while awaiting user interaction",
  "Thread stopped after the provider stopped sending progress",
  "The bb server restarted while awaiting user interaction",
  "Host daemon restarted while awaiting user interaction; retry the thread to continue",
  "Host daemon disconnected while awaiting user interaction; retry the thread to continue",
  "The machine was removed",
  "The provider stopped waiting for this answer while the host was disconnected",
  'Provider "claude-code" exited while awaiting user interaction',
  "Provider process exited while awaiting user interaction; retry the thread to continue",
  "Failed to register interactive request while provider was waiting: socket closed",
  "fetch failed",
  "A text that a new version of bb adds",
];

describe("endGroup", () => {
  describe("a plugin request", () => {
    it.each([
      "user",
      "server-restarted",
      "plugin-disposed",
      "timeout",
      "request-aborted",
      "thread-deleted",
      "Thread stopped by user request",
      "Host daemon restarted while awaiting user interaction",
    ])("leaves for the end %s", (reason) => {
      expect(endGroup(ended(pluginRequest("Merge?"), "interrupted", reason))).toBe("leaves");
    });

    it("leaves when it is answered", () => {
      expect(endGroup(ended(pluginRequest("Merge?"), "resolved", null))).toBe("leaves");
    });
  });

  describe.each([
    ["a question", question(["Which database?"])],
    ["an approval", commandApproval("npm test")],
  ])("%s of an agent", (_, interaction) => {
    it("leaves when it is answered (resolved), or bb keeps the answer (resolving)", () => {
      expect(endGroup(ended(interaction, "resolved", null))).toBe("leaves");
      expect(endGroup(ended(interaction, "resolving", null))).toBe("leaves");
    });

    it.each([
      "Thread stopped by user request",
      "The agent stopped waiting for this answer",
      "thread-deleted",
    ])("leaves for the end %s", (reason) => {
      expect(endGroup(ended(interaction, "interrupted", reason))).toBe("leaves");
    });

    it.each(INTERRUPTED_TEXTS)("is interrupted for the end %s", (reason) => {
      expect(endGroup(ended(interaction, "interrupted", reason))).toBe("interrupted");
    });

    it("matches the texts exactly", () => {
      expect(endGroup(ended(interaction, "interrupted", "thread stopped by user request"))).toBe(
        "interrupted",
      );
      expect(endGroup(ended(interaction, "interrupted", "Thread stopped by user request."))).toBe(
        "interrupted",
      );
    });

    it("is interrupted when bb keeps no reason", () => {
      expect(endGroup(ended(interaction, "interrupted", null))).toBe("interrupted");
    });
  });

  it("follows the rules of an agent for a provider's plugin-defined request (gap 07)", () => {
    const request = providerRequest("The MCP server asks for a token");
    expect(endGroup(ended(request, "interrupted", "Thread stopped by user request"))).toBe(
      "leaves",
    );
    expect(
      endGroup(ended(request, "interrupted", "Host daemon restarted while awaiting user interaction")),
    ).toBe("interrupted");
  });

  it("leaves when bb finds no interaction: the thread was deleted (HTTP 404)", () => {
    expect(endGroup(null)).toBe("leaves");
  });
});
