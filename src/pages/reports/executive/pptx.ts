// The executive report as PowerPoint slides, built on the server (decision 178).
import type { APIRoute } from 'astro';
import { loadReport } from '../../../lib/reports/load';
import { buildReportPptx } from '../../../lib/reports/pptx';
import { reportFileName } from '../../../lib/reports/render';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return new Response(null, { status: 404 });
  const loaded = await loadReport(locals.user);
  if (!loaded) return new Response(null, { status: 404 });
  const file = await buildReportPptx(locals.lang, loaded.report, loaded.meta);
  return new Response(new Uint8Array(file), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'content-disposition': `attachment; filename="${reportFileName(loaded.meta.generatedAt, locals.lang, 'pptx')}"`,
      'cache-control': 'private, no-store',
    },
  });
};
