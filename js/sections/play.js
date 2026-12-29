// Play: set up a game, play it (against the bot or a second person) and finish it.
import { Chess } from '../../vendor/chess/chess.js';
import { settings, profile, saveProfile, saveGame, updateRating, loadCurrent, saveCurrent } from '../store.js';
import { h, choice, toast, sleep, clamp, legalMap, tryMove, formatClock, other, placement, premoveMap, START, VALUES, NAMES } from '../util.js';
import { moveList, navButtons, stepKeys, ratingDial } from '../ui.js';
import { botEngine, analysisEngine } from '../engine.js';
import { chooseMove, adaptiveRating, describeRating, PERSONALITIES } from '../bot.js';
import { flatPiece } from '../board/flat.js';
import { sounds } from '../sound.js';
import { openingName } from '../../data/openings.js';

const TIMES = [['none', 'No clock'], ['1+0', '1 min'], ['3+2', '3 + 2'], ['5+0', '5 min'], ['10+0', '10 min'], ['15+10', '15 + 10'], ['30+0', '30 min'], ['custom', 'Custom']];
const LEVELS = [[300, 'New to chess'], [700, 'Casual player'], [1200, 'Club player']];

const setup = Object.assign(
  { mode: 'fixed', rating: 500, personality: 'dumbo', color: 'w', time: 'none', minutes: 20, increment: 5, flip: true, p1: 'White', p2: 'Black' },
  profile.setup);
const keep = (patch) => { Object.assign(setup, patch); profile.setup = { ...setup }; saveProfile(); };

let panel, stage, match = null, chess = null, ply = 0, timer, job = {}, stopKeys, startFen = START, hintArrow = null, confirmResign = false, premove = null;

export function parseTime(id = setup.time) {
  if (id === 'none') return null;
  const [m, inc] = id === 'custom' ? [setup.minutes, setup.increment] : id.split('+').map(Number);
  return { base: m * 60000, inc: inc * 1000 };
}

/** Time control picker shared with the two-player setup. */
export function timePicker(redraw) {
  const number = (label, key, min, max) => h('label.field', { style: { flex: 1 } }, h('span', label),
    h('input', { type: 'number', min, max, value: String(setup[key]), onchange: (e) => { const v = clamp(Math.round(+e.target.value) || min, min, max); e.target.value = v; keep({ [key]: v }); } }));
  return h('div.stack', choice({ label: 'Time', options: TIMES, value: setup.time, onchange: (time) => { keep({ time }); redraw(); } }),
    setup.time === 'custom' && h('div.row', number('Minutes each', 'minutes', 1, 180), number('Seconds added per move', 'increment', 0, 60)));
}

// ── Setup ───────────────────────────────────────────────────────────────────
function renderSetup() {
  stage.strips();
  stage.board.orient(setup.color === 'b' ? 'b' : 'w');
  stage.board.set({ fen: startFen });
  const num = h('div.rating-num', String(setup.rating)), text = h('p.rating-text.muted', describeRating(setup.rating));
  const fixed = setup.mode === 'fixed';
  const body = h('div.scroll',
    h('h1', startFen === START ? 'New game' : 'Play from this position'),
    startFen !== START && h('button.link', { onclick: () => { startFen = START; renderSetup(); } }, 'Use the normal starting position'),
    choice({ label: 'Bot strength', options: [['fixed', 'Choose a rating'], ['adaptive', 'Adaptive']], value: setup.mode, onchange: (mode) => { keep({ mode }); renderSetup(); } }),
    fixed
      ? h('div', num, text, ratingDial({ value: setup.rating, onchange: (rating) => { num.textContent = rating; text.textContent = describeRating(rating); clearTimeout(timer); timer = setTimeout(() => keep({ rating }), 250); setup.rating = rating; } }))
      : adaptiveIntro(),
    h('fieldset.choice', h('legend', 'Opponent'),
      h('div.people', Object.entries(PERSONALITIES).map(([id, p]) => h('label', { title: p.about },
        h('input', { type: 'radio', name: 'person', checked: id === setup.personality, onchange: () => { keep({ personality: id }); about.textContent = p.about; } }),
        h('span', p.name, h('small', p.style)))))),
  );
  const about = h('p.muted', { style: { 'margin-top': '-16px' } }, PERSONALITIES[setup.personality].about);
  body.append(about,
    choice({ label: 'You play', options: [['w', 'White'], ['b', 'Black'], ['r', 'Either']], value: setup.color, onchange: (color) => { keep({ color }); stage.board.orient(color === 'b' ? 'b' : 'w'); } }),
    timePicker(renderSetup));
  panel.replaceChildren(body, h('div.foot', h('button.btn.primary', { onclick: () => startBotGame() }, 'Start game')));
}

