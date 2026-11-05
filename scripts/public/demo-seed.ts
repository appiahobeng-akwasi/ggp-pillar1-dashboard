// Builds the public copy's fictional demo seed from the real seed (decision 95). This file stays
// in the private repository: it reads Restricted data and is never exported.
//
// What is kept: the skeleton every test relies on (IDs such as RA1 and MS-109, codes and statuses,
// dates, scores and counts). What is replaced: every name and every sentence, with fictional
// text, the same way every time. `leakList` lists the original wording so the export can prove
// none of it reaches the public copy.
import { createHash } from 'node:crypto';

// --- A small parser for the seed's insert statements -------------------------------------------

export type SqlValue = { kind: 'str'; value: string; suffix: string } | { kind: 'raw'; value: string };
export type Statement =
  | { kind: 'insert'; table: string; columns: string[] | null; rows: SqlValue[][]; tail: string }
  | { kind: 'other'; text: string };

/** Splits SQL text into statements at semicolons outside string literals. */
export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      if (quoted && sql[i + 1] === "'") i += 1;
      else quoted = !quoted;
    } else if (ch === ';' && !quoted) {
      out.push(sql.slice(start, i + 1));
      start = i + 1;
    }
  }
  const rest = sql.slice(start);
  if (rest.trim()) out.push(rest);
  return out;
}

export function parseStatement(text: string): Statement {
  const head = /^(\s*(?:--[^\n]*\n\s*)*)insert into (\w+)\s*(?:\(([^)]*)\))?\s*values\s*/i.exec(text);
  if (!head) return { kind: 'other', text };
  const lead = head[1] ?? '';
  if (lead.trim()) return { kind: 'other', text };
  let i = head[0].length;
  const rows: SqlValue[][] = [];
  for (;;) {
    while (/\s|,/.test(text[i] ?? '')) i += 1;
    if (text[i] !== '(') break;
    i += 1;
    const row: SqlValue[] = [];
    for (;;) {
      while (/\s/.test(text[i] ?? '')) i += 1;
      if (text[i] === "'") {
        let j = i + 1;
        let value = '';
        for (;;) {
          if (text[j] === "'" && text[j + 1] === "'") {
            value += "'";
            j += 2;
          } else if (text[j] === "'") {
            j += 1;
            break;
          } else if (j >= text.length) {
            throw new Error('Unclosed string in the seed.');
          } else {
            value += text[j];
            j += 1;
          }
        }
        const suffix = /^(::[a-z_[\]]+)?/i.exec(text.slice(j))![0];
        row.push({ kind: 'str', value, suffix });
        i = j + suffix.length;
      } else {
        let j = i;
        let depth = 0;
        while (j < text.length && !(depth === 0 && (text[j] === ',' || text[j] === ')'))) {
          if (text[j] === '(') depth += 1;
          if (text[j] === ')') depth -= 1;
          j += 1;
        }
        row.push({ kind: 'raw', value: text.slice(i, j).trim() });
        i = j;
      }
      while (/\s/.test(text[i] ?? '')) i += 1;
      if (text[i] === ',') {
        i += 1;
        continue;
      }
      if (text[i] === ')') {
        i += 1;
        break;
      }
      throw new Error(`Could not read a value in: ${text.slice(0, 80)}`);
    }
    rows.push(row);
  }
  return { kind: 'insert', table: head[2]!.toLowerCase(), columns: head[3] ? head[3].split(',').map((c) => c.trim()) : null, rows, tail: text.slice(i) };
}

const quote = (v: string) => `'${v.replace(/'/g, "''")}'`;

export function serialise(statement: Statement): string {
  if (statement.kind === 'other') return statement.text;
  const cols = statement.columns ? ` (${statement.columns.join(',')})` : '';
  const rows = statement.rows.map((row) => `(${row.map((v) => (v.kind === 'str' ? quote(v.value) + v.suffix : v.value)).join(',')})`);
  return `\ninsert into ${statement.table}${cols} values ${rows.join(',\n  ')}${statement.tail}`;
}

// --- Fictional wording ---------------------------------------------------------------------------

type Family = 'reform' | 'title' | 'sentence' | 'role' | 'org' | 'orgs' | 'body' | 'source' | 'indicator' | 'province' | 'theme' | 'auto';

