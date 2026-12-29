// Engine: a free analysis board with Stockfish running on every position.
import { Chess, validateFen } from '../../vendor/chess/chess.js';
import { loadSavedAnalysis, saveAnalysis } from '../store.js';
import { readPgn } from '../pgn.js';
import { h, legalMap, tryMove, lineToSan, clamp, select, toggle, toast, copyText, START, fromUci } from '../util.js';
import { moveList, navButtons, stepKeys, evalText, scoreKey, focusKept } from '../ui.js';
import { analysisEngine, whiteScore } from '../engine.js';
import { openingName } from '../../data/openings.js';
import { playFrom, endsGame } from './play.js';

const opts = { on: true, lines: 3, depth: 18, arrows: true };
let panel, stage, start = START, moves = [], ply = 0, stopKeys, side = 'w', active = false, els = {}, run = 0, error = '';

function gameAt(p) {
  const c = new Chess(start);
  for (const m of moves.slice(0, p)) c.move(m.san);
  return c;
}

/** Puts a position, or a whole game at one of its moves, on the analysis board. */
export function loadAnalysis(fen, sans = [], at = 0, from = 'w') {
  const c = new Chess(fen);
  moves = sans.map((s) => c.move(s));
  start = fen;
  ply = clamp(at, 0, moves.length);
  side = from;
  keep();
}
const keep = () => saveAnalysis({ start, sans: moves.map((m) => m.san), ply, side });

function go(p) { ply = clamp(p, 0, moves.length); render(); }

function onMove(move) {
  const c = gameAt(ply), m = tryMove(c, move);
  if (!m) return;
  // Playing the move already on the list just steps forward.
  if (moves[ply]?.san !== m.san) moves = [...moves.slice(0, ply), m];
  ply++;
  render(true);
}

function render(sound) {
  const c = gameAt(ply), last = moves[ply - 1];
  stage.board.set({ fen: c.fen(), last: last && [last.from, last.to], check: c.inCheck(), legal: legalMap(c), onMove, sound });
  keep();
  els.fen.value = c.fen();
  els.opening.textContent = (start === START && openingName(moves.slice(0, ply).map((m) => m.san))) || (start === START && !ply ? 'Starting position' : `${c.turn() === 'w' ? 'White' : 'Black'} to move`);
  focusKept(els.moves, () => els.moves.replaceChildren(moves.length ? moveList({ moves, ply, onSelect: go, startFen: start }) : h('p.muted', 'Play moves for either side, or paste a game below.'),
    navButtons(ply, moves.length, go)));
  analyse(c);
}

async function analyse(c) {
  const id = ++run, fen = c.fen();
  const engine = analysisEngine();
  engine.stop();
  stage.showEval(opts.on);
  els.lines.replaceChildren();
  stage.board.setArrows([]);
  if (!opts.on) { els.eval.textContent = 'Off'; els.depth.textContent = 'Turn the engine on to see its view.'; return; }
  if (c.isGameOver()) {
    const s = c.isCheckmate() ? { mate: 0, winner: c.turn() === 'w' ? 'b' : 'w' } : { cp: 0 };
    stage.setEval(s);
    els.eval.textContent = c.isCheckmate() ? (s.winner === 'w' ? '1–0' : '0–1') : '½–½';
    els.depth.textContent = c.isCheckmate() ? 'Checkmate' : 'Draw';
    return;
  }
  els.eval.textContent = '…';
  els.depth.textContent = 'Starting Stockfish';
  let frame;
  const paint = (lines) => {
    if (id !== run || !active) return;
    const top = whiteScore(lines[0], fen);
    stage.setEval(top);
    els.eval.textContent = evalText(top);
    els.depth.textContent = `Depth ${lines[0].depth} of ${opts.depth}`;
    // Update the rows in place: replacing them would swallow clicks while the engine thinks.
    lines.forEach((l, i) => {
      const row = els.lines.children[i] || els.lines.appendChild(h('button', { title: 'Play this move', onclick: (e) => onMove(fromUci(e.currentTarget.dataset.uci)) }, h('b'), h('span')));
      row.dataset.uci = l.pv[0];
      row.firstChild.textContent = evalText(whiteScore(l, fen));
      row.lastChild.textContent = lineToSan(Chess, fen, l.pv, 14);
    });
    if (opts.arrows) {
      stage.board.setArrows(lines.slice(0, 3).map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: ['#4fae63', '#4f93d8', '#d9d3c6'][i], w: [1.15, 0.95, 0.75][i] })).reverse());
    }
  };
  try {
    const res = await engine.analyze(fen, { depth: opts.depth, multipv: opts.lines, onInfo: (lines) => { cancelAnimationFrame(frame); const copy = lines.slice(); frame = requestAnimationFrame(() => paint(copy)); } });
    cancelAnimationFrame(frame);
    if (!res.cancelled && res.lines.length) paint(res.lines);
  } catch {
    if (id === run && active) { els.eval.textContent = '–'; els.depth.textContent = 'Stockfish could not load. Serve the folder over http:// and reload.'; }
  }
}

