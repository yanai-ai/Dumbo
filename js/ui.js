// Interface pieces used by more than one section.
import { h, svg, icon, clamp, formatScore } from './util.js';
import { GRADES, whitePct } from './review.js';

export const backLink = (href, text) => h('a.back', { href }, icon('back'), text);

/** Coloured symbol for a review grade. */
export const badge = (grade) => h('span.badge', { 'aria-hidden': 'true', style: { background: GRADES[grade].color, color: GRADES[grade].ink } }, GRADES[grade].sign);

/** Redraws part of the page without losing keyboard focus: the same control is
 *  focused again, or the heading when it is gone. */
export function focusKept(root, redraw) {
  const all = () => [...root.querySelectorAll('button,a,input,select,textarea')];
  const name = (el) => [el.tagName, el.closest('fieldset')?.querySelector('legend')?.textContent, el.getAttribute('aria-label') || (el.closest('label') || el).textContent].join('|');
  const el = root.contains(document.activeElement) && document.activeElement !== root ? document.activeElement : null;
  const key = el && name(el), nth = el && all().filter((x) => name(x) === key).indexOf(el);
  redraw();
  if (!el || el.isConnected) return;
  const same = all().filter((x) => name(x) === key), again = same[nth] || same[0];
  if (again && !again.disabled) return again.focus({ preventScroll: true });
  const heading = root.querySelector('h1,h2');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

/** Numbered move list. moves: [{ san, grade? }], ply 0 is the start position. */
export function moveList({ moves, ply, onSelect, startFen }) {
  const parts = (startFen || '').split(' ');
  let n = +parts[5] || 1;
  const blackFirst = parts[1] === 'b';
  const box = h('div.moves');
  let current;
  moves.forEach((m, i) => {
    const white = (i % 2 === 0) !== blackFirst;
    if (white || i === 0) box.append(h('span', `${n}.`));
    if (i === 0 && blackFirst) box.append(h('span', '…'));
    const b = h('button', { 'aria-current': i + 1 === ply ? 'true' : null, title: m.grade ? GRADES[m.grade].name : null, onclick: () => onSelect(i + 1) },
      m.grade && badge(m.grade), m.san);
    if (i + 1 === ply) current = b;
    box.append(b);
    if (!white) n++;
  });
  const wrap = h('div.moves-box', { tabindex: -1 }, box);
  requestAnimationFrame(() => {
    if (current) wrap.scrollTop = Math.max(0, current.offsetTop - wrap.offsetTop - wrap.clientHeight / 2);
  });
  return wrap;
}

export function navButtons(ply, max, go) {
  const b = (name, label, to, off) => h('button.icon-btn', { 'aria-label': label, title: label, disabled: off, onclick: () => go(to) }, icon(name));
  return h('div.nav-btns',
    b('first', 'First move', 0, ply <= 0), b('prev', 'Previous move', ply - 1, ply <= 0),
    b('next', 'Next move', ply + 1, ply >= max), b('last', 'Last move', max, ply >= max));
}

/** Left and right step through moves, Home and End jump, unless a field has focus.
 *  The board stops the keys it uses itself. */
export function stepKeys(handler) {
  const fn = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,select,textarea,[role=slider],[role=tab]')) return;
    if (e.key === 'ArrowLeft') handler(-1);
    else if (e.key === 'ArrowRight') handler(1);
    else if (e.key === 'Home') handler(-1e6);
    else if (e.key === 'End') handler(1e6);
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', fn);
  return () => removeEventListener('keydown', fn);
}

/** White's winning chances over a game, with a dot on each key move. */
export function evalGraph({ scores, ply, marks = [], onSelect }) {
  const n = Math.max(1, scores.length - 1);
  const y = (s) => 100 - whitePct(s);
  const dots = marks.map((m, i) => ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(m.grade) && svg('path', { class: 'pt', d: `M${((i + 1) / n) * 100} ${clamp(y(scores[i + 1]), 5, 95)}h0`, stroke: GRADES[m.grade].color }));
  const pts = scores.map((s, i) => `${(i / n) * 100},${y(s).toFixed(1)}`).join(' ');
  const el = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'graph', role: 'img', 'aria-label': 'White’s advantage move by move. Select a point to jump there.' },
    svg('polygon', { class: 'area', points: `0,100 ${pts} 100,100` }),
    svg('line', { class: 'mid', x1: 0, x2: 100, y1: 50, y2: 50 }),
    ply != null && svg('line', { class: 'now', x1: (ply / n) * 100, x2: (ply / n) * 100, y1: 0, y2: 100 }), ...dots);
  el.addEventListener('click', (e) => {
    const r = el.getBoundingClientRect();
    onSelect(clamp(Math.round(((e.clientX - r.left) / r.width) * n), 0, n));
  });
  return el;
}