/** Columns whose words are replaced. Every other column (IDs, codes, dates, numbers) is kept. */
const RULES: Record<string, Record<string, Family>> = {
  reforms: {
    name_en: 'reform', name_tor: 'reform', title: 'title', objective: 'sentence', systemic_constraint: 'sentence', hypothesis: 'sentence',
    lead_institutions: 'orgs', technical_focal_point: 'role', political_champion: 'role', decision_body: 'body', next_milestone: 'title',
    current_bottleneck: 'sentence', scope_note: 'sentence',
  },
  institutions: { name: 'org', role_in_programme: 'sentence', notes: 'sentence' },
  milestones: { name: 'title', owner_text: 'role', evidence_required: 'sentence', escalation_action: 'sentence', comments: 'sentence', source: 'source' },
  evidence_items: { title: 'title', source_institution: 'orgs', reference_text: 'title', uploaded_by_text: 'role' },
  evidence_links: { '3': 'sentence' },
  indicators: { name_en: 'indicator', kpi_link: 'source', target_y1_text: 'auto', data_source: 'source', responsible_unit: 'role', baseline: 'auto' },
  indicator_values: { target_value_text: 'auto', status_text: 'auto', evidence_basis: 'sentence', comment: 'sentence' },
  risks: { description: 'sentence', mitigation: 'sentence', trigger: 'sentence', owner_text: 'role', source: 'source' },
  decisions: { decision_body: 'body', decision_maker: 'role', summary: 'sentence', reason: 'sentence', follow_up_action: 'sentence', follow_up_owner_text: 'role' },
  adaptations: {
    trigger_event: 'sentence', original_plan: 'sentence', change_requested: 'sentence', approved_by: 'role', rationale: 'sentence',
    expected_impact: 'sentence', follow_up_action: 'sentence',
  },
  governance_raci: { '2': 'title', '3': 'role', '4': 'role', '5': 'role', '6': 'role', '7': 'body', '8': 'body' },
  learning_log: { theme: 'theme', key_learning: 'sentence', implication: 'sentence', owner_text: 'role', evidence_basis: 'source' },
  disaggregation_facts: { metric: 'indicator', province: 'province', reference: 'source', source_note: 'sentence' },
  reform_stages: { evidence_required: 'sentence', responsible_text: 'role', escalation_to: 'role', comments: 'sentence' },
  reform_status_snapshots: { milestones_due_text: 'sentence', trust_note: 'sentence' },
  readiness_assessments: { assessor: 'role', comments: 'sentence' },
  publications: { report_name: 'title', published_by: 'role', audience: 'role', hosting_platform: 'source', approved_by: 'role' },
};

/** Words that are generic in any programme and are kept as they are. */
export const GENERIC = new Set([
  'Programme Director', 'Technical Secretariat', 'MERL officer', 'MERL Lead', 'MERL lead', 'Reform owners', 'Reform owner', 'Government counterpart',
  'RA1 lead', 'RA2 lead', 'RA3 lead', 'Ministry of Finance', 'Monthly', 'Quarterly', 'TBC', 'N/A', 'Not started', 'In progress', 'Complete', 'Report',
  'Quarterly Strategy Review', 'Monthly review', 'Steering Committee', 'GEDSI', 'Tier 2 review', 'Tier 1 review', 'Tier 3 review', 'Ministry of Planning',
  'Governance and adaptation',
]);

/** Acronyms that are generic in development programmes and used by the app itself. */
const GENERIC_ACRONYMS = new Set(['MERL', 'GEDSI', 'PECA', 'MEAL', 'KPIS', 'RACI', 'TBC', 'NGOS', 'SMART', 'YEAR', 'NOTE', 'DRAFT', 'FINAL', 'HIGH', 'MEDIUM', 'TODO']);

const REFORMS: Record<string, string> = {
  RA1: 'Business licensing simplification',
  RA2: 'Small business credit access',
  RA3: 'Market standards and quality',
};

