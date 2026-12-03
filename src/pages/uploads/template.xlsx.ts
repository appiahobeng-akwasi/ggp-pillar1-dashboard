// The bulk upload template, pre-filled for the person downloading it (decision 177): their items,
// locked where they say which item a row is, and the next free IDs. People who may not upload
// workbooks get nothing here.
import type { APIRoute } from 'astro';
import { BULK_ROLES } from '../../lib/bulk/roles';
import { buildPersonalTemplate } from '../../lib/bulk/personal-template';
import { personalTemplateData } from '../../lib/bulk/personal-template-data';
import { templateBytes } from '../../lib/bulk/template-download';

export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (!user) return new Response(null, { status: 401 });
  if (!BULK_ROLES.includes(user.role)) return new Response(null, { status: 403 });
  const { version, bytes } = templateBytes();
  const preparedOn = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10); // Kinshasa today
  const file = buildPersonalTemplate({ template: bytes, preparedOn, lang: locals.lang, ...(await personalTemplateData(user)) });
  return new Response(new Uint8Array(file), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="Bulk_Upload_Template_v${version}_${preparedOn}.xlsx"`,
      'cache-control': 'private, no-store',
    },
  });
};
