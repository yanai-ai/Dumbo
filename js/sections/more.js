// More: games and stats, openings, board editor and two-player mode.
import { Chess, validateFen } from '../../vendor/chess/chess.js';
import { games, profile, settings, clearAll, saveGame, exportAll, importAll } from '../store.js';
import { readPgn } from '../pgn.js';
import { h, svg, choice, toggle, toast, clamp, placement, legalMap, tryMove, START, SQUARES, NAMES, sleep, download } from '../util.js';
import { backLink, moveList, navButtons, stepKeys, focusKept } from '../ui.js';
import { openingList, findOpening, openingName, continuations } from '../../data/openings.js';
import { reviewView, toPgn } from './review.js';
import { flatPiece } from '../board/flat.js';
import { playFrom, endsGame, startLocalGame, timePicker, playSetup, keepSetup } from './play.js';
import { analysisEngine } from '../engine.js';

let panel, stage, cleanup = [], token = {};

const fill = (...kids) => panel.replaceChildren(...kids.filter(Boolean));

function menu() {
  stage.board.orient('w');
  stage.board.set({});
  const items = [
    ['games', 'Games and stats', games.length ? `${games.length} saved. Replay, review or export them.` : 'Finished games are saved here to replay and review.'],
    ['openings', 'Openings', `${openingList.length} named openings to step through.`],
    ['editor', 'Board editor', 'Set up any position, then play or analyse it.'],
    ['two-players', 'Two players', 'Pass and play on this device.'],
  ];
  fill(h('div.scroll', h('h1', 'More'),
    h('ul.list.more-list', items.map(([id, t, d]) => h('li', h('a', { href: `#/more/${id}` }, h('strong', t), h('small', d)))))));
}

// ── Games and stats ─────────────────────────────────────────────────────────
const outcome = (g) => (!g.you || g.result === '*' ? null : g.result === '1/2-1/2' ? 'Draw' : (g.result === '1-0') === (g.you === 'w') ? 'Won' : 'Lost');
const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const score = (r) => r.replace('1/2-1/2', '½–½').replace('-', '–');

function ratingChart(list) {
  const pts = list.map((g) => g.after);
  const lo = Math.floor((Math.min(...pts) - 20) / 50) * 50, hi = Math.ceil((Math.max(...pts) + 20) / 50) * 50;
  const W = 340, H = 130, L = 40;
  const x = (i) => L + (i / (pts.length - 1)) * (W - L - 8), y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16);
  const text = (v) => svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 13 }, String(v));
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Estimated rating over your last ${pts.length} rated games, from ${pts[0]} to ${pts.at(-1)}`, style: 'width:100%;display:block' },
    ...[lo, hi].map((v) => svg('line', { x1: L, x2: W, y1: y(v), y2: y(v), stroke: 'var(--line)' })), text(lo), text(hi),
    svg('polyline', { points: pts.map((v, i) => `${x(i)},${y(v)}`).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    ...pts.map((v, i) => svg('circle', { cx: x(i), cy: y(v), r: i === pts.length - 1 ? 4 : 7, fill: i === pts.length - 1 ? 'var(--accent)' : 'transparent' }, svg('title', {}, `${v} on ${day(list[i].date)}`))));
  return el;
}

function gamesView() {
  stage.board.orient('w');
  stage.board.set({});
  const mine = games.filter((g) => g.you && !g.imported);
  const n = (o) => mine.filter((g) => outcome(g) === o).length;
  const rated = games.filter((g) => g.after).slice(0, 40).reverse();
  fill(h('div.scroll', backLink('#/more', 'More'), h('h1', 'Games and stats'),
    h('dl.figures',
      h('div', h('dt', 'Your rating'), h('dd', profile.ratedGames ? String(profile.rating) : '–')),
      h('div', h('dt', 'Won, drawn, lost'), h('dd', `${n('Won')}, ${n('Draw')}, ${n('Lost')}`)),
      h('div', h('dt', 'Puzzle rating'), h('dd', profile.puzzlesTried ? String(profile.puzzleRating) : '–'))),
    rated.length > 1 && h('section.stack', h('h3', 'Your rating over time'), ratingChart(rated)),
    games.length
      ? h('ul.list', games.map((g) => h('li', h('a', { href: `#/more/games/${g.id}` },
        h('strong', outcome(g) ? `${outcome(g)} against ${g.you === 'w' ? g.black : g.white}` : `${g.white} against ${g.black}`),
        h('span.end', g.result === '*' ? '' : score(g.result)),
        h('small', [g.imported && 'Imported', g.bot && (g.adaptive ? `Adaptive, about ${g.bot}` : `Rated ${g.bot}`), `${Math.ceil(g.moves.length / 2)} moves`, g.you && g.review?.rating?.[g.you] && `played like ${g.review.rating[g.you]}`, day(g.date)].filter(Boolean).join(', '))))))
      : h('div.stack', h('p', 'No finished games yet.'), h('div.row', h('a.btn', { href: '#/play' }, 'Play a game'))),
    importer(), backup(),
    (games.length > 0 || profile.puzzlesTried > 0) && eraser()));
}

