// Post-game review. Stockfish scores every position with its two best moves;
// from that each move gets a grade, the important ones get an explanation, and
// the whole game gets an accuracy, a "played like" rating and some advice.
import { Chess } from '../vendor/chess/chess.js';
import { whiteScore } from './engine.js';
import { fromUci, lerp, clamp, uci, winPct, NAMES, other, formatScore, lineToSan } from './util.js';
import { openingList, findOpening } from '../data/openings.js';

export const REVIEW_VERSION = 4;

/** Grades from best to worst. sign is what appears on the badge. */
export const GRADES = {
  brilliant: { name: 'Brilliant', sign: '!!', color: '#1aa79a', phrase: 'is brilliant' },
  great: { name: 'Great', sign: '!', color: '#4f8fcb', phrase: 'is a great move' },
  best: { name: 'Best', sign: '★', color: '#6fae4e', phrase: 'is the best move' },
  excellent: { name: 'Excellent', sign: '✓✓', color: '#83a75c', phrase: 'is excellent' },
  good: { name: 'Good', sign: '✓', color: '#82967a', phrase: 'is a good move' },
  book: { name: 'Book', sign: '≡', color: '#a98155', phrase: 'is a book move' },
  inaccuracy: { name: 'Inaccuracy', sign: '?!', color: '#e2ae2f', phrase: 'is an inaccuracy' },
  mistake: { name: 'Mistake', sign: '?', color: '#e0812f', phrase: 'is a mistake' },
  miss: { name: 'Miss', sign: '✕', color: '#e2624f', phrase: 'is a missed chance' },
  blunder: { name: 'Blunder', sign: '??', color: '#c92f26', phrase: 'is a blunder' },
};
for (const g of Object.values(GRADES)) g.ink = ['!!', '!', '??'].includes(g.sign) ? '#ffffff' : '#140c04';
export const KEY_GRADES = ['brilliant', 'great', 'miss', 'mistake', 'blunder', 'inaccuracy'];
const ERRORS = ['inaccuracy', 'mistake', 'miss', 'blunder'];

const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** White's winning chances, including finished games. */
export const whitePct = (s) => (s.mate === 0 ? (s.winner === 'w' ? 100 : 0) : winPct(s));

// ── Tactics ─────────────────────────────────────────────────────────────────
/** Material the side to move nets by starting captures on a square. */
function exchange(c, sq) {
  const caps = c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured);
  if (!caps.length) return 0;
  const m = caps.sort((a, b) => V[a.piece] - V[b.piece])[0];
  c.move(m);
  const gain = V[m.captured] - exchange(c, sq);
  c.undo();
  return Math.max(0, gain);
}
/** The most profitable capture available to the side to move. */
function loosePiece(c) {
  let best = { gain: 0 };
  const seen = new Set();
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || m.flags.includes('e') || seen.has(m.to)) continue;
    seen.add(m.to);
    const gain = exchange(c, m.to);
    if (gain > best.gain) best = { gain, sq: m.to, piece: m.captured };
  }
  return best;
}
function balance(c, side) {
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k') s += p.color === side ? V[p.type] : -V[p.type];
  return s;
}
function forkTargets(c, m) {
  const foe = other(m.color), hits = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== foe || p.type === 'p') continue;
    if (!c.attackers(p.square, m.color).includes(m.to)) continue;
    if (p.type === 'k' || V[p.type] > V[m.piece] || !c.isAttacked(p.square, foe)) hits.push(p.type);
  }
  return hits.sort((a, b) => V[b] - V[a]);
}

/** What the first move of a line achieves → { san, text, kind }. `prev` is the
 *  move just played: if it captured something, taking back is only fair trade. */