const ORGS = [
  'Ministry of Agriculture', 'Ministry of Trade', 'Investment Promotion Agency', 'Land Registry Office', 'National Statistics Office',
  'Central Bank', 'Chamber of Commerce', "Farmers' Federation", 'Standards Bureau', 'Customs Authority', 'Municipal Council', 'Development Bank',
  'Microfinance Association', 'Agricultural Research Institute', 'Environment Agency', 'Trade Promotion Office', 'North Province Government',
  'South Province Government', 'Donor Coordination Group', 'Business Registry', 'Licensing Authority', 'Quality Inspectorate', 'Cooperative Union',
];
const PARTNERS: Record<string, string> = { TBI: 'Delivery Partner A', ASI: 'Delivery Partner B', FCDO: 'Funding Partner', MINAGRI: 'Ministry of Agriculture' };
const ROLES = ['Reform lead', 'Policy adviser', 'Data officer', 'Legal adviser', 'Ministry focal point', 'Agency director', 'Workstream lead', 'Component lead', 'Monitoring adviser', 'Finance adviser'];
const BODIES = ['Reform working group', 'Steering Committee', 'Technical committee', 'Inter-ministerial committee', 'Monthly review', 'Quarterly Strategy Review'];
const SOURCES = ['Demo source register', 'Demo baseline survey', 'Demo workplan', 'Demo monitoring report', 'Demo meeting notes', 'Demo results framework'];
const PROVINCES = ['Capital District', 'North Province', 'South Province', 'East Province', 'West Province', 'Central Province', 'Lake Province', 'Highland Province'];
const THEMES = ['Coordination', 'Delivery', 'Evidence', 'Ownership', 'Sequencing', 'Data use', 'Inclusion'];
const ACTIONS = ['Draft', 'Validate', 'Approve', 'Publish', 'Consult on', 'Pilot', 'Agree', 'Review', 'Sign off', 'Launch'];
const OBJECTS = [
  'the service charter', 'the fee schedule', 'the operating manual', 'the data standard', 'the inspection checklist', 'the registration form',
  'the coordination plan', 'the reform note', 'the training plan', 'the monitoring framework', 'the user guide', 'the procedure manual',
];
const INDICATORS = [
  'Reforms taken forward by government', 'Procedures simplified', 'Businesses registered online', 'Applications processed on time', 'Staff trained in new procedures',
  'Users satisfied with the service', 'Days to get a licence', 'Firms with access to credit', 'Products meeting the standard', 'Inspections completed',
  'Women-led firms served', 'Young entrepreneurs served', 'Complaints resolved', 'Reports published on time',
];
const SENTENCES = [
  'Demo text: the counterpart agency confirms the next step at the monthly review.',
  'Demo text: progress depends on a decision from the working group.',
  'Demo text: the team keeps the plan short and checks it each month.',
  'Demo text: evidence is filed before the item is marked complete.',
  'Demo text: a delay here moves the next milestone by one month.',
  'Demo text: the lead agency owns the change and reports on it quarterly.',
  'Demo text: staff turnover could slow the work; a handover note limits the risk.',
  'Demo text: the budget line is confirmed but not yet released.',
  'Demo text: a short pilot comes first, then a wider roll-out.',
  'Demo text: partners agree the scope before drafting starts.',
  'Demo text: the review found the approach sound and asked for clearer targets.',
  'Demo text: this is a fictional record for trying the dashboard.',
];

function pick<T>(list: T[], ...key: string[]): T {
  const h = createHash('sha256').update(key.join('|')).digest();
  return list[h.readUInt32BE(0) % list.length]!;
}

export type Mapping = Map<string, string>;

/** A fictional organisation not yet given to another real one, so institution names stay unique. */
function uniqueOrg(value: string, shared: Mapping): string {
  const taken = new Set(shared.values());
  const start = ORGS.indexOf(pick(ORGS, value));
  for (let i = 0; i < ORGS.length; i += 1) {
    const candidate = ORGS[(start + i) % ORGS.length]!;
    if (!taken.has(candidate)) return candidate;
  }
  return `Organisation ${taken.size + 1}`;
}

