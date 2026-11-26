// The executive report as a page of its own, laid out for A4, to print or save as PDF from the browser.
import type { APIRoute } from 'astro';
import { t } from '../../../i18n';
import { loadReport } from '../../../lib/reports/load';
import { renderReportDocument } from '../../../lib/reports/render';
import { documentPolicy } from '../../../lib/security/headers';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return new Response(null, { status: 404 });
  const loaded = await loadReport(locals.user);
  if (!loaded) return new Response(null, { status: 404 });
  const html = renderReportDocument(locals.lang, loaded.report, loaded.meta, t(locals.lang, 'xreport.print_note'));
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'content-security-policy': documentPolicy(html) } });
};
