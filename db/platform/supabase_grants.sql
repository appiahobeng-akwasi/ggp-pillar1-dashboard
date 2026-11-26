-- Supabase only. db:reset and db:migrate run this file when the role
-- 'authenticated' exists; plain Postgres skips it.
-- These grants only let Supabase's API roles reach the tables. Row-level
-- security (0003) still decides what each signed-in user can see and change.
-- Signed-out visitors (anon) get no table access and cannot call any function, and nor can
-- PUBLIC (every role), so no function is open to anyone not granted it here.

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
-- Text matching for possible duplicates (migration 0044) lives in the schema "extensions".
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    grant usage on schema extensions to authenticated, service_role;
  end if;
end $$;
-- Postgres lets everyone (PUBLIC) run a new function, and anon inherits that, so revoking from
-- anon alone left most functions callable by signed-out visitors through the Data API (pen
-- test PT-04). Take PUBLIC's right away from every function here and from functions made later;
-- the signed-in role and the server keep theirs, and the sign-in hook has its own grant.
revoke execute on all functions in schema public from public;
alter default privileges in schema public revoke execute on functions from public;
-- Fail closed (decision 127). A hosted Supabase project gives anon and the signed-in role every
-- right on each new table, sequence and function the moment a migration creates it. If a
-- migration run stopped half-way, before this file ran, those rights would stay. Take the
-- defaults away: a new object is reachable only after this file has granted it, which every
-- db:migrate does at its end, and the runner now does even when a migration fails.
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public grant execute on functions to service_role;
-- TRUNCATE ignores row-level security; nobody but the owner needs it, nor REFERENCES or TRIGGER.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

revoke insert, update, delete on upload_batches from authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;

-- Functions whose comment starts with 'internal:' are for the server and the workflow
-- functions only (convention set in migration 0004).
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and obj_description(p.oid, 'pg_proc') like 'internal:%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
