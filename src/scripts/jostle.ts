import { swaps } from '../lib/jostle';

// The reform areas on the sign-in brand panel jostle for position (decision 167). Loaded by
// AuthBrand.astro only, so the shared script stays small enough to be inline. Every 3 s the two
// chips about to trade places nudge each other, then swap, lifting as they pass and landing with a
// small bounce; a chip pushed along by the swap slides to its new place. Only the CSS `order`
// changes, so screen readers keep the written order. Nothing moves with reduced motion; it pauses
// under the pointer and while the tab is hidden, and stops for good once the person starts on the
// sign-in form (WCAG 2.2.2). The list holds its height: a swap that would add a row (at some widths
// two short chips fit side by side but not beside the long one) is skipped, and one that would drop
// a row keeps the space, so the form below never moves on a phone.
const areas = document.querySelector<HTMLElement>('.auth-brand-areas');
if (areas && !matchMedia('(prefers-reduced-motion: reduce)').matches && 'animate' in areas) {
  const chips = [...areas.children] as HTMLElement[];
  let order = chips.map((_, i) => i);
  let paused = false;
  const place = (o: readonly number[]) => chips.forEach((el, i) => (el.style.order = String(o[i])));
  const hold = () => {
    areas.style.minHeight = '';
    areas.style.minHeight = `${areas.getBoundingClientRect().height}px`;
  };
  // Arrangements one swap away that fit the held height, measured before anything is painted.
  const fitting = () => {
    const room = parseFloat(areas.style.minHeight) + 0.5;
    const ok = swaps(order).filter((o) => {
      place(o);
      return areas.scrollHeight <= room;
    });
    place(order);
    return ok;
  };
  hold();
  addEventListener('resize', hold);

  const nudge = (el: HTMLElement, dir: number) =>
    el.animate(
      [
        { transform: 'none' },
        { transform: `translateX(${4 * dir}px) rotate(${-2 * dir}deg)` },
        { transform: `translateX(${-2 * dir}px) rotate(${dir}deg)` },
        { transform: 'none' },
      ],
      { duration: 420, easing: 'ease-in-out' },
    );

  const swap = () => {
    const options = fitting();
    if (!options.length) return;
    const next = options[Math.floor(Math.random() * options.length)]!;
    chips.forEach((el, i) => next[i] !== order[i] && nudge(el, next[i]! > order[i]! ? 1 : -1));
    setTimeout(() => {
      const first = chips.map((el) => el.getBoundingClientRect());
      const moving = chips.map((_, i) => next[i] !== order[i]);
      order = next;
      place(order);
      chips.forEach((el, i) => {
        const last = el.getBoundingClientRect();
        const dx = first[i]!.left - last.left;
        const dy = first[i]!.top - last.top;
        // A chip left where it was is bumped by its neighbours.
        if (!dx && !dy) return void el.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.95)' }, { transform: 'scale(1)' }], { duration: 380 });
        const lift = moving[i];
        el.style.zIndex = lift ? '1' : '';
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px)`, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
            { transform: `translate(${dx / 2}px, ${dy / 2 - (lift ? 10 : 3)}px) scale(${lift ? 1.07 : 1})`, offset: 0.45, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' },
            { transform: 'none' },
          ],
          { duration: 950 },
        ).onfinish = () => (el.style.zIndex = '');
      });
    }, 420);
  };

  const timer = setInterval(() => !paused && !document.hidden && swap(), 3000);
  areas.addEventListener('pointerenter', () => (paused = true));
  areas.addEventListener('pointerleave', () => (paused = false));
  document.addEventListener('focusin', (e) => {
    if (!areas.closest('.auth-brand')?.contains(e.target as Node)) clearInterval(timer);
  });
}
