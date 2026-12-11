-- Settings shows whether Google is connected, and can disconnect it, without the app ever reading the token.
create or replace function public.google_connected() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from google_tokens where user_id = auth.uid());
$$;
create or replace function public.disconnect_google() returns void
language sql security definer set search_path = public as $$
  delete from google_tokens where user_id = auth.uid();
$$;
revoke all on function public.google_connected() from public, anon;
revoke all on function public.disconnect_google() from public, anon;
grant execute on function public.google_connected() to authenticated;
grant execute on function public.disconnect_google() to authenticated;
