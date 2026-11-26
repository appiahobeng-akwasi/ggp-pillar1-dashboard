// The executive report as one HTML file to keep or email: styles inline, no scripts, works offline.
import type { APIRoute } from 'astro';
import { loadReport } from '../../../lib/reports/load';
import { renderReportDocument, reportFileName } from '../../../lib/reports/render';
import { documentPolicy } from '../../../lib/security/headers';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return new Response(null, { status: 404 });
  const loaded = await loadReport(locals.user);
  if (!loaded) return new Response(null, { status: 404 });
  const html = renderReportDocument(locals.lang, loaded.report, loaded.meta);
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-disposition': `attachment; filename="${reportFileName(loaded.meta.generatedAt, locals.lang, 'html')}"`,
      'cache-control': 'private, no-store',
      'content-security-policy': documentPolicy(html),
    },
  });
};
