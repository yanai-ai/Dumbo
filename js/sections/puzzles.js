// Puzzles: real positions from Lichess games, matched to the player's level.
import { Chess } from '../../vendor/chess/chess.js';
import { profile, saveProfile, settings } from '../store.js';
import { h, legalMap, tryMove, fromUci, uci, sleep, clamp } from '../util.js';
import { sounds } from '../sound.js';

const THEMES = [['', 'Any theme'], ['mateIn1', 'Mate in 1'], ['mateIn2', 'Mate in 2'], ['fork', 'Forks'], ['pin', 'Pins'], ['skewer', 'Skewers'],
  ['discoveredAttack', 'Discovered attacks'], ['hangingPiece', 'Hanging pieces'], ['backRankMate', 'Back-rank mates'], ['sacrifice', 'Sacrifices'], ['deflection', 'Deflection'], ['promotion', 'Promotion'], ['endgame', 'Endgames']];
const LEVELS = [['auto', 'Matched to my rating'], ['0-900', 'Easy'], ['900-1500', 'Medium'], ['1500-2100', 'Hard'], ['2100-9999', 'Very hard']];

let all, panel, stage, cur, chess, step, state, streak = 0, theme = '', level = 'auto', ticket = {}, failed, hinted, lastMove, change;
const seen = [];

