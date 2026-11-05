-- 0028: acceptance criteria (decision 110, PRINCE2 "focus on products").
--
-- Deliverables and decision-gate milestones say what must be true for them to count as done.
-- One free-text field, sent through the update card or a bulk upload like any other field.
-- Rule Q25 (rule set 1.2.0) scores a deliverable or decision-gate milestone without one; it does
-- not block, so existing items keep moving while the criteria are written.

alter table deliverables add column acceptance_criteria text;
alter table milestones   add column acceptance_criteria text;

comment on column deliverables.acceptance_criteria is 'What must be true for the deliverable to count as done (decision 110).';
comment on column milestones.acceptance_criteria is 'What must be true for the milestone to count as reached; expected on decision gates (decision 110).';

update submission_entities set writable_columns = writable_columns || array['acceptance_criteria']
 where entity in ('deliverable', 'milestone')
   and not ('acceptance_criteria' = any (writable_columns));
