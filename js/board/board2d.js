// The flat board. Pieces are the drawn set from flat.js, or pictures of the 3D
// set when the player prefers those and WebGL is available.
import { HIGHLIGHT } from './looks.js';
import { FILES, h, svg, arrowOutline } from '../util.js';
import { flatPiece } from './flat.js';

// Yellow-green stays clear of both the wood and the pieces.
const LAST = '#dbe03a';

let artKey, art;
async function getArt(settings) {
  const key = ['finish', 'whitePiece', 'blackPiece', 'shape', 'boardFinish', 'lightSquare', 'darkSquare', 'pieces2d', 'texture2d'].map((k) => settings[k]).join();
  if (key === artKey) return art;
  const next = { pieces: null, board: null };
  if (settings.pieces2d === 'set' || settings.texture2d) try {
    const { pieceImage, boardImage } = await import('./board3d.js');
    if (settings.texture2d) next.board = boardImage(settings);
    if (settings.pieces2d === 'set') {
      next.pieces = {};
      for (const c of 'wb') for (const type of 'pnbrqk') {
        next.pieces[c + type] = pieceImage({ finish: settings.finish, color: c === 'w' ? settings.whitePiece : settings.blackPiece, shape: settings.shape, type });
      }
    }
  } catch { /* No WebGL: fall back to flat colours and icons. */ }
  artKey = key;
  return (art = next);
}

