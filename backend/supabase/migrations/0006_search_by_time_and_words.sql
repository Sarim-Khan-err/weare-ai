-- Ask can search the whole memory, not just the latest moments:
-- 1. meaning-based search limited to a time range ("last month", "pichle hafte");
-- 2. keyword search, for names and exact words that meaning-based search can miss ("NUST", "XIAO").
-- security invoker + auth.uid(): callers only ever see their own rows (RLS also applies).

create or replace function public.search_memory_between(
  query_embedding vector(768), match_count int, from_at timestamptz, to_at timestamptz
)
returns table (segment_id uuid, similarity float)
language sql stable security invoker set search_path = public
as $$
  (
    select s.id, 1 - (s.embedding <=> query_embedding)
    from segments s
    where s.user_id = auth.uid() and s.embedding is not null
      and s.started_at >= from_at and s.started_at < to_at
    order by s.embedding <=> query_embedding
    limit match_count
  )
  union all
  (
    select m.segment_id, 1 - (m.embedding <=> query_embedding)
    from memories m
    join segments seg on seg.id = m.segment_id
    where m.user_id = auth.uid() and m.embedding is not null
      and seg.started_at >= from_at and seg.started_at < to_at
    order by m.embedding <=> query_embedding
    limit match_count
  )
$$;

-- 'simple' config: no English stemming, so Roman Urdu and names are matched as written.
create index if not exists segments_text_idx on public.segments
  using gin (to_tsvector('simple', coalesce(summary, '') || ' ' || coalesce(transcript, '')));
create index if not exists memories_text_idx on public.memories
  using gin (to_tsvector('simple', title || ' ' || coalesce(details, '')));

create or replace function public.search_words(
  words text, match_count int, from_at timestamptz default '-infinity', to_at timestamptz default 'infinity'
)
returns table (segment_id uuid, rank float)
language sql stable security invoker set search_path = public
as $$
  with q as (select to_tsquery('simple', words) as tsq)
  (
    select s.id, ts_rank(to_tsvector('simple', coalesce(s.summary, '') || ' ' || coalesce(s.transcript, '')), q.tsq)
    from segments s, q
    where s.user_id = auth.uid()
      and to_tsvector('simple', coalesce(s.summary, '') || ' ' || coalesce(s.transcript, '')) @@ q.tsq
      and s.started_at >= from_at and s.started_at < to_at
    order by 2 desc
    limit match_count
  )
  union all
  (
    select m.segment_id, ts_rank(to_tsvector('simple', m.title || ' ' || coalesce(m.details, '')), q.tsq) + 0.1
    from memories m
    join segments seg on seg.id = m.segment_id, q
    where m.user_id = auth.uid()
      and to_tsvector('simple', m.title || ' ' || coalesce(m.details, '')) @@ q.tsq
      and seg.started_at >= from_at and seg.started_at < to_at
    order by 2 desc
    limit match_count
  )
$$;
