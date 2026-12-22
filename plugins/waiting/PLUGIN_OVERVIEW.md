bb has no list of all interactions. When many threads run at the same time, an agent can wait for you in a thread that you do not see. This plugin adds the waiting list, with the title "Waiting for you". You see it from each screen of bb, and you can answer many items from the list.

## What the list shows

The list has one item for each open interaction of each thread in all projects. This includes child threads, hidden threads and archived threads. An interaction is a question or an approval of an agent, or an input request of a plugin. A question in the text of an agent's reply is not an interaction. An agent makes one only when it asks with a tool, for example `AskUserQuestion` in Claude Code.

Each item shows the project, the thread, the kind, the age and one line of text. The kinds are "Approval", "Plan", "Question", "Input request", "Notice" and "Interrupted". The oldest item is at the top. The items of the thread on the screen have the mark "this thread". An item leaves the list when somebody answers it, from any surface. When the list has no items, it shows "Nothing waits for you."

## Notices

A notice tells you that a thread waits for you. It asks for no answer. A notice has one of two causes:

- An agent finished a task that you gave it. Then it called the tool `make_notice` with a summary of the result.
- bb interrupted a question or an approval of an agent, for example when bb stopped. The item becomes an "Interrupted" notice, so you still see the thread.

A thread has a maximum of one notice. A notice stays after bb restarts. It leaves when a new turn starts in its thread, or when you click "Open" or "Clear".

## Where you see the list

- In a thread, a row "Waiting for you" shows the count of items. A click on the row opens the list in a tab of the side panel. A second click closes the tab. When the list has no items, the row does not show.
- On the other screens, the entry "Waiting for you" in the navigation of bb shows the count. A click on the entry opens the list as a page.

## What you can do in an item

- An approval has the decision buttons of bb, for example "Allow once", "Allow for session" and "Deny". A click sends the answer at once.
- "Expand" shows the chat of the thread inside the item, with the forms of bb. Answer a question, a plan or any other interaction there. "Collapse" closes the chat.
- "Open" shows the thread of the item.
- A notice also has "Clear". It removes the notice.

If bb refuses an answer, the item stays and shows the error.

## For agents and scripts

- Each thread gets the agent tool `make_notice`. The agent calls it when it finished a task that came from you, just before its turn ends. It does not call it for a short reply or to ask a question.
- `bb waiting list` prints all items, the oldest first. `bb waiting clear <item-id>` removes a notice. Both commands have the option `--json`.
- To answer an interaction from the CLI, use the bb command `bb thread interactions`.

## For other plugins

A plugin that makes input requests can add list data to each request. With list data, the person answers the request with one click in the item. Put the list data under the key `waitingList` in the data of the request:

```json
{
  "waitingList": {
    "version": 1,
    "text": "Merge the docs branch into main?",
    "buttons": [
      { "label": "Approve", "value": { "outcome": "approve" } },
      { "label": "Reject", "value": { "outcome": "reject" } }
    ]
  }
}
```

`text` and `buttons` are optional. The maximum is four buttons. A click sends the `value` of the button to bb as the answer. When the list data is missing or not valid, the item shows the title of the request and has no buttons. Your plugin calls no code of this plugin.

## Requirements

- bb 0.52.0 or later, on a computer.
- No external service and no account.
- The row, the tab and the count use experimental parts of bb 0.52.0. A new version of bb can change them.