function purpose(fen, line, prev) {
  if (!line?.pv?.length) return null;
  const c = new Chess(fen), me = c.turn();
  const target = c.get(line.pv[0].slice(2, 4)), start = balance(c, me);
  const gain = target ? exchange(new Chess(fen), line.pv[0].slice(2, 4)) : 0;
  const m = c.move(fromUci(line.pv[0]));
  const say = (kind, text) => ({ san: m.san, uci: line.pv[0], kind, text });
  if (c.isCheckmate()) return say('mate', 'which is checkmate');
  if (line.mate > 0) return say('mate', `with checkmate in ${line.mate}`);
  const paid = prev?.captured ? V[prev.captured] : 0;
  if (target && gain >= V[target.type] && gain > paid) {
    return say('hanging', `winning ${target.type === 'p' ? 'a pawn' : `the ${NAMES[target.type]}`} for ${paid ? `a ${NAMES[prev.captured]}` : 'nothing'}`);
  }
  if (target && V[target.type] - V[m.piece] >= 2 && V[target.type] > paid) return say('tactic', `taking the ${NAMES[target.type]} with a ${NAMES[m.piece]}`);
  const hits = forkTargets(c, m);
  const safe = exchange(new Chess(c.fen()), m.to) === 0;
  if (hits.length > 1 && safe) return say('fork', hits[0] === hits[1] ? `attacking both ${NAMES[hits[0]]}s at once` : `attacking the ${NAMES[hits[0]]} and the ${NAMES[hits[1]]} at once`);
  for (const u of line.pv.slice(1, 9)) { try { c.move(fromUci(u)); } catch { break; } }
  const swing = balance(c, me) - start + (c.turn() === me ? 1 : -1) * loosePiece(c).gain - paid;
  if (swing >= 2) return say('tactic', swing >= 8 ? 'winning about a queen’s worth of material' : swing >= 5 ? 'winning about a rook’s worth of material' : swing >= 3 ? 'winning about a piece’s worth of material' : 'winning some material');
  if (swing === 1) return say('pawn', 'winning a pawn');
  if (target && prev?.captured && prev.to === m.to) return say('quiet', 'taking back');
  if (/^O-O/.test(m.san)) return say('quiet', 'getting the king to safety');
  return say('quiet', '');
}
const withText = (p) => (p.text ? `${p.san}, ${p.text}` : p.san);

// ── Grading ─────────────────────────────────────────────────────────────────
const state = (p) => (p >= 75 ? 'a winning position' : p >= 60 ? 'a clear advantage' : p >= 40 ? 'the balance' : p >= 25 ? 'a playable position' : 'some drawing chances');
const standing = (p) => (p >= 75 ? 'winning' : p >= 60 ? 'better' : p >= 40 ? 'level' : p >= 25 ? 'worse' : 'losing');
const ENDINGS = {
  repetition: 'This repeats the position a third time, so the game is a draw.',
  fifty: 'Fifty moves have passed without a capture or a pawn move, so the game is a draw.',
  stalemate: 'This is stalemate: no legal move and no check, so the game is a draw.',
  material: 'Neither side can checkmate any more, so the game is a draw.',
};

/** Whether these moves follow a known opening from the first move. The Fool's
 *  Mate is listed as a warning, not as something to copy. */
const inBook = (sans) => openingList.some((o) => o.name !== "Fool's Mate" && o.moves.length >= sans.length && sans.every((s, i) => s === o.moves[i]));

