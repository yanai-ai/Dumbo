// The review screen for a finished game: a summary, then a move-by-move
// walk with explanations, better lines and a chance to try mistakes again.
import { Chess } from '../../vendor/chess/chess.js';
import { games, saveGame, deleteGame, profile, settings } from '../store.js';
import { h, icon, toast, clamp, copyText, download, legalMap, tryMove, fromUci, sleep, START } from '../util.js';
import { backLink, moveList, navButtons, stepKeys, evalGraph, evalText, tabs, badge, focusKept, scoreKey } from '../ui.js';
import { reviewGame, GRADES, KEY_GRADES, REVIEW_VERSION, whitePct } from '../review.js';
import { analysisEngine, whiteScore } from '../engine.js';
import { loadAnalysis } from './engine.js';
import { openingName } from '../../data/openings.js';
import { sounds } from '../sound.js';

const score = (r) => r.replace('1/2-1/2', '½–½').replace('-', '–');
const RETRY = ['inaccuracy', 'mistake', 'miss', 'blunder'];

export function toPgn(g) {
  const c = new Chess(g.start);
  for (const [i, m] of g.moves.entries()) {
    c.move(m);
    const r = g.review?.moves?.[i];
    if (r && KEY_GRADES.includes(r.grade)) c.setComment(`${GRADES[r.grade].name}. ${r.note}`);
  }
  const d = new Date(g.date);
  c.setHeader('Event', 'Dumbo chess');
  c.setHeader('Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`);
  c.setHeader('White', g.white);
  c.setHeader('Black', g.black);
  c.setHeader('Result', g.result);
  const pgn = c.pgn();
  return pgn.trimEnd().endsWith(g.result) ? pgn : `${pgn} ${g.result}`;
}

let autoRun = null;

/** @returns cleanup function */
export function reviewView(id, panel, stage) {
  const g = games.find((x) => x.id === id);
  if (!g) { location.hash = '#/more/games'; return () => {}; }
  const fens = [], moves = [], c0 = new Chess(g.start);
  fens.push(c0.fen());
  for (const s of g.moves) { moves.push(c0.move(s)); fens.push(c0.fen()); }

  let ply = moves.length, tab = 'summary', busy = false, alive = true, token = {}, trial = null, line = null;
  const bar = h('i'), barText = h('p', 'Starting Stockfish…');
  const review = () => (g.review?.v === REVIEW_VERSION ? g.review : null);
  const side = (k) => (k === 'w' ? g.white : g.black);
  const first = g.start.split(' '), offset = first[1] === 'b' ? 1 : 0;
  const label = (i) => `${(+first[5] || 1) + Math.floor((i + offset) / 2)}${(i + offset) % 2 ? '…' : '.'} ${moves[i].san}`;
  const owner = (i) => (moves[i].color === g.you ? 'your move' : `${side(moves[i].color)}’s move`);
  const keys = () => review().moves.map((m, i) => (KEY_GRADES.includes(m.grade) ? i + 1 : 0)).filter(Boolean);

  const go = (p) => { token = {}; trial = line = null; ply = clamp(p, 0, moves.length); if (review()) tab = 'moves'; draw(); };

  async function run() {
    busy = true;
    draw();
    try {
      const guess = profile.seeded ? profile.rating : undefined;
      const ratings = g.elo ? g.elo : g.you ? { [g.you]: g.after ?? guess, [g.you === 'w' ? 'b' : 'w']: g.bot } : {};
      const r = await reviewGame({ ...g, ratings }, analysisEngine(), (f) => {
        bar.style.width = `${f * 100}%`;
        barText.textContent = `Checked ${Math.min(moves.length, Math.round(f * fens.length))} of ${moves.length} moves`;
      }, () => !alive);
      if (!r) return;
      g.review = r;
      saveGame(g);
      if (alive) sounds.good();
    } catch (err) { console.error(err); if (alive) toast('The engine stopped, so the review could not finish. Try again.'); }
    busy = false;
    if (alive) draw();
  }

  /** Plays a line of moves out on the board, then waits. */
  async function playLine(from, ucis, title) {
    const mine = (token = {});
    trial = null;
    line = { title, sans: [] };
    const c = new Chess(from);
    show({ fen: c.fen() });
    draw(true);
    for (const u of ucis) {
      await sleep(settings.speed + 480);
      if (mine !== token || !alive) return;
      const m = tryMove(c, fromUci(u));
      if (!m) break;
      line.sans.push(m.san);
      show({ fen: c.fen(), last: [m.from, m.to], check: c.inCheck(), sound: true });
      draw(true);
    }
  }

  function startTrial() {
    token = {};
    line = null;
    trial = { state: 'ask' };
    askTrial();
    draw(true);
  }
  function askTrial() {
    const c = new Chess(fens[ply - 1]), prev = moves[ply - 2];
    show({ fen: c.fen(), last: prev && [prev.from, prev.to], check: c.inCheck(), legal: legalMap(c), onMove: tryIt });
  }
  async function tryIt(move) {
    const mine = token, c = new Chess(fens[ply - 1]), m = tryMove(c, move);
    if (!m) return;
    show({ fen: c.fen(), last: [m.from, m.to], check: c.inCheck(), sound: true });
    trial = { state: 'wait', san: m.san };
    draw(true);
    const mover = (s) => (m.color === 'w' ? whitePct(s) : 100 - whitePct(s));
    const best = review().moves[ply - 1].better?.[0] === m.from + m.to + (m.promotion || '');
    let loss = 0, after = null;
    if (!best && !c.isCheckmate()) {
      if (c.isGameOver()) after = { cp: 0 };
      else {
        try { after = whiteScore((await analysisEngine().analyze(c.fen(), { depth: 14, movetime: 700 })).lines[0], c.fen()); }
        catch { if (mine === token && alive) { toast('The engine could not check that move. Try it again.'); startTrial(); } return; }
      }
      if (mine !== token || !alive) return;
      loss = after ? mover(review().scores[ply - 1]) - mover(after) : 0;
    }
    trial = { state: best || loss < 2 ? 'best' : loss < 5 ? 'ok' : 'no', san: m.san, after };
    (loss < 5 ? sounds.good : sounds.bad)();
    draw(true);
    if (trial.state === 'no') { await sleep(1000); if (mine === token && alive && trial?.state === 'no') askTrial(); }
  }

  const show = (o) => stage.board.set(o);
  function boardForPly() {
    const m = moves[ply - 1], r = review()?.moves[ply - 1], pos = new Chess(fens[ply]);
    const G = r && GRADES[r.grade];
    const arrow = r?.better && RETRY.includes(r.grade) ? [{ from: r.better[0].slice(0, 2), to: r.better[0].slice(2, 4), color: GRADES.best.color }] : null;
    show({ fen: fens[ply], last: G ? [m.from] : m && [m.from, m.to], check: pos.inCheck(), marks: G ? [{ sq: m.to, color: G.color, badge: G.sign, ink: G.ink }] : null, arrows: arrow });
  }

  // ── Panels ────────────────────────────────────────────────────────────────
  function summary(r) {
    const count = (col, k) => r.moves.filter((m, i) => m.grade === k && moves[i].color === col).length;
    const cols = ['w', 'b'];
    const t = r.turning >= 0 ? r.moves[r.turning] : null;
    const tipSides = g.you ? [g.you] : cols;
    const few = Math.min(...cols.map((k) => r.counted[k])) < 15;
    const jump = (k, col) => { const i = r.moves.findIndex((m, j) => m.grade === k && moves[j].color === col); if (i >= 0) go(i + 1); };
    const cell = (k, col) => { const n = count(col, k); return h('td', n ? h('button.count', { 'aria-label': `${n} ${GRADES[k].name.toLowerCase()} by ${side(col)}. Go to the first.`, onclick: () => jump(k, col) }, String(n)) : h('span.zero', '0')); };
    return [
      h('table.tally', h('thead', h('tr', h('td', ''), cols.map((k) => h('th', { scope: 'col' }, side(k))))),
        h('tbody',
          h('tr.lead', h('th', { scope: 'row' }, 'Played like'), cols.map((k) => h('td.huge', r.rating[k] == null ? '–' : String(r.rating[k])))),
          h('tr.lead', h('th', { scope: 'row' }, 'Accuracy'), cols.map((k) => h('td.big', r.accuracy[k] == null ? '–' : `${r.accuracy[k].toFixed(1)}%`))))),
      h('p.muted', { style: { 'margin-top': '-8px' } }, cols.every((k) => r.rating[k] == null) ? 'The game was too short to estimate a rating.' : few ? g.you ? 'A rough guess. In a short game this leans on your current rating and the bot’s.' : 'A rough guess, because this was a short game.' : 'Estimated from accuracy in this one game, which can swing by several hundred points.'),
      evalGraph({ scores: r.scores, ply: null, marks: r.moves, onSelect: go }),
      h('div', { style: { 'margin-top': '-12px' } }, scoreKey()),
      h('section.stack', tipSides.map((k) => [h('h2', g.you ? 'What to take from this game' : `Advice for ${side(k)}`),
        t && k === tipSides[0] && h('p', `The turning point was ${owner(r.turning)} ${label(r.turning)}. `, h('button.link', { onclick: () => go(r.turning + 1) }, 'See why')),
        r.tips[k].map((tip) => h('div', h('p', tip.text), tip.href && h('a.link', { href: tip.href }, tip.link))),
        !r.tips[k].length && !t && h('p', 'A steady game with no big swings either way.')])),
      h('table.tally', h('caption', 'Moves by grade'),
        h('thead.sr-only', h('tr', h('th', 'Grade'), cols.map((k) => h('th', side(k))))),
        h('tbody', Object.entries(GRADES).map(([k, G]) => h('tr', h('th', { scope: 'row' }, badge(k), G.name), cols.map((col) => cell(k, col)))))),
      Object.keys(r.phases).length > 1 && h('table.tally', h('caption', 'Accuracy by phase'),
        h('tbody', ['opening', 'middlegame', 'endgame'].filter((p) => r.phases[p]).map((p) => h('tr', h('th', { scope: 'row' }, p[0].toUpperCase() + p.slice(1)), cols.map((k) => h('td', r.phases[p][k] ? `${r.phases[p][k].accuracy}%` : '–')))))),
    ];
  }

  function card(r) {
    if (line) {
      return h('div.card', h('p.status', line.title), h('p', { style: { 'min-height': '2.9em' } }, line.sans.join(' ') || '…'),
        h('button.link', { onclick: () => go(ply) }, 'Back to the game'));
    }
    if (trial) {
      const text = { ask: ['Find something better', `${label(ply - 1)} was played here. What would you play instead?`], wait: [`Checking ${trial.san}…`, ''],
        best: [`${trial.san} is right`, 'That is as good as Stockfish’s own choice.'], ok: [`${trial.san} is a good try`, 'Close to the best move, and better than the game.'], no: [`${trial.san} is not it`, `That leaves ${trial.after ? evalText(trial.after) : 'a worse position'}. The position is back, so try another move.`] }[trial.state];
      return h('div.card', { role: 'status' }, h('p.status', text[0]), h('p', { style: { 'min-height': '2.9em' } }, text[1]), h('button.link', { onclick: () => go(ply) }, 'Back to the game'));
    }
    if (!ply) return h('div.card', { role: 'status' }, h('p.status', 'Start of the game'), h('p', 'Step forward with the arrow keys, or jump between key moments.'));
    const m = r.moves[ply - 1], G = GRADES[m.grade];
    return h('div.card', { role: 'status' },
      h('p.status.graded', badge(m.grade), h('span', `${moves[ply - 1].san} ${G.phrase}`), h('span.score', evalText(r.scores[ply]))),
      h('p', { style: { 'min-height': '4.35em' } }, m.note),
      RETRY.includes(m.grade) && h('div.row',
        h('button.btn.grow', { onclick: startTrial }, 'Try again'),
        m.better && h('button.btn.grow', { onclick: () => playLine(fens[ply - 1], m.better, 'The better line') }, 'Better line'),
        m.reply && m.grade !== 'miss' && h('button.btn.grow', { onclick: () => playLine(fens[ply], m.reply, 'How it is punished') }, 'Why it fails')));
  }

  function draw(keepBoard) {
    const r = review();
    if (!keepBoard) boardForPly();
    stage.showEval(!!r);
    if (r) stage.setEval(r.scores[trial ? ply - 1 : ply]);
    const opening = g.start === START && openingName(g.moves);
    const head = [backLink('#/more/games', 'All games'),
      h('div', h('h1', `${g.white} against ${g.black}`), h('p.muted', `${g.result === '*' ? 'Unfinished' : score(g.result)}${g.reason ? `, ${g.reason}` : ''}.${opening ? ` ${opening}.` : ''}`))];
    let body, foot;
    if (!r) {
      body = [busy ? h('div.stack', { role: 'status' }, h('p.status', 'Reviewing your game'), h('div.progress', bar), barText)
        : h('p', moves.length > 1 ? 'The review grades every move, explains the turning points and estimates the rating each side played like.' : 'This game is too short to review.'),
      moveList({ moves, ply, onSelect: go, startFen: g.start }), navButtons(ply, moves.length, go)];
      foot = [h('button.btn.primary', { onclick: run, disabled: busy || moves.length < 2 }, busy ? 'Reviewing…' : 'Review game')];
    } else {
      const k = keys(), next = k.find((p) => p > (tab === 'summary' ? 0 : ply));
      body = [tabs([['summary', 'Summary'], ['moves', 'Move by move']], tab, (t) => { if (t === 'summary') { token = {}; trial = line = null; boardForPly(); } tab = t; if (t === 'moves' && ply === moves.length) ply = 0; draw(); }),
        ...(tab === 'summary' ? summary(r) : [card(r),
          evalGraph({ scores: r.scores, ply, marks: r.moves, onSelect: go }),
          moveList({ moves: moves.map((x, i) => ({ san: x.san, grade: r.moves[i].grade })), ply, onSelect: go, startFen: g.start }),
          navButtons(ply, moves.length, go)])];
      foot = [k.length > 0 && h('button.btn.primary', { onclick: () => go(next ?? k[0]) }, tab === 'summary' ? 'Go through key moments' : next ? 'Next key moment' : 'Back to first key moment')];
    }
    const analyse = (label) => h('button.btn.grow', { onclick: () => { loadAnalysis(g.start, g.moves, ply, g.you || 'w'); location.hash = '#/engine'; } }, label);
    const files = h('div.row.files', analyse('Analyse'),
      h('button.btn.grow', { onclick: () => copyText(toPgn(g), 'PGN copied') }, 'Copy PGN'),
      h('button.btn.grow', { onclick: () => download(`dumbo-${g.id}.pgn`, toPgn(g)) }, 'Download'),
      h('button.icon-btn', { title: 'Delete game', 'aria-label': 'Delete game', onclick: (e) => {
        const b = e.currentTarget;
        if (b.dataset.sure) { deleteGame(g.id); toast('Game deleted'); location.hash = '#/more/games'; }
        else { b.dataset.sure = 1; b.setAttribute('aria-label', 'Confirm: delete this game'); b.style.color = 'var(--bad)'; b.replaceChildren('Delete?'); }
      } }, icon('trash')));
    if (tab === 'moves' && r) foot.push(analyse('Analyse position'));
    else body.push(files);
    const scroll = panel.querySelector('.scroll'), top = scroll && scroll.dataset.tab === tab ? scroll.scrollTop : 0;
    focusKept(panel, () => panel.replaceChildren(h('div.scroll', { 'data-tab': tab, style: { gap: '20px' } }, head, body), h('div.foot', foot)));
    panel.querySelector('.scroll').scrollTop = top;
  }

  stage.board.orient(g.you || 'w');
  draw();
  const stop = stepKeys((d) => go(ply + d));
  // Arriving straight from a finished game means the player asked for the review.
  if (!review() && moves.length > 1 && autoRun !== g.id && (g.imported || Date.now() - g.date < 5 * 60000)) { autoRun = g.id; run(); }
  return () => { alive = false; token = {}; stop(); };
}
