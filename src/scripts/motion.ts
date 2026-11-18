// Headline numbers count up when a person arrives on a page (decision 117). The real number is in
// the page from the start, so screen readers, search and phones without JavaScript all get it; this
// only animates the text from 0 to that number in 600 ms. It does nothing when the device asks for
// reduced motion, when the page was not entered from another page (see Base.astro), or when the
// script runs late (a late count would show the right number and then restart). Each number keeps
// its final width while it counts, so nothing beside it moves.
import { countAt, countTarget } from '../lib/count-up';

if (!matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset['motion'] === 'enter' && performance.now() < 1200) {
  // An Executive tile's figure is a link inside its .stat-value (decision 145): the link's text counts.
  const items = [...document.querySelectorAll<HTMLElement>('.reform-overdue > span, .counts dd, .stat-value, .stat-value > a')].flatMap((el) => {
    const text = el.textContent ?? '';
    const target = el.childElementCount ? null : countTarget(text);
    return target ? [{ el, text, target }] : [];
  });
  for (const x of items) {
    x.el.style.minWidth = `${x.el.getBoundingClientRect().width}px`;
    x.el.textContent = '0';
  }
  const start = performance.now();
  const step = (now: number) => {
    const done = now - start >= 600;
    for (const x of items) {
      x.el.textContent = done ? x.text : String(countAt(x.target, now - start, 600));
      if (done) x.el.style.minWidth = '';
    }
    if (!done) requestAnimationFrame(step);
  };
  if (items.length) requestAnimationFrame(step);
}
