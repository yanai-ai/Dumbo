// One board shared by every section. It holds the position, handles input and
// drives whichever renderer (3D or 2D) is active.
import { settings, onSettings } from '../store.js';
import { h, icon, placement, NAMES, SQUARES, FILES, START, other } from '../util.js';
import { Board2D } from './board2d.js';
import { flatPiece, applyFlat, FLAT_KEYS } from './flat.js';
import { sounds } from '../sound.js';

const LOOK_KEYS = ['finish', 'whitePiece', 'blackPiece', 'shape', 'pieces2d', 'flatWhite', 'flatBlack', 'texture2d', 'boardFinish', 'lightSquare', 'darkSquare', 'frame', 'trim', 'coords', 'quality', 'accent'];

export class Board {
  constructor(host) {
    this.host = host;
    this.position = {};
    this.side = 'w';
    this.legal = new Map();
    this.extra = {};
    this.drawn = { arrows: [], marks: [] }; // the player's own right-click notes
    this.live = h('div.sr-only', { 'aria-live': 'polite' });
    host.tabIndex = 0;
    host.setAttribute('role', 'application');
    host.setAttribute('aria-label', 'Chess board. Use the arrow keys to choose a square and Enter to pick up or place a piece.');
    host.after(this.live);
    host.addEventListener('pointerdown', (e) => this.down(e), { capture: true });
    host.addEventListener('keydown', (e) => this.key(e));
    host.addEventListener('blur', () => { this.cursor = null; this.draw(); });
    host.addEventListener('contextmenu', (e) => e.preventDefault());
    // Only a keyboard visit takes over left and right; after a click they still step through moves.
    host.addEventListener('focus', () => { this.keyed = host.matches(':focus-visible'); });
    applyFlat(settings);
    onSettings((patch) => {
      if (FLAT_KEYS.some((k) => k in patch)) applyFlat(settings);
      if ('view' in patch) this.setView(patch.view);
      else if (LOOK_KEYS.some((k) => k in patch)) {
        cancelAnimationFrame(this.lookFrame);
        this.lookFrame = requestAnimationFrame(() => this.view?.applyLook());
      } else if ('lastMove' in patch || 'dots' in patch) this.draw();
    });
  }

  async setView(kind, intro) {
    const ticket = (this.ticket = {});
    this.closePromotion?.();
    this.cancelDrag();
    let view;
    if (kind === '3d') {
      try {
        const { Board3D } = await import('./board3d.js');
        if (ticket !== this.ticket) return;
        this.view?.destroy();
        this.view = null;
        view = new Board3D(this.host, settings);
      } catch (err) {
        console.warn('3D view unavailable, using 2D.', err);
        this.failed3d = true;
      }
    }
    if (!view) {
      this.view?.destroy();
      view = new Board2D(this.host, settings);
    }
    clearTimeout(this.lost);
    // Phones and driver resets can take the graphics context away mid-game.
    view.onLost = () => { this.lost = setTimeout(() => this.setView('2d'), 2500); };
    view.onRestored = () => this.setView('3d');
    view.interactive = this.legal.size > 0 || !!this.onSquare;
    this.view = view;
    this.is3d = !(view instanceof Board2D);
    this.host.classList.toggle('is-3d', this.is3d);
    if (this.side !== 'w') { view.setOrientation(this.side); view.resetCamera(0); }
    for (const [sq, p] of Object.entries(this.position)) view.add(sq, p);
    this.draw();
    if (intro) view.intro();
    this.onViewChange?.(this.is3d);
  }

