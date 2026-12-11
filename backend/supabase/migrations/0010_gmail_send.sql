-- Sending approved emails from the owner's own Gmail.
-- google_tokens: the Google refresh token from sign-in (gmail.send scope). The app may write its own row
-- but never read it back; only the send-email function (service role) reads it.
create table if not exists public.google_tokens (
  user_id uuid primary key references auth.users on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.google_tokens enable row level security;
drop policy if exists "write own token" on public.google_tokens;
drop policy if exists "update own token" on public.google_tokens;
create policy "write own token" on public.google_tokens for insert with check (user_id = auth.uid());
create policy "update own token" on public.google_tokens for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- contacts: names Dot heard, matched to the email address the owner used. "Email Sara" finds her next time.
create table if not exists public.contacts (
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  email text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);
alter table public.contacts enable row level security;
drop policy if exists "own contacts" on public.contacts;
create policy "own contacts" on public.contacts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
