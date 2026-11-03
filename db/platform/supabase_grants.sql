-- Supabase only. db:reset and db:migrate run this file when the role
-- 'authenticated' exists; plain Postgres skips it.
-- These grants only let Supabase's API roles reach the tables. Row-level
-- security (0003) still decides what each signed-in user can see and change.
-- Signed-out visitors (anon) get no table access at all.

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