  /**
   * Shows a position and says what the player may do with it.
   * legal: Map(from → Set(to)); last: [from, to]; onMove({from,to,promotion})
   * premoves: like legal, for a move to make once the opponent has replied;
   * onPremove({from,to} or null) reports it and premove: [from, to] shows it.
   */
  set({ fen = START, legal, last, check, onMove, onSquare, premoves, premove, onPremove, marks, arrows, animate = true, sound = false }) {
    this.closePromotion?.();
    const next = placement(fen);
    // A piece picked up as a premove stays in hand when the reply arrives.
    const kept = this.pre && this.selected && legal?.has(this.selected) && next[this.selected] === this.position[this.selected] ? this.selected : null;
    const held = kept ? null : this.dragFrom;
    if (!kept) this.drop();
    const ms = animate ? settings.speed : 0;
    const changes = diff(this.position, next);
    if (this.view) {
      for (const sq of changes.removed) this.view.remove(sq, ms && 160);
      for (const [a, b] of changes.moved) this.view.move(a, b, b === this.dropped ? 0 : ms);
      for (const [sq, p] of changes.added) this.view.add(sq, p);
    }
    this.dropped = null;
    if (changes.moved.length || changes.added.length || changes.removed.length) this.drawn = { arrows: [], marks: [] };
    this.position = next;
    this.fen = fen;
    this.pre = !legal && !!premoves;
    this.legal = legal || premoves || new Map();
    this.premove = premove;
    this.onPremove = onPremove;
    this.last = last;
    this.checkSq = check ? Object.keys(next).find((s) => next[s] === fen.split(' ')[1] + 'k') : null;
    this.onMove = onMove;
    this.onSquare = onSquare;
    if (this.view) this.view.interactive = this.legal.size > 0 || !!onSquare;
    this.extra = { marks, arrows };
    this.selected = kept;
    this.draw();
    if (held) this.view?.settle(held);
    if (sound && (changes.moved.length || changes.added.length)) {
      if (check) sounds.check();
      else if (changes.removed.length) sounds.capture();
      else sounds.move();
    }
  }
  setArrows(arrows) { this.extra.arrows = arrows; this.draw(); }
  setMarks(marks) { this.extra.marks = marks; this.draw(); }
  say(text) { this.live.textContent = text; }

  orient(side) {
    if (side === this.side) return;
    this.side = side;
    this.closePromotion?.();
    this.cancelDrag();
    this.view?.setOrientation(side);
    this.onOrient?.(side);
  }
  flip() { this.orient(other(this.side)); }

  draw() {
    const targets = this.selected && settings.dots
      ? [...(this.legal.get(this.selected) || [])].map((sq) => ({ sq, capture: !!this.position[sq] || (this.position[this.selected]?.[1] === 'p' && sq[0] !== this.selected[0]) })) : [];
    this.view?.setOverlay({
      last: settings.lastMove ? this.last : null, selected: this.selected, targets, check: this.checkSq, cursor: this.cursor, hover: this.over, premove: this.premove,
      marks: [...(this.extra.marks || []), ...this.drawn.marks],
      arrows: [...(this.extra.arrows || []), ...this.drawn.arrows, ...(this.sketch ? [this.sketch] : [])],
    });
    this.view?.setLift(this.selected);
    this.view?.setMovable?.(this.legal);
  }

  /** Where a move really lands: dropping the king on his own rook castles. */
  aim(from, sq) {
    const targets = this.legal.get(from), p = this.position[from];
    if (!sq || !targets || targets.has(sq)) return sq && targets ? sq : null;
    if (p?.[1] !== 'k' || from[0] !== 'e' || this.position[sq] !== p[0] + 'r' || sq[1] !== from[1]) return null;
    const to = (sq[0] === 'h' ? 'g' : sq[0] === 'a' ? 'c' : '') + from[1];
    return targets.has(to) ? to : null;
  }
  cancelDrag() {
    const from = this.dragFrom;
    this.drop();
    if (!from) return;
    this.selected = null;
    this.draw();
    this.view?.settle(from);
  }
  clearPremove() { if (!this.premove) return false; this.premove = null; this.onPremove?.(null); this.draw(); return true; }

