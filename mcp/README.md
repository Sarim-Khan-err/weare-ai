# Weare MCP server

Gives coding agents (Claude Code, Codex, any MCP client) access to your Weare memories, plus three small task actions, so you can say things like *"check what Shahzad asked for and add it to the backlog"*.

It runs on your computer over stdio and reads your memories **as you**: you sign in once with the same Google account as the app, and row-level security limits it to your own data. No admin keys are stored.

## Tools

| Tool | What it returns |
|---|---|
| `ask_memory(question)` | A cited answer from your memories (same brain as the Ask tab; not saved to your chat history) |
| `open_tasks()` | Unfinished tasks and upcoming events, soonest due first |
| `get_day(date?)` | One day: the day summary, then every moment with its tasks, ideas and people |
| `search_moments(query, limit?)` | Moments mentioning those words, with transcripts |
| `people()` | Everyone you've talked to or about, what they said, when last mentioned |

| `add_task(title, details?, due_at?)` | **Action.** Add a task; it shows on your phone's Today screen with a reminder |
| `complete_task(id)` | **Action.** Mark a task done (id from `open_tasks`); it shows ticked on your phone |
| `reschedule_task(id, due_at)` | **Action.** Move a task's due date and time; the phone reminder moves with it |
| `approved_actions()` | Requests the user spoke to the band ("Hey Ezo, update my pricing page") and approved on their phone. This is how the band controls your computer: ask Claude Code or Codex to "check Ezo" and it does them |
| `finish_action(id, result, ok)` | **Action.** Report an approved request done (or why not); it clears from the phone |

The actions change your data, so they are not marked read-only: your agent asks you before each one runs. They only touch your own tasks.

## Setup (Node 23.6+; runs TypeScript directly, no build step)

```bash
cd mcp
npm install
npm run login        # opens your browser; sign in with Google
npm run whoami       # check
```

Connect it to Claude Code (once):

```bash
claude mcp add weare --scope user -- node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "D:/Weare Ai/mcp/src/index.ts"
```

Other clients: run the same `node ... src/index.ts` command as a stdio server.

The session is stored in `~/.weare/session.json` (your home folder). `npm run logout` deletes it.

## Development

```bash
npm run typecheck
npm run smoke                                   # list tools + call open_tasks
npm run smoke -- get_day '{"date":"2026-12-01"}'
```

stdout is reserved for the MCP protocol; log to stderr only.
