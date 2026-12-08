// Emails the notices that named someone (tagged.ts), soon after they happen: started after any
// form a signed-in person sends (middleware; the response never waits for it), and on every
// hourly tick, which is the durable route and catches anything the first missed or was cut off. Each notice is emailed at most once: a claim row in notification_log (kind email_sent,
// object type 'notice') holds it, and a failed send is tried again up to MAX_EMAIL_ATTEMPTS
// times, as for the daily email (decision 92). One email per person, whatever the count.
import type { Lang } from '../../i18n';
import type { Mailer } from '../email/mailer';
import { env } from '../env';
import { MAX_EMAIL_ATTEMPTS, STALE_CLAIM_MINUTES } from '../jobs/run';
import { inServerTransaction } from '../server-db';
import { TAGGED_KINDS, TAGGED_WINDOW_HOURS, taggedEmail, type TaggedKind, type TaggedNotice } from './tagged';

type Row = {
  notification_id: string;
  person_id: string;
  kind: TaggedKind;
  object_type: string | null;
  object_id: string | null;
  name: string | null;
  review_note: string | null;
  detail: Record<string, unknown> | null;
  for_date: string;
  full_name: string;
  email: string;
  lang: Lang;
};

/**
 * `maxPeople` and `recentMinutes` keep a call small: the call made after a form takes only the
 * newest notices of a few people, and the hourly tick takes everything else.
 */
export async function deliverTaggedEmails(mailer: Mailer | null, options: { maxPeople?: number; recentMinutes?: number } = {}): Promise<{ sent: number; failed: number }> {
  if (!mailer) return { sent: 0, failed: 0 };
  // Claim every notice waiting for an email, in one statement, so two requests never both send it.
  const claimed = await inServerTransaction(async (db) => {
    const { rows } = await db.query<Row>(
      `with candidates as (
         select n.notification_id, n.person_id, n.kind, n.object_type, n.object_id, n.detail, (n.sent_at at time zone 'UTC')::date as for_date
           from notification_log n
           join app_users u on u.person_id = n.person_id and u.is_active
          where n.kind = any ($1) and n.sent_at > now() - make_interval(hours => $2)
            and ($5::int is null or n.sent_at > now() - make_interval(mins => $5))
            and not exists (select 1 from notification_log e
                             where e.kind = 'email_sent' and e.object_type = 'notice' and e.object_id = n.notification_id::text
                               and (e.status = 'sent' or e.attempts >= $3
                                    or (e.status = 'queued' and e.sent_at >= now() - make_interval(mins => $4))))),
       people_now as (select distinct person_id from candidates order by person_id limit $6),
       waiting as (select c.* from candidates c join people_now p using (person_id)),
       claimed as (
         insert into notification_log (kind, person_id, channel, object_type, object_id, status, for_date)
         select 'email_sent', w.person_id, 'email', 'notice', w.notification_id::text, 'queued', w.for_date from waiting w
         on conflict (kind, person_id, object_type, object_id, coalesce(for_date, (sent_at at time zone 'UTC')::date))
         do update set status = 'queued', attempts = notification_log.attempts + 1, sent_at = now()
          where (notification_log.status = 'failed'
                 or (notification_log.status = 'queued' and notification_log.sent_at < now() - make_interval(mins => $4)))
            and notification_log.attempts < $3
         returning object_id)
       select w.notification_id::text, w.person_id::text, w.kind, w.object_type, w.object_id, w.for_date::text,
              coalesce(i.name, k.description, a.description, d.summary) as name, s.review_note, w.detail,
              p.full_name, u.email, case when p.preferred_language = 'fr' then 'fr' else 'en' end as lang
         from waiting w
         join claimed c on c.object_id = w.notification_id::text
         join people p on p.person_id = w.person_id
         join app_users u on u.person_id = w.person_id and u.is_active
         left join submissions s on w.object_type = 'submission' and s.submission_id::text = w.object_id
         left join v_delivery_items i on i.object_type = w.object_type and i.object_id = w.object_id
         left join risks k on w.object_type = 'risk' and k.risk_id = w.object_id
         left join actions a on w.object_type = 'action' and a.action_id = w.object_id
         left join decisions d on w.object_type = 'decision' and d.decision_id = w.object_id
        order by w.person_id, w.notification_id`,
      [TAGGED_KINDS, TAGGED_WINDOW_HOURS, MAX_EMAIL_ATTEMPTS, STALE_CLAIM_MINUTES, options.recentMinutes ?? null, options.maxPeople ?? null],
    );
    return rows;
  });
  if (claimed.length === 0) return { sent: 0, failed: 0 };

  const byPerson = new Map<string, Row[]>();
  for (const row of claimed) byPerson.set(row.person_id, [...(byPerson.get(row.person_id) ?? []), row]);

  let sent = 0;
  let failed = 0;
  for (const [personId, list] of byPerson) {
    const first = list[0]!;
    const notices: TaggedNotice[] = list.map((r) => ({ kind: r.kind, objectType: r.object_type, objectId: r.object_id, name: r.name, reviewNote: r.review_note, detail: r.detail }));
    const ids = list.map((r) => r.notification_id);
    const mark = (status: 'sent' | 'failed', messageId: string | null) =>
      inServerTransaction((db) =>
        db.query(
          `update notification_log set status = $3, provider_message_id = coalesce($4, provider_message_id), sent_at = now()
            where kind = 'email_sent' and object_type = 'notice' and person_id = $1 and object_id = any ($2)`,
          [personId, ids, status, messageId],
        ),
      );
    try {
      const id = await mailer.send({ to: first.email, ...taggedEmail(first.lang, { name: first.full_name, notices, baseUrl: env.appBaseUrl }) });
      await mark('sent', id);
      sent += 1;
    } catch (error) {
      await mark('failed', null);
      failed += 1;
      console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), message: 'a notice email was not sent', cause: error instanceof Error ? error.message : String(error) }));
    }
  }
  return { sent, failed };
}