function gradeMove(i, plies, fens, lines, start, book) {
  const m = plies[i], [b1, b2] = lines[i];
  const before = winPct(b1), next = lines[i + 1];
  const after = next.over ? (next.over === 'mate' ? 100 : 50) : 100 - winPct(next[0]);
  const loss = Math.max(0, before - after);
  const played = b1.pv[0] === uci(m);
  const out = { san: m.san, color: m.color, from: m.from, to: m.to, loss: +loss.toFixed(1), before, after };
  const legal = new Chess(fens[i]).moves().length;
  const better = !played ? purpose(fens[i], b1, plies[i - 1]) : null;

  if (next.over === 'mate') return { ...out, loss: 0, grade: 'best', note: 'Checkmate. The game is won.' };
  if (book && loss < 10) {
    const o = findOpening(plies.slice(0, i + 1).map((x) => x.san));
    return { ...out, grade: 'book', note: o ? `A known move. This is the ${o.name}.` : 'A known opening move.' };
  }
  if (next.over === 'draw' && before < 40) return { ...out, loss: 0, grade: 'best', note: `${ENDINGS[next.why]} That rescues half a point.` };
  // The engine sees single positions, so it cannot know a move completes a repetition.
  if (played && next.over === 'draw' && loss >= 5) {
    return { ...out, grade: loss >= 20 ? 'blunder' : 'mistake', cause: 'drawn', note: `${ENDINGS[next.why]} Another move would have kept ${state(before)}.`, better: b2?.pv.slice(0, 6), reply: null };
  }

  // A sound sacrifice: something worth taking is left en prise, yet nothing is lost.
  const loose = loosePiece(new Chess(fens[i + 1]));
  const given = loose.gain - (m.captured ? V[m.captured] : 0);
  const secondPct = b2 ? winPct(b2) : null;
  if ((played || loss < 1) && legal > 1 && loose.piece !== 'p' && given >= 2 && after >= 50 && (secondPct ?? 0) < 96) {
    return { ...out, grade: 'brilliant', offer: loose, note: `This offers the ${NAMES[loose.piece]} on ${loose.sq}, and it works.` };
  }
  const prev = plies[i - 1], recapture = prev?.captured && m.captured && prev.to === m.to;
  const free = played && purpose(fens[i], b1, prev)?.kind === 'hanging';
  if (played && legal > 1 && b2 && before - secondPct >= 10 && after >= 35 && !recapture && !free) {
    const alt = new Chess(fens[i]).move(fromUci(b2.pv[0])).san;
    const why = purpose(fens[i], b1, plies[i - 1]);
    return { ...out, loss: 0, grade: 'great', note: state(after) !== state(secondPct)
      ? `The only move that keeps ${state(after)}${why?.text ? `, ${why.text}` : ''}. The next best, ${alt}, drops to ${show(b2, m.color)}.`
      : `Clearly the strongest move${why?.text ? `, ${why.text}` : ''}. The next best, ${alt}, leaves ${show(b2, m.color)}.` };
  }
  if (played || legal === 1) {
    const why = purpose(fens[i], b1, plies[i - 1]);
    return { ...out, loss: 0, grade: 'best', note: legal === 1 ? 'The only legal move.' : why?.text ? `Stockfish’s first choice, ${why.text}.` : 'Stockfish’s first choice.' };
  }

  const reply = next.over ? null : purpose(fens[i + 1], next[0], m);
  const missedMate = b1.mate > 0 && b1.mate <= 3 && after < 97;
  const chance = before >= 65 && after >= 40 && (better.kind !== 'quiet' || before - 50 > 25);
  let grade = loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : loss >= 2 ? 'good' : 'excellent';
  // Walking into a quick mate is a real error even from a lost position.
  if (reply?.kind === 'mate' && next[0].mate <= 3 && !(b1.mate < 0) && loss < 10) grade = 'mistake';
  if (missedMate || (loss >= 10 && chance && !(reply && ['hanging', 'mate'].includes(reply.kind)))) grade = 'miss';

  const who = m.color === 'w' ? 'White' : 'Black', [was, now] = [standing(before), standing(after)];
  const figures = `${show(b1, m.color)} to ${next.over ? '0.0' : show(next[0], other(m.color))}`;
  const swing = was === now ? `${who} is still ${now}, but the evaluation moves from ${figures}.` : `${who} goes from ${was} to ${now} (${figures}).`;
  // With no single tactic to name, show how play would have gone.
  const plan = better.kind === 'quiet' && b1.pv.length > 2 ? ` Play could go ${lineToSan(Chess, fens[i], b1.pv, 3)}.` : '';
  let note, cause = null;
  if (grade === 'excellent') note = `Almost as strong as ${withText(better)}.`;
  else if (grade === 'good') note = `Sound, though ${withText(better)}, was a little better.`.replace(/, was/, better.text ? ', was' : ' was');
  else if (grade === 'miss') { note = `There was a chance here: ${withText(better)}.${plan} ${swing}`; cause = better.kind === 'quiet' ? 'position' : 'missed'; }
  else {
    const harmful = reply && reply.kind !== 'quiet';
    const instead = `Better was ${withText(better)}.${harmful ? '' : plan}`;
    // A pawn is not the reason a move this bad fails, so let the evaluation speak.
    const small = loss >= 20 && reply?.kind === 'pawn';
    note = next.over ? `${ENDINGS[next.why]} ${instead}` : small ? `This allows ${reply.san}. ${instead} ${swing}` : harmful ? `This allows ${withText(reply)}. ${instead}` : `${instead} ${swing}`;
    cause = harmful ? reply.kind : better.kind !== 'quiet' ? 'missed' : 'position';
  }
  if (next.over && before >= 60) {
    if (grade === 'miss') note = `${ENDINGS[next.why]} Better was ${withText(better)}.`;
    cause = 'drawn';
  }
  return { ...out, grade, note, cause, better: b1.pv.slice(0, 6), reply: next.over ? null : next[0].pv.slice(0, 6) };
}
const show = (line, turn) => formatScore(turn === 'w' ? line : line.mate != null ? { mate: -line.mate } : { cp: -line.cp });

// ── Accuracy and rating ─────────────────────────────────────────────────────
// The curve Lichess publishes for turning lost winning chances into accuracy.
const moveAccuracy = (loss) => clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

