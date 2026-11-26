-- 0044: possible duplicates of a new risk or decision (decision 180).
--
-- similar_records(kind, text) returns the risks or decisions already recorded whose wording is
-- closest to the text given, for a warning on the form ("this looks like RK-004") and for the
-- approver. It compares letter groups (trigrams), with case and accents set aside, so "Retard
-- d'adoption de la loi foncière" finds "retard adoption loi fonciere". It does not compare
-- meaning across languages; that needs embeddings, which need an outside service or model the
-- programme has not agreed (docs/07 decision 180).
--
-- pg_trgm and unaccent ship with Postgres (contrib), so the schema stays portable (CLAUDE.md
-- rule 7). They go in the schema "extensions", as Supabase keeps them; the function finds them
-- there or in public; db/platform/supabase_grants.sql lets the signed-in role use that schema.
-- The function runs as the caller (security invoker), so row-level security
-- decides which records can be suggested: nobody learns of a record they may not read.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create or replace function similar_records(p_kind text, p_text text, p_exclude text default null, p_limit int default 3)
returns table (record_id text, record_text text, status text, reforms text[], score real)
language sql stable security invoker
set search_path = public, extensions, pg_temp
as $$
  with q as (select lower(unaccent(left(coalesce(p_text, ''), 2000))) as t),
  candidates as (
    select r.risk_id as record_id, r.description as record_text, r.status,
           coalesce((select array_agg(l.object_id order by l.object_id) from risk_links l where l.risk_id = r.risk_id and l.object_type = 'reform'), '{}') as reforms
      from risks r
     where p_kind = 'risk'
    union all
    select d.decision_id, d.summary, d.status,
           coalesce((select array_agg(l.object_id order by l.object_id) from decision_links l where l.decision_id = d.decision_id and l.object_type = 'reform'), '{}')
      from decisions d
     where p_kind = 'decision'
  ),
  scored as (
    select c.*, greatest(similarity(q.t, lower(unaccent(c.record_text))), word_similarity(q.t, lower(unaccent(c.record_text)))) as score
      from candidates c, q
     where length(q.t) >= 12 and (p_exclude is null or c.record_id <> p_exclude)
  )
  select record_id, record_text, status, reforms, score
    from scored
   where score >= 0.4
   order by score desc, record_id
   limit least(greatest(coalesce(p_limit, 3), 1), 10)
$$;

comment on function similar_records(text, text, text, int) is
  'Risks or decisions worded like the text given, closest first (decision 180). Runs as the caller, so row-level security applies.';