  // ── Input ─────────────────────────────────────────────────────────────────
  down(e) {
    if (!this.view || e.target.closest('.promo')) return;
    if (this.closePromotion) return this.closePromotion();
    this.keyed = false;
    if (this.cursor) { this.cursor = null; this.draw(); }
    if (e.button === 2) return this.clearPremove() || this.annotate(e);
    if (e.button > 0) return;
    if (this.drawn.arrows.length || this.drawn.marks.length) { this.drawn = { arrows: [], marks: [] }; this.draw(); }
    this.clearPremove();
    const hit = this.view.pick(e.clientX, e.clientY);
    if (this.onSquare) {
      const sq = hit.square || hit.piece;
      this.view.setOrbit(!sq);
      if (sq) this.onSquare(sq);
      return;
    }
    if (this.selected) {
      const to = this.aim(this.selected, hit.piece) || this.aim(this.selected, hit.square);
      if (to) { this.view.setOrbit(false); this.commit(this.selected, to); return; }
    }
    const from = [hit.piece, hit.square].find((s) => s && this.legal.has(s));
    this.view.setOrbit(!from);
    if (!from) { if (this.selected) { this.selected = null; this.draw(); } return; }
    const again = this.selected === from;
    this.selected = from;
    this.draw();
    const start = [e.clientX, e.clientY];
    let dragging = false;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (ev.buttons & 2) return this.cancelDrag();
      if (!dragging && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 6) return;
      dragging = true;
      this.dragFrom = from;
      this.view.drag(from, ev.clientX, ev.clientY, ev.pointerType === 'touch');
      const over = this.aim(from, this.view.pick(ev.clientX, ev.clientY).square);
      if (over !== this.over) { this.over = over; this.draw(); }
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      this.drop();
      if (!dragging) { if (again) { this.selected = null; this.draw(); } return; }
      const to = ev.type === 'pointerup' ? this.aim(from, this.view.pick(ev.clientX, ev.clientY).square) : null;
      this.draw();
      if (to) this.commit(from, to, true);
      else this.view.settle(from);
    };
    this.drop = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      this.drop = Board.prototype.drop;
      this.dragFrom = this.over = null;
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  drop() {}