/** The fictional value for one original value. Shared values (orgs, roles) map the same everywhere. */
function fictional(family: Family, value: string, rowKey: string, column: string, shared: Mapping): string {
  if (GENERIC.has(value)) return value;
  const known = shared.get(value);
  if (known && family !== 'sentence' && family !== 'title') return known;
  // The same original wording always becomes the same fictional wording, wherever it appears.
  const key = [family === 'auto' ? 'sentence' : family, value];
  let out: string;
  switch (family) {
    case 'reform':
      out = REFORMS[rowKey] ?? pick(Object.values(REFORMS), ...key);
      break;
    case 'title':
      out = `${pick(ACTIONS, ...key)} ${pick(OBJECTS, ...key, 'o')}`;
      break;
    case 'sentence':
      out = pick(SENTENCES, ...key);
      break;
    case 'indicator':
      out = pick(INDICATORS, value);
      break;
    case 'org':
      out = PARTNERS[value] ?? uniqueOrg(value, shared);
      break;
    case 'orgs':
      out = value
        .split(/\s*[/;,+&]\s*|\s+and\s+/)
        .filter(Boolean)
        .map((part) => fictional(GENERIC.has(part) || ROLE_LIKE.test(part) ? 'role' : 'org', part, rowKey, column, shared))
        .join(' / ');
      break;
    case 'role':
      if (value.includes('/')) {
        out = value
          .split(/\s*\/\s*/)
          .map((part) => fictional(PARTNERS[part] || /^[A-Z]{3,}$/.test(part) ? 'org' : 'role', part, rowKey, column, shared))
          .join(' / ');
      } else {
        out = PARTNERS[value] ?? (/^[A-Z]{3,}$/.test(value) ? uniqueOrg(value, shared) : pick(ROLES, value));
      }
      break;
    case 'body':
      out = pick(BODIES, value);
      break;
    case 'source':
      out = pick(SOURCES, value);
      break;
    case 'province':
      out = /national/i.test(value) ? value : pick(PROVINCES, value);
      break;
    case 'theme':
      out = pick(THEMES, value);
      break;
    case 'auto':
      out = value.length > 12 && value.includes(' ') ? pick(SENTENCES, ...key) : value;
      break;
  }
  if (family !== 'sentence' && family !== 'title' && family !== 'auto') shared.set(value, out);
  return out;
}

const ROLE_LIKE = /\b(lead|director|officer|adviser|secretariat|team|unit|focal|owner|counterpart)\b/i;

export type DemoSeed = { sql: string; mapping: Mapping; leaks: string[] };

/** The fictional seed, the original-to-fictional wording, and the original wording that must never be published. */
export function buildDemoSeed(realSql: string): DemoSeed {
  const shared: Mapping = new Map(Object.entries(PARTNERS));
  const replaced: Mapping = new Map();
  const statements = splitStatements(realSql).map(parseStatement);
  for (const st of statements) {
    if (st.kind !== 'insert') continue;
    const rules = RULES[st.table];
    if (!rules) continue;
    for (const row of st.rows) {
      const rowKey = row[0]?.kind === 'str' ? row[0].value : String(st.rows.indexOf(row));
      row.forEach((cell, index) => {
        const column = st.columns ? st.columns[index]! : String(index);
        const family = rules[column];
        if (!family || cell.kind !== 'str' || !cell.value.trim()) return;
        const next = fictional(family, cell.value, rowKey, column, shared);
        if (next !== cell.value) replaced.set(cell.value, next);
        cell.value = next;
      });
    }
  }
  const header =
    '-- Fictional demo data for trying the dashboard (decision 95). Every name and sentence is invented;\n' +
    '-- codes, dates and scores only give the data a realistic shape. Load after the migrations.\n' +
    '-- Replace it with your own data: see docs/ADOPTING.md.\n';
  const body = statements.map(serialise).join('').replace(/^\s*--[^\n]*\n/, '');
  const leaks = [...replaced.keys()].filter((v) => !GENERIC.has(v) && (v.length >= 12 || (/\s/.test(v) && v.length >= 8) || /^[A-Z]{4,}$/.test(v)));
  // Acronyms inside the replaced wording (agencies, working groups), unless they are generic terms.
  for (const v of replaced.keys()) {
    for (const acronym of v.match(/\b[A-Z][A-Z0-9]{3,}\b/g) ?? []) {
      if (!GENERIC_ACRONYMS.has(acronym) && !/^(RA|MS|RK|DC|AD|EV|GV|PT|RD|PUB)\d/.test(acronym) && !leaks.includes(acronym)) leaks.push(acronym);
    }
  }
  return { sql: header + body.trimStart() + '\n', mapping: replaced, leaks };
}
