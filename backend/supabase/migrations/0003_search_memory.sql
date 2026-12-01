-- Semantic search over a user's moments (segments) and extracted memories.
-- security invoker + auth.uid(): callers only ever see their own rows (RLS also applies).

create index if not exists segments_embedding_idx on public.segments using hnsw (embedding vector_cosine_ops);
create index if not exists memories_embedding_idx on public.memories using hnsw (embedding vector_cosine_ops);

create or replace function public.search_memory(query_embedding vector(768), match_count int default 12)
returns table (
  source text,          -- 'moment' or a memory kind (task, idea, person, topic, event)
  id uuid,
  segment_id uuid,
  title text,
  body text,
  happened_at timestamptz,
  similarity float
)
language sql stable security invoker set search_path = public
as $$
  (
    select 'moment', s.id, s.id, s.summary, s.transcript, s.started_at,
           1 - (s.embedding <=> query_embedding)
    from segments s
    where s.user_id = auth.uid() and s.embedding is not null
    order by s.embedding <=> query_embedding
    limit match_count
  )
  union all
  (
    select m.kind, m.id, m.segment_id, m.title, m.details, coalesce(seg.started_at, m.created_at),
           1 - (m.embedding <=> query_embedding)
    from memories m
    left join segments seg on seg.id = m.segment_id
    where m.user_id = auth.uid() and m.embedding is not null
    order by m.embedding <=> query_embedding
    limit match_count
  )
$$;
