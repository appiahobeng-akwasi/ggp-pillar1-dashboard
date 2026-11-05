-- 0023: let each user choose whether the desktop navigation stays fixed or can be hidden.

alter table people
  add column sidebar_behavior text not null default 'static'
  check (sidebar_behavior in ('static', 'collapsible'));

create or replace function set_my_sidebar_behavior(p_behavior text) returns void
language plpgsql security definer set search_path = public as $$
declare v_person uuid := (me()).person_id;
begin
  if v_person is null then
    perform workflow_error('W05', null, null, null, 'only a signed-in user can change their sidebar preference');
  end if;
  if p_behavior is null or p_behavior not in ('static', 'collapsible') then
    raise exception 'sidebar behavior must be static or collapsible' using errcode = '22023';
  end if;
  update people set sidebar_behavior = p_behavior, updated_at = now() where person_id = v_person;
end $$;
