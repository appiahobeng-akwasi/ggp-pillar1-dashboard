// Quality Gate DR-01 to DR-11: source data (seed/*.csv, cleaned from the source workbooks)
// against the live database and the views each dashboard page reads.
// Read-only. Run: ENV_FILE=.env.hosted npx tsx deliverables/quality-gate/reconcile.mts
import * as fs from 'node:fs';
import * as path from 'node:path';
import XLSX from 'xlsx';
import { connect, databaseUrl, describeDatabase, loadEnv } from '../../scripts/lib/db';

import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
type Row = Record<string, string>;
const csv = (name: string): Row[] => {
  const wb = XLSX.read(fs.readFileSync(path.join(root, 'seed', `${name}.csv`), 'utf8'), { type: 'string', raw: true });
  return XLSX.utils.sheet_to_json<Row>(wb.Sheets[wb.SheetNames[0]!]!, { raw: false, defval: '' });
};

loadEnv();
const url = databaseUrl();
const db = await connect(url);
const q = async <T = Row>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

type Check = { id: string; metric: string; source: string; dashboard: string; page: string; rule: string; result: 'Pass' | 'Fail'; notes: string };
const checks: Check[] = [];
const add = (id: string, metric: string, source: unknown, dashboard: unknown, page: string, rule: string, notes = '') =>
  checks.push({ id, metric, source: String(source), dashboard: String(dashboard), page, rule, result: String(source) === String(dashboard) ? 'Pass' : 'Fail', notes });

