// Remembers which sections a viewer folded on this page (decision 120): when a section is opened
// or closed, the closed ones are written to this page's "folds" cookie, which the server reads
// next time. The sections themselves work without this script. Printing opens every section so
// nothing is left out on paper, then folds them back, without changing what is remembered.
let printing = false;
let reopened: HTMLDetailsElement[] = [];
document.addEventListener(
  'toggle',
  (e) => {
    if (printing || !(e.target instanceof HTMLDetailsElement) || !e.target.dataset['fold']) return;
    const closed = [...document.querySelectorAll<HTMLDetailsElement>('details[data-fold]:not([open])')].map((d) => d.dataset['fold']);
    document.cookie = `folds=${closed.join('.')}; Path=${location.pathname}; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  },
  true,
);
addEventListener('beforeprint', () => {
  printing = true;
  reopened = [...document.querySelectorAll<HTMLDetailsElement>('details[data-fold]:not([open])')];
  for (const d of reopened) d.open = true;
});
addEventListener('afterprint', () => {
  for (const d of reopened) d.open = false;
  // Toggle events fire after this handler, so stop ignoring them only once they have passed.
  setTimeout(() => (printing = false), 0);
});