/** Reads a chosen text file and hands its content on. */
const filePicker = (label, accept, onread) => h('label.btn.grow.file', label, h('input.sr-only', { type: 'file', accept, onchange: async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) onread(await f.text());
} }));

/** Brings in a game played on another site, so it can be reviewed here. */
function importer() {
  let you = 'w';
  const input = h('textarea', { placeholder: 'Paste the PGN of one game', spellcheck: 'false' });
  const error = h('p', { role: 'alert', style: { color: 'var(--bad)' } });
  const add = () => {
    error.textContent = '';
    try {
      const { start, sans, headers: H } = readPgn(input.value);
      const name = (v, d) => (v && v !== '?' ? v.slice(0, 40) : d), d = new Date((H.UTCDate || H.Date || '').replaceAll('.', '-'));
      const elo = { w: +H.WhiteElo || undefined, b: +H.BlackElo || undefined };
      const g = { id: `i${Date.now().toString(36)}`, date: Number.isNaN(+d) ? Date.now() : +d, start, moves: sans, white: name(H.White, 'White'), black: name(H.Black, 'Black'),
        result: /^(1-0|0-1|1\/2-1\/2)$/.test(H.Result) ? H.Result : '*', reason: '', you: you === 'n' ? null : you, bot: null, imported: true, elo };
      if (!saveGame(g)) throw new Error('full');
      location.hash = `#/more/games/${g.id}`;
    } catch (e) { error.textContent = e.message === 'full' ? 'This browser’s storage is full. Delete some games first.' : 'That could not be read as a PGN game. Copy the whole game, including its moves.'; }
  };
  return h('section.stack', h('h2', 'Review a game from another site'), h('p.muted', 'Chess.com and Lichess can both export a game as PGN.'),
    h('label.field', h('span', 'Game'), input), error,
    choice({ label: 'You played', options: [['w', 'White'], ['b', 'Black'], ['n', 'Neither']], value: you, onchange: (v) => { you = v; } }),
    h('div.row', filePicker('Open a file', '.pgn,text/plain', (text) => { input.value = text; }), h('button.btn.grow', { onclick: add }, 'Import and review')));
}

function backup() {
  const playable = (g) => { try { const c = new Chess(g.start); g.moves.forEach((m) => c.move(m)); return typeof g.id === 'string' && typeof g.result === 'string'; } catch { return false; } };
  const box = h('div.row'), stamp = new Date().toISOString().slice(0, 10);
  const buttons = () => box.replaceChildren(
    h('button.btn.grow', { onclick: () => download(`dumbo-backup-${stamp}.json`, exportAll()) }, 'Save a backup'),
    filePicker('Restore a backup', '.json,application/json', (text) => {
      box.replaceChildren(h('p', { role: 'alert' }, 'Restoring replaces the games, ratings, progress and settings in this browser with the ones in the file.'),
        h('button.btn.danger', { onclick: () => {
          try { importAll(text, playable); location.hash = '#/more/games'; location.reload(); }
          catch { toast('That file is not a Dumbo backup, or there is no room for it. Nothing was changed.'); buttons(); }
        } }, 'Replace everything'), h('button.btn', { onclick: buttons }, 'Keep what I have'));
    }),
    games.length > 0 ? h('button.btn.grow', { onclick: () => download(`dumbo-games-${stamp}.pgn`, games.map(toPgn).join('\n\n')) }, 'Download all games') : '');
  buttons();
  return h('section.stack', h('h2', 'Keep your data safe'), h('p.muted', 'Everything is saved in this browser only, and clearing its site data erases it.'), box);
}

function eraser() {
  const box = h('div.row');
  const ask = () => box.replaceChildren(h('button.link', { onclick: () => {
    box.replaceChildren(h('p', 'Delete all games, ratings, lesson progress and appearance settings from this browser? This cannot be undone.'),
      h('button.btn.danger', { onclick: () => { clearAll(); location.hash = '#/play'; location.reload(); } }, 'Delete everything'), h('button.btn', { onclick: ask }, 'Keep it'));
  } }, 'Delete all my data'));
  ask();
  return box;
}

