// The only script on every page (decision 70), and every page works without it: Ctrl/Cmd + K or
// "/" goes to search; Esc closes an open menu, the side panel or the phone menu; a click outside
// closes menus; in Approvals, J and K move to the next or previous update and Ctrl/Cmd + Enter
// approves the open one; notices (toasts) fade away; an open side panel takes the focus and keeps
// Tab inside it (decision 92); a form marked data-submit-once is sent once only (decision 94).
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const menus = () => document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]');
const go = (selector: string) => document.querySelector<HTMLAnchorElement>(selector)?.click();

// The top-left control hides/shows the desktop sidebar and opens the navigation drawer on phones.
// The desktop visibility state lives in a small, non-sensitive cookie across page navigation.
const sidebarToggle = document.querySelector<HTMLButtonElement>('[data-sidebar-toggle]');
const shell = sidebarToggle?.closest<HTMLElement>('.shell');
if (sidebarToggle && shell) {
  const mobile = window.matchMedia('(max-width: 767px)');
  const setLabel = (visible: boolean) => {
    const label = visible ? sidebarToggle.dataset['hideLabel'] : sidebarToggle.dataset['showLabel'];
    if (label) {
      sidebarToggle.setAttribute('aria-label', label);
      sidebarToggle.title = label;
    }
    sidebarToggle.setAttribute('aria-expanded', String(visible));
  };
  const syncMobile = () => {
    if (mobile.matches) setLabel(location.hash === '#menu');
    else setLabel(shell.dataset['sidebarHidden'] !== 'true');
  };
  syncMobile();
  window.addEventListener('hashchange', syncMobile);
  mobile.addEventListener('change', syncMobile);
  // The button is a form's submit button, so the page works without this script; with it, the
  // menu changes in place and no form is sent.
  sidebarToggle.addEventListener('click', (event) => {
    event.preventDefault();
    if (mobile.matches) {
      if (location.hash === '#menu') history.replaceState(null, '', `${location.pathname}${location.search}`);
      else location.hash = 'menu';
      syncMobile();
      return;
    }
    const hidden = shell.dataset['sidebarHidden'] !== 'true';
    shell.dataset['sidebarHidden'] = String(hidden);
    sidebarToggle.value = hidden ? 'show' : 'hide';
    setLabel(!hidden);
    if (hidden && shell.querySelector('.sidebar')?.contains(document.activeElement)) sidebarToggle.focus();
    // The same cookie as src/lib/sidebar.ts. While the menu is hidden the button pulses (decision 161).
    document.cookie = `sidebar_hidden=${hidden ? '1' : '0'}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  });
}

document.addEventListener('keydown', (event) => {
  const search = document.getElementById('site-search') as HTMLInputElement | null;
  const command = event.metaKey || event.ctrlKey;
  if (search && ((command && event.key.toLowerCase() === 'k') || (event.key === '/' && !typing(event.target)))) {
    event.preventDefault();
    search.focus();
    search.select();
  } else if (event.key === 'Escape') {
    const open = menus();
    const close = document.querySelector<HTMLAnchorElement>('[data-panel-close]');
    if (open.length > 0) open.forEach((m) => m.removeAttribute('open'));
    else if (location.hash === '#menu') location.hash = '';
    else if (close && !typing(event.target)) location.href = close.href;
  } else if (command && event.key === 'Enter') {
    // Only on an approval page. Typing in a note sends that note's own form (so a return note
    // returns); otherwise Ctrl/Cmd + Enter opens the Approve confirmation panel first so a single
    // keypress cannot apply live changes by accident, and pressing it again submits.
    const approve = document.querySelector<HTMLFormElement>('form[data-approve]');
    const approveMenu = approve?.closest<HTMLDetailsElement>('details[data-approve-menu]') ?? null;
    const own = typing(event.target) ? (event.target as HTMLElement).closest('form') : null;
    if (approve) {
      event.preventDefault();
      if (own) {
        own.requestSubmit();
      } else if (approveMenu && !approveMenu.open) {
        approveMenu.open = true;
        approveMenu.querySelector<HTMLButtonElement>('[data-testid="approve-confirm"]')?.focus();
      } else {
        approve.requestSubmit();
      }
    }
  } else if (!command && !event.altKey && !typing(event.target) && (event.key === 'j' || event.key === 'k')) {
    go(event.key === 'j' ? '[data-key-next]' : '[data-key-prev]');
  }
});

// One menu open at a time; a click anywhere else closes it.
document.addEventListener('click', (event) => {
  for (const menu of menus()) if (!menu.contains(event.target as Node)) menu.removeAttribute('open');
});

for (const toast of document.querySelectorAll<HTMLElement>('[data-toast]')) {
  setTimeout(() => toast.classList.add('toast-gone'), 6000);
}

// Signing out also deletes unsent update drafts kept on this device (decision 91), for browsers
// that ignore the Clear-Site-Data header on the response.
document.addEventListener('submit', (event) => {
  const form = event.target;
  if (form instanceof HTMLFormElement && new URL(form.action, location.href).pathname === '/auth/sign-out') {
    try {
      indexedDB.deleteDatabase('ggp-dashboard');
    } catch {
      // Storage blocked: nothing was kept.
    }
  }
});

// The side panel is a modal dialog (decision 92): focus moves to its title when it opens, and Tab
// and Shift + Tab cycle through its own links and buttons until it is closed (Esc or the cross).
const panel = document.querySelector<HTMLElement>('[data-testid="side-panel"]');
if (panel) {
  if (!panel.contains(document.activeElement)) panel.querySelector<HTMLElement>('#panel-title')?.focus({ preventScroll: true });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')].filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const inside = panel.contains(document.activeElement);
    if (!inside || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
}

// A form marked data-submit-once is sent once: a second click or Enter while the next page loads
// does nothing (decision 94). The buttons are disabled after this tick, so the pressed button's
// own name and value still go with the form.
document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-submit-once')) return;
  if (form.dataset['sent'] === 'true') {
    event.preventDefault();
    return;
  }
  form.dataset['sent'] = 'true';
  form.setAttribute('aria-busy', 'true');
  setTimeout(() => form.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = true)), 0);
});

// Installable as an app (decision 169): the service worker only shows an offline page when a page
// cannot load. It stores nothing else, so nothing signed-in is kept on the device.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

// Instant navigation progress bar on slower links; cleared on pageshow (including bfcache).
const nav = (on: boolean) => document.documentElement.toggleAttribute('data-nav-pending', on);
window.addEventListener('pageshow', () => nav(false));
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="/"]') : null;
  if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
  const u = new URL(a.href, location.href);
  if (u.hash && u.pathname === location.pathname && u.search === location.search) return;
  if (!/^\/((reports|reviews)\/.+\/(download|pptx)|evidence\/|approvals\/[^/]+\/file|uploads\/([^/]+\/gaps\.csv|template\.xlsx))/.test(u.pathname)) nav(true);
});
// A form whose answer is a file (marked data-download) leaves the page where it is, so no bar.
document.addEventListener('submit', (e) => {
  if (!e.defaultPrevented && !(e.target instanceof HTMLFormElement && e.target.hasAttribute('data-download'))) nav(true);
});