function adaptiveIntro() {
  if (!profile.seeded) {
    return h('div.stack', h('p', 'The bot will settle near your level. Where should it start?'),
      h('div.choice-row', LEVELS.map(([r, label]) => h('button.btn', { onclick: () => { profile.rating = r; profile.seeded = true; saveProfile(); renderSetup(); } }, label))),
      h('p.muted', 'It moves up or down after each game, and eases off or tries harder during one to keep it close.'));
  }
  return h('div', h('div.rating-num', String(profile.rating)),
    h('p.rating-text.muted', `Your estimated rating${profile.ratedGames ? '' : ' to start with'}. The bot begins here, then eases off or tries harder during the game to keep it close.`),
    !profile.ratedGames && h('button.link', { onclick: () => { profile.seeded = false; renderSetup(); } }, 'Change starting level'));
}

function startBotGame() {
  const human = setup.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color;
  begin({ mode: 'bot', human, personality: setup.personality, adaptive: setup.mode === 'adaptive', rating: setup.mode === 'adaptive' ? profile.rating : setup.rating, tc: parseTime() });
}
export function startLocalGame() {
  startFen = START;
  begin({ mode: 'local', human: null, tc: parseTime(), flip: setup.flip, names: { w: setup.p1 || 'White', b: setup.p2 || 'Black' } }, false);
}
export function playFrom(fen) { cancel(); match = null; saveCurrent(null); startFen = fen; }
/** Runs an action that replaces the current game, asking first if one is unfinished. */
export function endsGame(e, proceed) {
  const kept = loadCurrent(), open = match ? !match.result && history().length > 0 && match : kept?.moves?.length && !kept.result && kept;
  if (!open) return proceed();
  const box = e.currentTarget.parentElement, before = [...box.childNodes];
  const yes = h('button.btn.primary', { onclick: proceed }, 'End it and continue');
  box.replaceChildren(h('p', { role: 'alert', style: { width: '100%' } }, open.mode === 'local' ? 'This ends your unfinished two-player game.' : `This ends your unfinished game against ${PERSONALITIES[open.personality].name}.`),
    yes, h('button.btn.grow', { onclick: () => { box.replaceChildren(...before); before.find((b) => b.matches?.('button'))?.focus(); } }, 'Keep my game'));
  yes.focus();
}
export const playSetup = setup, keepSetup = keep;

// ── The game ────────────────────────────────────────────────────────────────
function begin(config, show = true) {
  cancel();
  match = { id: Date.now().toString(36), start: startFen, scores: [], used: [], assisted: false, result: null, clocks: config.tc && { w: config.tc.base, b: config.tc.base }, ...config };
  chess = new Chess(startFen);
  ply = 0;
  hintArrow = null;
  confirmResign = false;
  persist();
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (show) resume();
}

function resume() {
  stage.board.orient(match.mode === 'bot' ? match.human : match.flip && !match.result ? chess.turn() : 'w');
  clearInterval(timer);
  if (match.clocks && !match.result) { match.since = performance.now(); timer = setInterval(tick, 100); }
  render(false);
  if (botToMove()) botTurn();
}

const history = () => chess.history({ verbose: true });
const botToMove = () => match?.mode === 'bot' && !match.result && chess.turn() !== match.human;
const running = () => match?.clocks && !match.result && match.since != null;

function remaining(color) {
  let ms = match.clocks[color];
  // The clock starts with White's first move, as it does over the board.
  if (running() && chess.turn() === color && history().length) ms -= performance.now() - match.since;
  return ms;
}
function bankTime() {
  if (!running()) return;
  const c = chess.turn();
  match.clocks[c] = remaining(c);
  match.since = performance.now();
}
function tick() {
  if (!running()) return;
  const c = chess.turn();
  if (remaining(c) <= 0) {
    match.clocks[c] = 0;
    match.since = null;
    const bare = !Object.values(placement(chess.fen())).some((p) => p[0] === other(c) && p[1] !== 'k');
    return bare ? finish('1/2-1/2', 'time ran out, but only a king was left') : finish(c === 'w' ? '0-1' : '1-0', 'on time');
  }
  if (c === match.human && match.clocks.w + match.clocks.b && remaining(c) < 10000 && !match.warned) { match.warned = true; sounds.low(); }
  drawClocks();
}

