// The Connections graph in the browser (decision 213): the drawing follows the pointer, a dot and
// its neighbours light up, and the search box marks matches as you type. It only adds to what the
// server drew: with no script every dot is still a link, and filters and search still work.
//
// Motion rules (decision 117): one transform on one group, eased; it stops when it arrives, so
// nothing loops; off for reduced motion and for touch (no hover there).
import { searchHit, wholeTitle } from '../lib/link-search';

const svg = document.querySelector<SVGSVGElement>('[data-link-graph]');
const body = svg?.querySelector<SVGGElement>('[data-body]');
if (svg && body) {
  const dots = [...body.querySelectorAll<SVGAElement>(':scope > a')];
  const lines = [...svg.querySelectorAll<SVGLineElement>('line[data-a]')];
  // A dot's number is its place among the dots; each line names its two dots by number (data-a, data-b).
  const numbers = new Map<Element, string>(dots.map((dot, i) => [dot, String(i)]));
  const numberOf = (dot: Element | null | undefined) => (dot ? (numbers.get(dot) ?? null) : null);
  const endsOf = (line: Element): [string, string] => [line.getAttribute('data-a') ?? '', line.getAttribute('data-b') ?? ''];
  const next = new Map<string, Set<string>>();
  const join = (a: string, b: string) => next.set(a, (next.get(a) ?? new Set<string>()).add(b));
  for (const line of lines) {
    const [a, b] = endsOf(line);
    join(a, b);
    join(b, a);
  }

  // Follow the pointer: the offset eases towards its target and the loop ends when it gets there.
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const room = Number(svg.getAttribute('data-room'));
  let x = 0;
  let y = 0;
  let toX = 0;
  let toY = 0;
  let frame = 0;
  let held = false;
  const step = () => {
    x += (toX - x) * 0.08;
    y += (toY - y) * 0.08;
    const there = Math.abs(toX - x) < 0.05 && Math.abs(toY - y) < 0.05;
    if (there) {
      x = toX;
      y = toY;
    }
    body.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    frame = there ? 0 : requestAnimationFrame(step);
  };
  const aim = (nx: number, ny: number) => {
    toX = nx;
    toY = ny;
    if (!frame) frame = requestAnimationFrame(step);
  };
  svg.addEventListener('pointermove', (event) => {
    if (held || event.pointerType !== 'mouse' || still.matches) return;
    const box = svg.getBoundingClientRect();
    aim((((event.clientX - box.left) / box.width) * 2 - 1) * room, (((event.clientY - box.top) / box.height) * 2 - 1) * room);
  });
  svg.addEventListener('pointerleave', () => {
    held = false;
    aim(0, 0);
  });

  // A dot and its neighbours stay lit; the rest fade. The drawing holds still meanwhile, so the
  // dot does not slide out from under the pointer.
  const light = (i: string | null) => {
    held = i !== null;
    if (held) aim(x, y);
    svg.classList.toggle('lg-focus', held);
    const lit = i === null ? null : (next.get(i) ?? new Set<string>());
    for (const dot of dots) {
      const n = numberOf(dot);
      dot.classList.toggle('on', lit !== null && n !== null && (n === i || lit.has(n)));
    }
    for (const line of lines) line.classList.toggle('on', i !== null && endsOf(line).includes(i));
  };
  const dotOf = (target: EventTarget | null) => numberOf(target instanceof Element ? target.closest('[data-body] > a') : null);
  svg.addEventListener('pointerover', (event) => light(dotOf(event.target)));
  svg.addEventListener('focusin', (event) => light(dotOf(event.target)));
  svg.addEventListener('focusout', () => light(null));

  // Search as you type, in each dot's whole ID and name: its title, without the note about what is
  // folded in (data-own) and with what was cut off (data-rest). Enter still sends the form: that
  // also finds records folded into a deliverable or left out of a crowded drawing, and filters the
  // table below.
  const search = document.querySelector<HTMLInputElement>('[data-link-search]');
  search?.addEventListener('input', () => {
    let any = false;
    for (const dot of dots) {
      const hit = searchHit(wholeTitle(dot.querySelector('title')?.textContent ?? '', dot.getAttribute('data-own'), dot.getAttribute('data-rest')), search.value);
      dot.classList.toggle('hit', hit);
      any ||= hit;
    }
    svg.classList.toggle('lg-search', any);
  });
}