async function load() {
  if (all) return all;
  const res = await fetch(new URL('../../data/puzzles.json', import.meta.url));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (all = (await res.json()).map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') })));
}

function choose() {
  let pool = all.filter((p) => !theme || p.themes.includes(theme));
  if (level !== 'auto') { const [lo, hi] = level.split('-').map(Number); pool = pool.filter((p) => p.rating >= lo && p.rating < hi); }
  if (!pool.length) return null;
  const fresh = pool.filter((p) => !seen.includes(p.id));
  if (fresh.length) pool = fresh; else seen.length = 0;
  if (level === 'auto') pool = pool.sort((a, b) => Math.abs(a.rating - profile.puzzleRating) - Math.abs(b.rating - profile.puzzleRating)).slice(0, 15);
  return pool[Math.floor(Math.random() * pool.length)];
}

async function next() {
  const mine = (ticket = {});
  cur = choose();
  change = null;
  if (!cur) { state = 'none'; return render(); }
  seen.push(cur.id);
  if (seen.length > 400) seen.shift();
  chess = new Chess(cur.fen);
  step = 0;
  failed = hinted = false;
  lastMove = null;
  state = 'intro';
  stage.board.orient(chess.turn() === 'w' ? 'b' : 'w');
  stage.board.set({ fen: chess.fen() });
  render();
  await sleep(650);
  if (mine !== ticket) return;
  reply();
}

/** Plays the opponent's move from the puzzle line and hands over. */
function reply() {
  const m = chess.move(fromUci(cur.moves[step++]));
  lastMove = [m.from, m.to];
  state = 'play';
  show(true);
  render();
}

function show(sound, extra = {}) {
  stage.board.set({ fen: chess.fen(), last: lastMove, check: chess.inCheck(), legal: state === 'play' ? legalMap(chess) : null, onMove, sound, ...extra });
}

async function onMove(move) {
  const want = cur.moves[step];
  const probe = new Chess(chess.fen());
  const m = tryMove(probe, move);
  if (!m) return;
  // Any checkmate solves a mating puzzle, not only the listed one.
  if (uci(m) !== want && !probe.isCheckmate()) {
    if (!failed) { failed = true; score(false); }
    state = 'wrong';
    sounds.bad();
    const mine = ticket;
    stage.board.set({ fen: probe.fen(), last: [m.from, m.to], marks: [{ sq: m.to, color: '#d23b22' }] });
    render();
    await sleep(750);
    if (mine !== ticket) return;
    state = 'play';
    show(false);
    return render('wrong');
  }
  chess.move(move);
  lastMove = [m.from, m.to];
  step++;
  if (step >= cur.moves.length || chess.isCheckmate()) {
    state = 'solved';
    if (!failed) score(true);
    show(true);
    sounds.good();
    return render();
  }
  state = 'wait';
  show(true);
  render('right');
  const mine = ticket;
  await sleep(settings.speed + 350);
  if (mine === ticket) reply();
}

function score(ok) {
  const p = profile;
  p.puzzlesTried++;
  if (ok) p.puzzlesSolved++;
  if (ok && !hinted) p.bestStreak = Math.max(p.bestStreak, ++streak);
  else streak = 0;
  if (!(ok && hinted)) {
    const e = 1 / (1 + 10 ** ((cur.rating - p.puzzleRating) / 400));
    const before = p.puzzleRating;
    p.puzzleRating = Math.round(clamp(before + (p.puzzlesTried < 15 ? 60 : 24) * ((ok ? 1 : 0) - e), 200, 3000));
    change = p.puzzleRating - before;
  }
  saveProfile();
}

function hint() {
  hinted = true;
  const m = cur.moves[step];
  stage.board.setMarks([{ sq: m.slice(0, 2), color: settings.accent, ring: true }]);
}

async function solution() {
  if (!failed) { failed = true; score(false); }
  const mine = ticket;
  state = 'showing';
  render();
  while (step < cur.moves.length) {
    const m = chess.move(fromUci(cur.moves[step++]));
    lastMove = [m.from, m.to];
    show(true);
    await sleep(900);
    if (mine !== ticket) return;
  }
  state = 'shown';
  render();
}

function render(note) {
  const you = cur && (new Chess(cur.fen).turn() === 'w' ? 'Black' : 'White');
  const mateIn = cur?.themes.find((t) => /^mateIn\d/.test(t));
  const [kind, title, text] = {
    none: ['', 'No puzzles match', 'Pick another theme or level.'],
    intro: ['', `${you} to move next`, 'Watch the last move first.'],
    play: note === 'wrong' ? ['bad', 'Not that one', 'The position is back. Try something else.'] : ['', `${you} to move`, mateIn && theme.startsWith('mate') ? `Checkmate in ${mateIn.slice(-1)}.` : 'Find the best move.'],
    wrong: ['bad', 'Not that one', ''],
    wait: ['good', 'Correct', 'Keep going.'],
    solved: ['good', failed ? 'Solved after a miss' : 'Solved', describe(cur)],
    showing: ['', 'Playing the solution', ''],
    shown: ['', 'That was the solution', describe(cur)],
  }[state];
  if (title) stage.board.say(`${title}. ${text}`);
  const done = ['solved', 'shown', 'none'].includes(state);
  const pickers = h('div.stack',
    field('Theme', THEMES, theme, (v) => { theme = v; next(); }),
    field('Difficulty', LEVELS, level, (v) => { level = v; next(); }));
  panel.replaceChildren(
    h('div.scroll',
      h('h1', 'Puzzles'),
      h('div.feedback' + (kind ? `.${kind}` : ''), { role: 'status' }, h('p.status', title), h('p.muted', text)),
      h('dl.figures',
        h('div', h('dt', 'Puzzle rating'), h('dd', String(profile.puzzleRating), change ? h('small', ` ${change > 0 ? '+' : '−'}${Math.abs(change)}`) : null)),
        h('div', h('dt', 'Streak'), h('dd', String(streak))),
        h('div', h('dt', 'Solved'), h('dd', String(profile.puzzlesSolved)))),
      pickers),
    h('div.foot', done
      ? [h('button.btn.primary', { onclick: next }, 'Next puzzle'), cur && state !== 'none' && h('a.btn', { href: `#/engine/${encodeURIComponent(chess.fen())}` }, 'Analyse')]
      : [h('button.btn.grow', { onclick: hint, disabled: state !== 'play' }, 'Hint'), h('button.btn.grow', { onclick: solution, disabled: state !== 'play' }, 'Show solution'), h('button.btn.grow', { onclick: next }, 'Skip')]));
  if (done) panel.querySelector('.primary')?.focus({ preventScroll: true });
}

function field(label, options, value, onchange) {
  return h('label.field', h('span', label), h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
}
function describe(p) {
  const names = THEMES.filter(([id]) => id && p.themes.includes(id)).map(([, n]) => n.toLowerCase());
  return `Rated ${p.rating}.${names.length ? ` Themes: ${names.join(', ')}.` : ''}`;
}

export const puzzles = {
  title: 'Puzzles',
  async enter(p, s) {
    panel = p;
    stage = s;
    const mine = (ticket = {});
    panel.replaceChildren(h('div.scroll', h('h1', 'Puzzles'), h('p.muted', 'Loading puzzles…')));
    stage.board.set({});
    try { await load(); } catch (err) {
      if (mine !== ticket) return;
      panel.replaceChildren(h('div.scroll', h('h1', 'Puzzles'), h('p', 'The puzzle file could not be loaded. Serve the folder over http:// and check that data/puzzles.json is there.'),
        h('button.btn', { onclick: () => puzzles.enter(p, s) }, 'Try again')));
      return;
    }
    if (mine === ticket) next();
  },
  leave() { ticket = {}; },
};
