// Browser enhancements for the update card. The form works without this file; with it:
//   - live hints from the same gate engine the server runs (the server still decides),
//   - unsent changes kept on the device (IndexedDB), so a dropped connection loses nothing,
//   - sending retries with backoff when the connection fails,
//   - photos made smaller, and resumable uploads (tus) for every file,
//   - each field tinted as filled or still needed, and a warning before sending with needed fields
//     empty, which then pulse (decision 207).
import * as tus from 'tus-js-client';
import { JPEG_QUALITY, jpegName, needsShrinking, targetSize } from '../lib/evidence/resize';
import { MAX_EVIDENCE_BYTES } from '../lib/evidence/sniff';
import { retryRule, tooLarge } from './upload-retry';
import { runGate } from '../lib/gate/engine';
import { withoutRowPrefix } from '../lib/gate/messages';
import type { GateContext, GateRow } from '../lib/gate/types';
import { buildUpdateRow, evidenceRow, formValue, type DeliveryEntity } from '../lib/item-rows';
import { fieldFill, flaggedFields, tally } from '../lib/card-fill';
import { draftStore, DRAFT_MAX_AGE_MS } from './draft-store';

type Config = {
  entity: DeliveryEntity;
  id: string;
  /** The signed-in account: drafts are kept per person (decision 91). */
  owner: string;
  lang: 'en' | 'fr';
  version: string;
  fields: string[];
  context: GateContext;
  sent: boolean;
  strings: Record<string, string>;
  evidenceTypes: { code: string; label: string }[];
};
type Problem = { field: string | null; row: number | null; message: string; severity: string };
type Draft = { version: string; values: Record<string, string>; savedAt: number };


function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