export const evalText = (s) => (s.mate === 0 ? 'Checkmate' : formatScore(s));

export const scoreKey = () => h('small', 'Plus means White is ahead, minus means Black. 1.0 is about a pawn.');

/** The brass rating dial: drag, click, scroll or use the arrow keys. */
export function ratingDial({ value, onchange }) {
  const MIN = 100, MAX = 2000, STEP = 50, GAP = 22;
  const track = h('div.dial-track');
  for (let r = MIN; r <= MAX; r += STEP) {
    const x = ((r - MIN) / STEP) * GAP;
    track.append(h(r % 100 ? 'i' : 'i.c', { style: { left: x + 'px' } }));
    if (r % 200 === 0 || r === MIN) track.append(h('b', { style: { left: x + 'px' } }, String(r)));
  }
  const dial = h('div.dial', { role: 'slider', tabindex: 0, 'aria-label': 'Bot rating', 'aria-valuemin': MIN, 'aria-valuemax': MAX }, track);
  const show = (v) => {
    track.style.transform = `translateX(${-((v - MIN) / STEP) * GAP}px)`;
    dial.setAttribute('aria-valuenow', Math.round(v / STEP) * STEP);
  };
  const set = (v) => {
    v = clamp(Math.round(v / STEP) * STEP, MIN, MAX);
    if (v !== value) { value = v; onchange(v); }
    show(v);
  };
  dial.addEventListener('keydown', (e) => {
    const d = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: 200, PageDown: -200, Home: -MAX, End: MAX }[e.key];
    if (!d) return;
    e.preventDefault();
    set(value + d);
  });
  // Plain scrolling over the dial must still scroll the panel.
  dial.addEventListener('wheel', (e) => { if (document.activeElement !== dial && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); set(value + Math.sign(e.deltaY || e.deltaX) * STEP); }, { passive: false });
  dial.addEventListener('pointerdown', (e) => {
    dial.setPointerCapture(e.pointerId);
    const x0 = e.clientX, v0 = value;
    let moved = false;
    const move = (ev) => {
      const dx = ev.clientX - x0;
      if (Math.abs(dx) > 4) { moved = true; dial.classList.add('dragging'); }
      if (!moved) return;
      const raw = clamp(v0 - (dx / GAP) * STEP, MIN, MAX);
      const snapped = Math.round(raw / STEP) * STEP;
      if (snapped !== value) { value = snapped; onchange(value); }
      show(raw);
    };
    const up = (ev) => {
      dial.classList.remove('dragging');
      dial.removeEventListener('pointermove', move);
      dial.removeEventListener('pointerup', up);
      dial.removeEventListener('pointercancel', up);
      if (moved) show(value);
      else {
        const r = dial.getBoundingClientRect();
        set(v0 + Math.round((ev.clientX - r.left - r.width / 2) / GAP) * STEP);
      }
    };
    dial.addEventListener('pointermove', move);
    dial.addEventListener('pointerup', up);
    dial.addEventListener('pointercancel', up);
  });
  show(value);
  return dial;
}

/** Tab strip with keyboard support. */
export function tabs(items, active, onselect) {
  const strip = h('div.tabs', { role: 'tablist' }, items.map(([id, label]) =>
    h('button', { role: 'tab', 'aria-selected': String(id === active), tabindex: id === active ? 0 : -1, onclick: () => onselect(id) }, label)));
  strip.addEventListener('keydown', (e) => {
    const i = items.findIndex(([id]) => id === active) + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] || 0);
    if (e.key.startsWith('Arrow') && items[i]) { e.preventDefault(); onselect(items[i][0], true); }
  });
  return strip;
}
