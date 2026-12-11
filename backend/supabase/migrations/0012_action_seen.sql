-- Laptop requests finish on their own; the phone shows the result until the owner taps OK.
alter table public.actions add column if not exists seen_at timestamptz;
