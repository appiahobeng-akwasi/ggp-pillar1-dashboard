// Suggestions under the home page's search box (decision 193). Without this script the box is a
// plain search form that opens /search. With it, after two characters it asks /api/suggest (once
// typing pauses) and shows the answers as a list box under the box, following the ARIA combobox
// pattern: the up and down arrows move through the list, Enter opens the one chosen (or searches
// when none is), Esc closes the list. A status line tells screen readers how many there are.
// Every word shown comes from the page (data-* attributes) or from the server's answer.
type Suggestion = { label: string; detail: string; href: string };

const form = document.querySelector<HTMLFormElement>('form[data-suggest]');
const input = form?.querySelector<HTMLInputElement>('input[name="q"]');
if (form && input) {
  const words = form.dataset;
  const status = form.querySelector<HTMLElement>('[data-suggest-status]');
  const list = document.createElement('ul');
  list.id = `${input.id}-list`;
  list.className = 'suggest-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', words['listLabel'] ?? '');
  list.hidden = true;
  input.after(list);
  const combobox = { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': list.id };
  for (const [name, value] of Object.entries(combobox)) input.setAttribute(name, value);

  let shown: Suggestion[] = [];
  let active = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  const option = (i: number) => list.children[i] as HTMLElement | undefined;
  const say = (text: string) => {
    if (status) status.textContent = text;
  };

  const choose = (i: number) => {
    option(active)?.setAttribute('aria-selected', 'false');
    active = i;
    const el = option(i);
    if (el) {
      el.setAttribute('aria-selected', 'true');
      el.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', el.id);
    } else input.removeAttribute('aria-activedescendant');
  };
  const open = (yes: boolean) => {
    if (!yes) choose(-1);
    list.hidden = !yes;
    input.setAttribute('aria-expanded', String(yes));
  };
  const show = (found: Suggestion[]) => {
    choose(-1);
    shown = found;
    list.replaceChildren(
      ...found.map((s, i) => {
        const li = document.createElement('li');
        li.id = `${list.id}-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        const name = document.createElement('span');
        name.textContent = s.label;
        const detail = document.createElement('span');
        detail.className = 'suggest-detail';
        detail.textContent = s.detail;
        // The space keeps the two apart when a screen reader reads the option as one.
        li.append(name, ' ', detail);
        // Pressing keeps the focus in the box, so the list is still there when the click lands.
        li.addEventListener('mousedown', (event) => event.preventDefault());
        li.addEventListener('click', () => location.assign(s.href));
        return li;
      }),
    );
    open(found.length > 0);
    const n = found.length;
    say((n === 0 ? words['none'] : n === 1 ? words['one'] : words['many'])?.replace('{n}', String(n)) ?? '');
  };

  const ask = async (q: string) => {
    pending?.abort();
    pending = new AbortController();
    try {
      const response = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: pending.signal, headers: { accept: 'application/json' }, redirect: 'error' });
      const body = (await response.json()) as { ok?: boolean; suggestions?: Suggestion[] };
      // An answer to text since changed is dropped.
      if (input.value.trim() === q) show(body.ok ? (body.suggestions ?? []) : []);
    } catch {
      // Offline, signed out, or overtaken by newer typing: the form still searches.
    }
  };

  input.addEventListener('input', () => {
    // Any change to the text drops the list and its choice at once: they answered the old text,
    // so Enter before the new answer arrives searches what is typed now.
    clearTimeout(timer);
    pending?.abort();
    shown = [];
    list.replaceChildren();
    open(false);
    say('');
    const q = input.value.trim();
    if (q.length >= 2) timer = setTimeout(() => void ask(q), 250);
  });

  input.addEventListener('keydown', (event) => {
    const n = shown.length;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && n > 0) {
      event.preventDefault();
      if (list.hidden) open(true);
      const down = event.key === 'ArrowDown';
      choose(down ? (active + 1) % n : active <= 0 ? n - 1 : active - 1);
    } else if (event.key === 'Enter' && !list.hidden && active >= 0) {
      event.preventDefault();
      location.assign(shown[active]!.href);
    } else if (event.key === 'Escape' && !list.hidden) {
      // Closes the list only; the shared script's Esc (menus, panels) is not needed here.
      event.preventDefault();
      event.stopPropagation();
      open(false);
    }
  });
  input.addEventListener('blur', () => open(false));
}
