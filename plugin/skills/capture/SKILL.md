---
name: capture
description: Save the user's thoughts, decisions, and open questions verbatim into Second Brain through its MCP server, labelled with people, projects, and topics. Triggers on "capture this", "save this", "log this", "put this in my brain", the same request in another language (such as "onthoud dit"), or "capture the decisions from my meeting with X". Mentioning a person or project is not a trigger.
---

# Capture

The user says what to keep; you file it, word for word. Speed matters more than perfect labels: a
capture in the Inbox is safe, a lost one is not. Write first, then sort out what is unclear.

If the `second-brain` tools are missing, the Second Brain app is not running. Say so and stop.
Never fall back to another notes app.

## Write rules

- **Verbatim.** The body is the user's words exactly, in the language they used. Drop only the
  command around it ("capture this:"). Never rephrase, summarise, translate, fix grammar, or merge
  two captures into one.
- **Explicit only.** Write when the user asks. A name in conversation is never a reason to capture.
- **Not a task manager.** An action the user will do belongs in their task manager. Offer to add it
  there if one is connected; don't capture it.
- **Output format.** In Claude Code and other hosts without widgets, pass `format: 'text'`. In
  hosts that render the widget, confirm in one line and don't re-list what it shows.

## Kind

Pick one from the user's wording; when unsure, `thought`.

- `decision`: something is settled. "We're going with", "decided", "agreed".
- `thread`: an open question, or something they are waiting on or want to keep on their radar.
- `thought`: everything else.

## Labels

1. Call `list_entities` once per conversation, and reuse the names it returns.
2. Label only with names that clearly match an existing person, project, or topic. Shared words
   are not a match.
3. Pass names as the user would say them. The server matches by name or slug.

## One capture

Call `capture_snippets` with one item straight away. Then:

- **All labels found:** confirm in one line, such as "Saved as a decision on Pricing".
- **No obvious label:** it lands in the Inbox. Ask one question: "Where does this go?", with up to
  three likely names. In widget hosts the picker opens on its own and the user can click instead.
- **Unknown name:** the result lists it under "Labels not found" with the closest matches. Ask
  which one they meant, or whether to create it.

Apply the answer with `update_snippets` (`add: [{ type, name }]`). Create a new person, project,
or topic only when the user asks: pass `createMissing: true`. Confirm unusual spellings first,
since names often arrive dictated.

## Bulk captures

For a pasted list, or "capture the decisions from my meeting with X":

1. Collect candidate items. From a meeting, use only lines the user wrote or said themselves:
   their own notes or their transcript turns. Never paraphrase someone else's words into theirs.
2. Show a numbered list: kind, labels, and the first line of each. Wait for "apply all", "1, 3",
   or edits.
3. Send every approved item in one `capture_snippets` call, up to 100 per call. Give each a stable
   `requestId` from its source, such as `meeting:<meetingId>:<n>`, and set `capturedAt` to when it
   was said. A retry then never creates duplicates.
4. Report in one line: how many were saved, how many already existed, and what needs a label.

## Changing captures

The user can ask to relabel, change kind, resolve a thread, or archive. Use `update_snippets`, one
call for all of them. Change the body only when the user dictates the new wording. Delete only when
they say delete, with `delete_snippet`.
