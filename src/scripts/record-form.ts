// Browser enhancements for the risk and decision forms (decision 123) and the single-record forms
// (a reform's details, a new workstream, instrument, activity or milestone; decisions 152 and
// 166). The form works without this file; with it:
//   - live hints from the same gate engine the server runs (the server still decides),
//   - unsent changes kept on the device, per person and form (CLAUDE.md rule 9, decision 91),
//   - another action row without reloading the page,
//   - sending retries when the connection fails,
//   - a warning when a new risk or decision is worded like one already recorded (decision 180).
import { runGate } from '../lib/gate/engine';
import { withoutRowPrefix } from '../lib/gate/messages';
import type { GateContext, GateRow } from '../lib/gate/types';
import {
  actionInput,
  actionUpdateRow,
  decisionRows,
  decisionUpdateRow,
  newActionRow,
  newRiskRow,
  readActions,
  readReforms,
  readValues,
  riskUpdateRow,
  type RecordEntity,
} from '../lib/records';
import { singleRowFromForm, type SingleConfig } from '../lib/single-record';
import { draftStore, DRAFT_MAX_AGE_MS } from './draft-store';

type Config = {
  entity: RecordEntity | SingleConfig['entity'];
  id: string | null;
  owner: string;
  lang: 'en' | 'fr';
  version: string;
  context: GateContext;
  strings: Record<string, string>;
  maxActions: number;
  /** A single-record form: which fields it has and where a new record may go. */
  single?: SingleConfig;
  /** Risk and decision forms: the field whose wording is compared, and the record being changed. */
  similar?: { field: string; exclude: string | null };
};
type SimilarRecord = { id: string; text: string; status: string; reforms: string[]; href: string };
type Problem = { field: string | null; row: number | null; message: string; severity: string };
type Draft = { version: string; values: Record<string, string | string[]>; actionCount: number; savedAt: number };

const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
/** Stands in for the decision ID in live hints; the server reserves the real one when sending. */
const HINT_DECISION_ID = 'DC-999';