function apply(move) {
  bankTime();
  const mover = chess.turn(), first = !history().length;
  const done = tryMove(chess, move);
  if (!done) return false;
  if (match.clocks) { if (!first) match.clocks[mover] += match.tc.inc; match.since = performance.now(); }
  ply = history().length;
  hintArrow = null;
  confirmResign = false;
  stage.board.say(`${mover === 'w' ? 'White' : 'Black'} plays ${done.san}`);
  if (chess.isCheckmate()) finish(mover === 'w' ? '1-0' : '0-1', 'by checkmate', true);
  else if (chess.isStalemate()) finish('1/2-1/2', 'by stalemate', true);
  else if (chess.isInsufficientMaterial()) finish('1/2-1/2', 'because neither side can checkmate', true);
  else if (chess.isThreefoldRepetition()) finish('1/2-1/2', 'by repetition', true);
  else if (chess.isDraw()) finish('1/2-1/2', 'by the fifty-move rule', true);
  else { persist(); render(true); }
  return true;
}

function humanMove(move) {
  premove = null;
  if (!apply(move)) return render(false);
  if (match.result) return;
  if (match.mode === 'bot') botTurn();
  else if (match.flip) {
    const now = match.id;
    setTimeout(() => { if (match?.id === now && !match.result && !panel.dataset.away) stage.board.orient(chess.turn()); }, settings.speed + 350);
  }
}

async function botTurn() {
  const ticket = (job = {});
  const rating = match.adaptive ? adaptiveRating(match.rating, match.scores) : match.rating;
  const t0 = performance.now();
  try {
    const { move, score } = await chooseMove(botEngine(), chess.fen(), rating, match.personality);
    if (ticket !== job) return;
    const hurry = match.clocks ? clamp(remaining(chess.turn()) / 40, 60, 1000) : 1000;
    await sleep(Math.max(0, Math.min(hurry, 350 + Math.random() * 750) - (performance.now() - t0)));
    if (ticket !== job || match.result) return;
    match.scores.push(score);
    match.used.push(rating);
    apply(move);
    if (!premove || match.result) return;
    // Let the reply land before the premove answers it.
    await sleep(settings.speed + 60);
    if (ticket === job && premove && !match.result) humanMove({ ...premove, promotion: 'q' });
  } catch (err) {
    if (ticket !== job) return;
    console.error(err);
    match.error = 'The chess engine could not load. Check your connection. If you run Dumbo yourself, serve the folder over http:// as the README explains.';
    render(false);
  }
}

function cancel() {
  job = {};
  premove = null;
  clearInterval(timer);
}

function finish(result, reason, moved = false) {
  cancel();
  bankTime();
  Object.assign(match, { result, reason, since: null });
  ply = history().length;
  const g = record();
  if (match.mode === 'bot') {
    const mine = result === '1/2-1/2' ? 0.5 : (result === '1-0') === (match.human === 'w') ? 1 : 0;
    match.outcome = mine;
    const enough = history().length >= 6 || chess.isCheckmate();
    if (!match.assisted && match.start === START && enough) {
      const faced = match.used.length ? match.used.reduce((a, b) => a + b, 0) / match.used.length : match.rating;
      match.delta = updateRating(faced, mine);
      g.delta = match.delta;
      g.after = profile.rating;
    }
  }
  if (!saveGame(g)) toast('This browser’s storage is full, so the game was not saved.');
  saveCurrent(null);
  if (stage && panel.isConnected && !panel.dataset.away) { render(moved); setTimeout(() => sounds.end(), 250); }
}

function names() {
  if (match.mode === 'local') return match.names;
  const p = PERSONALITIES[match.personality];
  return { [match.human]: 'You', [other(match.human)]: `${p.name}` };
}
function record() {
  const n = names();
  return { id: match.id, date: Date.now(), start: match.start, moves: chess.history(), white: n.w, black: n.b, result: match.result, reason: match.reason,
    you: match.human, bot: match.mode === 'bot' ? Math.round(match.rating) : null, adaptive: !!match.adaptive };
}
function persist() {
  const { since, error, warned, ...m } = match;
  saveCurrent({ ...m, moves: chess.history() });
}

