-- 'unknown': a promise was made, but without the owner's voice sample we can't tell if it was theirs.
alter table public.memories drop constraint if exists memories_owed_check;
alter table public.memories add constraint memories_owed_check check (owed in ('me', 'them', 'unknown'));
