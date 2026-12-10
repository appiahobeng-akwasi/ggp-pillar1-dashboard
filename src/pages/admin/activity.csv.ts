// CSV export for /admin/activity (decision 217): administrators only, up to 10,000 rows,
// UTF-8 with BOM for Excel accents, formula-injection escaping, logged as an export event.
import type { APIRoute } from 'astro';
import { formatDateTime, t } from '../../i18n';
import { loadActivityCsv } from '../../lib/admin/activity';
import { diffAuditRow } from '../../lib/admin/activity-diff';
import {
  accessEventSummary,
  AUDIT_ACTION_FILTER_KEYS,
  isAuditAction,
  tableLabel,
} from '../../lib/admin/activity-tables';
import { csvResponse, formatCsv } from '../../lib/admin/csv';
import { ADMIN_ROLES } from '../../lib/admin/users';
import { kinshasaToday } from '../../lib/gate/dates';
import { auditUnavailableResponse, logAccess } from '../../lib/security/access-log';

export const GET: APIRoute = async ({ locals, url, request, clientAddress }) => {
  const user = locals.user;
  if (!user) return new Response(null, { status: 401 });
  if (!ADMIN_ROLES.includes(user.role)) return new Response(null, { status: 403 });

  const lang = locals.lang;
  const { filters, changes, access } = await loadActivityCsv(user.claims, url.searchParams);

  let csv: string;
  let rowCount: number;

  if (filters.tab === 'changes') {
    const emptyText = t(lang, 'admin.activity_diff_empty');
    const headers = [
      t(lang, 'admin.activity_csv_when'),
      t(lang, 'admin.activity_csv_who'),
      t(lang, 'admin.activity_csv_on_behalf'),
      t(lang, 'admin.activity_csv_action'),
      t(lang, 'admin.activity_csv_record_type'),
      t(lang, 'admin.activity_csv_record_id'),
      t(lang, 'admin.activity_csv_reforms'),
      t(lang, 'admin.activity_csv_submission'),
      t(lang, 'admin.activity_csv_changes'),
    ];
    const rows = changes.map((r) => {
      const diffs = diffAuditRow(r.before, r.after, r.action)
        .map((d) => {
          if (r.action === 'insert') return `${d.field}: ${d.after ?? emptyText}`;
          if (r.action === 'delete') return `${d.field}: ${d.before ?? emptyText}`;
          return `${d.field}: ${d.before ?? emptyText} -> ${d.after ?? emptyText}`;
        })
        .join('; ');
      return [
        formatDateTime(r.at, lang),
        r.actorName ?? t(lang, 'admin.by_system'),
        r.onBehalfName ?? '',
        isAuditAction(r.action) ? t(lang, AUDIT_ACTION_FILTER_KEYS[r.action]) : r.action,
        tableLabel(lang, r.tableName),
        r.recordId,
        r.reformIds.join(', '),
        r.submissionId ?? '',
        diffs,
      ];
    });
    rowCount = rows.length;
    csv = formatCsv(headers, rows);
  } else if (filters.tab === 'sign_ins') {
    const headers = [
      t(lang, 'admin.activity_csv_when'),
      t(lang, 'admin.activity_csv_who'),
      t(lang, 'admin.activity_csv_event'),
      t(lang, 'admin.activity_csv_details'),
      t(lang, 'admin.activity_csv_network'),
      t(lang, 'admin.activity_csv_browser'),
    ];
    const rows = access.map((r) => {
      const who =
        r.eventType === 'sign_in_refused'
          ? t(lang, 'admin.activity_unlisted_email')
          : r.actorName ?? t(lang, 'admin.activity_unknown_actor');
      const details: string[] = [];
      if (r.eventType === 'sign_in_refused' && r.hashAttempts !== null) {
        details.push(
          r.hashAttempts === 1
            ? t(lang, 'admin.activity_refused_attempt_one')
            : t(lang, 'admin.activity_refused_attempts', { n: r.hashAttempts }),
        );
      }
      if (r.detail['stage'] === 'request') details.push(t(lang, 'admin.activity_detail_stage_request'));
      else if (r.detail['stage'] === 'confirm') details.push(t(lang, 'admin.activity_detail_stage_confirm'));
      return [
        formatDateTime(r.at, lang),
        who,
        accessEventSummary(lang, r.eventType, r.objectType, r.detail),
        details.join('; '),
        r.ipPrefix ?? '',
        r.userAgent ?? '',
      ];
    });
    rowCount = rows.length;
    csv = formatCsv(headers, rows);
  } else {
    const headers = [
      t(lang, 'admin.activity_csv_when'),
      t(lang, 'admin.activity_csv_who'),
      t(lang, 'admin.activity_csv_event'),
      t(lang, 'admin.activity_csv_object_type'),
      t(lang, 'admin.activity_csv_object_id'),
      t(lang, 'admin.activity_csv_reforms'),
      t(lang, 'admin.activity_csv_details'),
      t(lang, 'admin.activity_csv_network'),
      t(lang, 'admin.activity_csv_browser'),
    ];
    const rows = access.map((r) => {
      const details: string[] = [];
      if (typeof r.detail['label'] === 'string' && r.detail['label'].trim()) {
        details.push(r.detail['label'].trim());
      }
      if (r.detail['external'] === true) details.push(t(lang, 'admin.activity_detail_mode_external'));
      else if (r.detail['inline'] === true || r.eventType === 'file_preview') {
        details.push(t(lang, 'admin.activity_detail_mode_inline'));
      } else if (r.eventType === 'file_open') {
        details.push(t(lang, 'admin.activity_detail_mode_download'));
      }
      if (typeof r.detail['rows'] === 'number') {
        details.push(t(lang, 'admin.activity_detail_rows', { n: r.detail['rows'] }));
      }
      return [
        formatDateTime(r.at, lang),
        r.actorName ?? t(lang, 'admin.activity_unknown_actor'),
        accessEventSummary(lang, r.eventType, r.objectType, r.detail),
        r.objectType ?? '',
        r.objectId ?? '',
        r.reformIds.join(', '),
        details.join('; '),
        r.ipPrefix ?? '',
        r.userAgent ?? '',
      ];
    });
    rowCount = rows.length;
    csv = formatCsv(headers, rows);
  }

  const filterMeta: Record<string, string> = {};
  if (filters.person) filterMeta['person'] = filters.person;
  if (filters.table) filterMeta['table'] = filters.table;
  if (filters.record) filterMeta['record'] = filters.record;
  if (filters.action) filterMeta['action'] = filters.action;
  if (filters.event) filterMeta['event'] = filters.event;
  if (filters.reform) filterMeta['reform'] = filters.reform;
  if (filters.from) filterMeta['from'] = filters.from;
  if (filters.to) filterMeta['to'] = filters.to;

  const logged = await logAccess(request, clientAddress, {
    eventType: 'export',
    userId: user.userId,
    objectType: 'activity_export',
    detail: {
      tab: filters.tab,
      rows: rowCount,
      filters: filterMeta,
    },
  });
  if (!logged) return auditUnavailableResponse(lang);

  const stamp = kinshasaToday();
  return csvResponse(csv, `activity-${filters.tab}-${stamp}.csv`);
};