  /** Right-drag draws an arrow and right-click rings a square. Repeating one
   *  removes it; a left click clears them all. Shift, Ctrl and Alt change colour. */
  annotate(e) {
    const at = (ev) => { const p = this.view.pick(ev.clientX, ev.clientY); return p.piece || p.square; };
    const from = at(e);
    if (!from) return;
    const color = e.shiftKey ? '#d9482f' : e.ctrlKey ? '#5fae62' : e.altKey ? '#4f93d8' : '#f0972e';
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const to = at(ev);
      if (to === (this.sketch?.to || from)) return;
      this.sketch = to && to !== from ? { from, to, color } : null;
      this.draw();
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      this.sketch = null;
      const to = ev.type === 'pointerup' ? at(ev) : null;
      if (to) {
        const [list, item, same] = to === from
          ? [this.drawn.marks, { sq: from, color, ring: true }, (m) => m.sq === from]
          : [this.drawn.arrows, { from, to, color }, (a) => a.from === from && a.to === to];
        const i = list.findIndex(same);
        const old = i >= 0 ? list.splice(i, 1)[0] : null;
        if (!old || old.color !== color) list.push(item);
      }
      this.draw();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  key(e) {
    if (this.closePromotion) return;
    const dirs = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (dirs[e.key] && !e.ctrlKey && !e.altKey) {
      if (/Left|Right/.test(e.key) && !this.keyed && !this.cursor) return;
      this.keyed = true;
      e.preventDefault();
      e.stopPropagation();
      const k = this.side === 'w' ? 1 : -1;
      const c = this.cursor || (this.side === 'w' ? 'e2' : 'e7');
      const f = FILES.indexOf(c[0]) + dirs[e.key][0] * k, r = +c[1] + dirs[e.key][1] * k;
      if (this.cursor && f >= 0 && f < 8 && r >= 1 && r <= 8) this.cursor = FILES[f] + r;
      else this.cursor = c;
      this.say(describe(this.cursor, this.position));
      this.draw();
    } else if ((e.key === 'Enter' || e.key === ' ') && this.cursor) {
      e.preventDefault();
      if (this.onSquare) return this.onSquare(this.cursor);
      const to = this.selected && this.aim(this.selected, this.cursor);
      if (to) this.commit(this.selected, to);
      else {
        this.selected = this.legal.has(this.cursor) && this.selected !== this.cursor ? this.cursor : null;
        this.say(this.selected ? `Picked up ${describe(this.cursor, this.position)}` : 'Nothing picked up');
        this.draw();
      }
    } else if (e.key === 'Escape') {
      this.clearPremove();
      if (this.dragFrom) return this.cancelDrag();
      this.selected = null;
      this.draw();
    }
  }

  async commit(from, to, dropped) {
    if (this.pre) {
      this.selected = null;
      this.premove = [from, to];
      this.draw();
      this.view.settle(from);
      this.say(`Premove: ${describe(from, this.position)} to ${to}`);
      return this.onPremove?.({ from, to });
    }
    let promotion;
    if (this.position[from]?.[1] === 'p' && /[18]/.test(to[1])) {
      promotion = settings.autoQueen ? 'q' : await this.askPromotion(from, to);
      if (!promotion) return;
      dropped = true;
    }
    this.dropped = dropped ? to : null;
    this.selected = null;
    this.onMove?.({ from, to, promotion });
    if (this.position[from]) { this.view.settle(from); this.draw(); }
  }

  /** Waits for a choice, or null when cancelled or when the position changes. */
  askPromotion(from, to) {
    const color = this.position[from][0], view = this.view, before = this.fen;
    this.selected = null;
    this.draw();
    view.hold(from, to);
    return new Promise((resolve) => {
      const done = (v) => {
        this.closePromotion = null;
        box.remove();
        if (!v && this.view === view && this.fen === before) view.settle(from);
        this.host.focus({ preventScroll: true });
        resolve(v);
      };
      this.closePromotion = () => done(null);
      // On the flat board the choices run down from the promotion square.
      const col = 'abcdefgh'.indexOf(to[0]), top = color === this.side;
      const place = this.is3d ? {} : { style: { left: `${(this.side === 'w' ? col : 7 - col) * 12.5}%`, [top ? 'top' : 'bottom']: '0' } };
      const box = h(`div.promo${this.is3d ? '' : top ? '.file' : '.file.up'}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Promote the pawn', ...place, onkeydown: (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') return done(null);
        const all = [...box.querySelectorAll('button')], i = all.indexOf(document.activeElement);
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
        if (d) { e.preventDefault(); all[(i + d + all.length) % all.length].focus(); }
      } },
        [...'qnrb'].map((t) => h('button', { 'aria-label': NAMES[t], title: NAMES[t], onclick: () => done(t) }, flatPiece(color + t))),
        h('button.cancel', { onclick: () => done(null), 'aria-label': 'Cancel', title: 'Cancel' }, icon('close')));
      (this.is3d ? this.host : view.field).append(box);
      box.querySelector('button').focus();
    });
  }
}

const describe = (sq, pos) => (pos[sq] ? `${pos[sq][0] === 'w' ? 'white' : 'black'} ${NAMES[pos[sq][1]]} on ${sq}` : `${sq}, empty`);

/** Works out which pieces slid, appeared or vanished between two positions. */
function diff(a, b) {
  const gone = [], come = [];
  for (const sq of SQUARES) {
    if (a[sq] === b[sq]) continue;
    if (a[sq]) gone.push(sq);
    if (b[sq]) come.push(sq);
  }
  const moved = [], added = [];
  // Too different to be a move or two: just place everything.
  if (gone.length + come.length <= 14) {
    for (const to of come) {
      const from = gone.filter((s) => a[s] === b[to])
        .sort((x, y) => near(x, to) - near(y, to))[0];
      if (from) { gone.splice(gone.indexOf(from), 1); moved.push([from, to]); } else added.push([to, b[to]]);
    }
  } else for (const to of come) added.push([to, b[to]]);
  return { removed: gone, moved, added };
}
const near = (p, q) => Math.hypot(FILES.indexOf(p[0]) - FILES.indexOf(q[0]), +p[1] - +q[1]);
