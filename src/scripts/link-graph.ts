// The Connections graph in the browser (decision 213): magnetic pointer parallax, Obsidian-style
// ego-network illumination, node dragging with elastic neighbour pull, camera zoom & pan, live
// HUD readout, and instant search highlighting. It only enhances what the server drew: with no
// script every dot is still a link, and filters, search and Gaps all work identically.
//
// Motion rules (decision 117): one transform on [data-body], eased; it stops when it arrives, so
// nothing loops; off for reduced motion and for touch.
import { SEARCH_MIN, searchHit, wholeTitle } from '../lib/link-search';

const svg = document.querySelector<SVGSVGElement>('[data-link-graph]');
const body = svg?.querySelector<SVGGElement>('[data-body]');
const camera = svg?.querySelector<SVGGElement>('[data-camera]');
if (svg && body) {
  const dots = [...body.querySelectorAll<SVGAElement>(':scope > a')];
  const edges = [...svg.querySelectorAll<SVGPathElement>('.lg-edges path[data-a]')];
  const spot = svg.querySelector<SVGCircleElement>('[data-lg-spot]');
  const hud = document.querySelector<HTMLElement>('[data-lg-hud]');
  const hudDot = document.querySelector<HTMLElement>('[data-lg-hud-dot]');
  const hudTitle = document.querySelector<HTMLElement>('[data-lg-hud-title]');
  const hudMeta = document.querySelector<HTMLElement>('[data-lg-hud-meta]');
  const dock = document.querySelector<HTMLElement>('[data-lg-controls]');
  const pctBtn = document.querySelector<HTMLButtonElement>('[data-lg-reset]');
  const labelsBtn = document.querySelector<HTMLButtonElement>('[data-lg-labels]');
  const hitBadge = document.querySelector<HTMLElement>('[data-lg-hits]');

  // Reveal progressive-enhancement controls once the script is live.
  if (hud) hud.hidden = false;
  if (dock) dock.hidden = false;

  const hintText = svg.getAttribute('data-hud-hint') ?? '';
  const linksMany = svg.getAttribute('data-hud-links') ?? '{n}';
  const linksOne = svg.getAttribute('data-hud-link-one') ?? '1';
  const kindMap: Record<string, string> = JSON.parse(svg.getAttribute('data-hud-kinds') ?? '{}');

  // Node positions and adjacency for ego-network lighting and live node dragging.
  const indexOfDot = new Map<Element, number>(dots.map((d, i) => [d, i]));
  const pos = dots.map((dot) => {
    const [ox = 0, oy = 0] = (dot.getAttribute('data-p') ?? '0,0').split(',').map(Number);
    return { ox, oy, dx: 0, dy: 0 };
  });
  const edgeEnds = edges.map((el) => [Number(el.getAttribute('data-a')), Number(el.getAttribute('data-b'))] as const);
  const next = dots.map(() => new Set<number>());
  const incEdges = dots.map(() => [] as number[]);
  edgeEnds.forEach(([a, b], ei) => {
    next[a]?.add(b);
    next[b]?.add(a);
    incEdges[a]?.push(ei);
    incEdges[b]?.push(ei);
  });

  const arcPath = (a: number, b: number) => {
    const pa = pos[a]!;
    const pb = pos[b]!;
    const ax = Math.round(pa.ox + pa.dx);
    const ay = Math.round(pa.oy + pa.dy);
    const bx = Math.round(pb.ox + pb.dx);
    const by = Math.round(pb.oy + pb.dy);
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(34, dist * 0.11) * ((a + b) % 2 === 0 ? 1 : -1);
    const cx = Math.round((ax + bx) / 2 - (dy / dist) * bend);
    const cy = Math.round((ay + by) / 2 + (dx / dist) * bend);
    return `M${ax} ${ay}Q${cx} ${cy} ${bx} ${by}`;
  };

  const fullTitleOf = (dot: SVGAElement) => wholeTitle(dot.querySelector('title')?.textContent ?? '', dot.getAttribute('data-own'), dot.getAttribute('data-rest'));

  // Follow the pointer: the offset on [data-body] eases towards its target and stops when it arrives.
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

  // Convert client pointer coordinates into SVG viewBox units.
  const toSvg = (clientX: number, clientY: number) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 600, y: 360 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const res = pt.matrixTransform(ctm.inverse());
    return { x: res.x, y: res.y };
  };

  // Camera zoom & pan on outer [data-camera] so [data-body] stays dedicated to pointer parallax.
  let scale = 1;
  let panX = 0;
  let panY = 0;
  const applyCamera = () => {
    if (!camera) return;
    camera.style.transform = scale === 1 && panX === 0 && panY === 0 ? '' : `translate(${panX.toFixed(1)}px,${panY.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    svg.classList.toggle('lg-zoomed', scale >= 1.35);
    if (pctBtn) pctBtn.textContent = `${Math.round(scale * 100)}%`;
  };
  const zoomAt = (factor: number, px: number, py: number) => {
    const nextScale = Math.min(3.2, Math.max(0.55, scale * factor));
    panX = px - ((px - panX) / scale) * nextScale;
    panY = py - ((py - panY) / scale) * nextScale;
    scale = nextScale;
    applyCamera();
  };
  const resetAll = () => {
    scale = 1;
    panX = 0;
    panY = 0;
    applyCamera();
    let movedAny = false;
    pos.forEach((p, i) => {
      if (p.dx !== 0 || p.dy !== 0) {
        p.dx = 0;
        p.dy = 0;
        dots[i]!.style.transform = '';
        movedAny = true;
      }
    });
    if (movedAny) edges.forEach((el, ei) => el.setAttribute('d', arcPath(edgeEnds[ei]![0], edgeEnds[ei]![1])));
  };

  // Live HUD inspector & Obsidian ego-network spotlight.
  const updateHud = (i: number | null) => {
    if (!hudTitle || !hudDot || !hudMeta) return;
    if (i === null) {
      hudDot.className = 'lg-hud-dot';
      hudTitle.textContent = hintText;
      hudMeta.hidden = true;
      return;
    }
    const dot = dots[i]!;
    const kind = dot.getAttribute('data-kind') ?? 'reform';
    const deg = next[i]?.size ?? 0;
    const linksLabel = deg === 1 ? linksOne : linksMany.replace('{n}', String(deg));
    hudDot.className = `lg-hud-dot k-${kind}`;
    hudTitle.textContent = fullTitleOf(dot);
    hudMeta.textContent = `${kindMap[kind] ?? kind} · ${linksLabel}`;
    hudMeta.hidden = false;
  };

  const light = (i: number | null) => {
    held = i !== null;
    if (held && frame) aim(x, y);
    svg.classList.toggle('lg-focus', held);
    const lit = i === null ? null : next[i]!;
    dots.forEach((dot, idx) => {
      dot.classList.toggle('on', lit !== null && (idx === i || lit.has(idx)));
      dot.classList.toggle('lg-active', idx === i);
    });
    edges.forEach((el, ei) => el.classList.toggle('on', i !== null && (edgeEnds[ei]![0] === i || edgeEnds[ei]![1] === i)));
    updateHud(i);
  };

  const dotIndexOf = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest('[data-body] > a') : null;
    return el ? (indexOfDot.get(el) ?? null) : null;
  };

  // Drag state: dragging a dot pulls its connected edges and softly nudges direct neighbours;
  // dragging empty canvas pans the camera.
  let drag: { mode: 'node' | 'pan'; idx: number; sx: number; sy: number; last: { x: number; y: number }; moved: boolean } | null = null;
  let suppressClick = false;

  svg.addEventListener('dragstart', (event) => event.preventDefault());
  svg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const idx = dotIndexOf(event.target);
    drag = { mode: idx !== null ? 'node' : 'pan', idx: idx ?? -1, sx: event.clientX, sy: event.clientY, last: toSvg(event.clientX, event.clientY), moved: false };
  });

  svg.addEventListener('pointermove', (event) => {
    const pt = toSvg(event.clientX, event.clientY);
    if (spot && !still.matches && event.pointerType === 'mouse') {
      spot.setAttribute('cx', pt.x.toFixed(0));
      spot.setAttribute('cy', pt.y.toFixed(0));
      svg.classList.add('lg-lit');
    }
    if (drag) {
      if (!drag.moved && Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy) > 4) {
        drag.moved = true;
        held = true;
        svg.setPointerCapture(event.pointerId);
        svg.classList.add(drag.mode === 'node' ? 'lg-dragging' : 'lg-panning');
      }
      if (drag.moved) {
        const ddx = pt.x - drag.last.x;
        const ddy = pt.y - drag.last.y;
        drag.last = pt;
        if (drag.mode === 'pan') {
          panX += ddx;
          panY += ddy;
          applyCamera();
        } else {
          const wdx = ddx / scale;
          const wdy = ddy / scale;
          const touched = new Set<number>([drag.idx]);
          const p = pos[drag.idx]!;
          p.dx += wdx;
          p.dy += wdy;
          dots[drag.idx]!.style.transform = `translate(${p.dx.toFixed(1)}px,${p.dy.toFixed(1)}px)`;
          for (const nb of next[drag.idx]!) {
            const np = pos[nb]!;
            np.dx += wdx * 0.16;
            np.dy += wdy * 0.16;
            dots[nb]!.style.transform = `translate(${np.dx.toFixed(1)}px,${np.dy.toFixed(1)}px)`;
            touched.add(nb);
          }
          const dirty = new Set<number>();
          for (const ni of touched) for (const ei of incEdges[ni]!) dirty.add(ei);
          for (const ei of dirty) edges[ei]!.setAttribute('d', arcPath(edgeEnds[ei]![0], edgeEnds[ei]![1]));
        }
        return;
      }
    }
    if (held || event.pointerType !== 'mouse' || still.matches) return;
    const box = svg.getBoundingClientRect();
    aim((((event.clientX - box.left) / box.width) * 2 - 1) * room, (((event.clientY - box.top) / box.height) * 2 - 1) * room);
  });

  const endDrag = () => {
    if (!drag) return;
    if (drag.moved) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
    }
    drag = null;
    svg.classList.remove('lg-dragging', 'lg-panning');
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener(
    'click',
    (event) => {
      if (suppressClick) event.preventDefault();
    },
    true,
  );

  svg.addEventListener('pointerover', (event) => {
    if (!drag?.moved) light(dotIndexOf(event.target));
  });
  svg.addEventListener('focusin', (event) => light(dotIndexOf(event.target)));
  svg.addEventListener('focusout', () => light(null));
  svg.addEventListener('pointerleave', () => {
    svg.classList.remove('lg-lit');
    if (!drag?.moved) {
      light(null);
      if (!still.matches) aim(0, 0);
    }
  });

  // Pinch / Ctrl+wheel zooms towards the cursor without trapping regular page scroll.
  svg.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const pt = toSvg(event.clientX, event.clientY);
      zoomAt(event.deltaY < 0 ? 1.15 : 0.87, pt.x, pt.y);
    },
    { passive: false },
  );
  svg.addEventListener('dblclick', (event) => {
    if (dotIndexOf(event.target) !== null) return;
    if (scale > 1.25) resetAll();
    else {
      const pt = toSvg(event.clientX, event.clientY);
      zoomAt(1.6, pt.x, pt.y);
    }
  });

  // Floating HUD dock buttons.
  dock?.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('button') : null;
    if (!btn) return;
    const z = btn.getAttribute('data-lg-zoom');
    if (z === 'in') zoomAt(1.25, 600, 360);
    else if (z === 'out') zoomAt(0.8, 600, 360);
    else if (btn.hasAttribute('data-lg-reset') || btn.hasAttribute('data-lg-reset-all')) resetAll();
    else if (btn === labelsBtn) {
      const on = svg.classList.toggle('lg-all-labels');
      labelsBtn.setAttribute('aria-pressed', String(on));
    }
  });

  // Search as you type, in each dot's whole ID and name (data-own + data-rest).
  const search = document.querySelector<HTMLInputElement>('[data-link-search]');
  const hitsMany = hitBadge?.getAttribute('data-hits-many') ?? '{n}';
  const hitsOne = hitBadge?.getAttribute('data-hits-one') ?? '1';
  search?.addEventListener('input', () => {
    let count = 0;
    for (const dot of dots) {
      const hit = searchHit(fullTitleOf(dot), search.value);
      dot.classList.toggle('hit', hit);
      if (hit) count += 1;
    }
    svg.classList.toggle('lg-search', count > 0);
    if (hitBadge) {
      const active = search.value.trim().length >= SEARCH_MIN;
      hitBadge.hidden = !active;
      if (active) hitBadge.textContent = count === 1 ? hitsOne : hitsMany.replace('{n}', String(count));
    }
  });
}
