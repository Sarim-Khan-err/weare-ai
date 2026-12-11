-- What Dot knows about the owner ("vegetarian", "co-founder is Hamza", "gym at 7am"), like a chatbot's memory.
-- Learned only from the owner's own words; shown on the phone to keep or remove; used when answering in Ask.
create table if not exists public.facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  text text not null,
  segment_id uuid references public.segments on delete set null,
  status text not null default 'new' check (status in ('new', 'kept')),
  created_at timestamptz not null default now()
);
create index if not exists facts_user on public.facts (user_id, created_at desc);
alter table public.facts enable row level security;
drop policy if exists "own facts" on public.facts;
create policy "own facts" on public.facts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
