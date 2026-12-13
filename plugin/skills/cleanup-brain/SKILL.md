---
name: cleanup-brain
description: Structural cleanup pass over the user's Second Brain, and the procedure for closing a finished project. Checks the Inbox, stale radar threads, duplicate and empty people, projects and topics, and project status. Proposes everything; nothing changes without approval. Triggers on "cleanup my brain", "tidy the brain", "run a cleanup", "clean up my second brain", "close a project".
---

# Cleanup brain

Checks the shape of the brain through the `second-brain` MCP tools. It reads, proposes a
numbered report, and applies only what the user approves. It never edits the wording of a capture.

If the `second-brain` tools are missing, the Second Brain app is not running. Say so and stop.

In Claude Code and other hosts without widgets, pass `format: 'text'` to every read.

## The checks

### 1. Inbox

`search_brain` with `unassigned: true`. List captures older than 14 days with a proposed person,
project, or topic, or "archive". Propose only names that exist.

### 2. Stale radar threads

`search_brain` with `kind: 'thread'`, `status: 'open'`. List threads older than 30 days. For each,
the user keeps it, resolves it, or archives it.

### 3. Duplicate people, projects, and topics

From `list_entities`, pair names that look like the same thing: spelling variants, a first name
and a full name, the same name in two languages. Propose which one survives. Applying moves every
capture with `update_snippets` (add the survivor, remove the duplicate). The user then deletes the
empty duplicate in the app (`m`, Manage).

### 4. Empty entities

People, projects, and topics with zero captures. Propose deleting them in the app.

### 5. Project status

- Active projects with no capture in 60 days: ask whether to pause or close them.
- Done projects with open threads: list the threads so the user can resolve or move them.

## Closing a project

When the user says a project is done:

1. List its open threads. The user resolves, moves, or keeps each one.
2. Ask for the outcome in one line. It is their sentence; offer a draft only if they ask. Capture
   it verbatim as a `decision` on the project.
3. Set the project's status to `done` with `upsert_entities`. Leave its captures where they are.

## Output

```
Cleanup, [date]

1. Inbox: findings or "clean"
...
Reply "1, 3 → apply", "5 → archive", "skip 8", or "apply all".
```

One line per finding, numbered continuously. Apply approved changes in as few `update_snippets`
calls as possible, then report what changed.

Run when the user asks, monthly or when the brain feels messy.
