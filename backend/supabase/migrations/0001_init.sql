-- Weare AI: initial schema
-- Audio is never stored long-term: chunks are deleted after transcription.

create extension if not exists vector;

-- Per-user settings (capture mode lives here so it syncs across devices)
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  capture_mode text not null default 'manual'
    check (capture_mode in ('always_on', 'push_to_talk', 'manual')),
  language_hint text not null default 'ur-en',
  digest_hour smallint not null default 22 check (digest_hour between 0 and 23),
  voice_enrolled boolean not null default false,
  created_at timestamptz not null default now()
);

-- One speech segment detected by on-device VAD
create table public.segments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  capture_mode text not null,
  status text not null default 'uploaded'
    check (status in ('uploaded', 'transcribing', 'transcribed', 'extracted', 'failed')),
  audio_path text,            -- storage path; nulled once audio is deleted
  transcript text,
  speaker_labels jsonb,       -- [{start, end, speaker: 'me' | 'speaker_2' ...}]
  embedding vector(768),
  created_at timestamptz not null default now()
);
create index on public.segments (user_id, started_at desc);

-- Things extracted from segments
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  segment_id uuid references public.segments on delete set null,
  kind text not null check (kind in ('task', 'idea', 'person', 'topic', 'event')),
  title text not null,
  details text,
  due_at timestamptz,
  done boolean not null default false,
  embedding vector(768),
  created_at timestamptz not null default now()
);
create index on public.memories (user_id, kind, created_at desc);

create table public.digests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  summary text not null,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);

-- Row level security: every user only sees their own rows
alter table public.profiles enable row level security;
alter table public.segments enable row level security;
alter table public.memories enable row level security;
alter table public.digests  enable row level security;

create policy "own profile"  on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "own segments" on public.segments for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own memories" on public.memories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own digests"  on public.digests  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Auto-create profile on sign-up
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Private bucket for temporary audio chunks: {user_id}/{segment_id}.m4a
insert into storage.buckets (id, name, public) values ('audio', 'audio', false);
create policy "own audio" on storage.objects for all
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
