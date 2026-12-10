// Plain-language labels and record links for /admin/activity (decision 217).
// Every audited table name, audit action and access event type maps to a message key in both
// en.json and fr.json, verified by tests/unit/activity-tables.test.ts.
import { t, type Lang, type MessageKey } from '../../i18n';
import { isUuid } from '../http';

export const AUDIT_ACTIONS = ['insert', 'update', 'delete'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const SIGN_IN_EVENTS = [
  'sign_in',
  'sign_in_refused',
  'sign_in_link_invalid',
  'mfa_passed',
  'mfa_failed',
  'sign_out',
] as const;
export type SignInEventType = (typeof SIGN_IN_EVENTS)[number];

export const FILE_EVENTS = ['file_open', 'file_preview', 'export'] as const;
export type FileEventType = (typeof FILE_EVENTS)[number];

export const ALL_ACCESS_EVENTS = [...SIGN_IN_EVENTS, ...FILE_EVENTS] as const;
export type AccessEventType = (typeof ALL_ACCESS_EVENTS)[number];

/** Ordered list of audited tables shown in the Activity record-type filter. */
export const AUDITED_TABLES = [
  'reforms',
  'workstreams',
  'deliverables',
  'activities',
  'milestones',
  'reform_stages',
  'risks',
  'decisions',
  'actions',
  'adaptations',
  'evidence_items',
  'indicators',
  'indicator_values',
  'readiness_assessments',
  'submissions',
  'reviews',
  'review_packs',
  'escalations',
  'learning_log',
  'publications',
  'app_users',
  'user_reform_scope',
  'people',
  'authenticator_app',
  'institutions',
  'lookup_values',
  'reporting_periods',
  'dq_rulesets',
  'job_schedules',
  'log_retention',
  'pathway_stages',
  'governance_raci',
  'dependencies',
  'risk_links',
  'decision_links',
  'adaptation_links',
  'evidence_links',
  'indicator_reform_links',
  'disaggregation_facts',
  'reform_status_snapshots',
  'submission_entities',
] as const;

export type AuditedTable = (typeof AUDITED_TABLES)[number];

export const ACTIVITY_TABLE_KEYS: Record<AuditedTable, MessageKey> = {
  reforms: 'admin.activity_table_reforms',
  workstreams: 'admin.activity_table_workstreams',
  deliverables: 'admin.activity_table_deliverables',
  activities: 'admin.activity_table_activities',
  milestones: 'admin.activity_table_milestones',
  reform_stages: 'admin.activity_table_reform_stages',
  risks: 'admin.activity_table_risks',
  decisions: 'admin.activity_table_decisions',
  actions: 'admin.activity_table_actions',
  adaptations: 'admin.activity_table_adaptations',
  evidence_items: 'admin.activity_table_evidence_items',
  indicators: 'admin.activity_table_indicators',
  indicator_values: 'admin.activity_table_indicator_values',
  readiness_assessments: 'admin.activity_table_readiness_assessments',
  submissions: 'admin.activity_table_submissions',
  reviews: 'admin.activity_table_reviews',
  review_packs: 'admin.activity_table_review_packs',
  escalations: 'admin.activity_table_escalations',
  learning_log: 'admin.activity_table_learning_log',
  publications: 'admin.activity_table_publications',
  app_users: 'admin.activity_table_app_users',
  user_reform_scope: 'admin.activity_table_user_reform_scope',
  people: 'admin.activity_table_people',
  authenticator_app: 'admin.activity_table_authenticator_app',
  institutions: 'admin.activity_table_institutions',
  lookup_values: 'admin.activity_table_lookup_values',
  reporting_periods: 'admin.activity_table_reporting_periods',
  dq_rulesets: 'admin.activity_table_dq_rulesets',
  job_schedules: 'admin.activity_table_job_schedules',
  log_retention: 'admin.activity_table_log_retention',
  pathway_stages: 'admin.activity_table_pathway_stages',
  governance_raci: 'admin.activity_table_governance_raci',
  dependencies: 'admin.activity_table_dependencies',
  risk_links: 'admin.activity_table_risk_links',
  decision_links: 'admin.activity_table_decision_links',
  adaptation_links: 'admin.activity_table_adaptation_links',
  evidence_links: 'admin.activity_table_evidence_links',
  indicator_reform_links: 'admin.activity_table_indicator_reform_links',
  disaggregation_facts: 'admin.activity_table_disaggregation_facts',
  reform_status_snapshots: 'admin.activity_table_reform_status_snapshots',
  submission_entities: 'admin.activity_table_submission_entities',
};

export const AUDIT_ACTION_VERB_KEYS: Record<AuditAction, MessageKey> = {
  insert: 'admin.activity_action_insert',
  update: 'admin.activity_action_update',
  delete: 'admin.activity_action_delete',
};

export const AUDIT_ACTION_FILTER_KEYS: Record<AuditAction, MessageKey> = {
  insert: 'admin.activity_filter_insert',
  update: 'admin.activity_filter_update',
  delete: 'admin.activity_filter_delete',
};

export const ACCESS_EVENT_KEYS: Record<AccessEventType, MessageKey> = {
  sign_in: 'admin.activity_event_sign_in',
  sign_in_refused: 'admin.activity_event_sign_in_refused',
  sign_in_link_invalid: 'admin.activity_event_sign_in_link_invalid',
  mfa_passed: 'admin.activity_event_mfa_passed',
  mfa_failed: 'admin.activity_event_mfa_failed',
  sign_out: 'admin.activity_event_sign_out',
  file_open: 'admin.activity_event_file_open',
  file_preview: 'admin.activity_event_file_preview',
  export: 'admin.activity_event_export',
};

export function isAuditedTable(value: string): value is AuditedTable {
  return value in ACTIVITY_TABLE_KEYS;
}

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}