try {
  const [{ today }] = await q<{ today: string }>("select (now() at time zone 'Africa/Kinshasa')::date::text as today");
  const summary = await q<{ reform_id: string; current_stage: string; milestones_due_30d: number; items_overdue: number; risks_open: number | null; risks_high: number | null; decisions_open: number | null }>(
    'select reform_id, current_stage, milestones_due_30d::int, items_overdue::int, risks_open::int, risks_high::int, decisions_open::int from v_reform_summary order by reform_id',
  );
  const sampleCount = (await q<{ n: number }>('select count(*)::int n from v_delivery_items where is_sample'))[0]!.n;

  // DR-01 reforms
  const reforms = csv('reforms');
  add('DR-01', 'Number of reforms', reforms.length, summary.length, 'Executive / Portfolio', 'Exact match', reforms.map((r) => `${r.reform_id} ${r.name_en}`).join('; '));

  // DR-02..04 current stage: the stage records in progress or blocked (decision 103, migration 0024).
  const stages = csv('reform_stages');
  const stageOrder = ['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation', 'institutionalised'];
  const live = await q<{ reform_id: string; stages: string[] }>('select reform_id, current_stages as stages from v_reform_summary order by reform_id');
  for (const [i, id] of ['RA1', 'RA2', 'RA3'].entries()) {
    const open = stages
      .filter((s) => s.reform_id === id && ['in_progress', 'blocked'].includes(s.status))
      .sort((a, b) => stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage));
    const fromRecords = open.map((s) => s.stage).join(' + ') || '(none open)';
    const reformSheet = reforms.find((r) => r.reform_id === id)?.current_stage ?? '';
    const dash = (live.find((s) => s.reform_id === id)?.stages ?? []).join(' + ');
    const headline = summary.find((s) => s.reform_id === id)?.current_stage ?? '';
    add(`DR-0${i + 2}`, `Current stage - ${id}`, fromRecords, dash, 'Pathway / Executive', 'Exact match',
      `Stage records in progress: ${open.map((s) => s.stage_record_id).join(', ') || 'none'}. Pathway shows both; Executive headline shows the later one ("${headline}"). The reform sheet's own column says "${reformSheet}", so the source disagrees with itself: reform lead to confirm.`);
  }

  // DR-05 milestones due in 30 days / overdue (reform milestones; programme-wide shown separately)
  const ms = csv('milestones');
  const open = (m: Row) => !['complete', 'cancelled'].includes(m.status);
  const plus30 = new Date(Date.parse(today) + 30 * 86_400_000).toISOString().slice(0, 10);
  const reformMs = ms.filter((m) => m.scope !== 'programme');
  const srcOverdue = reformMs.filter((m) => open(m) && m.planned_date && m.planned_date < today).length;
  const srcDue = reformMs.filter((m) => open(m) && m.planned_date && m.planned_date <= plus30).length;
  const liveMs = await q<{ overdue: number; due: number; overdue_all: number }>(
    `select count(*) filter (where object_type = 'milestone' and days_overdue > 0 and not is_sample and reform_id is not null)::int overdue,
            count(*) filter (where object_type = 'milestone' and status not in ('complete','cancelled') and due_date <= current_date + 30 and not is_sample and reform_id is not null)::int due,
            count(*) filter (where object_type = 'milestone' and days_overdue > 0 and not is_sample)::int overdue_all
       from v_delivery_flags`,
  );
  const progMs = ms.filter((m) => m.scope === 'programme');
  const srcProgOverdue = progMs.filter((m) => open(m) && m.planned_date && m.planned_date < today).length;
  add('DR-05', 'Milestones due (30 days) / overdue', `${srcDue} due / ${srcOverdue} overdue`, `${liveMs[0]!.due} due / ${liveMs[0]!.overdue} overdue`, 'Executive / Risk', 'Exact match based on rule',
    `Rule: open (not complete or cancelled) and planned date before ${today} (overdue) or on or before ${plus30} (due), Kinshasa date. Reform milestones only. Programme-wide milestones shown separately on Executive: ${srcProgOverdue} overdue in source, ${liveMs[0]!.overdue_all - liveMs[0]!.overdue} live. ${sampleCount ? `${sampleCount} sample items excluded.` : ''}`);

  // DR-06 / DR-07 risks
  const risks = csv('risks');
  const srcActive = risks.filter((r) => r.status !== 'closed');
  const srcHigh = srcActive.filter((r) => Number(r.likelihood) * Number(r.impact) >= 15);
  const [liveRisk] = await q<{ active: number; high: number }>("select count(*) filter (where status <> 'closed')::int active, count(*) filter (where status <> 'closed' and inherent_score >= 15)::int high from risks");
  add('DR-06', 'Active risks', srcActive.length, liveRisk!.active, 'Risk and bottleneck', 'Exact match', 'Active = status not closed. Each risk counted once, however many reforms it links to.');
  add('DR-07', 'High risks', srcHigh.length, liveRisk!.high, 'Risk and bottleneck', 'Exact match', `High = inherent score (likelihood x impact) 15 or more: ${srcHigh.map((r) => r.risk_id).join(', ')}.`);

  // DR-08 pending decisions, counted by decision_id
  const dec = csv('decisions');
  const srcOpen = dec.filter((d) => d.status === 'open');
  const [liveDec] = await q<{ n: number }>("select count(*)::int n from decisions where status = 'open'");
  add('DR-08', 'Pending decisions', srcOpen.length, liveDec!.n, 'Executive / Governance', 'Exact match',
    `Pending = status open, counted by decision, not by link. Source decisions: ${dec.map((d) => `${d.decision_id} ${d.status}`).join(', ')}.`);

  // DR-09 / DR-10 MERL: latest approved value of two indicators
  const iv = csv('indicator_values').filter((v) => v.approval_status === 'approved');
  const codes = [...new Set(iv.map((v) => v.indicator_code))].slice(0, 2);
  for (const [i, code] of codes.entries()) {
    const latest = iv.filter((v) => v.indicator_code === code).sort((a, b) => b.period_end.localeCompare(a.period_end))[0]!;
    const [live] = await q<{ value: string; period_end: string; target: string }>(
      `select v.value::text, v.period_end::text, i.target_y1::text as target from indicator_values v join indicators i using (indicator_code)
        where v.indicator_code = $1 and v.approval_status = 'approved' order by v.period_end desc limit 1`, [code]);
    const srcTarget = csv('indicators').find((x) => x.indicator_code === code)?.target_y1 ?? '';
    add(`DR-${String(9 + i).padStart(2, '0')}`, `MERL indicator ${code}`, `${Number(latest.value)} at ${latest.period_end} (Y1 target ${srcTarget})`,
      live ? `${Number(live.value)} at ${live.period_end} (Y1 target ${Number(live.target)})` : '(missing)', 'MERL', 'Exact match', 'Latest approved value and Year 1 target.');
  }

  // DR-11 evidence link sample
  const ev = csv('evidence_items')[0]!;
  const evLinks = csv('evidence_links').filter((l) => l.evidence_id === ev.evidence_id).map((l) => `${l.object_type}:${l.object_id}`).sort();
  const liveLinks = (await q<{ k: string }>("select object_type || ':' || object_id as k from evidence_links where evidence_id = $1 order by 1", [ev.evidence_id])).map((r) => r.k);
  const [liveEv] = await q<{ file_path: string | null; external_url: string | null; validation_status: string }>('select file_path, external_url, validation_status from evidence_items where evidence_id = $1', [ev.evidence_id]);
  add('DR-11', `Evidence link sample (${ev.evidence_id})`, evLinks.join(', '), liveLinks.join(', '), 'Item and reform detail', 'Correct record and accessible',
    `Mapped to the right records. File: ${liveEv?.file_path || liveEv?.external_url || 'none'}; status ${liveEv?.validation_status}. No file exists yet, so it cannot be opened (source said "${ev.validation_status}"; seeded as pending by design).`);
  if (!liveEv?.file_path && !liveEv?.external_url) checks[checks.length - 1]!.result = 'Fail';

  const out = { database: describeDatabase(url).replace(/\/\/.*@/, '//'), run_at: new Date().toISOString(), today_kinshasa: today, checks };
  fs.writeFileSync(path.join(root, 'deliverables/quality-gate/reconciliation.json'), JSON.stringify(out, null, 2));
  for (const c of checks) console.log(`${c.id} ${c.result.padEnd(4)} ${c.metric}: source ${c.source} | dashboard ${c.dashboard}`);
} finally {
  await db.end();
}
