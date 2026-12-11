# Dot MCP server

Gives coding agents (Claude Code, Codex, any MCP client) access to your Dot memories, plus three small task actions, so you can say things like *"check what Shahzad asked for and add it to the backlog"*.

It runs on your computer over stdio and reads your memories **as you**: you sign in once with the same Google account as the app, and row-level security limits it to your own data. No admin keys are stored.

## Tools

| Tool | What it returns |
|---|---|
| `ask_memory(question)` | A cited answer from your memories (same brain as the Ask tab; not saved to your chat history) |
| `open_tasks()` | Unfinished tasks and upcoming events, soonest due first |
| `get_day(date?)` | One day: the day summary, then every moment with its tasks, ideas and people |
| `search_moments(query, limit?)` | Moments mentioning those words, with transcripts |
| `people()` | Everyone you've talked to or about, what they said, when last mentioned |
| `about_me()` | What Dot knows about you from your own words: preferences, who people are, routines |

| `add_task(title, details?, due_at?)` | **Action.** Add a task; it shows on your phone's Today screen with a reminder |
| `complete_task(id)` | **Action.** Mark a task done (id from `open_tasks`); it shows ticked on your phone |
| `reschedule_task(id, due_at)` | **Action.** Move a task's due date and time; the phone reminder moves with it |
| `approved_actions()` | Requests the user spoke to the band ("Hey Dot, update my pricing page") and approved on their phone. This is how the band controls your computer: ask Claude Code or Codex to "check Dot" and it does them |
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

## Laptop helper: "Hey Dot, do this on my laptop"

Requests you approve on the phone for your computer ("update the pricing table on my site", "find three
flights to Dubai under $300 next week") are carried out by Claude Code on this laptop:

```bash
npm run helper            # keeps running; checks every 20 seconds
npm run helper -- --once  # does what is waiting, then stops
```

- It works only inside one folder, `~/Dot` by default (set `DOT_WORKDIR` to your project).
- Tools: read, edit and write files there, and search or read the web. No shell commands, so it cannot
  install, delete outside that folder or run programs. Widen with `DOT_HELPER_TOOLS` if you want to.
- It never sends, buys, pays or signs up; it says what you need to do instead.
- The phone shows "Working on it…", then the result, with **Try again** if it failed.
- Needs Claude Code installed and signed in (`claude`, then `/login`).

## Development

```bash
npm run typecheck
npm run smoke                                   # list tools + call open_tasks
npm run smoke -- get_day '{"date":"2026-12-01"}'
```

stdout is reserved for the MCP protocol; log to stderr only.
