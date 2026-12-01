-- Saved Ask conversations (like chat history in Claude/ChatGPT).

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.chats (user_id, updated_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb,
  created_at timestamptz not null default now()
);
create index on public.chat_messages (chat_id, created_at);

alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;

create policy "own chats" on public.chats for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own chat messages" on public.chat_messages for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