async function hint() {
  const fen = chess.fen(), id = match.id;
  match.assisted = true;
  try {
    const { best } = await analysisEngine().analyze(fen, { movetime: 500 });
    if (!best || match?.id !== id || chess.fen() !== fen) return;
    hintArrow = [{ from: best.slice(0, 2), to: best.slice(2, 4) }];
    ply = history().length;
    render(false);
  } catch { toast('The engine could not load, so no hint is available.'); }
}
function takeBack() {
  cancel();
  bankTime();
  if (match.mode === 'bot') match.assisted = true;
  const n = match.mode === 'bot' && chess.turn() === match.human ? 2 : 1;
  for (let i = 0; i < n; i++) chess.undo();
  if (match.mode === 'bot') { match.scores.pop(); match.used.pop(); }
  ply = history().length;
  hintArrow = null;
  persist();
  resume();
}
function offerDraw() {
  const last = match.scores.at(-1) ?? 0;
  if (history().length >= 40 && last < 40) return finish('1/2-1/2', 'by agreement');
  toast(`${PERSONALITIES[match.personality].name} declines the draw.`);
}

// ── Drawing ─────────────────────────────────────────────────────────────────
const clockEls = {};
function drawClocks() {
  for (const c of 'wb') {
    const el = clockEls[c];
    if (!el) continue;
    const ms = remaining(c);
    el.replaceChildren(...formatClock(ms).split(/([:.])/).map((s) => (/[:.]/.test(s) ? h('i', s) : s)));
    el.classList.toggle('on', !match.result && chess.turn() === c);
    el.classList.toggle('low', ms < 20000);
  }
}

function taken(color) {
  const names = [];
  const count = (fen, c) => Object.values(placement(fen)).filter((p) => p[0] === c).reduce((m, p) => { m[p[1]] = (m[p[1]] || 0) + 1; return m; }, {});
  const foe = other(color), a = count(match.start, foe), b = count(chess.fen(), foe);
  const out = [];
  for (const t of 'qrbnp') {
    const n = (a[t] || 0) - (b[t] || 0);
    if (n < 1) continue;
    out.push(h('span.kind', Array.from({ length: n }, () => flatPiece(foe + t))));
    names.push(n > 1 ? `${n} ${NAMES[t]}s` : NAMES[t]);
  }
  const total = (c) => Object.entries(count(chess.fen(), c)).reduce((s, [t, n]) => s + VALUES[t] * n, 0);
  const lead = total(color) - total(foe);
  if (!names.length && lead <= 0) return null;
  return h('div.taken', { role: 'img', 'aria-label': `${names.length ? `Captured: ${names.join(', ')}. ` : ''}${lead > 0 ? `Ahead by ${lead}.` : ''}` }, out, lead > 0 && h('span', `+${lead}`));
}

function strip(color) {
  const n = names()[color];
  const isBot = match.mode === 'bot' && color !== match.human;
  const sub = isBot ? (match.adaptive ? `Adaptive, about ${match.used.at(-1) || match.rating}` : String(match.rating)) : match.mode === 'bot' && profile.seeded ? String(profile.rating) : '';
  clockEls[color] = match.clocks && h('div.clock');
  return [h('div.who', n, sub && h('small', sub)), taken(color), clockEls[color]];
}

function boardState() {
  const live = ply === history().length;
  const moves = history();
  let c = chess;
  if (!live) { c = new Chess(match.start); for (const m of moves.slice(0, ply)) c.move(m.san); }
  const last = moves[ply - 1];
  const myTurn = live && !match.result && (match.mode === 'local' || chess.turn() === match.human);
  return { fen: c.fen(), last: last && [last.from, last.to], check: c.inCheck(), legal: myTurn ? legalMap(chess) : null, onMove: humanMove,
    premoves: live && settings.premoves && botToMove() && !match.error ? premoveMap(c.fen(), match.human) : null, premove: live && premove ? [premove.from, premove.to] : null, onPremove: (m) => { premove = m; },
    arrows: live ? hintArrow : null };
}

function go(p) {
  ply = clamp(p, 0, history().length);
  render(false);
}

function statusText() {
  if (match.error) return match.error;
  if (match.result) {
    if (match.mode === 'local') return match.result === '1/2-1/2' ? `Draw ${match.reason}.` : `${match.names[match.result === '1-0' ? 'w' : 'b']} wins ${match.reason}.`;
    return `${match.outcome === 1 ? 'You won' : match.outcome === 0 ? 'You lost' : 'Draw'} ${match.reason}.`;
  }
  const turn = names()[chess.turn()];
  const check = chess.inCheck() ? ' Check.' : '';
  return turn === 'You' ? `Your move.${check}` : `${turn} ${match.mode === 'bot' ? 'is thinking' : 'to move'}.${check}`;
}

