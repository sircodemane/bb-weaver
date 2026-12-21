import { cliCommand, defineCli, PluginCliError } from "@get-bb/plugin-sdk";
import { formatAge } from "./age.js";
import type { Item } from "./item.js";
import type { List } from "./list.js";

/**
 * The CLI adapter: the command `bb waiting` (design/interaction-list.md,
 * "The other adapters"). It only calls the interface of the list.
 */
export function waitingCli(list: List) {
  return defineCli({
    name: "waiting",
    summary: "The interaction list: the interactions and notices that wait for you",
    commands: {
      list: cliCommand({
        summary: "Print all items of the interaction list, the oldest first",
        options: {
          json: { type: "boolean", description: "Print the items as a JSON array" },
        },
        async run(input) {
          const items = await list.items();
          return {
            exitCode: 0,
            stdout: input.options.json ? JSON.stringify(items) : formatItems(items),
          };
        },
      }),
      clear: cliCommand({
        summary: "Remove a notice from the interaction list",
        positionals: [
          { name: "item-id", description: "The ID of the notice, as bb waiting list gives it", required: true },
        ],
        options: {
          json: { type: "boolean", description: "Print the result as JSON" },
        },
        async run(input) {
          const itemId = input.positionals["item-id"];
          if (!(await list.clear(itemId))) {
            throw new PluginCliError(`No notice in the interaction list has the ID ${itemId}.`, {
              code: "not_a_notice",
              hint: "Run bb waiting list to see the IDs. Answer an interaction with bb thread interactions.",
            });
          }
          return {
            exitCode: 0,
            stdout: input.options.json
              ? JSON.stringify({ itemId, cleared: true })
              : `Cleared the notice ${itemId}.`,
          };
        },
      }),
    },
  });
}

/** The width of the kind column: the longest label, "Input request", and two spaces. */
const KIND_WIDTH = 15;

/**
 * Two lines for each item (design/interaction-list.md, "A long list"): the
 * project, the thread and the age; then the kind and the text. An empty line
 * separates the items.
 */
function formatItems(items: Item[]): string {
  if (items.length === 0) return "Nothing waits for you.";
  const now = Date.now();
  return items
    .map((item) => {
      const thread = item.parentThreadTitle
        ? `${item.parentThreadTitle} › ${item.threadTitle}`
        : item.threadTitle;
      return [
        `${item.project}  ${thread}  ${formatAge(item.since, now)}`,
        `${item.kind.padEnd(KIND_WIDTH)}${item.text}`,
      ].join("\n");
    })
    .join("\n\n");
}
