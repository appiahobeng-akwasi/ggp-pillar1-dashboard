-- Runs merge_institutionalised_stage() (migration 0047, decision 184) once the seed has loaded.
-- The seeds above load the eight stages of the source workbooks after every migration has run,
-- so on a new database the merge has to happen here. On a database that ran 0047 after its seed
-- (the hosted one), there is nothing left to merge and this does nothing.
-- Written by hand: it holds no data, only the call. Seeds 0100 to 0120 stay as generated.
begin;
set local app.actor_user_id = '';
select merge_institutionalised_stage();
commit;
