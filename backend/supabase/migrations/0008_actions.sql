-- Proposed actions: "Hey Ezo, email the founders I met today" becomes a draft the owner approves on the phone.
-- Nothing runs until status = 'approved'. Email and calendar run on the phone; 'computer' and 'other'
-- are picked up by the owner's agents (Claude Code, Codex) through the MCP server.
create table if not exists public.actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  segment_id uuid references public.segments on delete set null,
  kind text not null check (kind in ('email', 'message', 'calendar', 'task', 'computer', 'other')),
  title text not null,          -- one line for the card: "Email 3 founders a follow-up"
  said text not null,           -- the owner's exact words, shown on the card
  draft jsonb not null default '{}'::jsonb,  -- {to: [], subject, body, when, where, steps}
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'done', 'dismissed')),
  result text,                  -- what the agent reported back
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists actions_user_status on public.actions (user_id, status, created_at desc);
alter table public.actions enable row level security;
drop policy if exists "own actions" on public.actions;
create policy "own actions" on public.actions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
