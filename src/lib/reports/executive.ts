// The executive report (decision 175; action A12 of the alignment meeting of 24 Nov 2026): the
// Executive view's figures for the whole programme, gathered once so the page, the print view,
// the downloaded file and the PowerPoint pack all say the same. Built from the Executive page's
// own loader (src/lib/executive-data.ts) and figures (src/lib/executive.ts), with no filters.
// Pure: no database, no language. Names keep both languages; the renderers choose one.
import {
  DUE_WINDOW_DAYS,
  milestoneLists,
  orderActions,
  orderEscalations,
  reformStatusCounts,
  tally,
  type ReformStatus,
  type Tally,
} from '../executive';
import type { ExecutiveData, Label } from '../executive-data';
import { kinshasaDay } from '../time';

export type Names = { en: string; fr: string | null };

export type ReportReform = {
  reformId: string;
  name: Names;
  /** The current stage or stages, or null when none is recorded. */
  stage: Names | null;
  rating: string;
  ratingLabel: Names;
  tally: Tally;
  risksHigh: number;
  decisionsPending: number;
  hasSample: boolean;
};

export type ReportMilestone = {
  id: string;
  name: string;
  /** Null for a programme-wide milestone. */
  reformId: string | null;
  institution: string | null;
  dueDate: string | null;
  daysOverdue: number;
  daysToDue: number | null;
  isSample: boolean;
};

export type ReportEscalation = {
  id: string;
  objectType: string;
  name: Names | null;
  reformId: string | null;
  /** The institution, else the named person; null when there is neither. */
  owner: string | null;
  /** The owner as the source recorded it, shown under "No owner" (decision 137). */
  ownerText: string | null;
  level: number;
  reason: string;
  daysOverdue: number;
  isSample: boolean;
};

export type ReportAction = {
  id: string;
  description: string;
  /** The institution, else the named person; null when there is neither. */
  owner: string | null;
  sourceType: string;
  sourceId: string | null;
  dueDate: string | null;
  daysOverdue: number;
  reforms: string[];
};

export type Count = { code: string; label: Names; count: number };

export type ExecutiveReport = {
  /** Kinshasa day of the latest confirmed update, or null when nothing is confirmed yet. */
  asOf: string | null;
  overall: Tally;
  reformStatus: Record<ReformStatus, number>;
  /** Open milestones (not complete, not cancelled) in each status, in the list's order. */
  openByStatus: Count[];
  /** Reforms in each rating: red, amber and green always, any other rating while one has it. */
  byRating: Count[];
  headline: { reforms: number; highRisks: number; decisionsPending: number; due: number; overdue: number; stale: number };
  reforms: ReportReform[];
  /** Programme-wide milestones, while there is one (they belong to no reform). */
  programme: Tally | null;
  escalations: ReportEscalation[];
  overdue: ReportMilestone[];
  /** Open milestones due from today to 30 days ahead, the soonest first. */
  upcoming: ReportMilestone[];
  actions: ReportAction[];
  anySample: boolean;
};

const names = (l: Label): Names => ({ en: l.label_en, fr: l.label_fr });
const RATING_ORDER = ['red', 'amber', 'green'];

export function buildExecutiveReport(data: ExecutiveData): ExecutiveReport {
  const ragLabel = (code: string): Names => {
    const l = data.labels.find((x) => x.code === code);
    return l ? names(l) : { en: code, fr: null };
  };
  const overall = tally(data.milestones);
  const lists = milestoneLists(data.milestones);
  const milestone = (m: (typeof data.milestones)[number]): ReportMilestone => ({
    id: m.object_id,
    name: m.name,
    reformId: m.reform_id,
    institution: m.institution,
    dueDate: m.due_date,
    daysOverdue: m.days_overdue,
    daysToDue: m.days_to_due,
    isSample: m.is_sample,
  });

  const reforms: ReportReform[] = data.reforms.map((r) => ({
    reformId: r.reform_id,
    name: { en: r.name_en, fr: r.name_fr },
    stage: r.stage_en ? { en: r.stage_en, fr: r.stage_fr } : null,
    rating: r.rag,
    ratingLabel: ragLabel(r.rag),
    tally: tally(data.milestones.filter((m) => m.reform_id === r.reform_id)),
    risksHigh: data.risks.filter((k) => k.reforms.includes(r.reform_id)).length,
    decisionsPending: data.decisions.filter((d) => d.reforms.includes(r.reform_id)).length,
    hasSample: r.has_sample,
  }));

  const open = data.milestones.filter((m) => m.status !== 'complete' && m.status !== 'cancelled');
  const openByStatus = data.statuses
    .filter((s) => s.code !== 'complete' && s.code !== 'cancelled')
    .map((s) => ({ code: s.code, label: names(s), count: open.filter((m) => m.status === s.code).length }));

  const ratings = [...new Set([...RATING_ORDER, ...data.reforms.map((r) => r.rag)])].sort((a, b) => {
    const ia = RATING_ORDER.indexOf(a);
    const ib = RATING_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  const byRating = ratings.map((code) => ({ code, label: ragLabel(code), count: data.reforms.filter((r) => r.rag === code).length }));

  const programmeRows = data.milestones.filter((m) => m.reform_id === null);
  return {
    asOf: data.asOf?.as_of ? kinshasaDay(data.asOf.as_of) : null,
    overall,
    reformStatus: reformStatusCounts(
      data.reforms.map((r) => r.reform_id),
      data.stages,
      data.pathway.at(-1)?.code ?? '',
    ),
    openByStatus,
    byRating,
    headline: { reforms: data.reforms.length, highRisks: data.risks.length, decisionsPending: data.decisions.length, due: overall.due, overdue: overall.overdue, stale: overall.stale },
    reforms,
    programme: programmeRows.length > 0 ? tally(programmeRows) : null,
    escalations: orderEscalations(data.escalations).map((e) => ({
      id: e.object_id,
      objectType: e.object_type,
      name: e.name ? { en: e.name, fr: e.name_fr } : null,
      reformId: e.reform_id,
      owner: e.institution ?? e.owner,
      ownerText: e.owner_text,
      level: e.level,
      reason: e.reason,
      daysOverdue: e.days_overdue,
      isSample: e.is_sample,
    })),
    overdue: lists.overdue.map(milestone),
    upcoming: lists.upcoming.filter((m) => m.days_to_due !== null && m.days_to_due <= DUE_WINDOW_DAYS).map(milestone),
    actions: orderActions(data.actions).map((a) => ({
      id: a.action_id,
      description: a.description,
      owner: a.institution ?? a.owner,
      sourceType: a.source_type,
      sourceId: a.source_id,
      dueDate: a.due_date,
      daysOverdue: a.days_overdue,
      reforms: a.reforms,
    })),
    anySample: data.milestones.some((m) => m.is_sample) || data.reforms.some((r) => r.has_sample),
  };
}
