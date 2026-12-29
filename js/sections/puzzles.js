// Puzzles: real positions from Lichess games, matched to the player's level.
import { Chess } from '../../vendor/chess/chess.js';
import { profile, saveProfile, settings } from '../store.js';
import { h, choice, formatClock, legalMap, tryMove, fromUci, uci, sleep, clamp } from '../util.js';
import { sounds } from '../sound.js';
import { loadAnalysis } from './engine.js';

const THEMES = [['', 'Any theme'], ['mateIn1', 'Mate in 1'], ['mateIn2', 'Mate in 2'], ['fork', 'Forks'], ['pin', 'Pins'], ['skewer', 'Skewers'],
  ['discoveredAttack', 'Discovered attacks'], ['hangingPiece', 'Hanging pieces'], ['backRankMate', 'Back-rank mates'], ['sacrifice', 'Sacrifices'], ['deflection', 'Deflection'], ['promotion', 'Promotion'], ['endgame', 'Endgames']];
const LEVELS = [['auto', 'Matched to my rating'], ['missed', 'Ones I missed'], ['0-900', 'Easy'], ['900-1500', 'Medium'], ['1500-2100', 'Hard'], ['2100-9999', 'Very hard']];

const MODES = [['practice', 'Practice'], ['rush', '3 minutes'], ['survival', 'Three misses']];
const RUSH = 3 * 60000, LIVES = 3;

let all, panel, stage, cur, chess, step, state, ticket = {}, failed, hinted, lastMove, change, mode = 'practice', run = null, clock;
const mem = (profile.puzzles = { seen: [], missed: [], theme: '', level: 'auto', streak: 0, ...profile.puzzles });
const forget = (list, id) => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); };
const missed = (id) => { forget(mem.missed, id); mem.missed.push(id); };

