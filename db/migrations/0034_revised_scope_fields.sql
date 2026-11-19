-- Revised Scope of Work, 18 Nov 2026 (decision 138). Two schema changes the revised reform
-- structure needs. The records themselves are replaced by db/seed/0120_revised_scope_2026_11.sql.
--
-- 1. The institution that owns an item. The revised scope asks for the institution accountable
--    for a reform process to be shown, apart from the person who enters or approves updates
--    (owner_person_id, unchanged). Free text for now, as the source gives it ("BCC",
--    "MINAGRI / relevant fisheries services"); workstreams.lead_institution_id stays the link to
--    the institutions table where the name matches one exactly.
-- 2. Workstream types. The revised workbook uses six new types. The four earlier ones stay
--    valid, so nothing already recorded breaks.

alter table workstreams  add column owner_institution text;
alter table deliverables add column owner_institution text;
alter table activities   add column owner_institution text;
alter table milestones   add column owner_institution text;
alter table actions      add column owner_institution text;

comment on column workstreams.owner_institution  is 'Institution accountable for the workstream (decision 138). Not the person who updates it.';
comment on column deliverables.owner_institution is 'Institution accountable for the reform instrument (decision 138). Not the person who updates it.';
comment on column activities.owner_institution   is 'Institution responsible for the activity (decision 138). Not the person who updates it.';
comment on column milestones.owner_institution   is 'Institution accountable for the milestone (decision 138). Not the person who updates it.';
comment on column actions.owner_institution      is 'Institution that owns the action (decision 138). Not the person who updates it.';

alter table workstreams drop constraint workstreams_workstream_type_check;
alter table workstreams add constraint workstreams_workstream_type_check check (workstream_type in (
  'policy', 'technical', 'stakeholder', 'implementation',
  'regulatory_reform', 'policy_framework', 'standards_and_norms', 'institutional_reform', 'financing_instrument', 'implementation_support'
));

insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values
  ('workstream_type', 'regulatory_reform',      'Regulatory reform',      'Réforme réglementaire',       5),
  ('workstream_type', 'policy_framework',       'Policy framework',       'Cadre de politique',          6),
  ('workstream_type', 'standards_and_norms',    'Standards and norms',    'Normes et standards',         7),
  ('workstream_type', 'institutional_reform',   'Institutional reform',   'Réforme institutionnelle',    8),
  ('workstream_type', 'financing_instrument',   'Financing instrument',   'Instrument de financement',   9),
  ('workstream_type', 'implementation_support', 'Implementation support', 'Appui à la mise en œuvre',   10)
on conflict do nothing;