// Average accuracy of the bot at each rating, measured by tools/fit-ratings.mjs
// and lightly smoothed. The last pair is an assumption, to cap the scale.
export const ACCURACY_BY_RATING = [[100, 53], [300, 61], [500, 71], [700, 76.5], [900, 80.5], [1100, 83.5], [1300, 85.5], [1500, 87.8], [1700, 89.3], [2000, 91], [2600, 97]];

/** Rating whose typical accuracy matches. One game varies a lot (about five points
 *  of accuracy either way), so it is blended with the usual rating, or a middling one. */
export function playedLike(accuracy, count, prior = 1200) {
  const T = ACCURACY_BY_RATING;
  let i = T.findIndex(([, a]) => a >= accuracy);
  if (i === 0) i = 1;
  if (i < 0) i = T.length - 1;
  const [[r0, a0], [r1, a1]] = [T[i - 1], T[i]];
  const raw = clamp(lerp(r0, r1, (accuracy - a0) / (a1 - a0)), 100, 2600);
  const weight = count / (count + 20);
  return Math.round(lerp(prior, raw, weight) / 50) * 50;
}

function phaseOf(fen, ply, book) {
  const pieces = fen.split(' ')[0].replace(/[^nbrqNBRQ]/g, '').toLowerCase();
  const material = [...pieces].reduce((s, p) => s + V[p], 0);
  if (material <= 26) return 'endgame';
  return book || ply < 20 ? 'opening' : 'middlegame';
}

// ── Advice ──────────────────────────────────────────────────────────────────
function advice(moves, side, phases) {
  const mine = moves.filter((m) => m.color === side), errors = mine.filter((m) => ERRORS.includes(m.grade));
  const n = (...causes) => errors.filter((m) => causes.includes(m.cause)).length;
  const tips = [];
  const times = (k) => (k === 1 ? 'Once' : k === 2 ? 'Twice' : `${k} times`);
  const hang = n('hanging'), tactic = n('fork', 'tactic'), mate = n('mate'), missed = n('missed');
  if (hang) tips.push({ n: hang * 1.2, text: `${times(hang)} a piece or pawn was left where it could be taken for nothing. Before you let go of a piece, look at every capture your opponent has.`, href: '#/learn/value', link: 'Lesson: what pieces are worth' });
  if (tactic) tips.push({ n: tactic, text: `${times(tactic)} a move allowed a tactic that won material. Look for checks and double attacks against you, not only your own.`, href: '#/learn/fork', link: 'Lesson: the fork' });
  if (mate) tips.push({ n: mate * 1.5, text: `${times(mate)} a move let in a forced checkmate. When pieces gather near your king, check his escape squares first.`, href: '#/learn/backrank', link: 'Lesson: the back rank' });
  if (n('drawn')) tips.push({ n: 4, text: 'A better position ended as a draw. When you are ahead, check that your move does not repeat the position or leave the king without a legal move.', href: '#/learn/kq', link: 'Lesson: king and queen checkmate' });
  if (missed) tips.push({ n: missed, text: `${times(missed)} there was a stronger move that won something. Check every capture and check before settling on a quiet move.`, href: '#/puzzles', link: 'Practise with puzzles' });
  const known = Object.entries(phases).filter(([, p]) => p[side] && p[side].count >= 4);
  if (known.length > 1) {
    const weak = known.sort((a, b) => a[1][side].accuracy - b[1][side].accuracy)[0], strong = known.at(-1);
    if (strong[1][side].accuracy - weak[1][side].accuracy >= 8) tips.push({ n: 0.8, text: `The ${strong[0]} was the strongest part of this game and the ${weak[0]} the weakest.` });
  }
  if (!errors.length && mine.length > 5) tips.push({ n: 1, text: 'No inaccuracies, mistakes or blunders. Try a stronger opponent next.' });
  return tips.sort((a, b) => b.n - a.n).slice(0, 3).map(({ n: _, ...t }) => t);
}

/**
 * @param game { start, moves: [san], ratings?: {w, b} }
 * @returns review object, or null when cancelled
 */
