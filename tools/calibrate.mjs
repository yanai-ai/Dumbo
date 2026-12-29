// Plays the bot against itself and against Stockfish's own UCI_Elo setting to
// check that the ratings are spaced sensibly.
// Usage: node tools/calibrate.mjs [games per pairing] [a:b a:sfb …]
//   500:700   bot 500 against bot 700
//   1500:sf1500   bot 1500 against Stockfish limited to 1500
import { Chess } from '../vendor/chess/chess.js';
import { Engine } from '../js/engine.js';
import { chooseMove } from '../js/bot.js';
import { nodeWorker } from './node-engine.mjs';
import { fromUci } from '../js/util.js';
import { cpus } from 'node:os';

const games = Number(process.argv[2]) || 40;
const pairs = process.argv.slice(3).length ? process.argv.slice(3)
  : ['100:300', '300:500', '500:700', '700:900', '900:1100', '1100:1300', '1300:1500', '1500:1700', '1700:2000', '1300:sf1320', '1500:sf1500', '1700:sf1700', '2000:sf2000'];
const OPENINGS = ['', 'e4 e5', 'd4 d5', 'e4 c5', 'd4 Nf6 c4 e6', 'e4 e6 d4 d5', 'Nf3 d5 g3', 'c4 e5', 'e4 c6 d4 d5', 'e4 e5 Nf3 Nc6'];

async function move(engine, player, fen) {
  if (player.startsWith('sf')) return (await engine.analyze(fen, { movetime: 60, elo: +player.slice(2) })).best;
  return (await chooseMove(engine, fen, +player)).move;
}
async function play(engine, white, black, opening) {
  const c = new Chess();
  for (const m of opening.split(' ').filter(Boolean)) c.move(m);
  while (!c.isGameOver() && c.history().length < 240) c.move(fromUci(await move(engine, c.turn() === 'w' ? white : black, c.fen())));
  return c.isCheckmate() ? (c.turn() === 'w' ? 0 : 1) : 0.5;
}

const jobs = pairs.flatMap((p) => Array.from({ length: games }, (_, i) => ({ p, i })));
const score = Object.fromEntries(pairs.map((p) => [p, 0]));
await Promise.all(Array.from({ length: Math.max(1, Math.min(10, cpus().length - 2)) }, async () => {
  const engine = new Engine(nodeWorker);
  for (let job; (job = jobs.pop());) {
    const [a, b] = job.p.split(':');
    const opening = OPENINGS[(job.i >> 1) % OPENINGS.length];
    // Await first: adding to a total read before the await would lose other games' points.
    const points = job.i % 2 ? 1 - await play(engine, b, a, opening) : await play(engine, a, b, opening);
    score[job.p] += points;
  }
  engine.quit();
}));
for (const p of pairs) {
  const s = Math.min(0.99, Math.max(0.01, score[p] / games));
  console.log(`${p.padEnd(14)} first player scored ${(s * 100).toFixed(0)}%, about ${Math.round(-400 * Math.log10(1 / s - 1))} points stronger`);
}
