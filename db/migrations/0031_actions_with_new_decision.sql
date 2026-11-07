-- 0031: a new decision and its follow-up actions in one update (decision 123).
--
-- The on-screen form "Record a decision" sends the decision and any further follow-up actions
-- together, so they are checked and approved as one package. Each action points at the
-- decision (source_type 'decision', source_id DC-...), but until the package is approved the
-- decision does not exist, so the action's reforms could not be worked out from it. The action
-- then looked programme-wide: a reform lead's package was refused (B11) at the gate, and reform
-- leads could neither approve nor return it.
--
-- package_row_reforms(row, rows) works a row's reforms out within its package: for an action
-- whose source does not exist yet, it takes the reforms of the row in the same package that
-- creates that source (its reform links). Nothing the sender writes into the action row is
-- trusted for this. An action pointing at a source that neither exists nor is created in the
-- package gets no reforms from it, and is refused anyway (B03 at the gate and at approval).
-- On approval the source is applied first, so apply_payload_row checks the action against the
-- source's real reforms again (B11, W05).
--
-- The gate (B11), user_may_approve (who sees and may approve it), return_submission and the
-- submission's reform_ids use it. payload_row_reforms(row) is unchanged.

create or replace function package_row_reforms(p_row jsonb, p_rows jsonb) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  r text[] := payload_row_reforms(p_row);
  v_type text := p_row -> 'fields' ->> 'source_type';
  v_source text := nullif(trim(p_row -> 'fields' ->> 'source_id'), '');
  src jsonb;
begin
  if p_row ->> 'entity' = 'action' and v_type in ('decision', 'risk', 'adaptation') and v_source is not null
     and not object_exists(v_type, v_source) and jsonb_typeof(p_rows) = 'array' then
    select value into src
      from jsonb_array_elements(p_rows)
     where value ->> 'entity' = v_type and value ->> 'op' = 'create' and nullif(trim(value ->> 'id'), '') = v_source
     limit 1;
    if src is not null then r := r || payload_row_reforms(src); end if;
  end if;
  return coalesce((select array_agg(distinct x order by x) from unnest(r) x where x is not null), '{}');
end $$;
revoke execute on function package_row_reforms(jsonb, jsonb) from public;
comment on function package_row_reforms(jsonb, jsonb) is 'internal: approval workflow';

-- The submission's reforms (as 0005), now within the package.
create or replace function submissions_derive() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb := case when jsonb_typeof(new.payload -> 'rows') = 'array' then new.payload -> 'rows' else '[]' end;
begin
  new.reform_ids := coalesce((select array_agg(distinct x order by x)
                                from jsonb_array_elements(v_rows) as e(v), unnest(package_row_reforms(e.v, v_rows)) x), '{}');
  new.entities := coalesce((select array_agg(distinct e.v ->> 'entity' order by e.v ->> 'entity')
                              from jsonb_array_elements(v_rows) as e(v) where e.v ->> 'entity' is not null), '{}');
  return new;
end $$;

-- Who may approve a submission (as 0012), now within the package.
create or replace function user_may_approve(p_user uuid, p_submission uuid, p_break_glass boolean default false) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  u app_users;
  s submissions;
  r jsonb;
begin
  select * into u from app_users where user_id = p_user and is_active;
  select * into s from submissions where submission_id = p_submission;
  if u.user_id is null or s.submission_id is null or s.status <> 'proposed' then return false; end if;
  if u.app_role = 'super_admin' then return p_break_glass; end if;
  if s.submitted_by = u.user_id or s.on_behalf_of_person_id is not distinct from u.person_id then return false; end if;
  if coalesce(jsonb_typeof(s.payload -> 'rows'), '') <> 'array' then return false; end if;
  for r in select value from jsonb_array_elements(s.payload -> 'rows') loop
    if row_on_behalf(r, s) is not distinct from u.person_id then return false; end if;
    if not user_can_approve_row(u.user_id, r ->> 'entity', package_row_reforms(r, s.payload -> 'rows')) then return false; end if;
  end loop;
  return true;
end $$;

-- Returning a submission (as 0005), now within the package.
create or replace function return_submission(p_submission uuid, p_note text) returns submissions
language plpgsql security definer set search_path = public as $$
declare
  v_me app_users := me();
  s submissions;
  r jsonb;
  n int := 0;
  v_note text := nullif(trim(p_note), '');
begin
  if v_me.user_id is null then perform workflow_error('W05', null, null, null, 'only an active user can return a submission'); end if;
  if v_note is null then perform workflow_error('W06', null, 'review_note', null, 'say what needs fixing'); end if;
  select * into s from submissions where submission_id = p_submission for update;
  if not found then perform workflow_error('W01', null, 'submission_id', p_submission::text, 'submission not found'); end if;
  if s.status <> 'proposed' then perform workflow_error('W02', null, 'status', s.status, 'only a proposed submission can be returned'); end if;
  if v_me.user_id = s.submitted_by then
    perform workflow_error('W04', null, 'submitted_by', s.submitted_by::text, 'withdraw your own submission instead of returning it');
  end if;
  if coalesce(jsonb_typeof(s.payload -> 'rows'), '') = 'array' then
    for r in select value from jsonb_array_elements(s.payload -> 'rows') loop
      n := n + 1;
      if not user_can_approve_row(v_me.user_id, r ->> 'entity', package_row_reforms(r, s.payload -> 'rows')) then
        perform workflow_error('W05', n, 'reform_id', null, 'you may not review this row');
      end if;
    end loop;
  end if;

  perform set_config('app.actor_user_id', v_me.user_id::text, true);
  perform set_config('app.submission_id', s.submission_id::text, true);
  update submissions set status = 'returned', reviewer = v_me.user_id, reviewed_at = now(), review_note = v_note
   where submission_id = s.submission_id
  returning * into s;
  perform notify_submitter(s, 'submission_returned');
  perform set_config('app.actor_user_id', '', true);
  perform set_config('app.submission_id', '', true);
  return s;
end $$;