export function isAccessEventType(value: string): value is AccessEventType {
  return (ALL_ACCESS_EVENTS as readonly string[]).includes(value);
}

/** Plain-language name for a database table, in the reader's language. */
export function tableLabel(lang: Lang, tableName: string): string {
  if (isAuditedTable(tableName)) return t(lang, ACTIVITY_TABLE_KEYS[tableName]);
  return tableName.replace(/_/g, ' ');
}

/** Plain-language summary of a change row: e.g. "changed milestone" / "a modifié jalon". */
export function changeActionLabel(lang: Lang, action: string, tableName: string): string {
  const verb = isAuditAction(action) ? t(lang, AUDIT_ACTION_VERB_KEYS[action]) : action;
  const kind = tableLabel(lang, tableName);
  return t(lang, 'admin.activity_change_phrase', { verb, kind });
}

/** Plain-language label for an access event, refined for web links and specific exports. */
export function accessEventSummary(
  lang: Lang,
  eventType: string,
  objectType: string | null,
  detail: Record<string, unknown> | null,
): string {
  if (eventType === 'file_open' && detail?.['external'] === true) {
    return t(lang, 'admin.activity_event_web_link');
  }
  if (eventType === 'export') {
    if (objectType === 'activity_export') return t(lang, 'admin.activity_event_export_activity');
    if (objectType === 'files_export') return t(lang, 'admin.activity_event_export_files');
    if (objectType === 'upload_gaps_export') return t(lang, 'admin.activity_event_export_gaps');
  }
  if (isAccessEventType(eventType)) return t(lang, ACCESS_EVENT_KEYS[eventType]);
  return eventType.replace(/_/g, ' ');
}

export type PillTone = 'green' | 'amber' | 'red' | 'blue' | 'grey' | 'accent';

export function eventPillTone(eventType: string): PillTone {
  switch (eventType) {
    case 'sign_in':
    case 'mfa_passed':
      return 'green';
    case 'sign_in_refused':
    case 'mfa_failed':
      return 'red';
    case 'sign_in_link_invalid':
      return 'amber';
    case 'file_open':
    case 'file_preview':
      return 'blue';
    case 'export':
      return 'accent';
    default:
      return 'grey';
  }
}

export function actionPillTone(action: string): PillTone {
  switch (action) {
    case 'insert':
      return 'green';
    case 'update':
      return 'blue';
    case 'delete':
      return 'red';
    default:
      return 'grey';
  }
}

/** Where a changed record opens in the dashboard, or null if it has no individual page. */
export function recordHref(tableName: string, recordId: string): string | null {
  const id = recordId.trim();
  if (!id) return null;
  const enc = encodeURIComponent(id);
  switch (tableName) {
    case 'reforms':
      return `/pathway?reform=${enc}`;
    case 'workstreams':
      return `/items/workstream/${enc}`;
    case 'deliverables':
      return `/items/deliverable/${enc}`;
    case 'activities':
      return `/items/activity/${enc}`;
    case 'milestones':
      return `/items/milestone/${enc}`;
    case 'reform_stages':
      return `/pathway?stage=${enc}`;
    case 'risks':
    case 'risk_links':
      return `/risks?risk=${enc}`;
    case 'decisions':
    case 'decision_links':
      return `/governance?decision=${enc}`;
    case 'adaptations':
    case 'adaptation_links':
      return `/governance?tab=adaptations&adaptation=${enc}`;
    case 'actions':
      return '/governance?tab=actions';
    case 'evidence_items':
    case 'evidence_links':
      return `/evidence/${enc}/view`;
    case 'indicators':
    case 'indicator_reform_links':
      return `/merl?indicator=${enc}`;
    case 'learning_log':
      return `/merl?tab=learning&learning=${enc}`;
    case 'app_users':
    case 'user_reform_scope':
    case 'authenticator_app':
      return isUuid(id) ? `/admin/users/${enc}` : null;
    case 'people':
      return isUuid(id) ? `/admin/people/${enc}` : null;
    case 'submissions':
      return isUuid(id) ? `/approvals/${enc}` : null;
    case 'review_packs':
      return isUuid(id) ? `/reviews/${enc}` : null;
    case 'reviews':
      return '/reviews';
    case 'institutions':
      return '/admin/institutions';
    case 'lookup_values':
      return '/admin/lists';
    case 'reporting_periods':
      return '/admin/periods';
    case 'dq_rulesets':
      return '/admin/rules';
    case 'job_schedules':
      return '/admin/jobs';
    case 'log_retention':
      return '/admin/activity#retention';
    default:
      return null;
  }
}

/** Where the object of a file or export access event opens, or null when no page applies. */
export function accessObjectHref(objectType: string | null, objectId: string | null): string | null {
  if (!objectType || !objectId) return null;
  const id = objectId.trim();
  if (!id) return null;
  const enc = encodeURIComponent(id);
  switch (objectType) {
    case 'evidence':
      return `/evidence/${enc}/view`;
    case 'evidence_upload':
      return isUuid(id) ? `/evidence/uploads/${enc}` : null;
    case 'submission_file':
    case 'upload_gaps_export':
      return isUuid(id) ? `/approvals/${enc}` : null;
    case 'upload_batch':
      return isUuid(id) ? `/admin/files/batch/${enc}` : null;
    case 'publication':
      return `/admin/files/publication/${enc}`;
    default:
      return null;
  }
}