// ── Openings ────────────────────────────────────────────────────────────────
function openingsView() {
  let line = [], ply = 0, query = '';
  stage.board.orient('w');
  const list = h('ul.list');
  const input = h('input', { type: 'search', placeholder: 'Sicilian, gambit, C50…', oninput: (e) => { query = e.target.value.toLowerCase(); rows(); } });
  const top = h('div.stack');
  const rows = () => {
    const hits = openingList.filter((o) => `${o.eco} ${o.name}`.toLowerCase().includes(query));
    list.replaceChildren(...(hits.length ? hits.map((o) => h('li', h('button.item', { onclick: () => { line = o.moves; ply = 0; step(line.length); } }, h('strong', o.name), h('span.end', o.eco)))) : [h('li', h('p', { style: { padding: '12px 0' } }, 'No opening matches that search.'))]));
  };
  let playing = {};
  /** Plays forward one move at a time so the line can be followed. */
  const step = async (target) => {
    const mine = (playing = {}), outer = token;
    while (ply < target) {
      ply++;
      draw(true);
      await sleep(settings.speed + 330);
      if (mine !== playing || outer !== token) return;
    }
  };
  const go = (p) => { playing = {}; ply = clamp(p, 0, line.length); draw(); };
  function draw(sound) {
    const c = new Chess(), played = line.slice(0, ply);
    let m;
    for (const s of played) m = c.move(s);
    stage.board.set({ fen: c.fen(), last: m && [m.from, m.to], check: c.inCheck(), legal: legalMap(c), sound,
      onMove: (mv) => { const r = tryMove(c, mv); if (r) { playing = {}; if (line[ply] !== r.san) line = [...played, r.san]; ply++; draw(true); } } });
    const o = findOpening(played), next = continuations(played);
    focusKept(top, () => top.replaceChildren(
      h('h2', o ? o.name : ply ? 'Not a named opening here' : 'Starting position'),
      h('p.muted', { style: { 'min-height': '3em' } }, o && o.moves.length === ply ? o.idea : o ? `${ply - o.moves.length} ${ply - o.moves.length === 1 ? 'move' : 'moves'} past the named position.` : 'Play a move, or pick an opening from the list.'),
      line.length ? moveList({ moves: line.map((san) => ({ san })), ply, onSelect: go }) : '',
      line.length ? navButtons(ply, line.length, go) : '',
      next.size ? h('div.choice', h('h3', { style: { 'margin-bottom': '8px' } }, 'Known next moves'), h('div.choice-row', [...next].map(([san, os]) =>
        h('button.btn', { title: os.map((x) => x.name).join(', '), onclick: () => { playing = {}; line = [...played, san]; ply++; draw(true); } }, san)))) : ''));
  }
  rows();
  draw();
  fill(h('div.scroll', backLink('#/more', 'More'), h('h1', 'Openings'), top, h('label.field', h('span', 'Find an opening'), input), list),
    h('div.foot', h('button.btn.grow', { onclick: (e) => { const c = new Chess(); line.slice(0, ply).forEach((s) => c.move(s)); if (c.isGameOver()) return toast('This position is already checkmate.'); endsGame(e, () => { playFrom(c.fen()); location.hash = '#/play'; }); } }, 'Play from here')));
  cleanup.push(stepKeys((d) => go(ply + d)));
}

