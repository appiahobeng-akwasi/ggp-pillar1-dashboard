// Changing the plan on the Gantt chart (decision 206). Only for people who may update the reform:
// the page sends this script its config only then. "Edit dates" lets them drag bars (the middle
// moves the whole bar, an end changes the start or due date) and diamonds, or use the keyboard
// (arrow keys move by a day, Shift by a week; Enter opens boxes to type the dates). A changed item
// shows its new dates outlined, over its old place faded. Changes are kept on the device until
// sent (CLAUDE.md rule 9). "Review and send" asks the server what the change affects, in words,
// and who may approve it; sending goes through the gate and approval like any update. Nothing on
// the chart moves until the change is approved.
import { dateAt, scaleFrom, type GanttKind } from '../lib/gantt';
import { daysBetween, edgeDate, isDate, MAX_EDITS, moveBy, samePlan, withEnd, withStart, type Plan } from '../lib/gantt-edit';
import { draftStore, DRAFT_MAX_AGE_MS } from './draft-store';

/** w: the person's own change to the item waiting for approval, its dates and when it was sent (decision 208). */
type Item = { k: string; kind: GanttKind; id: string; s: string | null; e: string | null; v: string; w?: { s: string | null; e: string | null; at: number } };
type Config = {
  chart: string;
  owner: string;
  locale: string;
  scale: { first: number; count: number; px: number };
  rowH: number;
  barH: number;
  summaryH: number;
  diamond: number;
  items: Item[];
  strings: Record<string, string>;
};
/** A change kept on the device: the new dates, and the version and dates it was made from. */
type Draft = { savedAt: number; edits: { k: string; v: string; s: string | null; e: string | null; os?: string | null; oe?: string | null }[] };
type Mode = 'move' | 'start' | 'end';
type ReviewLine = { key: string; title: string; text: string; rating: string | null };
type ReviewEffect = { text: string; tone: string; extend: { key: string; label: string; rating: string | null } | null };
/** A box for a detail the check asks for, filled in on the review (decision 209). */
type Fix = { key: string; field: string; label: string; input: 'long' | 'text' | 'date' | 'select'; options: { value: string; label: string }[]; value: string };
type Problem = { id: string | null; href: string | null; text: string; fix: Fix | null };
type Review =
  | {
      ok: true;
      token: string;
      headline: string;
      changes: ReviewLine[];
      effects: ReviewEffect[];
      needsReason: boolean;
      approvers: { id: string; label: string }[];
      staleMessage: string | null;
      needs: Problem[];
    }
  | { ok: false; message: string };
type Sent = { ok: true; redirect: string } | { ok: false; message: string; problems?: Problem[]; submissionId?: string | null; field?: 'reason' | 'approver' };

const SVG = 'http://www.w3.org/2000/svg';
/** How close to a bar's end, in pixels, a drag changes that end instead of moving the bar. */
const HANDLE = 7;
/** How far the pointer must go before a press becomes a drag, so a click never moves anything. */
const DRAG_START = 3;

const configElement = document.getElementById('gantt-config');
if (configElement?.textContent) start(JSON.parse(configElement.textContent) as Config);

