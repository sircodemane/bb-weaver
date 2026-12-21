import { describe, expect, it } from "vitest";
import {
  commandApproval,
  fileChangeApproval,
  permissionApproval,
  planApproval,
  pluginRequest,
  providerRequest,
  question,
  toolUseApproval,
} from "../bb/fake-interactions.js";
import { textLine } from "./text-line.js";

describe("textLine", () => {
  it("is the command of an approval for a command", () => {
    expect(textLine(commandApproval("npm test -- --watch"))).toBe("npm test -- --watch");
  });

  it("is the tool name of an approval for a tool", () => {
    expect(textLine(permissionApproval("WebFetch"))).toBe("WebFetch");
  });

  it('is "Permissions" when bb gives no tool name', () => {
    expect(textLine(permissionApproval(null))).toBe("Permissions");
  });

  it("is the tool of an approval for a tool use (the ACP bridge)", () => {
    expect(textLine(toolUseApproval("fetch"))).toBe("fetch");
  });

  it('is "Edit files" for an approval for a file change', () => {
    expect(textLine(fileChangeApproval())).toBe("Edit files");
  });

  it("is the first line of a plan, cut with …", () => {
    const plan = "# Add the sync of a thread\n\n1. Read the open interactions.\n2. Compare.";

    expect(textLine(planApproval(plan))).toBe("# Add the sync of a thread…");
  });

  it("is the prompt of a question with only one question", () => {
    expect(textLine(question(["Which database?"]))).toBe("Which database?");
  });

  it('adds "+N more" for the other questions', () => {
    expect(textLine(question(["Which database?", "Which port?", "Which user?"]))).toBe(
      "Which database?  +2 more",
    );
  });

  it("is the title of a plugin request", () => {
    expect(textLine(pluginRequest("Merge the docs branch?"))).toBe("Merge the docs branch?");
  });

  it("is the title of a provider's plugin-defined request", () => {
    expect(textLine(providerRequest("The MCP server asks for a token"))).toBe(
      "The MCP server asks for a token",
    );
  });

  describe("the cut", () => {
    it("cuts a command at its first line break and adds …", () => {
      expect(textLine(commandApproval("cat <<'EOF' > notes.md\nhello\nEOF"))).toBe(
        "cat <<'EOF' > notes.md…",
      );
    });

    it("cuts the prompt of the first question, and keeps +N more", () => {
      expect(textLine(question(["Pick one:\n- red\n- blue", "Why?"]))).toBe(
        "Pick one:…  +1 more",
      );
    });

    it("does not count blank lines around the text as more text", () => {
      expect(textLine(commandApproval("\n  npm test  \n\n"))).toBe("npm test");
    });

    it("cuts a very long line to 200 characters, with … as the last one", () => {
      const line = textLine(commandApproval(`echo ${"a".repeat(500)}`));

      expect(line).toHaveLength(200);
      expect(line).toBe(`echo ${"a".repeat(194)}…`);
    });
  });
});
