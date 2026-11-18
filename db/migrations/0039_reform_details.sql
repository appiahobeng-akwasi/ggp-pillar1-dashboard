-- 0039: a reform's own details can be changed through a submission (decision 152).
--
-- Until now a reform's name, scope note and lead institutions could only be changed by a seed.
-- They now go the way every other change goes: a submission, the data quality gate, approval by
-- someone else, then apply_submission() in one transaction with the audit context set
-- (CLAUDE.md rule 2). Nobody writes the reforms table directly.
--
-- 1. `reform` becomes an entity a submission may carry. Only four descriptive columns are
--    writable: the English and French names, the scope note and the lead institutions. The code
--    (reform_id), the stage (worked out from the stage records, migration 0024) and the rating
--    are not, so apply_payload_row() refuses them with W07 like any column not listed.
-- 2. A submission can change a reform, never add one: the scope fixes the reforms. A trigger
--    refuses an insert made while a submission is being applied. Seeds and migrations, which run
--    outside a submission, are not affected.
--
-- Nothing else is needed. object_exists(), object_reforms() and payload_row_reforms() already
-- know a reform (0005, 0033), so the scope checks work as for a workstream: the sender needs the
-- reform in their scope (B11), the approver needs the right to approve for it (W05) and must not
-- be the sender (W04). The reforms table already has its audit trigger (0002) and its read
-- policies (0003); no table is added, so no policy is added. Plain Postgres throughout.

insert into submission_entities (entity, table_name, pk_column, link_table, writable_columns) values
  ('reform', 'reforms', 'reform_id', null, array['name_en', 'name_fr', 'scope_note', 'lead_institutions']);

create or replace function reforms_not_added_by_submission() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if nullif(current_setting('app.submission_id', true), '') is not null then
    -- The same shape as workflow_error() gives (0005), without a row number: the trigger does not know it.
    raise exception using
      errcode = 'P0001',
      message = 'W07: a reform cannot be added by a submission; its details can be changed',
      hint = jsonb_build_object('code', 'W07', 'row', null, 'field', 'op', 'value', 'create')::text;
  end if;
  return new;
end $$;
comment on function reforms_not_added_by_submission() is 'internal: the scope fixes the reforms; a submission may change one, never add one';
revoke execute on function reforms_not_added_by_submission() from public;

create trigger reforms_not_added_by_submission before insert on reforms
  for each row execute function reforms_not_added_by_submission();
