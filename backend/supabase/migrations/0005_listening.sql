-- What Gemini heard: the setting, and separate conversations (threads) with their own summaries.
-- speaker_labels (from 0001) now holds the lines: [{at, speaker, to, thread, text}].
alter table public.segments add column if not exists scene jsonb;    -- {kind, place, note}
alter table public.segments add column if not exists threads jsonb;  -- [{id, title, main, summary}]