function importText() {
  const text = els.input.value.trim();
  if (!text) return;
  error = '';
  if (/^\s*([pnbrqkPNBRQK1-8]+\/){7}/.test(text)) {
    const fen = text.split(/\s+/).length === 4 ? text + ' 0 1' : text;
    const v = validateFen(fen);
    if (!v.ok) error = `That FEN is not valid: ${v.error.replace(/^Invalid FEN: /, '')}.`;
    else loadAnalysis(fen);
  } else {
    try {
      const g = readPgn(text);
      loadAnalysis(g.start, g.sans, g.sans.length);
    } catch { error = 'That could not be read as a FEN position or a PGN game. Check that the moves are complete.'; }
  }
  if (error) { els.error.textContent = error; return; }
  stage.board.orient('w');
  build();
  toast('Position loaded');
}

function build() {
  els = {
    eval: h('div.big-eval', '…'), depth: h('p.muted'), lines: h('div.lines'), opening: h('p'), moves: h('div.stack'),
    fen: h('input', { readonly: true, onfocus: (e) => e.target.select() }), error: h('p', { role: 'alert', style: { color: 'var(--bad)' } }),
    input: h('textarea', { placeholder: 'Paste a FEN position or a PGN game', spellcheck: 'false' }),
  };
  panel.replaceChildren(h('div.scroll', h('h1.sr-only', 'Engine'),
    h('div', h('div.row.between', els.eval, h('div', { style: { 'text-align': 'right' } }, els.opening, els.depth))),
    h('div', els.lines, scoreKey()),
    els.moves,
    h('div.stack',
      toggle({ label: 'Engine on', value: opts.on, onchange: (v) => { opts.on = v; render(); } }),
      toggle({ label: 'Show best moves as arrows', value: opts.arrows, onchange: (v) => { opts.arrows = v; render(); } }),
      h('div.row', { style: { 'flex-wrap': 'nowrap' } },
        select({ label: 'Lines', options: [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]), value: String(opts.lines), onchange: (v) => { opts.lines = +v; render(); } }),
        select({ label: 'Depth', options: [['12', '12, quick'], ['18', '18, standard'], ['24', '24, deep'], ['40', '40, keep going']], value: String(opts.depth), onchange: (v) => { opts.depth = +v; render(); } }))),
    h('div.stack',
      h('label.field', h('span', 'Load a position or game'), els.input), els.error,
      h('div.row', h('button.btn.grow', { onclick: importText }, 'Load'), h('button.btn.grow', { onclick: () => { loadAnalysis(START); stage.board.orient('w'); render(); } }, 'Starting position'))),
    h('div.stack',
      h('label.field', h('span', 'Current position (FEN)'), els.fen),
      h('div.row', h('button.btn.grow', { onclick: () => copyText(els.fen.value, 'FEN copied') }, 'Copy FEN'),
        h('button.btn.grow', { onclick: () => copyText(`${location.href.split('#')[0]}#/engine/${encodeURIComponent(els.fen.value)}`, 'Link copied') }, 'Copy link'),
        h('button.btn.grow', { onclick: (e) => { const c = gameAt(ply); if (c.isGameOver()) return toast('This game is already over.'); endsGame(e, () => { playFrom(c.fen()); location.hash = '#/play'; }); } }, 'Play from here')))));
  render();
}

export const engine = {
  title: 'Engine',
  enter(p, s, [fen]) {
    panel = p;
    stage = s;
    active = true;
    if (fen && validateFen(fen).ok) { loadAnalysis(fen); window.history.replaceState(null, '', '#/engine'); }
    else if (!moves.length && start === START) {
      const a = loadSavedAnalysis();
      try { if (a) loadAnalysis(a.start, a.sans, a.ply, a.side); } catch { loadAnalysis(START); }
    }
    stage.board.orient(side === 'b' ? 'b' : 'w');
    build();
    stopKeys = stepKeys((d) => go(ply + d));
  },
  leave() { active = false; run++; analysisEngine().stop(); stopKeys?.(); },
};
