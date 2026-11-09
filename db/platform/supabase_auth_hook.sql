-- Supabase only. db:reset and db:migrate run this file when the role 'supabase_auth_admin'
-- exists. supabase/config.toml points the "before user created" hook here.
--
-- The app sends sign-in links only to listed emails, but Supabase's sign-in API is public.
-- This hook stops it creating a sign-in identity for any email that is not on the list, so
-- nobody can use the API directly to get links sent to unlisted addresses.

create or replace function hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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

-- Only a session started by an emailed sign-in link counts (decision 127). Supabase's sign-in
-- API would also let anyone set a password on a listed email before its owner first signs in
-- and then sign in with it; such a session has no "otp" step in its amr claim. me() asks this
-- function, so the rule holds for the app and for anyone calling the Data API directly.
-- If another sign-in method is ever added (Google would be "oauth"), accept it here and in
-- startedByEmailLink (src/lib/platform/supabase-auth.ts), or its users are locked out silently.
create or replace function auth_method_allowed() returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (
    select 1
      from jsonb_array_elements(case jsonb_typeof(c.claims -> 'amr') when 'array' then c.claims -> 'amr' else '[]'::jsonb end) m
     where coalesce(m ->> 'method', m #>> '{}') = 'otp')
    from (select nullif(current_setting('request.jwt.claims', true), '')::jsonb as claims) c
$$;
comment on function auth_method_allowed() is 'internal: whether the session was started by an emailed sign-in link';
revoke execute on function auth_method_allowed() from public, anon, authenticated;