export class Board2D {
  constructor(host, settings) {
    this.host = host;
    this.settings = settings;
    this.side = 'w';
    this.pieces = new Map();
    this.under = svg('svg', { viewBox: '0 0 8 8', class: 'b2-layer' });
    this.over = svg('svg', { viewBox: '0 0 8 8', class: 'b2-layer b2-over' });
    this.layer = h('div.b2-pieces');
    this.field = h('div.b2-field', this.under, this.layer, this.over);
    this.coords = svg('svg', { viewBox: '0 0 8 8', class: 'b2-layer b2-coords', 'aria-hidden': 'true' });
    this.under.after(this.coords);
    this.el = h('div.b2', this.field);
    host.append(this.el);
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
    this.applyLook();
  }
  resize() {
    const s = Math.floor(Math.min(this.host.clientWidth, this.host.clientHeight) - (innerWidth > 860 ? 8 : 0));
    if (s > 0) this.el.style.setProperty('--size', s + 'px');
  }
  async applyLook() {
    const s = this.settings;
    this.el.style.setProperty('--frame', s.frame);
    this.el.style.setProperty('--trim', s.trim);
    this.el.style.setProperty('--light', s.lightSquare);
    this.el.style.setProperty('--dark', s.darkSquare);
    this.labels();
    this.setOverlay(this.overlay || {});
    const a = await getArt(s);
    this.field.style.setProperty('--art', a.board ? `url(${a.board})` : 'none');
    for (const el of this.pieces.values()) this.paint(el);
  }
  /** Coordinates sit inside the edge squares, in the colour of the other kind of square. */
  labels() {
    const { lightSquare, darkSquare, coords } = this.settings, w = this.side === 'w', out = [];
    if (coords) for (let i = 0; i < 8; i++) {
      const text = (x, y, anchor, s, lightHere) => out.push(svg('text', { x, y, 'text-anchor': anchor, fill: lightHere ? darkSquare : lightSquare }, s));
      text(i + 0.95, 7.93, 'end', FILES[w ? i : 7 - i], i % 2 === 1);
      text(0.05, i + 0.21, 'start', String(w ? 8 - i : i + 1), i % 2 === 0);
    }
    this.coords.replaceChildren(...out);
  }
  paint(el) {
    const { piece } = el.dataset;
    if (art?.pieces) {
      el.style.backgroundImage = `url(${art.pieces[piece]})`;
      el.replaceChildren();
    } else {
      el.style.backgroundImage = '';
      el.replaceChildren(flatPiece(piece));
    }
  }
  xy(sq) {
    const x = FILES.indexOf(sq[0]), y = 8 - +sq[1];
    return this.side === 'w' ? [x, y] : [7 - x, 7 - y];
  }
  place(el, ms = 0) {
    if (el.classList.contains('dragging')) this.clearGhost();
    const [x, y] = this.xy(el.dataset.sq);
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.4,.1,.3,1)` : 'none';
    const up = this.lifted === el.dataset.sq;
    el.style.transform = `translate(${x * 100}%, ${y * 100 - (up ? 9 : 0)}%)${up ? ' scale(1.06)' : ''}`;
    el.classList.toggle('lifted', up);
    el.classList.remove('dragging');
  }
  clearGhost() { this.ghost?.remove(); this.ghost = null; }
  /** Stands a pawn on its promotion square while the player chooses. */
  hold(from, to) {
    const el = this.pieces.get(from);
    if (!el) return;
    el.dataset.sq = to;
    this.place(el);
    el.dataset.sq = from;
  }
  setMovable(legal) { for (const [sq, el] of this.pieces) el.classList.toggle('can', legal.has(sq)); }
  clearPieces() { this.layer.replaceChildren(); this.pieces.clear(); }
  add(sq, piece) {
    this.remove(sq);
    const el = h('div.b2-piece');
    el.dataset.piece = piece;
    el.dataset.sq = sq;
    this.paint(el);
    this.place(el);
    this.pieces.set(sq, el);
    this.layer.append(el);
  }
  remove(sq, ms = 0) {
    const el = this.pieces.get(sq);
    if (!el) return;
    this.pieces.delete(sq);
    if (el.classList.contains('dragging')) this.clearGhost();
    if (!ms) return el.remove();
    el.style.transition = `opacity ${ms}ms`;
    el.style.opacity = 0;
    setTimeout(() => el.remove(), ms);
  }
  move(from, to, ms) {
    const el = this.pieces.get(from);
    if (!el) return;
    this.pieces.delete(from);
    this.pieces.set(to, el);
    el.dataset.sq = to;
    this.layer.append(el); // paint above what it captures
    el.getBoundingClientRect();
    this.place(el, ms);
  }
  /** Raises the selected piece and lowers the previous one. */
  setLift(sq) {
    sq ||= null;
    if (sq === this.lifted) return;
    const old = this.lifted;
    this.lifted = sq;
    for (const s of [old, sq]) { const el = this.pieces.get(s); if (el && !el.classList.contains('dragging')) this.place(el, 130); }
  }
  settle(sq) { const el = this.pieces.get(sq); if (el) this.place(el, this.settings.speed); }
  drag(sq, cx, cy, touch) {
    const el = this.pieces.get(sq);
    if (!el) return;
    const r = this.field.getBoundingClientRect(), c = r.width / 8;
    if (!el.classList.contains('dragging')) {
      this.clearGhost();
      const [x, y] = this.xy(sq);
      this.ghost = el.cloneNode(true);
      this.ghost.className = 'b2-piece ghost';
      this.ghost.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
      this.layer.prepend(this.ghost);
      el.classList.remove('lifted');
      el.classList.add('dragging');
    }
    el.style.transition = 'none';
    el.style.transform = `translate(${((cx - r.left) / c - 0.5) * 100}%, ${((cy - r.top) / c - (touch ? 1.3 : 0.55)) * 100}%) scale(${touch ? 1.6 : 1.1})`;
  }
  pick(cx, cy) {
    const r = this.field.getBoundingClientRect();
    let x = Math.floor(((cx - r.left) / r.width) * 8), y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return { piece: null, square: null };
    if (this.side === 'b') { x = 7 - x; y = 7 - y; }
    const sq = FILES[x] + (8 - y);
    return { piece: this.pieces.has(sq) ? sq : null, square: sq };
  }
  setOrbit() {}
  resetCamera() {}
  intro() {}
  setOrientation(side) {
    this.side = side;
    this.labels();
    this.field.classList.toggle('turned', side === 'b');
    this.clearGhost();
    for (const el of this.pieces.values()) this.place(el);
    this.setOverlay(this.overlay || {});
  }
  setOverlay(o) {
    this.overlay = o;
    const accent = this.settings.accent, u = [], v = [];
    const fill = (sq, color, op) => { const [x, y] = this.xy(sq); u.push(svg('rect', { x, y, width: 1, height: 1, fill: color, opacity: op })); };
    const ring = (sq, color, r, w) => { const [x, y] = this.xy(sq); u.push(svg('circle', { cx: x + 0.5, cy: y + 0.5, r, fill: 'none', stroke: color, 'stroke-width': w })); };
    for (const sq of o.last || []) fill(sq, LAST, 0.5);
    for (const sq of o.premove || []) fill(sq, '#d9482f', 0.62);
    const inset = (sq, color, w) => { const [x, y] = this.xy(sq); u.push(svg('rect', { x: x + w / 2, y: y + w / 2, width: 1 - w, height: 1 - w, fill: 'none', stroke: color, 'stroke-width': w })); };
    if (o.selected) { fill(o.selected, HIGHLIGHT, 0.75); inset(o.selected, '#fff3cf', 0.05); }
    if (o.hover) inset(o.hover, '#fff3cf', 0.08);
    if (o.check) fill(o.check, '#d23b22', 0.65);
    for (const m of o.marks || []) {
      if (m.ring) ring(m.sq, m.color, 0.38, 0.08); else fill(m.sq, m.color, 0.5);
      if (!m.badge) continue;
      const [x, y] = this.xy(m.sq);
      v.push(svg('g', { transform: `translate(${x + 0.86} ${y + 0.14})` }, svg('circle', { r: 0.2, fill: m.color, stroke: '#fff', 'stroke-width': 0.025 }),
        svg('text', { y: 0.015, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': m.badge.length > 1 ? 0.23 : 0.28, 'font-weight': 800, fill: m.ink }, m.badge)));
    }
    for (const t of o.targets || []) {
      const [x, y] = this.xy(t.sq);
      if (t.capture) { ring(t.sq, '#120a04', 0.435, 0.12); ring(t.sq, accent, 0.435, 0.065); }
      else u.push(svg('circle', { cx: x + 0.5, cy: y + 0.5, r: 0.14, fill: accent, stroke: '#120a04', 'stroke-opacity': 0.6, 'stroke-width': 0.05 }));
    }
    if (o.cursor) { const [x, y] = this.xy(o.cursor); for (const [stroke, w] of [['#120a04', 0.11], ['#fff', 0.05]]) v.push(svg('rect', { x: x + 0.055, y: y + 0.055, width: 0.89, height: 0.89, fill: 'none', stroke, 'stroke-width': w })); }
    for (const a of o.arrows || []) {
      const [x0, y0] = this.xy(a.from), [x1, y1] = this.xy(a.to);
      v.push(svg('path', { d: 'M' + arrowOutline(x1 - x0, y1 - y0, a.w).map((p) => p.map((n) => n.toFixed(3)).join(' ')).join('L') + 'Z', fill: a.color || accent, stroke: '#120a04', 'stroke-width': 0.03, 'stroke-linejoin': 'round', opacity: 0.88, transform: `translate(${x0 + 0.5} ${y0 + 0.5})` }));
    }
    this.under.replaceChildren(...u);
    this.over.replaceChildren(...v);
  }
  destroy() { this.resizer.disconnect(); this.el.remove(); }
}
