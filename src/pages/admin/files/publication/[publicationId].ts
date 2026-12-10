// Admin-only download route for stored publication files (decision 218).
// Resolves file_path via admin_publication_file() in Postgres (which checks is_admin() and MFA
// aal2), sends a 60-second signed download link, and records a file_open access event.
import type { APIRoute } from 'astro';
import { adminPublicationFile } from '../../../../lib/admin/files';
import { ADMIN_ROLES } from '../../../../lib/admin/users';
import { fileResponse } from '../../../../lib/evidence/open';
import { auditUnavailableResponse, logAccess } from '../../../../lib/security/access-log';

export const GET: APIRoute = async ({ params, locals, request, clientAddress }) => {
  const user = locals.user;
  if (!user) return new Response(null, { status: 401 });
  if (!ADMIN_ROLES.includes(user.role)) return new Response(null, { status: 403 });

  const publicationId = (params['publicationId'] ?? '').trim();
  if (!publicationId || publicationId.length > 100) return new Response(null, { status: 404 });

  const found = await adminPublicationFile(user.claims, publicationId);
  if (!found) return new Response(null, { status: 404 });

  const logged = await logAccess(request, clientAddress, {
    eventType: 'file_open',
    userId: user.userId,
    objectType: 'publication',
    objectId: publicationId,
    detail: { label: found.label, inline: false },
  });
  if (!logged) return auditUnavailableResponse(locals.lang);
  return fileResponse(found.path, found.label, false);
};
