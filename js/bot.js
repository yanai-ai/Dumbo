// Chooses the bot's moves. Stockfish scores the legal moves at a shallow depth
// and the bot then picks one with a rating-dependent amount of error, so a 300
// misses things a 1500 would see. tools/calibrate.mjs measures the result.
import { Chess } from '../vendor/chess/chess.js';
import { clamp, FILES, lerp, uci, VALUES } from './util.js';

export const MIN_RATING = 100;
export const MAX_RATING = 2000;
export const RATINGS = Array.from({ length: 39 }, (_, i) => 100 + i * 50);

// rating → search depth, spread of errors in centipawns, chance of not looking at all
const STRENGTH = [
  [100, 1, 420, 0.55],
  [300, 1, 290, 0.36],
  [500, 2, 215, 0.245],
  [700, 2, 165, 0.17],
  [900, 3, 132, 0.122],
  [1100, 3.2, 100, 0.08],
  [1300, 4.2, 78, 0.051],
  [1500, 4.5, 63, 0.032],
  [1700, 4.9, 56, 0.025],
  [2000, 5.5, 46, 0.014],
];

export function strength(rating) {
  const r = clamp(rating, MIN_RATING, MAX_RATING);
  let i = STRENGTH.findIndex((s) => s[0] >= r);
  if (i === 0) i = 1;
  const [a, b] = [STRENGTH[i - 1], STRENGTH[i]], t = (r - a[0]) / (b[0] - a[0]);
  return { depth: Math.round(lerp(a[1], b[1], t)), spread: Math.exp(lerp(Math.log(a[2]), Math.log(b[2]), t)), blind: lerp(a[3], b[3], t) };
}

/** What a player at this level is like, for the setup panel. */
export function describeRating(r) {
  if (r < 250) return 'Knows how the pieces move and little else. Gives material away often.';
  if (r < 450) return 'Leaves pieces undefended and misses simple captures.';
  if (r < 700) return 'Takes free pieces most of the time, and still hangs its own.';
  if (r < 950) return 'Sees one-move threats. Two-move tactics work well against it.';
  if (r < 1200) return 'Develops sensibly and punishes loose pieces. Slips under pressure.';
  if (r < 1500) return 'Rarely drops a piece for nothing. You will need a plan.';
  if (r < 1800) return 'Finds most short tactics and converts a clear advantage.';
  return 'Accurate and patient. Small mistakes will cost you.';
}

/** Styles add a small preference, in centipawns, for certain kinds of move. */
export const PERSONALITIES = {
  dumbo: { name: 'Dumbo', style: 'Balanced', about: 'Plays the position with no particular habits.' },
  vera: { name: 'Vera', style: 'Aggressive', about: 'Goes for checks, captures and your king.' },
  otto: { name: 'Otto', style: 'Defensive', about: 'Castles early, trades pieces and waits for you to overreach.' },
  mirela: { name: 'Mirela', style: 'Tricky', about: 'Avoids trades and keeps as many threats on the board as possible.' },
  anselm: { name: 'Anselm', style: 'Pawn player', about: 'Takes space with pawns and squeezes slowly.' },
  pip: { name: 'Pip', style: 'Restless', about: 'Brings the queen and knights out early and jumps around.' },
};

function styleBonus(id, m, chess) {
  if (id === 'dumbo') return 0;
  const me = m.color, dir = me === 'w' ? 1 : -1;
  const king = chess.findPiece({ type: 'k', color: me === 'w' ? 'b' : 'w' })[0];
  const dist = (s) => Math.max(Math.abs(FILES.indexOf(s[0]) - FILES.indexOf(king[0])), Math.abs(+s[1] - +king[1]));
  const closer = dist(m.from) - dist(m.to), forward = (+m.to[1] - +m.from[1]) * dir;
  const check = m.san.includes('+'), castle = /^O-O/.test(m.san), early = chess.moveNumber() < 12;
  switch (id) {
    case 'vera': return (check ? 30 : 0) + (m.captured ? 18 : 0) + clamp(closer, -2, 3) * 9 + (forward < 0 ? -12 : 0);
    case 'otto': return (castle ? 45 : 0) + (m.captured && VALUES[m.captured] === VALUES[m.piece] ? 26 : 0) + (forward > 1 && m.piece !== 'p' ? -12 : 0) + (m.piece === 'p' && 'fgh'.includes(m.from[0]) ? -15 : 0);
    case 'mirela': return (check ? 14 : 0) + (m.captured && VALUES[m.captured] <= VALUES[m.piece] ? -26 : 0) + (m.piece === 'n' ? 12 : 0) + clamp(closer, 0, 3) * 5;
    case 'anselm': return (m.piece === 'p' ? 24 : 0) + (m.piece === 'p' && 'cdef'.includes(m.to[0]) ? 8 : 0) + (early && m.piece === 'q' ? -20 : 0);
    case 'pip': return (early && m.piece === 'q' ? 30 : 0) + (m.piece === 'n' ? 20 : 0) + (m.piece === 'p' ? -10 : 0);
    default: return 0;
  }
}

const toCp = (l) => (l.mate != null ? Math.sign(l.mate || -1) * (3000 - Math.min(Math.abs(l.mate), 50) * 20) : clamp(l.cp, -2500, 2500));

/** @returns {Promise<{move: string, score: number}>} score is the bot's own view, in centipawns */
export async function chooseMove(engine, fen, rating, personality = 'dumbo', random = Math.random) {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  const { depth, spread, blind } = strength(rating);
  const multipv = Math.min(legal.length, rating >= 1500 ? 8 : rating >= 1100 ? 16 : 256);
  const { best, lines } = await engine.analyze(fen, { depth, multipv });
  if (!lines.length) return { move: best || uci(legal[0]), score: 0 };
  const byMove = new Map(legal.map((m) => [uci(m), m]));
  const scored = lines.filter((l) => byMove.has(l.pv[0])).map((l) => ({ uci: l.pv[0], cp: toCp(l), m: byMove.get(l.pv[0]) }));
  const top = Math.max(...scored.map((s) => s.cp));

  if (random() < blind) {
    // Not looking: any move, though even beginners notice captures.
    const pool = legal.flatMap((m) => (m.captured ? [m, m, m] : [m]));
    const m = uci(pool[Math.floor(random() * pool.length)]);
    return { move: m, score: top };
  }
  const styleWeight = clamp(spread / 45, 0.45, 1.6);
  const weights = scored.map((s) => {
    const loss = Math.min(top - s.cp, 1200);
    return Math.exp((styleBonus(personality, s.m, chess) * styleWeight - loss) / spread);
  });
  let pick = random() * weights.reduce((a, b) => a + b, 0), i = 0;
  while (i < weights.length - 1 && (pick -= weights[i]) > 0) i++;
  return { move: scored[i].uci, score: top };
}

/**
 * In-game adjustment for the adaptive bot. `scores` are its own evaluations so
 * far. Well ahead → ease off; behind → try harder. At most 300 points either way.
 */
export function adaptiveRating(playerRating, scores) {
  const recent = scores.slice(-3);
  const lead = recent.length ? recent.reduce((a, b) => a + clamp(b, -900, 900), 0) / recent.length : 0;
  const slack = Math.sign(lead) * Math.max(0, Math.abs(lead) - 80);
  return Math.round(clamp(playerRating - clamp(slack * 0.75, -300, 300), MIN_RATING, MAX_RATING));
}
