-- One-line summary of each segment, written by process-segment.
alter table public.segments add column if not exists summary text;