async function load() {
  if (all) return all;
  const res = await fetch(new URL('../../data/puzzles.json', import.meta.url));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (all = (await res.json()).map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') })));
}

function choose() {
  const { seen, theme, level } = mem;
  if (run) {
    const near = (p) => Math.abs(p.rating - run.target);
    return all.filter((p) => !run.used.has(p.id)).sort((a, b) => near(a) - near(b))[Math.floor(Math.random() * 6)];
  }
  if (level === 'missed') {
    const pool = all.filter((p) => mem.missed.includes(p.id) && (!theme || p.themes.includes(theme)));
    return pool.find((p) => p.id !== cur?.id) || pool[0] || null;
  }
  let pool = all.filter((p) => !theme || p.themes.includes(theme));
  if (level !== 'auto') { const [lo, hi] = level.split('-').map(Number); pool = pool.filter((p) => p.rating >= lo && p.rating < hi); }
  if (!pool.length) return null;
  const fresh = pool.filter((p) => !seen.includes(p.id));
  if (fresh.length) pool = fresh; else for (const p of pool) forget(seen, p.id);
  if (level === 'auto') pool = pool.sort((a, b) => Math.abs(a.rating - profile.puzzleRating) - Math.abs(b.rating - profile.puzzleRating)).slice(0, 15);
  return pool[Math.floor(Math.random() * pool.length)];
}

async function next() {
  const mine = (ticket = {});
  cur = choose();
  change = null;
  if (!cur) { state = 'none'; return render(); }
  if (run) run.used.add(cur.id);
  else { forget(mem.seen, cur.id); mem.seen.push(cur.id); saveProfile(); }
  chess = new Chess(cur.fen);
  step = 0;
  failed = hinted = false;
  lastMove = null;
  state = 'intro';
  stage.board.orient(chess.turn() === 'w' ? 'b' : 'w');
  stage.board.set({ fen: chess.fen() });
  render();
  await sleep(run ? 300 : 650);
  if (mine !== ticket) return;
  reply();
}

// ── Timed runs ──────────────────────────────────────────────────────────────
function startRun() {
  run = { kind: mode, solved: 0, target: 500, used: new Set(), misses: [], end: mode === 'rush' ? performance.now() + RUSH : null };
  clearInterval(clock);
  if (run.end) clock = setInterval(() => { if (performance.now() >= run.end) endRun(); else drawRunClock(); }, 200);
  next();
}
function endRun() {
  clearInterval(clock);
  ticket = {};
  run.best = profile.runs[run.kind] || 0;
  if (run.solved > run.best) profile.runs[run.kind] = run.solved;
  saveProfile();
  state = 'over';
  sounds.end();
  stage.board.set({ fen: chess.fen(), last: lastMove });
  render();
}
/** Counts a finished puzzle in a run and moves straight on. */
async function advance(ok) {
  if (ok) { run.solved++; run.target += 60; } else { run.misses.push(cur.id); missed(cur.id); saveProfile(); }
  render();
  const mine = ticket;
  await sleep(ok ? 450 : 900);
  if (mine !== ticket) return;
  if (run.misses.length >= LIVES) endRun(); else next();
}
function stopRun() { clearInterval(clock); run = null; }
function drawRunClock() { const el = panel.querySelector('.run-time'); if (el) el.textContent = formatClock(run.end - performance.now()); }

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
    if (!failed) { failed = true; if (!run) score(false); }
    state = 'wrong';
    sounds.bad();
    const mine = ticket;
    stage.board.set({ fen: probe.fen(), last: [m.from, m.to], marks: [{ sq: m.to, color: '#d23b22' }] });
    if (run) return advance(false);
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
    if (!failed && !run) score(true);
    show(true);
    sounds.good();
    return run ? advance(true) : render();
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
  if (ok && !hinted) { p.bestStreak = Math.max(p.bestStreak, ++mem.streak); forget(mem.missed, cur.id); }
  else { mem.streak = 0; if (!ok) missed(cur.id); }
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
    none: mem.level === 'missed' ? ['', 'Nothing left to retry', 'Puzzles you miss are kept here until you solve them first time.'] : ['', 'No puzzles match', 'Pick another theme or level.'],
    ready: ['', mode === 'rush' ? 'Three minutes' : 'Three misses', mode === 'rush' ? 'Solve as many as you can. They get harder as you go, and the third miss ends the run early.' : 'No clock. They get harder as you go, and the third miss ends the run.'],
    over: ['', run && `${run.solved} solved`, run && (run.solved > run.best ? `Your best yet${run.best ? `, up from ${run.best}` : ''}.` : run.best ? `Your best is ${run.best}.` : 'Every miss is kept, so you can go back over them.')],
    intro: ['', `${you} to move next`, 'Watch the last move first.'],
    play: note === 'wrong' ? ['bad', 'Not that one', 'The position is back. Try something else.'] : ['', `${you} to move`, mateIn && mem.theme.startsWith('mate') ? `Checkmate in ${mateIn.slice(-1)}.` : 'Find the best move.'],
    wrong: ['bad', 'Not that one', ''],
    wait: ['good', 'Correct', 'Keep going.'],
    solved: ['good', failed ? 'Solved after a miss' : 'Solved', describe(cur)],
    showing: ['', 'Playing the solution', ''],
    shown: ['', 'That was the solution', describe(cur)],
  }[state];
  if (title) stage.board.say(`${title}. ${text}`);
  const done = ['solved', 'shown', 'none'].includes(state);
  const modes = choice({ label: 'Mode', options: MODES, value: mode, onchange: setMode });
  if (mode !== 'practice') return renderRun(modes, kind, title, text);
  const pickers = h('div.stack', modes,
    field('Theme', THEMES, mem.theme, (v) => { mem.theme = v; next(); }),
    field('Difficulty', LEVELS.map(([v, l]) => [v, v === 'missed' ? `${l} (${mem.missed.length})` : l]), mem.level, (v) => { mem.level = v; next(); }));
  panel.replaceChildren(
    h('div.scroll',
      h('h1', 'Puzzles'),
      h('div.feedback' + (kind ? `.${kind}` : ''), { role: 'status' }, h('p.status', title), h('p.muted', text)),
      h('dl.figures',
        h('div', h('dt', 'Puzzle rating'), h('dd', String(profile.puzzleRating), change ? h('small', ` ${change > 0 ? '+' : '−'}${Math.abs(change)}`) : null)),
        h('div', h('dt', 'Streak'), h('dd', String(mem.streak), profile.bestStreak ? h('small', ` best ${profile.bestStreak}`) : null)),
        h('div', h('dt', 'Solved'), h('dd', String(profile.puzzlesSolved)))),
      pickers),
    h('div.foot', done
      ? [h('button.btn.primary', { onclick: next }, 'Next puzzle'), cur && state !== 'none' && h('button.btn', { onclick: () => { const sans = chess.history(); loadAnalysis(cur.fen, sans, sans.length, stage.board.side); location.hash = '#/engine'; } }, 'Analyse')]
      : [h('button.btn.grow', { onclick: hint, disabled: state !== 'play' }, 'Hint'), h('button.btn.grow', { onclick: solution, disabled: state !== 'play' }, 'Show solution'), h('button.btn.grow', { onclick: next }, 'Skip')]));
  if (done) panel.querySelector('.primary')?.focus({ preventScroll: true });
}

function setMode(m) {
  mode = m;
  stopRun();
  ticket = {};
  if (m === 'practice') return next();
  state = 'ready';
  cur = null;
  stage.board.set({});
  render();
}
function renderRun(modes, kind, title, text) {
  const live = !['ready', 'over'].includes(state), misses = run?.misses.length || 0;
  const again = () => { mem.level = 'missed'; mem.theme = ''; setMode('practice'); };
  panel.replaceChildren(
    h('div.scroll', h('h1', 'Puzzles'),
      h('div.feedback' + (kind ? `.${kind}` : ''), { role: 'status' }, h('p.status', title), h('p.muted', text)),
      live && h('dl.figures',
        run.end && h('div', h('dt', 'Time left'), h('dd.run-time', formatClock(run.end - performance.now()))),
        h('div', h('dt', 'Solved'), h('dd', String(run.solved))),
        h('div', h('dt', 'Misses left'), h('dd', String(LIVES - misses)))),
      state === 'over' && misses > 0 && h('div', h('button.link', { onclick: again }, 'Practise the ones you missed')),
      !live && modes),
    h('div.foot', live ? h('button.btn.grow', { onclick: endRun }, 'End run') : h('button.btn.primary', { onclick: startRun }, state === 'over' ? 'Go again' : 'Start')));
  if (state === 'over') panel.querySelector('.primary').focus({ preventScroll: true });
}

function field(label, options, value, onchange) {
  return h('label.field', h('span', label), h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
}
function describe(p) {
  if (!p) return '';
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
    if (mine === ticket) setMode(mode);
  },
  leave() { ticket = {}; stopRun(); },
};
