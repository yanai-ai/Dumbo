// Measures how accurately the bot plays at each rating, using the same review
// the app runs. Paste the result into ACCURACY_BY_RATING in js/review.js.
// Usage: node tools/fit-ratings.mjs [games per rating] [ratings, such as 900,1100]
import { cpus } from 'node:os';
import { Chess } from '../vendor/chess/chess.js';
import { Engine } from '../js/engine.js';
import { chooseMove } from '../js/bot.js';
import { reviewGame } from '../js/review.js';
import { fromUci } from '../js/util.js';
import { nodeWorker } from './node-engine.mjs';

const perRating = Number(process.argv[2]) || 6;
const RATINGS = process.argv[3] ? process.argv[3].split(',').map(Number) : [100, 300, 500, 700, 900, 1100, 1300, 1500, 1700, 2000];
const jobs = RATINGS.flatMap((r) => Array(perRating).fill(r));
const seen = Object.fromEntries(RATINGS.map((r) => [r, []]));

await Promise.all(Array.from({ length: Math.max(1, Math.min(10, cpus().length - 2)) }, async () => {
  const engine = new Engine(nodeWorker);
  for (let r; (r = jobs.pop());) {
    const c = new Chess(), start = c.fen();
    while (!c.isGameOver() && c.history().length < 90) c.move(fromUci((await chooseMove(engine, c.fen(), r)).move));
    const { accuracy } = await reviewGame({ start, moves: c.history() }, engine);
    seen[r].push(accuracy.w, accuracy.b);
  }
  engine.quit();
}));
for (const r of RATINGS) {
  const a = seen[r].sort((x, y) => x - y), mean = a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`[${r}, ${mean.toFixed(1)}]  from ${a[0]} to ${a.at(-1)}`);
}
