import { describe, expect, it } from "vitest";
import type { JsonValue } from "@get-bb/plugin-sdk";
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

  describe("an approval for a tool", () => {
    it("is the tool name, then bb's title of the tool call", () => {
      const toolCall = { label: "Searching files", title: "ExitPlanMode" };

      expect(textLine(permissionApproval("Grep"), toolCall)).toBe("Grep  ExitPlanMode");
    });

    it("is the tool name only when the list finds no tool call, or it has no title", () => {
      expect(textLine(permissionApproval("WebFetch"))).toBe("WebFetch");
      expect(textLine(permissionApproval("WebFetch"), { label: "Fetching", title: null })).toBe(
        "WebFetch",
      );
    });

    it('uses "Permissions" as the tool name when bb gives none', () => {
      expect(textLine(permissionApproval(null))).toBe("Permissions");
      expect(textLine(permissionApproval(null), { label: "Reading", title: "notes.md" })).toBe(
        "Permissions  notes.md",
      );
    });

    it("uses the own presentation of a tool use (the ACP bridge)", () => {
      expect(textLine(toolUseApproval("fetch", { title: "https://getbb.app" }))).toBe(
        "fetch  https://getbb.app",
      );
      expect(textLine(toolUseApproval("fetch"))).toBe("fetch");
    });
  });

  describe("an approval for a file change", () => {
    it("is bb's label, then bb's title of the tool call", () => {
      const toolCall = { label: "Writing file", title: "D:\\projects\\notes.md" };

      expect(textLine(fileChangeApproval(), toolCall)).toBe("Writing file  D:\\projects\\notes.md");
    });

    it("is the label only when the tool call has no title", () => {
      expect(textLine(fileChangeApproval(), { label: "Writing file", title: null })).toBe(
        "Writing file",
      );
    });

    it('is "Edit files" when the list finds no tool call', () => {
      expect(textLine(fileChangeApproval())).toBe("Edit files");
    });
  });

  it("cuts the title of a tool call at its first line break", () => {
    const toolCall = { label: "Searching files", title: "TODO\nFIXME" };

    expect(textLine(permissionApproval("Grep"), toolCall)).toBe("Grep  TODO…");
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

  describe("an input request with list data", () => {
    const withText = (text: JsonValue) => ({ data: { interactionList: { version: 1, text } } });

    it("is the text of the list data, cut to one line", () => {
      expect(textLine(pluginRequest("Merge?", withText("Merge the docs branch?\nIt has 3 commits."))))
        .toBe("Merge the docs branch?…");
    });

    it("is the title when the list data has no text, or is not valid", () => {
      expect(textLine(pluginRequest("Merge?", { data: { interactionList: { version: 1 } } })))
        .toBe("Merge?");
      expect(textLine(pluginRequest("Merge?", withText(42)))).toBe("Merge?");
    });

    it("is the title for a provider's plugin-defined request, also with list data", () => {
      expect(textLine(providerRequest("The MCP server asks", withText("Give the token")))).toBe(
        "The MCP server asks",
      );
    });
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
