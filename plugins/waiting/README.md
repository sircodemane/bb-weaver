# Waiting for you (`weaver-waiting`)

The waiting list of Weaver. The list shows each thread that waits for you, from all projects. You see it from each screen of bb, and you can answer many items in the list. bb has no list of all interactions, so an agent can wait in a thread that you do not see.

This file is the reference of the plugin. To install it, see the section "Install" in the [README of Weaver](../../README.md).

## The items of the list

The list has one item for each open interaction and each notice of each thread in all projects. This includes child threads, hidden threads and archived threads.

An interaction is a question or an approval of an agent, or an input request of a plugin or an MCP server. A question in the text of a reply is not an interaction. An agent must ask with a tool, for example `AskUserQuestion` in Claude Code.

Each item shows the project, the thread, the kind, the age and one line of text. The kinds are:

| Kind | What waits |
|---|---|
| Approval | An agent asks for permission to use a tool. |
| Plan | An agent asks you to approve its plan. |
| Question | An agent asks a question with a tool. |
| Input request | A plugin or an MCP server asks for input. |
| Notice | An agent finished the work that you gave it. |
| Interrupted | bb ended an interaction of an agent before you answered it, or bb could not send your answer. |

The oldest item is at the top. The items of the thread on the screen have the mark "this thread". When the list has no items, it shows "Nothing waits for you."

An interaction leaves the list when you answer it, in the list or in any other place.

## Notices

A notice tells you that a thread waits for you. It asks for no answer. A notice has one of two causes:

- An agent finished the work that you gave it, and it called the tool `make_notice` with a summary.
- bb interrupted a question, an approval or an input request of an agent, for example when bb stopped. The item becomes an "Interrupted" notice. The list also makes one when bb cannot send your answer to the agent.

A thread has a maximum of one notice. A notice stays after bb restarts. It leaves when a new turn starts in its thread, or when you click "Open" or "Clear".

## Where you see the list

- In a thread, a row "Waiting for you" shows the count of items. A click on the row opens the list in a tab of the side panel. When you see the tab, a click on the row closes it. When the list has no items, the row does not show.
- On the other screens, the entry "Waiting for you" in the navigation of bb shows the count. A click on the entry opens the list as a page.

## What you can do in an item

- An approval has the decision buttons of bb, for example "Allow once", "Allow for session" and "Deny". A click sends the answer at once.
- "Expand" shows the chat of the thread inside the item, with the forms of bb. Answer a question, a plan or any other interaction there. "Collapse" closes the chat.
- "Open" shows the thread of the item.
- "Clear" removes a notice.

If bb refuses an answer, the item stays and shows the error.

## The agent tool `make_notice`

Each thread gets the agent tool `make_notice`. The agent calls it just before its turn ends, when it finished the work that came from you. The agent gives a summary, and the notice shows it. The agent does not call the tool for a short reply or to ask a question.

## The commands

```sh
bb waiting list              # print all items, the oldest first
bb waiting list --json       # the same items, as a JSON array
bb waiting clear <item-id>   # remove a notice
```

To answer an interaction from the CLI, use `bb thread interactions`.

## The list data for other plugins

A plugin that makes input requests can add list data to each request. With buttons in the list data, the person can answer with one click in the item. The plugin calls no code of the waiting list.

The plugin puts the list data under the key `waitingList`, at the top level of the data of its input request:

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

| Field | Rule |
|---|---|
| `version` | Necessary. Now only `1`. |
| `text` | Optional. A string. The list cuts it to one line. |
| `buttons` | Optional. A list of a maximum of four buttons. |
| `label` of a button | Necessary. A string that is not empty. |
| `value` of a button | Necessary. Any JSON value. The list sends it to bb as the answer of the request. |

The list data is not valid when `version` is missing or is not `1`, or when one field breaks its rule. Then the list ignores all of the list data. When the request has no list data, or the list data is not valid, the item shows the title of the request and has no buttons.

## Requirements

- bb 0.52.0 or later.
- No external service and no account.
- The row, the tab and the count use experimental parts of bb 0.52.0. A new version of bb can change them.