/** Names, captures and clocks, each beside its own side of the board. */
function drawStrips() {
  const bottom = stage.board.side;
  stage.strips(strip(other(bottom)), strip(bottom));
  if (match.clocks) drawClocks();
}

function render(sound) {
  const board = stage.board;
  board.set({ ...boardState(), sound });
  drawStrips();
  const n = history().length, over = !!match.result, opening = match.start === START && n > 0 && openingName(chess.history());
  const body = h('div.scroll', { style: { gap: '16px' } },
    h('h1.sr-only', match.mode === 'bot' ? `Game against ${PERSONALITIES[match.personality].name}` : 'Two-player game'),
    h('p.status', { role: 'status' }, statusText()),
    opening && h('p.muted.opening', opening),
    match.error && h('button.btn', { onclick: () => { match.error = null; resume(); } }, 'Try again'),
    match.delta != null && over && h('p.muted', `Your estimated rating is now ${profile.rating} (${match.delta >= 0 ? '+' : '−'}${Math.abs(match.delta)}).`),
    over && match.mode === 'bot' && match.delta == null && !match.assisted && h('p.muted', match.start === START ? 'Too short to change your rating.' : 'Games from a set position are not rated.'),
    over && match.mode === 'bot' && match.assisted && h('p.muted', 'Your rating did not change because you used a hint or took a move back.'),
    n ? moveList({ moves: history(), ply, onSelect: go, startFen: match.start }) : h('p.muted.moves-box', match.mode === 'bot' && match.human === 'b' ? 'Moves will appear here.' : `Drag a piece, or select it and then a marked square.${matchMedia('(pointer: fine)').matches ? ' Right-click and drag to draw arrows.' : ''}`),
    n > 0 && navButtons(ply, n, go));
  const btn = (label, onclick, disabled, cls = '') => h(`button.btn.grow${cls}`, { onclick, disabled }, label);
  let foot;
  if (over) {
    foot = [n > 1 && h('a.btn.primary', { href: `#/more/games/${match.id}` }, 'Review game'),
      btn('Rematch', () => { if (match.mode === 'local') begin({ ...pick(match, ['mode', 'human', 'tc', 'flip', 'names']) }); else { const { personality, adaptive, tc } = match; startFen = match.start; begin({ mode: 'bot', human: match.human, personality, adaptive, rating: adaptive ? profile.rating : match.rating, tc }); } }),
      btn('New game', () => { match = null; startFen = START; saveCurrent(null); renderSetup(); })];
  } else {
    const mine = match.mode === 'local' || chess.turn() === match.human;
    const canUndo = match.mode === 'local' ? n > 0 : n > (match.human === 'w' ? 0 : 1);
    foot = [btn('Hint', hint, !mine), btn('Take back', takeBack, !canUndo),
      match.mode === 'bot' ? btn('Offer draw', offerDraw, !mine) : btn('Agree draw', () => finish('1/2-1/2', 'by agreement')),
      // Backing out in the first few moves is a change of mind, not a loss.
      match.mode === 'bot' && n < 6 ? btn('New game', () => { cancel(); match = null; startFen = START; saveCurrent(null); renderSetup(); }) : confirmResign
        ? btn('Confirm resign', () => finish((match.mode === 'local' ? chess.turn() : match.human) === 'w' ? '0-1' : '1-0', 'by resignation'), false, '.danger')
        : btn('Resign', () => { confirmResign = true; render(false); panel.querySelector('.danger')?.focus(); }, false, '.danger')];
  }
  panel.replaceChildren(body, h(over ? 'div.foot' : 'div.foot.game', foot));
  if (over) board.say(statusText());
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

export const play = {
  title: 'Play',
  enter(p, s) {
    panel = p;
    stage = s;
    delete panel.dataset.away;
    stage.onFlip = () => { if (match) drawStrips(); };
    if (!match) {
      const saved = loadCurrent();
      if (saved?.moves && !saved.result) {
        try {
          const { moves, ...m } = saved;
          const c = new Chess(m.start);
          for (const mv of moves) c.move(mv);
          match = m;
          chess = c;
          ply = moves.length;
        } catch { saveCurrent(null); }
      }
    }
    if (match) { ply = history().length; resume(); } else renderSetup();
    stopKeys = stepKeys((d) => { if (match) go(ply + d); });
  },
  leave() {
    if (match && !match.result) { bankTime(); match.since = null; persist(); }
    cancel();
    stopKeys?.();
    panel.dataset.away = '1';
  },
};
