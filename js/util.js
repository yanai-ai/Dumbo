// Small DOM and chess helpers shared by every section.

/** h('button.primary', {onclick}, 'Text', child, …) → element */
export function h(spec, attrs, ...kids) {
  if (attrs != null && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    } else if (k in el && !['list', 'form', 'type'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...kids.flat().filter(Boolean));
  return el;
}

const ICONS = {
  flip: 'M7 4v14M3.5 14.5 7 18l3.5-3.5M17 20V6M13.5 9.5 17 6l3.5 3.5',
  close: 'M6 6l12 12M18 6 6 18',
  camera: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5',
  first: 'M6 5v14M18 5l-8 7 8 7',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  last: 'M18 5v14M6 5l8 7-8 7',
  back: 'M20 12H5M11 5l-7 7 7 7',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
export const icon = (name) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const FILES = 'abcdefgh';
export const SQUARES = Array.from({ length: 64 }, (_, i) => FILES[i % 8] + (8 - (i >> 3)));
export const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const other = (c) => (c === 'w' ? 'b' : 'w');
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** FEN piece placement → { e4: 'wp', … } */
export function placement(fen) {
  const out = {};
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else {
        out[FILES[f] + (8 - r)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase();
        f++;
      }
    }
  });
  return out;
}

/** Outline of an arrow from one square to another, relative to its start.
 *  Knight moves bend at a right angle, long leg first. */
export function arrowOutline(dx, dy, scale = 1) {
  const W = 0.065 * scale, H = 0.2 * scale, HL = 0.36, S = 0.38, TIP = 0.12;
  const knight = Math.abs(dx * dy) === 2;
  const len = Math.hypot(dx, dy), e = len - TIP;
  const wide = Math.abs(dx) > Math.abs(dy);
  const u = knight ? (wide ? [Math.sign(dx), 0] : [0, Math.sign(dy)]) : [dx / len, dy / len];
  const v = knight ? (wide ? [0, Math.sign(dy)] : [Math.sign(dx), 0]) : [-u[1], u[0]];
  const local = knight
    ? [[S, -W], [2 + W, -W], [2 + W, 1 - TIP - HL], [2 + H, 1 - TIP - HL], [2, 1 - TIP], [2 - H, 1 - TIP - HL], [2 - W, 1 - TIP - HL], [2 - W, W], [S, W]]
    : [[S, -W], [e - HL, -W], [e - HL, -H], [e, 0], [e - HL, H], [e - HL, W], [S, W]];
  return local.map(([a, b]) => [a * u[0] + b * v[0], a * u[1] + b * v[1]]);
}

export const uci = (m) => m.from + m.to + (m.promotion || '');
export const fromUci = (s) => ({ from: s.slice(0, 2), to: s.slice(2, 4), promotion: s[4] });

/** Plays a UCI or SAN move on a chess.js game; returns null instead of throwing. */
export function tryMove(chess, move) {
  try { return chess.move(typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? fromUci(move) : move); }
  catch { return null; }
}

/** chess.js game → Map(from → [to…]) */
export function legalMap(chess) {
  const map = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!map.has(m.from)) map.set(m.from, new Set());
    map.get(m.from).add(m.to);
  }
  return map;
}

/** Every square each piece might reach once the opponent has moved, for premoves. */
export function premoveMap(fen, color) {
  const pos = placement(fen), rights = fen.split(' ')[2], map = new Map(), up = color === 'w' ? 1 : -1;
  const line = [[1, 0], [-1, 0], [0, 1], [0, -1]], diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const jump = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  for (const [sq, p] of Object.entries(pos)) {
    if (p[0] !== color) continue;
    const f = FILES.indexOf(sq[0]), r = +sq[1], to = new Set();
    const add = (df, dr) => { const x = f + df, y = r + dr; if (x < 0 || x > 7 || y < 1 || y > 8) return false; to.add(FILES[x] + y); return true; };
    const slide = (dirs) => { for (const [a, b] of dirs) for (let i = 1; add(a * i, b * i); i++); };
    if (p[1] === 'n') for (const d of jump) add(...d);
    else if (p[1] === 'p') { add(0, up); add(1, up); add(-1, up); if (r === (up > 0 ? 2 : 7)) add(0, 2 * up); }
    else if (p[1] === 'k') {
      for (const d of [...line, ...diag]) add(...d);
      if (rights.includes(color === 'w' ? 'K' : 'k')) add(2, 0);
      if (rights.includes(color === 'w' ? 'Q' : 'q')) add(-2, 0);
    } else slide(p[1] === 'r' ? line : p[1] === 'b' ? diag : [...line, ...diag]);
    map.set(sq, to);
  }
  return map;
}

/** Converts a line of UCI moves into numbered SAN text. */
export function lineToSan(ChessClass, fen, moves, max = 12) {
  const c = new ChessClass(fen);
  let out = '';
  for (const m of moves.slice(0, max)) {
    const n = c.moveNumber(), white = c.turn() === 'w';
    const mv = tryMove(c, m);
    if (!mv) break;
    out += (white ? `${n}. ` : out ? '' : `${n}… `) + mv.san + ' ';
  }
  return out.trim();
}

/** Score from White's side, as shown to the player: +1.3, −0.4, M5 */
export function formatScore({ cp, mate }) {
  if (mate != null) return (mate < 0 ? '−' : '') + 'M' + Math.abs(mate);
  const v = (cp / 100).toFixed(1);
  return cp >= 5 ? '+' + v : v.replace('-0.0', '0.0').replace('-', '−');
}

/** Winning chances 0–100 for the side the score belongs to. */
export function winPct({ cp, mate }) {
  if (mate != null) return mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1500, 1500))) - 1);
}

export function formatClock(ms) {
  ms = Math.max(0, ms);
  if (ms < 20000) return `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
  const s = Math.ceil(ms / 1000);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3200);
}

export async function copyText(text, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch { toast('Your browser blocked copying. Select the text and copy it by hand.'); }
}

export function download(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A row of mutually exclusive choices. options: [[value, label], …] */
export function choice({ label, options, value, onchange, name = 'c' + Math.random().toString(36).slice(2) }) {
  return h('fieldset.choice', h('legend', label),
    h('div.choice-row', options.map(([v, text]) =>
      h('label', h('input', { type: 'radio', name, checked: v === value, onchange: () => onchange(v) }), h('span', text)))));
}

export function toggle({ label, value, onchange, note }) {
  return h('label.toggle', h('input', { type: 'checkbox', role: 'switch', checked: value, onchange: (e) => onchange(e.target.checked) }),
    h('span.toggle-text', label, note && h('small', note)), h('span.switch'));
}

export function select({ label, options, value, onchange }) {
  return h('label.field', h('span', label),
    h('select', { onchange: (e) => onchange(e.target.value) },
      options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
}
