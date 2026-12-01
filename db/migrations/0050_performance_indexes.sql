-- Migration 0050: targeted B-tree and partial indexes for hot page reads, shell counts,
-- notification polling, approvals, and foreign-key joins. Plain Postgres; forward-only.

-- Submissions: hit on every page load (shellCounts), My items, Approvals, and Uploads.
create index if not exists submissions_proposed_created_idx
  on submissions (created_at, submission_id)
  where status = 'proposed';

create index if not exists submissions_submitted_by_status_created_idx
  on submissions (submitted_by, status, created_at desc);

create index if not exists submissions_reviewer_idx
  on submissions (reviewer)
  where reviewer is not null;

create index if not exists submissions_previous_submission_id_idx
  on submissions (previous_submission_id)
  where previous_submission_id is not null;

create index if not exists submissions_assigned_approver_idx
  on submissions (assigned_approver)
  where assigned_approver is not null;

create index if not exists submissions_batch_id_idx
  on submissions (batch_id)
  where batch_id is not null;

-- Notification log: unread in-app count runs on every signed-in page load; email queue runs on every POST.
create index if not exists notification_log_unread_in_app_idx
  on notification_log (person_id)
  where channel = 'in_app' and read_at is null;

create index if not exists notification_log_person_in_app_sent_idx
  on notification_log (person_id, sent_at desc)
  where channel = 'in_app';

create index if not exists notification_log_email_pending_idx
  on notification_log (status, sent_at)
  where channel = 'email' and status in ('queued', 'failed');

-- Escalations: Programme Director open list on Executive view.
create index if not exists escalations_open_level_idx
  on escalations (level, object_type, object_id)
  where resolved_at is null;

-- Delivery tables: owner lookups and active-item filtering.
create index if not exists workstreams_owner_active_idx
  on workstreams (owner_person_id)
  where archived_at is null and owner_person_id is not null;

create index if not exists deliverables_owner_active_idx
  on deliverables (owner_person_id)
  where archived_at is null and owner_person_id is not null;

create index if not exists activities_owner_active_idx
  on activities (owner_person_id)
  where archived_at is null and owner_person_id is not null;

create index if not exists milestones_owner_active_idx
  on milestones (owner_person_id)
  where archived_at is null and owner_person_id is not null;

create index if not exists milestones_deliverable_stage_active_idx
  on milestones (deliverable_id, pathway_stage, planned_date)
  where archived_at is null;

-- Governance, risks, actions, evidence, MERL, portfolio, and audit trails.
create index if not exists actions_status_due_idx
  on actions (status, due_date);

create index if not exists actions_source_idx
  on actions (source_type, source_id)
  where source_id is not null;

create index if not exists actions_owner_idx
  on actions (owner_person_id)
  where owner_person_id is not null;

create index if not exists risks_status_score_idx
  on risks (status, inherent_score desc nulls last, risk_id);

create index if not exists risks_owner_idx
  on risks (owner_person_id)
  where owner_person_id is not null;

create index if not exists decisions_status_due_idx
  on decisions (status, follow_up_due);

create index if not exists decisions_date_idx
  on decisions (decision_date desc, decision_id);

create index if not exists adaptation_links_object_idx
  on adaptation_links (object_type, object_id);

create index if not exists indicator_reform_links_reform_idx
  on indicator_reform_links (reform_id);

create index if not exists evidence_items_validation_status_idx
  on evidence_items (validation_status);

create index if not exists evidence_items_file_path_idx
  on evidence_items (file_path)
  where file_path is not null;

create index if not exists evidence_uploads_created_at_idx
  on evidence_uploads (created_at);

create index if not exists people_institution_id_idx
  on people (institution_id)
  where institution_id is not null;

create index if not exists upload_batches_uploaded_by_idx
  on upload_batches (uploaded_by);

create index if not exists readiness_assessments_reform_date_idx
  on readiness_assessments (reform_id, assessment_date desc);

create index if not exists reviews_review_date_idx
  on reviews (review_date);

create index if not exists governance_raci_reform_idx
  on governance_raci (reform_id);

create index if not exists audit_log_at_idx
  on audit_log (at desc);

create index if not exists audit_log_actor_idx
  on audit_log (actor_user_id)
  where actor_user_id is not null;
