import { describe, expect, it } from 'vitest';
import { describeDatabase, isLocalDatabase, sqlFiles } from '../../scripts/lib/db';

describe('isLocalDatabase()', () => {
  it.each([
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    'postgresql://postgres:postgres@localhost:5432/postgres',
    'postgresql://postgres:postgres@[::1]:5432/postgres',
  ])('treats %s as local', (url) => {
    expect(isLocalDatabase(url)).toBe(true);
  });

  it.each([
    'postgresql://postgres:secret@db.abcdefgh.supabase.co:5432/postgres',
    'postgresql://user:secret@10.0.0.5:5432/ggp',
    'postgresql://user:secret@localhost.evil.example:5432/ggp',
  ])('treats %s as remote, so db:reset refuses it', (url) => {
    expect(isLocalDatabase(url)).toBe(false);
  });
});

describe('describeDatabase()', () => {
  it('never shows the password', () => {
    expect(describeDatabase('postgresql://postgres:secret@db.example.org:6543/postgres')).toBe('db.example.org:6543/postgres');
  });
});

describe('sqlFiles()', () => {
  it('lists migrations in order, then the seed', () => {
    expect(sqlFiles().map((f) => `${f.kind}:${f.name}`)).toEqual([
      'migration:0001_core_schema.sql',
      'migration:0002_workflow_dq_audit.sql',
      'migration:0003_access_control.sql',
      'migration:0004_view_and_access_fixes.sql',
      'migration:0005_approval_workflow.sql',
      'migration:0006_pathway_stage_labels.sql',
      'migration:0007_sign_in_and_preferences.sql',
      'migration:0008_payload_evidence_and_dependencies.sql',
      'migration:0009_item_versions_and_uploads.sql',
      'migration:0010_upload_batch_reporters.sql',
      'migration:0011_on_behalf_entry.sql',
      'migration:0012_approvals_and_notices.sql',
      'migration:0013_views_and_sample_flag.sql',
      'migration:0014_users_admin_and_dq_page.sql',
      'migration:0015_scheduled_jobs.sql',
      'migration:0016_review_packs.sql',
      'migration:0017_readiness_score.sql',
      'migration:0018_rate_limits_and_error_log.sql',
      'migration:0019_policies_check_once_per_query.sql',
      'migration:0020_item_activity.sql',
      'migration:0021_security_review_fixes.sql',
      'migration:0022_email_retries.sql',
      'migration:0023_sidebar_preference.sql',
      'migration:0024_current_stage_from_records.sql',
      'migration:0025_baseline_and_date_changes.sql',
      'migration:0026_tolerances.sql',
      'migration:0027_stage_gates.sql',
      'migration:0028_acceptance_criteria.sql',
      'migration:0029_tolerance_confirmed.sql',
      'migration:0030_job_schedules.sql',
      'migration:0031_actions_with_new_decision.sql',
      'migration:0032_bulk_upload_provenance.sql',
      'migration:0033_security_review_hardening.sql',
      'migration:0034_revised_scope_fields.sql',
      'migration:0035_id_numbers_beside_seeded_records.sql',
      'migration:0036_reform_instruments.sql',
      'migration:0037_signed_in_check_by_account.sql',
      'migration:0038_proposed_counterpart_read_access.sql',
      'migration:0039_reform_details.sql',
      'migration:0040_invitation_lapse.sql',
      'migration:0041_chosen_approver.sql',
      'migration:0042_owner_named_notices.sql',
      'migration:0043_decision_statuses.sql',
      'migration:0044_similar_records.sql',
      'migration:0045_evidence_validation_and_urls.sql',
      'migration:0046_kinshasa_dates_and_upload_cleanup.sql',
      'migration:0047_seven_stage_pathway.sql',
      'migration:0048_implementation_name.sql',
      'migration:0049_super_admins_approve.sql',
      'migration:0050_performance_indexes.sql',
      'migration:0051_instruments_view_optimization.sql',
      'migration:0052_stages_in_order.sql',
      'migration:0053_evidence_rejected_notice.sql',
      'migration:0054_access_logging.sql',
      'migration:0055_admin_activity.sql',
      'migration:0056_admin_files.sql',
      'migration:0057_log_retention_and_review.sql',
      'migration:0058_standards_hardening.sql',
      'seed:0100_seed_from_source_workbooks.sql',
      'seed:0110_rule_set_1_1_0.sql',
      'seed:0110_rule_set_1_2_0.sql',
      'seed:0110_rule_set_1_3_0.sql',
      'seed:0110_rule_set_1_4_0.sql',
      'seed:0110_rule_set_1_5_0.sql',
      'seed:0110_rule_set_1_6_0.sql',
      'seed:0110_rule_set_1_6_1.sql',
      'seed:0120_revised_scope_2026_11.sql',
      'seed:0130_seven_stage_pathway.sql',
    ]);
  });
});
