-- The app saves its Gmail permission through this function: an upsert needs read access to the row,
-- and the app must never read the token back. Runs as owner, only ever for the caller's own row.
drop policy if exists "write own token" on public.google_tokens;
drop policy if exists "update own token" on public.google_tokens;
create or replace function public.save_google_token(token text) returns void
language sql security definer set search_path = public as $$
  insert into google_tokens (user_id, refresh_token, updated_at)
  values (auth.uid(), token, now())
  on conflict (user_id) do update set refresh_token = excluded.refresh_token, updated_at = now();
$$;
revoke all on function public.save_google_token(text) from public, anon;
grant execute on function public.save_google_token(text) to authenticated;
