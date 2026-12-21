import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { List } from "./list.js";

/** The name of the tool, as the agent sees it. */
export const MAKE_NOTICE = "make_notice";

/**
 * What the agent reads about the tool (design/interaction-list.md, "How an
 * agent makes a notice"): what a notice is, when to call the tool, and when
 * not to.
 */
const DESCRIPTION = [
  "Make a notice in the person's interaction list. A notice is one line that tells the person that this thread waits for them: you finished the work. It asks for no answer. It stays in the list until the next turn of this thread starts, or until the person opens or clears it. A new notice replaces the old notice of this thread.",
  "Call this tool when you finished a task that came from the person, just before you end your turn.",
  "Do not call it for a short chat reply. Do not call it to ask a question: ask the question with your tool for questions. Do not call it in a child thread that works for its parent agent: that task did not come from the person.",
].join("\n\n");

const PARAMETERS = z.object({
  summary: z
    .string()
    .trim()
    .min(1)
    .describe("A summary of the result, in one line."),
});

/**
 * The tool adapter: the tool `make_notice` for every thread, also a child
 * thread (design/interaction-list.md, "The `make_notice` tool"). The plugin
 * selects no tools with `bb.agents.configure`, so bb gives the tool to each
 * thread. The tool returns at once, and never opens a form: a form would
 * detach the call, and bb would then start a new turn with the result.
 */
export function registerMakeNotice(bb: BbPluginApi, list: List): void {
  bb.agents.registerTool({
    name: MAKE_NOTICE,
    description: DESCRIPTION,
    parameters: PARAMETERS,
    async execute({ summary }, { threadId }) {
      await list.addNotice(threadId, summary);
      return "The notice is in the interaction list.";
    },
  });
}
