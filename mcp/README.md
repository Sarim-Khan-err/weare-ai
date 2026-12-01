# Weare MCP server

Gives coding agents (Claude Code, Codex, any MCP client) **read-only** access to your Weare memories, so you can say things like *"check what Shahzad asked for and add it to the backlog"*.

It runs on your computer over stdio and reads your memories **as you**: you sign in once with the same Google account as the app, and row-level security limits it to your own data. No admin keys are stored.

## Tools

| Tool | What it returns |
|---|---|
| `ask_memory(question)` | A cited answer from your memories (same brain as the Ask tab; not saved to your chat history) |
| `open_tasks()` | Unfinished tasks and upcoming events, soonest due first |
| `get_day(date?)` | One day: the day summary, then every moment with its tasks, ideas and people |
| `search_moments(query, limit?)` | Moments mentioning those words, with transcripts |
| `people()` | Everyone you've talked to or about, what they said, when last mentioned |

All tools are read-only. Actions (e.g. ticking a task) will come later behind an approval step.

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