function start(config: Config): void {
  const wrap = document.getElementById('gantt-chart');
  const toggle = document.querySelector<HTMLButtonElement>('[data-gantt-toggle]');
  if (!wrap || !toggle) return;
  const s = config.strings;
  const scale = scaleFrom(config.scale.first, config.scale.count, config.scale.px);
  const items = new Map(config.items.map((i) => [i.k, i]));
  const edits = new Map<string, Plan>();
  /** Each step's item and its plan before the step (null: as stored), for Undo. */
  const history: { k: string; plan: Plan | null }[] = [];
  const draftKey = `${config.owner}:gantt:${config.chart}`;
  const hint = document.getElementById('gantt-edit-hint');
  const notice = document.querySelector<HTMLElement>('[data-gantt-notice]');
  const changesBar = document.querySelector<HTMLElement>('[data-gantt-changes]');
  const changesCount = changesBar?.querySelector<HTMLElement>('[data-changes-count]');
  const announcer = document.querySelector<HTMLElement>('[data-gantt-announce]');

  const format = new Intl.DateTimeFormat(config.locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const show = (d: string | null) => (d ? format.format(new Date(`${d}T00:00:00Z`)) : '');
  const fill = (text: string | undefined, vars: Record<string, string | number>) => (text ?? '').replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  const original = (item: Item): Plan => ({ start: item.kind === 'milestone' ? null : item.s, end: item.e });
  const planOf = (k: string): Plan => edits.get(k) ?? original(items.get(k)!);
  const spanText = (item: Item, plan: Plan) => (item.kind === 'milestone' ? show(plan.end) : fill(s['span'], { from: show(plan.start), to: show(plan.end) }));
  const svgFor = (k: string) => wrap.querySelector<SVGSVGElement>(`svg.row-chart[data-key="${CSS.escape(k)}"]`);
  const rowFor = (k: string) => wrap.querySelector<HTMLTableRowElement>(`tr[data-key="${CSS.escape(k)}"]`);
  const say = (text: string) => {
    if (!notice) return;
    notice.textContent = text;
    notice.hidden = false;
  };

  // ---- Drawing --------------------------------------------------------------------------------

  const centre = (d: string | null) => ((scale.x(d) ?? 0) + (scale.xEnd(d) ?? 0)) / 2;
  /** Where a plan sits on the chart: a bar's two ends, or a diamond's middle (twice). */
  const geometry = (item: Item, plan: Plan) => (item.kind === 'milestone' ? { x0: centre(plan.end), x1: centre(plan.end) } : { x0: scale.x(plan.start) ?? 0, x1: scale.xEnd(plan.end) ?? 0 });
  const el = (name: string, attrs: Record<string, string | number>) => {
    const node = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  /** Draws an item's new plan over its old place, or clears it when the plan is as stored. */
  function render(k: string, plan: Plan = planOf(k)): void {
    const item = items.get(k);
    const svg = svgFor(k);
    const changed = item !== undefined && !samePlan(plan, original(item));
    rowFor(k)?.classList.toggle('has-change', edits.has(k));
    if (!svg || !item) return;
    svg.querySelector('.proposed')?.remove();
    svg.classList.toggle('is-moved', changed);
    if (!changed) return;
    const mid = config.rowH / 2;
    const g = el('g', { class: 'proposed', 'aria-hidden': 'true' });
    const { x0, x1 } = geometry(item, plan);
    let right: number;
    if (item.kind === 'milestone') {
      const d = config.diamond;
      g.append(el('path', { class: 'p-diamond', d: `M${x0} ${mid - d}L${x0 + d} ${mid}L${x0} ${mid + d}L${x0 - d} ${mid}Z` }));
      right = x0 + d;
    } else {
      const h = item.kind === 'activity' ? config.barH : config.summaryH + 4;
      const w = Math.max(4, x1 - x0);
      g.append(el('rect', { class: 'p-bar', x: x0, y: mid - h / 2, width: w, height: h, rx: h / 2 }));
      for (const hx of [x0, x0 + w]) g.append(el('rect', { class: 'p-handle', x: hx - 2.5, y: mid - h / 2 - 2, width: 5, height: h + 4, rx: 2.5 }));
      right = x0 + w;
    }
    const label = el('text', { class: 'p-label', x: right + 6, y: mid + 4 });
    label.textContent = spanText(item, plan);
    if (right + 150 > scale.width) {
      label.setAttribute('x', String(Math.max(2, x0 - 8)));
      label.setAttribute('text-anchor', 'end');
    }
    g.append(label);
    svg.insertBefore(g, svg.querySelector('line.today'));
  }

  function updateBar(): void {
    if (!changesBar || !changesCount) return;
    changesBar.hidden = edits.size === 0;
    changesCount.textContent = edits.size === 1 ? (s['countOne'] ?? '') : fill(s['countMany'], { n: edits.size });
  }

  // ---- Changes, undo and the draft kept on the device ---------------------------------------------

  const saveDraft = () => {
    if (edits.size === 0) return void draftStore('readwrite', (store) => store.delete(draftKey));
    const draft: Draft = {
      savedAt: Date.now(),
      edits: [...edits].map(([k, p]) => {
        const item = items.get(k)!;
        return { k, v: item.v, s: p.start, e: p.end, os: item.s, oe: item.e };
      }),
    };
    return void draftStore('readwrite', (store) => store.put(draft, draftKey));
  };
  const clearDraft = () => draftStore('readwrite', (store) => store.delete(draftKey));

  function commit(k: string, plan: Plan): void {
    const item = items.get(k);
    if (!item) return;
    const asStored = samePlan(plan, original(item));
    if (!asStored && !edits.has(k) && edits.size >= MAX_EDITS) {
      say(fill(s['tooMany'], { n: MAX_EDITS }));
      render(k);
      return;
    }
    const before = edits.get(k) ?? null;
    if (before ? samePlan(before, plan) : asStored) return render(k);
    history.push({ k, plan: before });
    if (asStored) edits.delete(k);
    else edits.set(k, plan);
    render(k);
    updateBar();
    saveDraft();
    if (announcer) announcer.textContent = fill(s['announce'], { id: item.id, span: spanText(item, plan) });
  }

  function undo(): void {
    const step = history.pop();
    if (!step) return;
    if (step.plan) edits.set(step.k, step.plan);
    else edits.delete(step.k);
    render(step.k);
    updateBar();
    saveDraft();
  }

  function discard(): void {
    const keys = [...edits.keys()];
    edits.clear();
    history.length = 0;
    for (const k of keys) render(k);
    updateBar();
    void clearDraft();
    if (notice) notice.hidden = true;
  }

  // ---- Edit mode ----------------------------------------------------------------------------------

  let editing = false;
  function setEditing(on: boolean): void {
    editing = on;
    wrap!.classList.toggle('is-editing', on);
    toggle!.setAttribute('aria-pressed', String(on));
    toggle!.textContent = on ? (s['stop'] ?? '') : (s['start'] ?? '');
    if (hint) hint.hidden = !on;
    for (const svg of wrap!.querySelectorAll<SVGSVGElement>('svg.row-chart')) {
      if (svg.classList.contains('movable') && items.has(svg.dataset['key'] ?? '')) {
        if (on) {
          svg.setAttribute('tabindex', '0');
          svg.setAttribute('role', 'button');
          svg.setAttribute('aria-describedby', 'gantt-aria-hint');
        } else {
          svg.removeAttribute('tabindex');
          svg.setAttribute('role', 'img');
          svg.removeAttribute('aria-describedby');
        }
      } else if (svg.hasAttribute('data-locked')) {
        // Done work keeps its dates: say so where the pointer rests on it.
        svg.querySelector(':scope > title.locked')?.remove();
        if (on) {
          const title = el('title', { class: 'locked' });
          title.textContent = s['locked'] ?? '';
          svg.prepend(title);
        }
      }
    }
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => setEditing(!editing));
  changesBar?.querySelector('[data-changes-undo]')?.addEventListener('click', undo);
  changesBar?.querySelector('[data-changes-discard]')?.addEventListener('click', discard);
  changesBar?.querySelector('[data-changes-review]')?.addEventListener('click', () => void openReview());

  // ---- Dragging -----------------------------------------------------------------------------------

  const tip = document.createElement('div');
  tip.className = 'gantt-tip';
  tip.hidden = true;
  document.body.append(tip);
  const showTip = (x: number, y: number, text: string) => {
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = `${Math.min(x + 12, window.innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${y - 34}px`;
  };

  /** The pointer's place on a row's chart, in the chart's own units. */
  const pointX = (svg: SVGSVGElement, e: PointerEvent | MouseEvent) => {
    const box = svg.getBoundingClientRect();
    return ((e.clientX - box.left) * scale.width) / (box.width || scale.width);
  };

  /** What a press at x does to the item: move it, change its start or its end, or nothing. */
  function hit(svg: SVGSVGElement, item: Item, plan: Plan, x: number): Mode | null {
    const { x0, x1 } = geometry(item, plan);
    if (item.kind === 'milestone') {
      if (Math.abs(x - x0) <= config.diamond + 4) return 'move';
      // An unmoved milestone may be drawn on its forecast; pressing that diamond moves the plan too.
      const drawn = !svg.classList.contains('is-moved') ? svg.querySelector<SVGGraphicsElement>('.shape .diamond') : null;
      const box = drawn?.getBBox();
      return box && x >= box.x - 4 && x <= box.x + box.width + 4 ? 'move' : null;
    }
    if (x < x0 - HANDLE || x > x1 + HANDLE) return null;
    if (x1 - x0 > HANDLE * 2 + 6) {
      if (x <= x0 + HANDLE) return 'start';
      if (x >= x1 - HANDLE) return 'end';
      return 'move';
    }
    if (x > x1) return 'end';
    if (x < x0) return 'start';
    return 'move';
  }

  type Drag = { k: string; item: Item; mode: Mode; base: Plan; downX: number; svg: SVGSVGElement; pointerId: number; moved: boolean; plan: Plan };
  let drag: Drag | null = null;

  function planFor(d: Drag, x: number): Plan {
    // An end moves as far as the pointer has, from where it was drawn, wherever it was grabbed;
    // the right end is the end of its day, so it lands on the day that ends there.
    const shift = x - d.downX;
    if (d.mode === 'start') return withStart(d.base, edgeDate(scale, (scale.x(d.base.start) ?? 0) + shift, 'start'));
    if (d.mode === 'end') return withEnd(d.base, edgeDate(scale, (scale.xEnd(d.base.end) ?? 0) + shift, 'end'));
    return moveBy(d.base, daysBetween(dateAt(scale, d.downX), dateAt(scale, x)));
  }

  function endDrag(keep: boolean): void {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.svg.classList.remove('dragging');
    if (d.svg.hasPointerCapture(d.pointerId)) d.svg.releasePointerCapture(d.pointerId);
    tip.hidden = true;
    if (keep && d.moved && !samePlan(d.plan, d.base)) commit(d.k, d.plan);
    else render(d.k);
  }

  wrap.addEventListener('pointerdown', (e) => {
    if (!editing || e.button !== 0 || drag) return;
    const svg = (e.target as Element).closest<SVGSVGElement>('svg.row-chart.movable');
    const k = svg?.dataset['key'];
    const item = k ? items.get(k) : undefined;
    if (!svg || !k || !item) return;
    const x = pointX(svg, e);
    const mode = hit(svg, item, planOf(k), x);
    if (!mode) return;
    e.preventDefault();
    svg.focus({ preventScroll: true });
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('dragging');
    drag = { k, item, mode, base: planOf(k), downX: x, svg, pointerId: e.pointerId, moved: false, plan: planOf(k) };
  });
  wrap.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.pointerId) {
      const x = pointX(drag.svg, e);
      if (!drag.moved && Math.abs(x - drag.downX) < DRAG_START) return;
      drag.moved = true;
      drag.plan = planFor(drag, x);
      render(drag.k, drag.plan);
      showTip(e.clientX, e.clientY, spanText(drag.item, drag.plan));
      return;
    }
    // Show what a press would do: resize at a bar's ends, move elsewhere on it.
    if (!editing) return;
    const svg = (e.target as Element).closest<SVGSVGElement>('svg.row-chart.movable');
    const k = svg?.dataset['key'];
    const item = k ? items.get(k) : undefined;
    if (!svg || !k || !item) return;
    const mode = hit(svg, item, planOf(k), pointX(svg, e));
    svg.style.cursor = mode === 'start' || mode === 'end' ? 'ew-resize' : mode === 'move' ? 'grab' : 'default';
  });
  wrap.addEventListener('pointerup', (e) => {
    if (drag && e.pointerId === drag.pointerId) endDrag(true);
  });
  wrap.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointerId) endDrag(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) endDrag(false);
  });

  // ---- Keyboard and the date boxes ----------------------------------------------------------------

  wrap.addEventListener('keydown', (e) => {
    if (!editing || drag) return;
    const svg = (e.target as Element).closest?.<SVGSVGElement>('svg.row-chart.movable');
    const k = svg?.dataset['key'];
    if (!k || !items.has(k)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      commit(k, moveBy(planOf(k), (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 7 : 1)));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openEditor(k);
    } else if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      undo();
    }
  });
  wrap.addEventListener('dblclick', (e) => {
    if (!editing) return;
    const k = (e.target as Element).closest<SVGSVGElement>('svg.row-chart.movable')?.dataset['key'];
    if (k && items.has(k)) openEditor(k);
  });

  const editor = document.getElementById('gantt-editor') as HTMLDialogElement | null;
  const editorTitle = editor?.querySelector<HTMLElement>('[data-editor-title]');
  const startBox = editor?.querySelector<HTMLElement>('[data-editor-start-box]');
  const endLabel = editor?.querySelector<HTMLElement>('[data-editor-end-label]');
  const startInput = document.getElementById('gantt-editor-start') as HTMLInputElement | null;
  const endInput = document.getElementById('gantt-editor-end') as HTMLInputElement | null;
  const editorError = editor?.querySelector<HTMLElement>('[data-editor-error]');
  let editorKey: string | null = null;

  function openEditor(k: string): void {
    const item = items.get(k);
    if (!editor || !item || !startInput || !endInput) return;
    const plan = planOf(k);
    editorKey = k;
    if (editorTitle) editorTitle.textContent = fill(s['editorTitle'], { id: item.id });
    if (startBox) startBox.hidden = item.kind === 'milestone';
    if (endLabel) endLabel.textContent = item.kind === 'milestone' ? (s['editorPlanned'] ?? '') : (s['editorEnd'] ?? '');
    startInput.value = plan.start ?? '';
    endInput.value = plan.end ?? '';
    if (editorError) editorError.hidden = true;
    editor.showModal();
    (item.kind === 'milestone' ? endInput : startInput).focus();
  }
  function applyEditor(): void {
    const k = editorKey;
    const item = k ? items.get(k) : undefined;
    if (!editor || !k || !item || !startInput || !endInput) return;
    const end = endInput.value;
    const startValue = item.kind === 'milestone' ? null : startInput.value;
    const ok = isDate(end) && (startValue === null || (isDate(startValue) && startValue <= end));
    if (!ok) {
      if (editorError) editorError.hidden = false;
      return;
    }
    editor.close();
    commit(k, { start: startValue, end });
    svgFor(k)?.focus();
  }
  editor?.querySelector('[data-editor-apply]')?.addEventListener('click', applyEditor);
  editor?.querySelector('[data-editor-cancel]')?.addEventListener('click', () => editor.close());
  editor?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as Element).tagName === 'INPUT') {
      e.preventDefault();
      applyEditor();
    }
  });
  editor?.addEventListener('close', () => {
    if (editorKey && document.activeElement === document.body) svgFor(editorKey)?.focus();
  });

  // ---- Review and send ----------------------------------------------------------------------------

  const review = document.getElementById('gantt-review') as HTMLDialogElement | null;
  const q = <T extends Element>(sel: string) => review?.querySelector<T>(sel) ?? null;
  const status = q<HTMLElement>('[data-review-status]');
  const headline = q<HTMLElement>('[data-review-headline]');
  const changesBox = q<HTMLElement>('[data-review-changes-box]');
  const changesList = q<HTMLElement>('[data-review-changes]');
  const effectsBox = q<HTMLElement>('[data-review-effects-box]');
  const effectsList = q<HTMLElement>('[data-review-effects]');
  const extendHint = q<HTMLElement>('[data-review-extend-hint]');
  const noEffects = q<HTMLElement>('[data-review-no-effects]');
  const fields = q<HTMLElement>('[data-review-fields]');
  const reason = document.getElementById('gantt-reason') as HTMLTextAreaElement | null;
  const approverBox = q<HTMLElement>('[data-review-approver-box]');
  const approver = document.getElementById('gantt-approver') as HTMLSelectElement | null;
  const noApprover = q<HTMLElement>('[data-review-no-approver]');
  const errorBox = q<HTMLElement>('[data-review-error]');
  const errorText = q<HTMLElement>('[data-review-error-text]');
  const problemsList = q<HTMLElement>('[data-review-problems]');
  const needsBox = q<HTMLElement>('[data-review-needs-box]');
  const needsList = q<HTMLElement>('[data-review-needs]');
  const sendButton = q<HTMLButtonElement>('[data-review-send]');
  let token: string | null = null;
  let submissionId: string | null = null;

  const posted = () =>
    [...edits].map(([k, plan]) => {
      const item = items.get(k)!;
      return { kind: item.kind, id: item.id, start: plan.start, end: plan.end, version: item.v };
    });

  /** The dashboard answered, but not with a result: a fault on its side, not a lost connection. */
  class ServerFault extends Error {}
  async function post<T>(body: object): Promise<T> {
    // fetch() fails only when the dashboard cannot be reached.
    const response = await fetch('/api/gantt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => null)) as T | null;
    if (result === null || typeof result !== 'object') throw new ServerFault();
    return result;
  }
  const failure = (error: unknown) => (error instanceof ServerFault ? s['failed'] : s['offline']) ?? '';

  /** The details typed in the review's boxes, by item and field, as they are sent. */
  function typedFixes(): Record<string, Record<string, string>> {
    const out: Record<string, Record<string, string>> = {};
    for (const box of review?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-fix-field]') ?? []) {
      const key = box.dataset['fixKey']!;
      (out[key] ??= {})[box.dataset['fixField']!] = box.value;
    }
    return out;
  }

  /**
   * One box for a detail the check asks for, with what was typed in it before, if anything. Its
   * label is all it needs; the item's ID goes in front only when the change moves several items.
   */
  function fixBox(fix: Fix, itemId: string | null, typed: Record<string, Record<string, string>>, n: number): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'need-field';
    const id = `gantt-fix-${n}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = itemId ? `${itemId}: ${fix.label}` : fix.label;
    let box: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (fix.input === 'select') {
      box = document.createElement('select');
      box.append(...fix.options.map((o) => new Option(o.label, o.value)));
    } else if (fix.input === 'long') {
      box = Object.assign(document.createElement('textarea'), { rows: 2, maxLength: 2000 });
    } else {
      box = Object.assign(document.createElement('input'), { type: fix.input === 'date' ? 'date' : 'text', maxLength: 2000 });
    }
    box.id = id;
    box.dataset['fixKey'] = fix.key;
    box.dataset['fixField'] = fix.field;
    box.value = typed[fix.key]?.[fix.field] ?? fix.value;
    wrap.append(label, box);
    return wrap;
  }

  /** The boxes on the review, by item and field: an answer stays after the check stops asking for it. */
  const shownFixes = new Map<string, { id: string | null; fix: Fix }>();
  const fixId = (fix: Fix) => `${fix.key}|${fix.field}`;

  /**
   * What the check asks for, item by item, in the review itself (decision 209). A detail the chart
   * can take has its box here, sent with the dates; anything else links to the item's page in a new
   * tab, so this one, with the changes and the review, stays open. After a refused send, a box the
   * person filled in stays with its answer even when the check no longer asks for it, since the
   * answer goes with the change; a review opened afresh starts from what the check asks for now.
   */
  function showNeeds(problems: Problem[], fresh = false): void {
    if (!needsBox || !needsList) return;
    const typed = typedFixes();
    const asked = new Map<string, { id: string | null; fix: Fix }>();
    for (const p of problems) if (p.fix) asked.set(fixId(p.fix), { id: p.id, fix: p.fix });
    const answered = fresh
      ? []
      : [...shownFixes].filter(([k, b]) => !asked.has(k) && (typed[b.fix.key]?.[b.fix.field] ?? b.fix.value).trim() !== b.fix.value.trim()).map(([, b]) => b);
    shownFixes.clear();
    for (const b of [...asked.values(), ...answered]) shownFixes.set(fixId(b.fix), b);
    const several = new Set([...problems.map((p) => p.id), ...answered.map((b) => b.id)]).size > 1;
    let n = 0;
    needsList.replaceChildren(
      ...problems.map((p) => {
        const li = document.createElement('li');
        li.className = 'tone-need';
        // A box speaks for itself: just its label, no line of the check's words above it.
        if (p.fix) li.append(fixBox(p.fix, several ? p.id : null, typed, n++));
        else if (p.id && p.href) {
          const link = Object.assign(document.createElement('a'), { href: p.href, target: '_blank', rel: 'noopener', textContent: p.id });
          link.title = s['newTab'] ?? '';
          li.append(link, `: ${p.text}`);
        } else li.textContent = p.id ? `${p.id}: ${p.text}` : p.text;
        return li;
      }),
      ...answered.map((b) => {
        const li = document.createElement('li');
        li.append(fixBox(b.fix, several ? b.id : null, typed, n++));
        return li;
      }),
    );
    needsBox.hidden = problems.length + answered.length === 0;
  }

  function showError(message: string, problems: Problem[]): void {
    if (!errorBox || !errorText || !problemsList) return;
    errorText.textContent = message;
    // The problems go under Before you send, with their boxes, so there is one list to work from.
    problemsList.replaceChildren();
    if (problems.length > 0) showNeeds(problems);
    errorBox.hidden = false;
  }

  function line(className: string, parts: { text: string; className?: string }[]): HTMLLIElement {
    const li = document.createElement('li');
    li.className = className;
    for (const part of parts) {
      const span = document.createElement('span');
      if (part.className) span.className = part.className;
      span.textContent = part.text;
      li.append(span, ' ');
    }
    return li;
  }

  async function openReview(): Promise<void> {
    if (!review || edits.size === 0) return;
    if (status) status.textContent = s['checking'] ?? '';
    if (headline) headline.textContent = '';
    for (const box of [changesBox, effectsBox, fields, errorBox, extendHint, noEffects, needsBox]) if (box) box.hidden = true;
    if (sendButton) sendButton.disabled = true;
    if (!review.open) review.showModal();
    let result: Review;
    try {
      result = await post<Review>({ action: 'review', chart: config.chart, edits: posted() });
    } catch (error) {
      if (status) status.textContent = '';
      showError(failure(error), []);
      return;
    }
    if (status) status.textContent = '';
    if (!result.ok) {
      showError(result.message, []);
      return;
    }
    token = result.token;
    if (headline) headline.textContent = result.headline;
    changesList?.replaceChildren(
      ...result.changes.map((c) =>
        line('change', [{ text: c.title, className: 'title' }, { text: c.text }, ...(c.rating ? [{ text: c.rating, className: 'rating' }] : [])]),
      ),
    );
    if (changesBox) changesBox.hidden = false;
    effectsList?.replaceChildren(
      ...result.effects.map((effect) => {
        const li = line(`tone-${effect.tone}`, [{ text: effect.text }]);
        if (effect.extend) {
          const label = document.createElement('label');
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.checked = true;
          box.value = effect.extend.key;
          box.dataset['extend'] = '';
          const words = document.createElement('span');
          words.textContent = effect.extend.rating ? `${effect.extend.label}. ${effect.extend.rating}` : effect.extend.label;
          label.append(box, words);
          li.append(label);
        }
        return li;
      }),
    );
    if (effectsBox) effectsBox.hidden = false;
    if (noEffects) noEffects.hidden = result.effects.length > 0;
    if (extendHint) extendHint.hidden = !result.effects.some((e) => e.extend);
    if (reason) reason.required = result.needsReason;
    if (approver && approverBox && noApprover) {
      const options = result.approvers.map((a) => new Option(a.label, a.id));
      if (result.approvers.length !== 1) options.unshift(new Option(s['choose'] ?? '', ''));
      const kept = approver.value;
      approver.replaceChildren(...options);
      if (result.approvers.some((a) => a.id === kept)) approver.value = kept;
      approver.required = result.approvers.length > 0;
      approverBox.hidden = result.approvers.length === 0;
      noApprover.hidden = result.approvers.length > 0;
    }
    showNeeds(result.needs ?? [], true);
    if (fields) fields.hidden = false;
    if (result.staleMessage) {
      showError(result.staleMessage, []);
      return;
    }
    if (sendButton) sendButton.disabled = false;
  }

  async function send(): Promise<void> {
    if (!sendButton || !review) return;
    sendButton.disabled = true;
    if (errorBox) errorBox.hidden = true;
    if (status) status.textContent = s['sending'] ?? '';
    const extend = [...review.querySelectorAll<HTMLInputElement>('input[data-extend]')].filter((b) => b.checked).map((b) => b.value);
    let result: Sent;
    try {
      result = await post<Sent>({
        action: 'send',
        chart: config.chart,
        edits: posted(),
        extend,
        reason: reason?.value ?? null,
        approver: approver?.value || null,
        token,
        submissionId,
        fixes: typedFixes(),
      });
    } catch (error) {
      if (status) status.textContent = '';
      showError(failure(error), []);
      sendButton.disabled = false;
      return;
    }
    if (result.ok) {
      await clearDraft();
      edits.clear();
      location.assign(result.redirect);
      return;
    }
    if (status) status.textContent = '';
    submissionId = result.submissionId ?? submissionId;
    showError(result.message, result.problems ?? []);
    sendButton.disabled = false;
    if (result.field === 'reason') reason?.focus();
    else if (result.field === 'approver') approver?.focus();
    else review.querySelector<HTMLElement>('[data-fix-field]')?.focus();
  }
  sendButton?.addEventListener('click', () => void send());
  q('[data-review-back]')?.addEventListener('click', () => review?.close());

  // ---- Changes kept from an earlier visit -------------------------------------------------------

  void (async () => {
    const draft = await draftStore<Draft | undefined>('readonly', (store) => store.get(draftKey));
    if (!draft || !Array.isArray(draft.edits)) return;
    if (Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) return void clearDraft();
    let kept = 0;
    for (const d of draft.edits) {
      const item = items.get(d.k);
      // Done since, or its dates changed since: the person sees the dates as they are now. A change
      // to its other details (say its owner, to pass the check) keeps the new dates.
      if (!item || (item.v !== d.v && !(d.os !== undefined && d.os === item.s && d.oe === item.e))) continue;
      const plan = { start: item.kind === 'milestone' ? null : d.s, end: d.e };
      if (samePlan(plan, original(item))) continue;
      // Sent since, from here or from the item's own page: it is waiting for approval, not unsent.
      if (item.w && (samePlan(plan, { start: item.w.s, end: item.w.e }) || item.w.at >= draft.savedAt)) continue;
      edits.set(d.k, plan);
      render(d.k);
      kept += 1;
    }
    if (kept > 0) {
      setEditing(true);
      say(s['restored'] ?? '');
      updateBar();
    }
    if (kept !== draft.edits.length) saveDraft();
  })();
}
