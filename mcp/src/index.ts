#!/usr/bin/env node
// Dot AI MCP server: gives coding agents (Claude Code, Codex, ...) read-only access
// to your Dot memories over stdio, plus three small task actions (add, done, reschedule) that
// agents ask the user to approve before running.
//
//   node src/index.ts login    sign in once (opens your browser)
//   node src/index.ts whoami   show the signed-in account
//   node src/index.ts logout   sign out and delete the saved session
//   node src/index.ts          run the MCP server (what agents launch)
//
// stdout belongs to the MCP protocol: everything human-readable goes to stderr.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { login } from './login.ts';
import { aboutMe, addTask, approvedActions, askMemory, finishAction, completeTask, getDay, openTasks, people, rescheduleTask, searchMoments } from './memory.ts';
import { supabase } from './supabase.ts';

const NOT_SIGNED_IN = 'Not signed in to Dot. Open a terminal in the Dot AI `mcp` folder, run `npm run login`, then try again.';

/** Wrap a tool so errors come back as readable tool errors instead of crashing the server. */
function tool(run: () => Promise<string>) {
  return async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return { content: [{ type: 'text' as const, text: NOT_SIGNED_IN }], isError: true };
      return { content: [{ type: 'text' as const, text: await run() }] };
    } catch (e) {
      return { content: [{ type: 'text' as const, text: `Dot error: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
    }
  };
}

async function serve() {
  const server = new McpServer({ name: 'weare', version: '0.1.0' });
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    'ask_memory',
    {
      title: 'Ask Dot',
      description:
        "Ask a question about the user's own day, conversations, people, ideas and plans. Answers come only from what " +
        'Dot captured, with cited moments. Use for anything like "what did Ali say about the deck?" or "what did I decide yesterday?".',
      inputSchema: { question: z.string().min(1).max(1000).describe('The question, in plain language') },
      annotations: readOnly,
    },
    ({ question }) => tool(() => askMemory(question))(),
  );

  server.registerTool(
    'open_tasks',
    {
      title: 'Open tasks',
      description: "The user's unfinished tasks and upcoming events captured by Dot, soonest due first.",
      annotations: readOnly,
    },
    tool(() => openTasks()),
  );

  server.registerTool(
    'get_day',
    {
      title: 'Get a day',
      description: 'Everything Dot captured on one day: the day summary, then each moment with its tasks, ideas and people.',
      inputSchema: { date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD; defaults to today') },
      annotations: readOnly,
    },
    ({ date }) => tool(() => getDay(date))(),
  );

  server.registerTool(
    'search_moments',
    {
      title: 'Search moments',
      description: 'Find moments that mention specific words (names, projects, places), with transcripts. Newest first.',
      inputSchema: {
        query: z.string().min(1).max(200).describe('Words to look for'),
        limit: z.number().int().min(1).max(25).optional().describe('Max moments (default 10)'),
      },
      annotations: readOnly,
    },
    ({ query, limit }) => tool(() => searchMoments(query, limit))(),
  );

  server.registerTool(
    'people',
    {
      title: 'People',
      description: 'People the user has talked to or about, with what each of them said and when they were last mentioned.',
      annotations: readOnly,
    },
    tool(() => people()),
  );

  // Actions change the user's data, so they are not read-only: agents ask the user before each call.
  const action = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const taskId = z.string().uuid().describe('Task id from open_tasks');

  server.registerTool(
    'add_task',
    {
      title: 'Add a task',
      description: 'Add a task to the user’s Dot (shows on their phone’s Today screen, with a reminder if it has a due time). Only do this when the user asked.',
      inputSchema: {
        title: z.string().min(1).max(120).describe('The task, short, e.g. "Send Ahmed the pitch deck"'),
        details: z.string().max(300).optional().describe('Optional extra detail'),
        due_at: z.string().optional().describe('Optional due time, ISO 8601 with offset, e.g. 2026-12-11T17:00:00+05:00'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    ({ title, details, due_at }) => tool(() => addTask(title, details, due_at))(),
  );

  server.registerTool(
    'complete_task',
    {
      title: 'Mark a task done',
      description: 'Mark one of the user’s tasks as done (it shows ticked on their phone). Get the id from open_tasks. Only do this when the user asked.',
      inputSchema: { id: taskId },
      annotations: action,
    },
    ({ id }) => tool(() => completeTask(id))(),
  );

  server.registerTool(
    'about_me',
    {
      title: 'What Dot knows about the user',
      description: 'Facts the user said about themself: preferences, people in their life and who they are, routines, work. Use to tailor what you do for them.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => tool(() => aboutMe())(),
  );

  server.registerTool(
    'approved_actions',
    {
      title: 'Requests the user approved',
      description:
        'Things the user asked Dot to do out loud ("Hey Dot, update the pricing page") and approved on their phone, oldest first, with ids. Work on these when the user asks you to check Dot, then report each with finish_action.',
      inputSchema: {},
      annotations: readOnly,
    },
    () => tool(() => approvedActions())(),
  );

  server.registerTool(
    'finish_action',
    {
      title: 'Report an approved request done',
      description: 'After doing an approved request, report the result so it shows as done on the user’s phone. Set ok=false with the reason if you could not do it.',
      inputSchema: {
        id: z.string().uuid().describe('Request id from approved_actions'),
        result: z.string().min(1).describe('One or two sentences on what you did'),
        ok: z.boolean().default(true),
      },
      annotations: action,
    },
    ({ id, result, ok }) => tool(() => finishAction(id, result, ok))(),
  );

  server.registerTool(
    'reschedule_task',
    {
      title: 'Change a task’s due date',
      description: 'Move one of the user’s tasks to a new due date and time; the phone reminder moves with it. Get the id from open_tasks. Only do this when the user asked.',
      inputSchema: { id: taskId, due_at: z.string().describe('New due time, ISO 8601 with offset, e.g. 2026-12-11T17:00:00+05:00') },
      annotations: action,
    },
    ({ id, due_at }) => tool(() => rescheduleTask(id, due_at))(),
  );

  await server.connect(new StdioServerTransport());
  console.error('Dot MCP server running (stdio).');
}

const command = process.argv[2];
try {
  if (command === 'login') {
    console.error(`Signed in as ${await login()}. Your agents can now use Dot.`);
  } else if (command === 'logout') {
    await supabase.auth.signOut({ scope: 'local' });
    console.error('Signed out of Dot on this computer.');
  } else if (command === 'whoami') {
    const { data } = await supabase.auth.getUser();
    console.error(data.user ? `Signed in as ${data.user.email}` : 'Not signed in.');
  } else if (command === 'helper') {
    const { helper } = await import('./helper.ts');
    await helper(process.argv.includes('--once'));
  } else if (!command) {
    await serve();
  } else {
    console.error(`Unknown command "${command}". Use: login | logout | whoami | helper | (no command to serve)`);
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
