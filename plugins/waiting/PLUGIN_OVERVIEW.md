When you run many agents at once, some of them stop and wait for you: a question, an approval, a plan to review, or work that is done. bb shows each one only inside its own thread. So a thread that you are not looking at can wait, unnoticed, until you happen to open it.

## What you get

**Waiting for you** puts every thread that waits for you, from all your projects, in one list. The oldest item is at the top, so you answer in the order the agents asked.

In a thread, a row shows how many items wait, and one click opens the list in the side panel. On other screens, the list has its own entry in bb's navigation.

## How it works

- Answer an approval with bb's own buttons, right in the list.
- Click **Expand** to answer a question or review a plan in that thread's chat, without leaving the thread you are in.
- Click **Open** to go to the thread.
- An agent can leave a notice when it finishes the work you gave it, so finished work waits for you too. If bb interrupts an agent's question, the list keeps a notice, so you do not lose it.

Other plugins can put their requests in the list too, with their own buttons. The commands, the agent tool and the format for plugins are in the [reference](https://github.com/sircodemane/bb-weaver/tree/main/plugins/waiting).

## Requirements

- bb 0.52.0 or later.
- No external service, no account and no separate install.
- The row, the tab and the count use experimental parts of bb, so a new version of bb can change them.
