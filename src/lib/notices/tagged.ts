// Notices about something a person was named on (decision 171): made owner of an item, a risk, an
// action or a decision's follow-up; chosen to approve an update; their own update approved or
// returned; an update entered for them; training suggested to them; evidence they attached
// rejected. Each also goes by email,
// soon after it happens, bundled into one email per person. Pure: tagged-send.ts finds and sends.
import { t, type Lang, type MessageKey } from '../../i18n';
import { brandedEmail, button, callout, escapeHtml, para, rows } from '../email/brand';
import { itemLabel, itemPath } from '../jobs/messages';

export const TAGGED_KINDS = ['assigned', 'approval_needed', 'submission_approved', 'submission_returned', 'entered_on_behalf', 'training_suggested', 'evidence_rejected'] as const;
export type TaggedKind = (typeof TAGGED_KINDS)[number];
/** Only notices this recent are emailed, so a notice from long ago never arrives as news. */
export const TAGGED_WINDOW_HOURS = 24;

export type TaggedNotice = {
  kind: TaggedKind;
  objectType: string | null;
  objectId: string | null;
  /** The record's name or description, where the notice is about one. */
  name: string | null;
  /** Why an update was returned, as the approver wrote it. */
  reviewNote: string | null;
  /** What the notice itself carries: for rejected evidence, its title and the reason given. */
  detail?: Record<string, unknown> | null;
};

const DELIVERY = ['workstream', 'deliverable', 'activity', 'milestone'];

function ruleList(lang: Lang, ids: string): string {
  return ids
    .split(',')
    .filter(Boolean)
    .map((id) => {
      try {
        return `${id} ${t(lang, `rules.${id}` as MessageKey)}`;
      } catch {
        return id;
      }
    })
    .join('; ');
}

/** One sentence for a notice, in the reader's language. */
export function taggedText(lang: Lang, n: TaggedNotice): string {
  switch (n.kind) {
    case 'assigned': {
      const type = n.objectType ?? '';
      const id = n.objectId ?? '';
      if (DELIVERY.includes(type)) return t(lang, 'tagged.assigned_item', { item: itemLabel(lang, { objectType: type, objectId: id, name: n.name }) });
      if (type === 'risk') return t(lang, 'tagged.assigned_risk', { id, name: n.name ?? '' });
      if (type === 'action') return t(lang, 'tagged.assigned_action', { id, name: n.name ?? '' });
      if (type === 'decision') return t(lang, 'tagged.assigned_decision', { id, name: n.name ?? '' });
      return t(lang, 'tagged.assigned_other', { id });
    }
    case 'approval_needed':
      return t(lang, 'notices.approval_needed');
    case 'submission_approved':
      return t(lang, 'notices.approved');
    case 'submission_returned':
      return n.reviewNote ? t(lang, 'notices.returned', { note: n.reviewNote }) : t(lang, 'notices.returned_no_note');
    case 'entered_on_behalf':
      return t(lang, 'notices.entered_on_behalf');
    case 'training_suggested':
      return t(lang, 'notices.training', { rules: ruleList(lang, n.objectId ?? '') });
    case 'evidence_rejected': {
      const title = typeof n.detail?.['title'] === 'string' ? n.detail['title'] : (n.objectId ?? '');
      const reason = typeof n.detail?.['reason'] === 'string' ? n.detail['reason'] : '';
      return reason ? t(lang, 'notices.evidence_rejected', { title, reason }) : t(lang, 'notices.evidence_rejected_no_reason', { title });
    }
  }
}

/** Where the reader acts on a notice. */
export function taggedPath(n: TaggedNotice): string {
  const type = n.objectType ?? '';
  const id = n.objectId ?? '';
  if (n.kind === 'assigned') {
    if (DELIVERY.includes(type)) return itemPath({ objectType: type, objectId: id }) ?? '/my-items';
    if (type === 'risk') return `/risks?risk=${encodeURIComponent(id)}`;
    if (type === 'action') return '/governance?tab=actions';
    return '/governance';
  }
  if (n.kind === 'approval_needed' && id) return `/approvals/${encodeURIComponent(id)}`;
  if (n.kind === 'training_suggested') return '/my-data-quality';
  return '/notices';
}

/** The email: everything that named this person since their last one. */
export function taggedEmail(lang: Lang, input: { name: string; notices: TaggedNotice[]; baseUrl: string }): { subject: string; text: string; html: string } {
  const n = input.notices.length;
  const subject = n === 1 ? t(lang, 'tagged.subject_one') : t(lang, 'tagged.subject_many', { n });
  const greeting = t(lang, 'jobs.greeting', { name: input.name });
  const intro = n === 1 ? t(lang, 'tagged.intro_one') : t(lang, 'tagged.intro_many', { n });
  const lines = input.notices.map((notice) => ({ text: taggedText(lang, notice), href: `${input.baseUrl}${taggedPath(notice)}` }));
  const notices = `${input.baseUrl}/notices`;
  const footer = t(lang, 'tagged.footer');
  const text = [greeting, '', intro, ...lines.map((l) => `- ${l.text} ${l.href}`), '', t(lang, 'tagged.open_notices', { url: notices }), '', footer].join('\n');
  const html = brandedEmail({
    lang,
    kicker: t(lang, 'email.kicker_tagged'),
    title: subject,
    body: `${para(greeting)}${callout(escapeHtml(intro))}${rows(lines)}${button(notices, t(lang, 'nav.notices'))}`,
    footer,
    baseUrl: input.baseUrl,
  });
  return { subject, text, html };
}