function start(form: HTMLFormElement, config: Config): void {
  const draftKey = `${config.owner}:record:${config.entity}:${config.id ?? 'new'}`;
  const status = form.querySelector<HTMLElement>('#card-status')!;
  const rowsBox = form.querySelector<HTMLOListElement>('#action-rows');
  const countInput = form.elements.namedItem('action_count') as HTMLInputElement | null;
  const read = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? null;
  const pickedReforms = () => readReforms([...form.querySelectorAll<HTMLInputElement>('input[name="reform"]:checked')].map((i) => i.value));
  const actionCount = () => Number(countInput?.value ?? 0);

  // --- Live hints ------------------------------------------------------------------------
  function rowsFromForm(): GateRow[] {
    if (config.single) return [singleRowFromForm(config.single, read, config.id ? (config.context.stored?.[`${config.entity}:${config.id}`] ?? {}) : {}, config.version)];
    if (config.entity === 'risk') {
      const values = readValues('risk', read);
      const stored = config.id ? (config.context.stored?.[`risk:${config.id}`] ?? null) : null;
      return [stored && config.id ? riskUpdateRow(config.id, stored, values, config.version) : newRiskRow(values, pickedReforms())];
    }
    if (config.entity === 'action') {
      const values = readValues('action', read);
      const stored = config.id ? (config.context.stored?.[`action:${config.id}`] ?? null) : null;
      return [stored && config.id ? actionUpdateRow(config.id, stored, values, config.version) : newActionRow(values)];
    }
    const storedDecision = config.id ? (config.context.stored?.[`decision:${config.id}`] ?? null) : null;
    if (storedDecision && config.id) {
      return [decisionUpdateRow(config.id, storedDecision, readValues('decision', read, false), config.version)];
    }
    const actions = readActions(read, actionCount());
    return decisionRows(readValues('decision', read), pickedReforms(), actions, actions.length > 0 ? HINT_DECISION_ID : null);
  }

  function showProblems(problems: Problem[]): void {
    for (const box of form.querySelectorAll<HTMLElement>('[data-hint-for]')) box.replaceChildren();
    for (const problem of problems) {
      // A new record's place is one choice on the form ("parent") and up to three fields in the row.
      const placed = config.single?.op === 'create' && problem.field !== null && ['reform_id', 'workstream_id', 'deliverable_id', 'scope'].includes(problem.field);
      const name = placed ? 'parent' : problem.row !== null && problem.row > 1 && problem.field ? actionInput(problem.row - 1, problem.field) : (problem.field ?? '');
      const box = form.querySelector<HTMLElement>(`[data-hint-for="${CSS.escape(name)}"]`) ?? form.querySelector<HTMLElement>('[data-hint-for="_live"]');
      const line = document.createElement('p');
      line.className = problem.severity === 'error' ? 'hint-error' : 'hint-warning';
      line.textContent = problem.message;
      box?.append(line);
    }
  }

  function liveCheck(): void {
    let result;
    try {
      result = runGate({ route: 'web_form', rows: rowsFromForm() }, config.context);
    } catch {
      // No hints for a row this copy of the rule set cannot check; the server decides when it is sent.
      return;
    }
    showProblems(
      result.findings
        .filter((f) => f.severity !== 'fixed' && !(f.ruleId === 'B03' && f.field === 'source_id'))
        .map((f) => ({ field: f.field, row: f.rowRef, severity: f.severity, message: withoutRowPrefix(config.lang === 'fr' ? f.messageFr : f.messageEn) })),
    );
    status.className = '';
    status.textContent = result.qualityScore === null ? '' : fill(config.strings['liveScore']!, { score: result.qualityScore });
  }

  // --- More action rows ------------------------------------------------------------------
  const addButton = form.querySelector<HTMLButtonElement>('[data-testid="add-action"]');
  function addActionRow(): void {
    if (!rowsBox || !countInput) return;
    const n = actionCount() + 1;
    if (n > config.maxActions) return;
    const template = rowsBox.querySelector<HTMLElement>('[data-action-row="1"]');
    if (!template) return;
    const row = template.cloneNode(true) as HTMLElement;
    row.dataset['actionRow'] = String(n);
    row.querySelector('.action-title')!.textContent = fill(config.strings['actionN']!, { n });
    for (const el of row.querySelectorAll<HTMLElement>('[id], [name], [for], [aria-describedby], [data-hint-for], [data-field]')) {
      for (const attr of ['id', 'name', 'for', 'aria-describedby', 'data-hint-for', 'data-field']) {
        const v = el.getAttribute(attr);
        if (v) el.setAttribute(attr, v.replace(/action_1_/g, `action_${n}_`));
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = '';
      if (el instanceof HTMLSelectElement) el.selectedIndex = 0;
      if (el.dataset['hintFor'] !== undefined) el.replaceChildren();
    }
    rowsBox.append(row);
    countInput.value = String(n);
    if (n >= config.maxActions && addButton) {
      const note = Object.assign(document.createElement('p'), { className: 'hint', textContent: config.strings['maxActions']! });
      addButton.replaceWith(note);
    }
    row.querySelector<HTMLElement>('textarea, input, select')?.focus();
  }

  // --- Drafts ----------------------------------------------------------------------------
  const snapshot = (): Draft['values'] => {
    const out: Draft['values'] = { reform: [...form.querySelectorAll<HTMLInputElement>('input[name="reform"]:checked')].map((i) => i.value) };
    for (const el of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:not([type=hidden]):not([type=checkbox]), select, textarea')) {
      if (el.name) out[el.name] = el.value;
    }
    return out;
  };
  let saveTimer: number | undefined;
  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const draft: Draft = { version: config.version, values: snapshot(), actionCount: actionCount(), savedAt: Date.now() };
      void draftStore('readwrite', (store) => store.put(draft, draftKey));
    }, 400);
  }
  const clearDraft = () => draftStore('readwrite', (store) => store.delete(draftKey));

  async function restoreDraft(): Promise<void> {
    const draft = (await draftStore<Draft | undefined>('readonly', (store) => store.get(draftKey))) ?? undefined;
    if (!draft || draft.version !== config.version) return;
    if (Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
      await clearDraft();
      return;
    }
    const now = snapshot();
    const same = Object.entries(draft.values).every(([k, v]) => JSON.stringify(now[k] ?? (Array.isArray(v) ? [] : '')) === JSON.stringify(v));
    if (same) return;
    while (actionCount() < Math.min(draft.actionCount, config.maxActions)) addActionRow();
    for (const box of form.querySelectorAll<HTMLInputElement>('input[name="reform"]')) box.checked = (draft.values['reform'] ?? []).includes(box.value);
    for (const [name, value] of Object.entries(draft.values)) {
      if (name === 'reform' || Array.isArray(value)) continue;
      const el = form.elements.namedItem(name) as HTMLInputElement | null;
      if (el) el.value = value;
    }
    const note = Object.assign(document.createElement('p'), { className: 'notice', textContent: `${config.strings['draftRestored']} ` });
    note.dataset['testid'] = 'draft-restored';
    const discard = Object.assign(document.createElement('button'), { type: 'button', className: 'button button-quiet', textContent: config.strings['draftDiscard']! });
    discard.addEventListener('click', () => void clearDraft().then(() => window.location.reload()));
    note.append(discard);
    form.prepend(note);
    liveCheck();
  }

  // --- Sending with retries --------------------------------------------------------------
  const RETRY_SECONDS = [2, 4, 8, 16, 30];
  async function countdown(seconds: number): Promise<void> {
    let cameBack = false;
    const onOnline = () => (cameBack = true);
    window.addEventListener('online', onOnline, { once: true });
    for (let left = seconds; left > 0 && !cameBack; left--) {
      status.textContent = fill(config.strings['offlineRetry']!, { seconds: left });
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    window.removeEventListener('online', onOnline);
  }
  let sending = false;
  async function send(submitter: HTMLButtonElement | null): Promise<void> {
    // One send at a time: a second click while the first is on its way does nothing.
    if (sending) return;
    sending = true;
    try {
      await sendOnce(submitter);
    } finally {
      sending = false;
    }
  }
  async function sendOnce(submitter: HTMLButtonElement | null): Promise<void> {
    const body = new FormData(form, submitter);
    for (let attempt = 0; ; attempt++) {
      status.className = '';
      status.textContent = config.strings['sending']!;
      try {
        const response = await fetch(window.location.pathname, { method: 'POST', body, headers: { accept: 'application/json' }, credentials: 'same-origin' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = (await response.json()) as { ok: boolean; redirect?: string; submissionId?: string; reservedId?: string | null; score?: number | null; problems?: Problem[]; notice?: string | null };
        if (result.ok && result.redirect) {
          await clearDraft();
          window.location.assign(result.redirect);
          return;
        }
        const idField = form.elements.namedItem('submission_id') as HTMLInputElement | null;
        if (idField && result.submissionId) idField.value = result.submissionId;
        const reserved = form.elements.namedItem('reserved_id') as HTMLInputElement | null;
        if (reserved && result.reservedId) reserved.value = result.reservedId;
        showProblems(result.problems ?? []);
        status.className = 'error';
        status.textContent = result.notice ?? [config.strings['rejected'], result.score == null ? '' : fill(config.strings['score']!, { score: result.score })].join(' ');
        status.focus();
        return;
      } catch (error) {
        const wait = RETRY_SECONDS[attempt];
        if (!(error instanceof TypeError) || wait === undefined) {
          status.className = 'error';
          status.textContent = config.strings['sendFailed']!;
          return;
        }
        await countdown(wait);
      }
    }
  }

  // --- Possible duplicates (decision 180) -------------------------------------------------
  // After a pause in typing, the server lists records already worded like this one. Only a
  // suggestion: the person decides, and nothing is blocked.
  const similarBox = form.querySelector<HTMLElement>('[data-similar]');
  const similarField = config.similar ? (form.elements.namedItem(config.similar.field) as HTMLTextAreaElement | null) : null;
  let similarTimer: number | undefined;
  let lastAsked = '';
  async function checkSimilar(): Promise<void> {
    if (!similarBox || !similarField || !config.similar) return;
    const text = similarField.value.replace(/\s+/g, ' ').trim();
    if (text === lastAsked) return;
    lastAsked = text;
    if (text.length < 12) {
      similarBox.hidden = true;
      similarBox.replaceChildren();
      return;
    }
    let matches: SimilarRecord[];
    try {
      const response = await fetch('/api/similar', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ kind: config.entity, text, exclude: config.similar.exclude }),
      });
      if (!response.ok) return;
      matches = ((await response.json()) as { matches?: SimilarRecord[] }).matches ?? [];
    } catch {
      // Offline or the server is busy: no warning, the approver still sees possible duplicates.
      return;
    }
    if (similarField.value.replace(/\s+/g, ' ').trim() !== text) return;
    similarBox.replaceChildren();
    similarBox.hidden = matches.length === 0;
    if (matches.length === 0) return;
    const title = Object.assign(document.createElement('p'), { className: 'similar-title', textContent: config.strings['similarTitle']! });
    const list = document.createElement('ul');
    for (const m of matches) {
      const item = document.createElement('li');
      const link = Object.assign(document.createElement('a'), { href: m.href, target: '_blank', rel: 'noopener' });
      link.textContent = fill(config.strings['similarOpen']!, { id: m.id });
      const meta = Object.assign(document.createElement('span'), {
        className: 'similar-meta',
        textContent: fill(config.strings['similarStatus']!, { status: m.status, reforms: m.reforms.join(', ') || '-' }),
      });
      const words = Object.assign(document.createElement('span'), { className: 'similar-text', textContent: m.text });
      item.append(link, ' ', meta, document.createElement('br'), words);
      list.append(item);
    }
    const advice = Object.assign(document.createElement('p'), { className: 'similar-advice', textContent: config.strings['similarAdvice']! });
    similarBox.append(title, list, advice);
  }

  // --- Wiring ----------------------------------------------------------------------------
  let checkTimer: number | undefined;
  const changed = (event?: Event) => {
    scheduleSave();
    window.clearTimeout(checkTimer);
    checkTimer = window.setTimeout(liveCheck, 300);
    if (similarField && event?.target === similarField) {
      window.clearTimeout(similarTimer);
      similarTimer = window.setTimeout(() => void checkSimilar(), 700);
    }
  };
  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
  form.addEventListener('submit', (event) => {
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    event.preventDefault();
    // A live check still waiting would overwrite what the server says.
    window.clearTimeout(checkTimer);
    if (submitter?.value === 'add_action') {
      addActionRow();
      scheduleSave();
      return;
    }
    void send(submitter);
  });
  // A new record restored from a draft is checked at once; a risk being changed only once its wording changes.
  void restoreDraft().then(() => {
    if (!config.similar?.exclude) void checkSimilar();
  });
}

const recordForm = document.querySelector<HTMLFormElement>('#record-form');
const recordConfig = document.querySelector('#record-config');
if (recordForm && recordConfig?.textContent) start(recordForm, JSON.parse(recordConfig.textContent) as Config);
