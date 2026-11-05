-- 0029: tolerances confirmed (decision 113, replaces the bands of decision 108).
--
-- Two bands instead of three: up to 30 days past the original plan the owner manages it; beyond
-- 30 days the Programme Director decides. There is no reform lead band. src/lib/tolerance.ts
-- mirrors this and a test checks the two agree.

create or replace function delivery_tolerance(p_slip_days int) returns text
language sql immutable as $$
  select case when p_slip_days is null then null when p_slip_days <= 30 then 'within' else 'director' end
$$;
comment on function delivery_tolerance(int) is 'Tolerance band for a slip in days (decision 113): within up to 30, director beyond.';
