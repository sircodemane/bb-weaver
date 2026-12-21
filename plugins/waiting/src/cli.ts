import { cliCommand, defineCli } from "@get-bb/plugin-sdk";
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
    },
  });
}

/**
 * Provisional: one line for each item. The ticket that fills in the items
 * (#2) sets the format of the design, with the project, the thread and the age.
 */
function formatItems(items: Item[]): string {
  if (items.length === 0) return "Nothing waits for you.";
  return items.map((item) => `${item.kind}  ${item.text}`).join("\n");
}
