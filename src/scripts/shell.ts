// The only script on every page (decision 70), and every page works without it: Ctrl/Cmd + K or
// "/" goes to search; Esc closes the side panel or the phone menu; notices (toasts) fade away.
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

document.addEventListener('keydown', (event) => {
  const search = document.getElementById('site-search') as HTMLInputElement | null;
  if (search && (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !typing(event.target)))) {
    event.preventDefault();
    search.focus();
    search.select();
  } else if (event.key === 'Escape') {
    const close = document.querySelector<HTMLAnchorElement>('[data-panel-close]');
    if (location.hash === '#menu') location.hash = '';
    else if (close && !typing(event.target)) location.href = close.href;
  }
});

for (const toast of document.querySelectorAll<HTMLElement>('[data-toast]')) {
  setTimeout(() => toast.classList.add('toast-gone'), 6000);
}
