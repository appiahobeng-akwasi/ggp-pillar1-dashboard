-- Supabase only. db:reset and db:migrate run this file when the role 'supabase_auth_admin'
-- exists. supabase/config.toml points the "before user created" hook here.
--
-- The app sends sign-in links only to listed emails, but Supabase's sign-in API is public.
-- This hook stops it creating a sign-in identity for any email that is not on the list, so
-- nobody can use the API directly to get links sent to unlisted addresses.

create or replace function hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if is_allowed_email(event -> 'user' ->> 'email') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This email address is not registered for the dashboard.'));
end $$;
comment on function hook_before_user_created(jsonb) is 'internal: Supabase sign-in hook';

revoke execute on function hook_before_user_created(jsonb) from public, anon, authenticated;
-- The sign-in service must be able to reach the schema. A new database grants this to everyone
-- by default; a database restored from a backup (pg_restore --no-privileges) does not, and then
-- nobody can sign in (Quality Gate issue QG-ISS-07).
grant usage on schema public to supabase_auth_admin;
grant execute on function hook_before_user_created(jsonb) to supabase_auth_admin;