function start(form: HTMLFormElement, config: Config): void {
  const itemKey = `${config.entity}:${config.id}`;
  // Per person and item (decision 91): another account on the same browser never sees it.
  const draftKey = `${config.owner}:${itemKey}`;
  const status = form.querySelector<HTMLElement>('#card-status')!;
  const uploadStatus = form.querySelector<HTMLElement>('#upload-status')!;
  const pending = form.querySelector<HTMLElement>('#pending-uploads')!;
  const fileInput = form.querySelector<HTMLInputElement>('#evidence-file')!;
  // Files go by resumable upload instead of with the form.
  fileInput.removeAttribute('name');
  fileInput.multiple = true;
  // The browser's own file control reads "No file chosen" even once a file is attached, as if
  // one were still needed. The label after it becomes the button instead, and says whether a file
  // is attached already.
  const attachLabel = form.querySelector<HTMLLabelElement>('[data-attach-label]');
  if (attachLabel) {
    fileInput.classList.add('visually-hidden');
    attachLabel.classList.remove('visually-hidden');
    attachLabel.classList.add('button', 'button-quiet', 'attach-button');
  }
  function showAttachLabel(): void {
    if (attachLabel) attachLabel.textContent = (pending.querySelector('[data-upload-id]') ? config.strings['attachAnother'] : config.strings['attach']) ?? '';
  }

  const control = (field: string) => form.elements.namedItem(field) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
  const currentValues = (): Record<string, string> =>
    Object.fromEntries(config.fields.map((field) => [field, control(field)?.value ?? '']));

  // --- Filled and needed fields (decision 207) ------------------------------------------
  // The fields the checks last raised a point on; the server's first view says which they are.
  let flagged = new Set(
    [...form.querySelectorAll<HTMLElement>('.field[data-fill="missing"], .field[data-fill="check"]')].map((el) => el.dataset['field'] ?? ''),
  );
  function paintFields(): void {
    for (const tile of form.querySelectorAll<HTMLElement>('.field[data-field]')) {
      const field = tile.dataset['field']!;
      const input = control(field);
      if (!input) continue;
      const state = fieldFill(input.value, flagged.has(field));
      tile.dataset['fill'] = state;
      if (state === 'missing' || state === 'check') input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      if (state !== 'missing') delete tile.dataset['pulse'];
    }
    for (const count of form.querySelectorAll<HTMLElement>('[data-tally-for]')) {
      const tiles = [...(count.closest('details')?.querySelectorAll<HTMLElement>('.field[data-fill]') ?? [])];
      const t = tally(tiles.map((tile) => tile.dataset['fill'] as ReturnType<typeof fieldFill>));
      const filled = fill(config.strings['tallyFilled']!, { filled: t.filled, total: t.total });
      count.textContent = t.missing > 0 ? `${filled} · ${fill(config.strings['tallyMissing']!, { count: t.missing })}` : filled;
      count.dataset['missing'] = t.missing > 0 ? 'yes' : 'no';
    }
  }

  /** Makes the needed fields still empty pulse, opens their sections and takes the person to the first. */
  function pulse(tiles: HTMLElement[]): void {
    for (const tile of tiles) {
      tile.closest('details')?.setAttribute('open', '');
      // Restart the animation when it is asked for again.
      delete tile.dataset['pulse'];
      void tile.offsetWidth;
      tile.dataset['pulse'] = '';
    }
    const first = tiles[0];
    if (!first) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    first.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    control(first.dataset['field']!)?.focus({ preventScroll: true });
  }

  // --- Live hints ------------------------------------------------------------------------
  function rowsFromForm(): GateRow[] {
    const values = Object.fromEntries(config.fields.map((field) => [field, formValue(field, control(field)?.value ?? null)]));
    const stored = config.context.stored?.[itemKey] ?? {};
    const update = buildUpdateRow({ entity: config.entity, id: config.id, record: stored, version: config.version }, values, config.fields);
    // Each attached file counts as evidence linked to the item (B09), with the details typed for
    // it, as the server will read them: the score shown while typing is then the score it gives.
    // Only the item's own row is shown as hints; a file's own points show when the update is sent.
    const evidence = [...pending.querySelectorAll<HTMLElement>('[data-upload-id]')].map((box): GateRow => {
      const uploadId = box.dataset['uploadId'] ?? '';
      const typed = (name: string) => (form.elements.namedItem(`${name}_${uploadId}`) as HTMLInputElement | HTMLSelectElement | null)?.value.trim() ?? '';
      return evidenceRow(
        null,
        {
          // A blank title is saved as the file's name without its ending.
          title: typed('evidence_title') || (box.dataset['fileName'] ?? '').replace(/\.[^.]+$/, ''),
          evidenceType: typed('evidence_type') || 'other',
          evidenceDate: typed('evidence_date') || null,
          sourceInstitution: typed('evidence_source') || null,
        },
        { entity: config.entity, id: config.id },
      );
    });
    return [update, ...evidence];
  }

  function showProblems(problems: Problem[]): void {
    for (const box of form.querySelectorAll<HTMLElement>('[data-hint-for]')) box.replaceChildren();
    const states = new Map<string, string>();
    for (const problem of problems) {
      const itemProblem = problem.row === null || problem.row === 1;
      const fieldBox = itemProblem && problem.field
        ? form.querySelector<HTMLElement>(`[data-hint-for="${CSS.escape(problem.field)}"]`)
        : null;
      const box = fieldBox ?? form.querySelector<HTMLElement>('[data-hint-for="_other"]');
      const line = document.createElement('p');
      line.className = problem.severity === 'error' ? 'hint-error' : 'hint-warning';
      line.textContent = problem.message;
      box?.append(line);
      // A problem inside a folded section opens it, so no hint is hidden.
      box?.closest('details')?.setAttribute('open', '');
      if (fieldBox && problem.field && states.get(problem.field) !== 'error') states.set(problem.field, problem.severity === 'error' ? 'error' : 'warning');
    }
    // The tick and cross chips at the top of the card follow the same findings, and so do the tints.
    for (const chip of form.querySelectorAll<HTMLElement>('[data-chip-for]')) chip.dataset['state'] = states.get(chip.dataset['chipFor'] ?? '') ?? 'ok';
    flagged = flaggedFields(problems);
    paintFields();
  }

  function runChecks(): ReturnType<typeof runGate> {
    const result = runGate({ route: 'web_form', rows: rowsFromForm() }, config.context);
    showProblems(
      result.findings
        .filter((f) => f.severity !== 'fixed' && (f.rowRef === null || f.rowRef === 1))
        .map((f) => ({ field: f.field, row: f.rowRef, severity: f.severity, message: withoutRowPrefix(config.lang === 'fr' ? f.messageFr : f.messageEn) })),
    );
    return result;
  }

  function liveCheck(): void {
    const result = runChecks();
    status.className = '';
    status.textContent = result.qualityScore === null ? '' : fill(config.strings['liveScore']!, { score: result.qualityScore });
  }

  // --- Drafts ----------------------------------------------------------------------------
  let saveTimer: number | undefined;
  function scheduleSave(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const draft: Draft = { version: config.version, values: currentValues(), savedAt: Date.now() };
      void draftStore('readwrite', (store) => store.put(draft, draftKey));
    }, 400);
  }
  const clearDraft = () => draftStore('readwrite', (store) => store.delete(draftKey));

  async function restoreDraft(): Promise<void> {
    if (config.sent) {
      await clearDraft();
      return;
    }
    const draft = (await draftStore<Draft | undefined>('readonly', (store) => store.get(draftKey))) ?? undefined;
    // A draft made against an older version of the item is dropped: the item has changed since.
    // So is one older than two weeks.
    if (!draft || draft.version !== config.version) return;
    if (Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
      await clearDraft();
      return;
    }
    const unchanged = Object.entries(draft.values).every(([field, value]) => (control(field)?.value ?? '') === value);
    if (unchanged) return;
    for (const [field, value] of Object.entries(draft.values)) {
      const input = control(field);
      if (input) input.value = value;
    }
    liveCheck();
    const note = document.createElement('p');
    note.className = 'notice';
    note.dataset['testid'] = 'draft-restored';
    note.textContent = `${config.strings['draftRestored']} `;
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.className = 'button button-quiet';
    discard.textContent = config.strings['draftDiscard']!;
    discard.addEventListener('click', () => {
      void clearDraft().then(() => window.location.reload());
    });
    note.append(discard);
    form.prepend(note);
  }

  // --- Sending with retries --------------------------------------------------------------
  const RETRY_SECONDS = [2, 4, 8, 16, 30];

  /** Waits, showing the seconds left; stops early when the browser says the connection is back. */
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
        // The full address, so query parameters such as ?for= (entering for someone else) are kept.
        const response = await fetch(window.location.pathname + window.location.search, { method: 'POST', body, headers: { accept: 'application/json' }, credentials: 'same-origin' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = (await response.json()) as { ok: boolean; redirect?: string; submissionId?: string; score?: number | null; problems?: Problem[]; notice?: string | null };
        if (result.ok && result.redirect) {
          await clearDraft();
          window.location.assign(result.redirect);
          return;
        }
        const idField = form.elements.namedItem('submission_id') as HTMLInputElement | null;
        if (idField && result.submissionId) idField.value = result.submissionId;
        showProblems(result.problems ?? []);
        status.className = 'error';
        status.textContent = result.notice ?? [config.strings['rejected'], result.score == null ? '' : fill(config.strings['score']!, { score: result.score })].join(' ');
        status.focus();
        return;
      } catch (error) {
        const offline = error instanceof TypeError; // fetch gives TypeError when the network fails
        const wait = RETRY_SECONDS[attempt];
        if (!offline || wait === undefined) {
          status.className = 'error';
          status.textContent = config.strings['sendFailed']!;
          return;
        }
        await countdown(wait);
      }
    }
  }

  // --- Evidence uploads ------------------------------------------------------------------
  async function shrink(file: File): Promise<File> {
    if (!/^image\//.test(file.type)) return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
    if (!bitmap || !needsShrinking(file.type, file.size, bitmap.width, bitmap.height)) return file;
    const size = targetSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    return blob ? new File([blob], jpegName(file.name), { type: 'image/jpeg' }) : file;
  }

  function addPending(uploadId: string, fileName: string): void {
    const box = document.createElement('div');
    box.className = 'upload stack';
    box.dataset['uploadId'] = uploadId;
    box.dataset['fileName'] = fileName;
    const field = (labelText: string, element: HTMLElement, id: string) => {
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = labelText;
      element.id = id;
      box.append(label, element);
    };
    const hidden = Object.assign(document.createElement('input'), { type: 'hidden', name: 'evidence_upload_id', value: uploadId });
    const name = document.createElement('p');
    name.textContent = fill(config.strings['ready']!, { name: fileName });
    box.append(hidden, name);
    field(config.strings['title']!, Object.assign(document.createElement('input'), { type: 'text', name: `evidence_title_${uploadId}`, value: fileName.replace(/\.[^.]+$/, '') }), `t-${uploadId}`);
    const select = Object.assign(document.createElement('select'), { name: `evidence_type_${uploadId}` });
    for (const option of config.evidenceTypes) select.append(new Option(option.label, option.code, option.code === 'other', option.code === 'other'));
    field(config.strings['type']!, select, `y-${uploadId}`);
    field(config.strings['date']!, Object.assign(document.createElement('input'), { type: 'date', name: `evidence_date_${uploadId}` }), `d-${uploadId}`);
    field(config.strings['source']!, Object.assign(document.createElement('input'), { type: 'text', name: `evidence_source_${uploadId}` }), `s-${uploadId}`);
    const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'button button-quiet', textContent: config.strings['remove']! });
    remove.addEventListener('click', () => {
      box.remove();
      liveCheck();
      showAttachLabel();
    });
    box.append(remove);
    pending.append(box);
    showAttachLabel();
  }

  // Files the page shows already (attached to the change waiting for approval, or to an attempt
  // the checks refused) can be removed the same way.
  for (const remove of pending.querySelectorAll<HTMLButtonElement>('[data-remove-upload]')) {
    remove.hidden = false;
    remove.addEventListener('click', () => {
      remove.closest('[data-upload-id]')?.remove();
      liveCheck();
      showAttachLabel();
    });
  }

  /** Sends a file by resumable upload, has the server check it, then hands over the upload ID. */
  function upload(original: File, statusLine: HTMLElement, onReceived: (uploadId: string, fileName: string) => void): void {
    void shrink(original).then((file) => {
      // Said at once, before anything is sent: a file over the limit would only be refused later.
      if (tooLarge(file.size, MAX_EVIDENCE_BYTES)) {
        statusLine.textContent = config.strings['bad_size']!;
        return;
      }
      const mayRetry = retryRule();
      const job = new tus.Upload(file, {
        endpoint: '/api/uploads',
        chunkSize: 1024 * 1024,
        retryDelays: [0, 1000, 3000, 5000, 10000, 20000, 30000],
        metadata: { filename: file.name, filetype: file.type },
        removeFingerprintOnSuccess: true,
        onProgress: (sent, total) => {
          statusLine.textContent = fill(config.strings['uploading']!, { name: file.name, percent: Math.floor((sent / total) * 100) });
        },
        onShouldRetry: (error) => {
          if (!mayRetry(error.originalResponse?.getStatus() ?? 0)) return false;
          statusLine.textContent = config.strings['paused']!;
          return true;
        },
        onError: (error) => {
          const refused = 'originalResponse' in error ? error.originalResponse?.getStatus() : undefined;
          statusLine.textContent = refused === 413 ? config.strings['bad_size']! : config.strings['failed']!;
        },
        onSuccess: async () => {
          statusLine.textContent = config.strings['checking']!;
          const response = await fetch('/api/evidence/receive', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ uploadUrl: job.url, fileName: file.name }),
          });
          const result = (await response.json().catch(() => ({ ok: false, reason: 'type' }))) as { ok: boolean; uploadId?: string; reason?: string };
          if (result.ok && result.uploadId) {
            statusLine.textContent = '';
            onReceived(result.uploadId, file.name);
          } else {
            statusLine.textContent = config.strings[`bad_${result.reason ?? 'type'}`] ?? config.strings['failed']!;
          }
        },
      });
      void job.findPreviousUploads().then((previous) => {
        if (previous[0]) job.resumeFromPreviousUpload(previous[0]);
        job.start();
      });
    });
  }

  // --- Wiring ----------------------------------------------------------------------------
  let checkTimer: number | undefined;
  form.addEventListener('input', () => {
    scheduleSave();
    // Filled or empty shows at once; what the checks say follows a moment later.
    paintFields();
    window.clearTimeout(checkTimer);
    checkTimer = window.setTimeout(liveCheck, 300);
  });

  // Send for approval with needed fields still empty: say which, and let the person fill them in
  // or send anyway. The server's check still decides (decision 207).
  const gaps = form.querySelector<HTMLDialogElement>('#gaps-dialog');
  let held: HTMLButtonElement | null = null;
  const missingTiles = () => [...form.querySelectorAll<HTMLElement>('.field[data-fill="missing"]')];
  function askAboutGaps(tiles: HTMLElement[], submitter: HTMLButtonElement | null): boolean {
    if (!gaps || typeof gaps.showModal !== 'function') return false;
    held = submitter;
    const list = gaps.querySelector<HTMLElement>('#gaps-list')!;
    list.replaceChildren(
      ...tiles.map((tile) => {
        const item = document.createElement('li');
        const go = Object.assign(document.createElement('button'), { type: 'button', textContent: tile.querySelector('label')?.textContent?.trim() ?? '' });
        go.addEventListener('click', () => {
          gaps.close();
          pulse([tile, ...tiles.filter((other) => other !== tile)]);
        });
        item.append(go);
        return item;
      }),
    );
    gaps.showModal();
    return true;
  }
  gaps?.querySelector('[data-gaps="fill"]')?.addEventListener('click', () => {
    gaps.close();
    pulse(missingTiles());
  });
  gaps?.querySelector('[data-gaps="send"]')?.addEventListener('click', () => {
    gaps.close();
    void send(held);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // A live check still waiting would fire after the server answers and replace what it said
    // ("Not sent yet ...") with the live score.
    window.clearTimeout(checkTimer);
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value === 'update' && !sending) {
      runChecks();
      const tiles = missingTiles();
      if (tiles.length > 0 && askAboutGaps(tiles, submitter)) return;
    }
    void send(submitter);
  });
  fileInput.addEventListener('change', () => {
    for (const file of fileInput.files ?? []) {
      upload(file, uploadStatus, (uploadId, fileName) => {
        addPending(uploadId, fileName);
        liveCheck();
      });
    }
    fileInput.value = '';
  });

  // On-behalf entries: the file showing the instruction (decision 32).
  const instructionInput = form.querySelector<HTMLInputElement>('#instruction-file');
  const instructionStatus = form.querySelector<HTMLElement>('#instruction-status');
  const instructionId = form.elements.namedItem('instruction_upload_id') as HTMLInputElement | null;
  if (instructionInput && instructionStatus && instructionId) {
    instructionInput.removeAttribute('name');
    instructionInput.addEventListener('change', () => {
      const file = instructionInput.files?.[0];
      if (!file) return;
      upload(file, instructionStatus, (uploadId, fileName) => {
        instructionId.value = uploadId;
        instructionStatus.textContent = fill(config.strings['instructionReady']!, { name: fileName });
      });
      instructionInput.value = '';
    });
  }
  void restoreDraft();
}

// Start last, once everything above is declared.
const cardForm = document.querySelector<HTMLFormElement>('#update-card');
const configElement = document.querySelector('#card-config');
if (cardForm && configElement?.textContent) start(cardForm, JSON.parse(configElement.textContent) as Config);
