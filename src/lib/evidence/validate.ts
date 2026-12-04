// Evidence validation workflow (spec 01 section 7.6, migration 0044): MERL officers and
// programme/super administrators validate or reject evidence items with an audit trail.
import type { AuthClaims } from '../auth';
import { asUser } from '../server-db';
import { safeExternalUrl } from './url';

type SignedIn = { role: string; claims: AuthClaims };

export const VALIDATOR_ROLES = ['super_admin', 'programme_admin', 'merl_officer'] as const;

export function mayValidateEvidence(role: string): boolean {
  return (VALIDATOR_ROLES as readonly string[]).includes(role);
}

export type ValidationStatus = 'pending' | 'validated' | 'rejected';

export type EvidenceQueueRow = {
  evidenceId: string;
  title: string;
  evidenceType: string;
  evidenceDate: string | null;
  sourceInstitution: string | null;
  validationStatus: ValidationStatus;
  rejectionReason: string | null;
  accessLevel: string;
  hasFile: boolean;
  externalUrl: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  links: { objectType: string; objectId: string }[];
};

const VALID_FILTERS = ['pending', 'validated', 'rejected', 'all'] as const;
export type EvidenceFilter = (typeof VALID_FILTERS)[number];

export function readEvidenceFilter(raw: string | null): EvidenceFilter {
  return raw && (VALID_FILTERS as readonly string[]).includes(raw) ? (raw as EvidenceFilter) : 'pending';
}

export async function loadEvidenceQueue(
  user: SignedIn,
  status: EvidenceFilter,
): Promise<{ rows: EvidenceQueueRow[]; counts: Record<ValidationStatus, number> }> {
  return asUser(user.claims, async (db) => {
    type RawRow = {
      evidence_id: string;
      title: string;
      evidence_type: string;
      evidence_date: string | null;
      source_institution: string | null;
      validation_status: ValidationStatus;
      rejection_reason: string | null;
      access_level: string;
      has_file: boolean;
      external_url: string | null;
      validated_by_name: string | null;
      validated_at: string | null;
      links: { objectType: string; objectId: string }[];
    };
    type QueuePayload = {
      counts: { validation_status: ValidationStatus; n: number }[];
      list: RawRow[];
    };
    // Materialize v_evidence_register once for both tab counts and the filtered queue.
    const { rows } = await db.query<QueuePayload>(
      `with ev as materialized (
         select evidence_id, title, evidence_type, evidence_date, source_institution,
                validation_status, rejection_reason, access_level, has_file, external_url
           from v_evidence_register
       )
       select
         coalesce((select json_agg(t) from (
           select validation_status, count(*)::int as n from ev group by validation_status
         ) t), '[]'::json) as counts,
         coalesce((select json_agg(t) from (
           select e.evidence_id, e.title, e.evidence_type, e.evidence_date::text as evidence_date, e.source_institution,
                  e.validation_status, e.rejection_reason, e.access_level, e.has_file, e.external_url,
                  p.full_name as validated_by_name, raw.validated_at::text as validated_at,
                  coalesce(
                    (select json_agg(json_build_object('objectType', l.object_type, 'objectId', l.object_id) order by l.object_type, l.object_id)
                       from evidence_links l where l.evidence_id = e.evidence_id),
                    '[]'::json
                  ) as links
             from ev e
             left join evidence_items raw on raw.evidence_id = e.evidence_id
             left join app_users vu on vu.user_id = raw.validated_by
             left join people p on p.person_id = vu.person_id
            where ($1 = 'all' or e.validation_status = $1)
            order by case e.validation_status when 'pending' then 0 when 'rejected' then 1 else 2 end,
                     e.evidence_date desc nulls last, e.evidence_id
         ) t), '[]'::json) as list`,
      [status],
    );
    const payload = rows[0]!;
    const counts: Record<ValidationStatus, number> = { pending: 0, validated: 0, rejected: 0 };
    for (const r of payload.counts) counts[r.validation_status] = r.n;

    return {
      counts,
      rows: payload.list.map((r) => ({
        evidenceId: r.evidence_id,
        title: r.title,
        evidenceType: r.evidence_type,
        evidenceDate: r.evidence_date,
        sourceInstitution: r.source_institution,
        validationStatus: r.validation_status,
        rejectionReason: r.rejection_reason,
        accessLevel: r.access_level,
        hasFile: r.has_file,
        externalUrl: safeExternalUrl(r.external_url),
        validatedBy: r.validated_by_name,
        validatedAt: r.validated_at,
        links: Array.isArray(r.links) ? r.links : [],
      })),
    };
  });
}

export type ValidationOutcome = { ok: true } | { ok: false; code: 'E10' | 'E11' | 'E12' | 'E13' | 'unknown' };

export async function setEvidenceValidation(
  user: SignedIn,
  evidenceId: string,
  status: ValidationStatus,
  reason: string | null,
): Promise<ValidationOutcome> {
  if (!mayValidateEvidence(user.role)) return { ok: false, code: 'E10' };
  const cleanReason = reason?.trim() || null;
  if (status === 'rejected' && !cleanReason) return { ok: false, code: 'E12' };
  try {
    await asUser(user.claims, async (db) => {
      await db.query('select validate_evidence($1, $2, $3)', [evidenceId, status, cleanReason]);
    });
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    const match = /^(E10|E11|E12|E13)\b/.exec(msg);
    return { ok: false, code: (match?.[1] as 'E10' | 'E11' | 'E12' | 'E13' | undefined) ?? 'unknown' };
  }
}

/** Link to a record referenced in evidence_links, when it has a page of its own. */
export function linkedObjectHref(objectType: string, objectId: string): string | null {
  const id = encodeURIComponent(objectId);
  if (['workstream', 'deliverable', 'activity', 'milestone'].includes(objectType)) return `/items/${objectType}/${id}`;
  if (objectType === 'reform') return `/pathway?reform=${id}`;
  if (objectType === 'reform_stage') return `/pathway?stage=${id}`;
  if (objectType === 'risk') return `/risks?risk=${id}`;
  if (objectType === 'decision') return `/governance?decision=${id}`;
  return null;
}