// ── Board editor ────────────────────────────────────────────────────────────
let edited = START;
function editorView() {
  let pos = placement(edited), [, turn, castling] = edited.split(' '), tool = 'wq';
  stage.board.orient('w');
  const fenOf = () => {
    let out = '', gap = 0;
    SQUARES.forEach((sq, i) => {
      const p = pos[sq];
      if (p) { out += (gap || '') + (p[0] === 'w' ? p[1].toUpperCase() : p[1]); gap = 0; } else gap++;
      if (i % 8 === 7) { out += (gap || '') + (i < 63 ? '/' : ''); gap = 0; }
    });
    const ok = { K: ['e1', 'wk', 'h1', 'wr'], Q: ['e1', 'wk', 'a1', 'wr'], k: ['e8', 'bk', 'h8', 'br'], q: ['e8', 'bk', 'a8', 'br'] };
    const rights = [...'KQkq'].filter((r) => castling.includes(r) && pos[ok[r][0]] === ok[r][1] && pos[ok[r][2]] === ok[r][3]).join('') || '-';
    return `${out} ${turn} ${rights} - 0 1`;
  };
  const problem = (fen) => {
    const kings = (c) => Object.values(pos).filter((p) => p === c + 'k').length;
    if (kings('w') !== 1 || kings('b') !== 1) return 'Each side needs exactly one king.';
    const v = validateFen(fen);
    if (!v.ok) return /pawn/i.test(v.error) ? 'Pawns cannot stand on the first or last rank.' : v.error;
    const c = new Chess(fen), waiting = turn === 'w' ? 'b' : 'w';
    if (c.isAttacked(c.findPiece({ type: 'k', color: waiting })[0], turn)) return `${turn === 'w' ? 'Black' : 'White'} is in check, so it must be ${turn === 'w' ? 'Black' : 'White'}’s move.`;
    if (c.isGameOver()) return 'The game is already over in this position.';
    return '';
  };
  const redraw = () => {
    edited = fenOf();
    const bad = problem(edited);
    stage.board.set({ fen: edited, onSquare: (sq) => { if (!tool || pos[sq] === tool) delete pos[sq]; else pos[sq] = tool; redraw(); } });
    const tile = (p) => h('button', { 'aria-pressed': String(tool === p), 'aria-label': `${p[0] === 'w' ? 'White' : 'Black'} ${NAMES[p[1]]}`, onclick: () => { tool = p; redraw(); } }, flatPiece(p));
    const setAll = (fen) => { pos = placement(fen); [, turn, castling] = fen.split(' '); redraw(); };
    fill(h('div.scroll', backLink('#/more', 'More'), h('h1', 'Board editor'),
      h('p.muted', 'Choose a piece, then select squares to place it. Select the same piece on the board again to remove it.'),
      h('div.stack', h('div.palette', [...'kqrbnp'].map((t) => tile('w' + t)), [...'kqrbnp'].map((t) => tile('b' + t))),
        h('div.row', h('button.btn.grow', { 'aria-pressed': String(!tool), style: tool ? {} : { 'border-color': 'var(--accent)', color: 'var(--accent)' }, onclick: () => { tool = null; redraw(); } }, 'Erase'),
          h('button.btn.grow', { onclick: () => setAll('8/8/8/8/8/8/8/8 w - - 0 1') }, 'Clear'), h('button.btn.grow', { onclick: () => setAll(START) }, 'Reset'))),
      choice({ label: 'To move', options: [['w', 'White'], ['b', 'Black']], value: turn, onchange: (v) => { turn = v; redraw(); } }),
      h('div', h('h3', 'Castling still allowed'), [['K', 'White kingside'], ['Q', 'White queenside'], ['k', 'Black kingside'], ['q', 'Black queenside']].map(([r, t]) =>
        toggle({ label: t, value: castling.includes(r), onchange: (v) => { castling = v ? castling.replace('-', '') + r : castling.replace(r, '') || '-'; redraw(); } }))),
      h('label.field', h('span', 'FEN'), h('input', { value: edited, spellcheck: 'false', onchange: (e) => { const v = validateFen(e.target.value.trim()); if (v.ok) setAll(e.target.value.trim()); else { toast('That FEN is not valid.'); redraw(); } } }))),
    h('div.foot', bad && h('p', { role: 'status', style: { width: '100%' } }, bad),
      h('button.btn.primary', { disabled: !!bad, onclick: (e) => endsGame(e, () => { playFrom(edited); location.hash = '#/play'; }) }, 'Play this position'),
      h('button.btn.grow', { disabled: !!bad, onclick: () => { location.hash = `#/engine/${encodeURIComponent(edited)}`; } }, 'Analyse')));
  };
  redraw();
}

// ── Two players ─────────────────────────────────────────────────────────────
function twoPlayers() {
  stage.board.orient('w');
  stage.board.set({});
  const name = (label, key) => h('label.field', h('span', label), h('input', { value: playSetup[key], maxlength: 24, onchange: (e) => keepSetup({ [key]: e.target.value.trim() }) }));
  const draw = () => fill(h('div.scroll', backLink('#/more', 'More'), h('h1', 'Two players'), h('p.muted', 'Take turns on this device.'),
    name('White', 'p1'), name('Black', 'p2'), timePicker(draw),
    toggle({ label: 'Turn the board after each move', value: playSetup.flip, onchange: (flip) => keepSetup({ flip }) })),
  h('div.foot', h('button.btn.primary', { onclick: (e) => endsGame(e, () => { startLocalGame(); location.hash = '#/play'; }) }, 'Start game')));
  draw();
}

export const more = {
  title: 'More',
  enter(p, s, [page, id]) {
    panel = p;
    stage = s;
    token = {};
    ({ games: () => (id ? cleanup.push(reviewView(id, panel, stage)) : gamesView()), openings: openingsView, editor: editorView, 'two-players': twoPlayers }[page] || menu)();
  },
  leave() { token = {}; analysisEngine().stop(); cleanup.forEach((f) => f()); cleanup = []; },
};