export async function reviewGame({ start, moves, result, ratings = {} }, engine, onProgress = () => {}, isCancelled = () => false) {
  const c = new Chess(start), plies = [], fens = [c.fen()], lines = [];
  for (const san of moves) { plies.push(c.move(san)); fens.push(c.fen()); }
  // Only the full game shows these two draws; single positions do not.
  const drawn = c.isThreefoldRepetition() ? 'repetition' : c.isDrawByFiftyMoves() ? 'fifty' : null;
  for (let i = 0; i < fens.length; i++) {
    if (isCancelled()) return null;
    const pos = new Chess(fens[i]);
    if (pos.isCheckmate()) lines.push({ over: 'mate' });
    else if (pos.isStalemate() || pos.isInsufficientMaterial()) lines.push({ over: 'draw', why: pos.isStalemate() ? 'stalemate' : 'material' });
    else if (drawn && i === fens.length - 1) lines.push({ over: 'draw', why: drawn });
    else {
      const r = await engine.analyze(fens[i], { depth: 14, movetime: 700, multipv: 2 });
      if (!r.lines.length) return null;
      lines.push(r.lines);
    }
    onProgress((i + 1) / fens.length);
  }

  let book = start === new Chess().fen();
  const graded = [], played = [];
  for (let i = 0; i < plies.length; i++) {
    played.push(plies[i].san);
    book = book && inBook(played);
    const m = gradeMove(i, plies, fens, lines, start, book);
    m.phase = phaseOf(fens[i], i, book);
    graded.push(m);
  }
  // When the losing side completes a repetition, the error was letting it happen.
  const n = graded.length, before = n > 1 && graded[n - 2];
  if (drawn === 'repetition' && before && graded[n - 1].before < 40) {
    const line = lines[n - 2].find((l) => l.pv[0] !== uci(plies[n - 2])) || lines[n - 2][0];
    Object.assign(before, { grade: 'miss', cause: 'drawn', loss: +(before.before - 50).toFixed(1), after: 50, better: line.pv.slice(0, 6), reply: null, offer: null,
      note: `This lets the position repeat a third time, which is a draw. A different move, such as ${withText(purpose(fens[n - 2], line, plies[n - 3]))}, kept ${state(before.before)}.` });
  }
  // Show what happens if a brilliant sacrifice is accepted.
  for (const [i, m] of graded.entries()) {
    if (!m.offer) continue;
    if (isCancelled()) return null;
    const pos = new Chess(fens[i + 1]);
    const take = pos.moves({ verbose: true }).filter((x) => x.to === m.offer.sq && x.captured).sort((a, b) => V[a.piece] - V[b.piece])[0];
    pos.move(take);
    if (!pos.isGameOver()) {
      const { lines: l } = await engine.analyze(pos.fen(), { depth: 14, movetime: 600 });
      const p = purpose(pos.fen(), l[0], take);
      if (p) m.note += ` If ${take.san}, then ${withText(p)}.`;
    }
    delete m.offer;
  }

  const phases = {};
  const accuracy = {}, rating = {}, counted = {};
  for (const side of 'wb') {
    const own = graded.filter((m) => m.color === side), real = own.filter((m) => m.grade !== 'book');
    const acc = mean(real.map((m) => moveAccuracy(m.loss)));
    accuracy[side] = acc == null ? null : Math.round(acc * 10) / 10;
    counted[side] = real.length;
    rating[side] = real.length >= 4 ? playedLike(acc, real.length, ratings[side]) : null;
    for (const ph of ['opening', 'middlegame', 'endgame']) {
      const list = own.filter((m) => m.phase === ph);
      if (list.length) (phases[ph] ||= {})[side] = { count: list.length, accuracy: Math.round(mean(list.map((m) => moveAccuracy(m.loss)))) };
    }
  }
  const scores = lines.map((l, i) => (l.over === 'mate' ? { mate: 0, winner: other(fens[i].split(' ')[1]) } : l.over ? { cp: 0 } : whiteScore(l[0], fens[i])));
  // In a decided game the turning point is the move after which the loser never
  // recovered; otherwise it is the biggest single swing.
  const loser = { '1-0': 'b', '0-1': 'w' }[result];
  const fatal = graded.findLastIndex((m) => m.color === loser && m.loss >= 10 && m.before >= 40 && m.after < 40);
  const turning = fatal >= 0 ? fatal : graded.reduce((a, m, i) => (m.loss > (a < 0 ? 9.9 : graded[a].loss) ? i : a), -1);
  return {
    v: REVIEW_VERSION, scores, accuracy, rating, counted, phases, turning,
    moves: graded.map(({ grade, note, better, reply, loss }) => ({ grade, note, better, reply, loss })),
    tips: { w: advice(graded, 'w', phases), b: advice(graded, 'b', phases) },
  };
}
