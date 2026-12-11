-- Loose ends: who owes each task, and decisions as their own kind.
-- owed = 'me'   : the owner promised or needs to do it ("I'll send the deck")
-- owed = 'them' : someone promised the owner ("Sara will send the contract"); who = that person
alter table public.memories drop constraint if exists memories_kind_check;
alter table public.memories add constraint memories_kind_check
  check (kind in ('task', 'idea', 'person', 'topic', 'event', 'decision'));
alter table public.memories add column if not exists owed text check (owed in ('me', 'them'));
alter table public.memories add column if not exists who text;
