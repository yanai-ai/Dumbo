// Rebuilds data/puzzles.json from the public-domain (CC0) Lichess puzzle set.
// Usage: node tools/fetch-puzzles.mjs
import { writeFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess/chess.js';

const API = 'https://datasets-server.huggingface.co/rows?dataset=Lichess/chess-puzzles&config=default&split=train';
const PAGES = 60;
const PER_BAND = 75;
const BANDS = [[0, 600], [600, 750], [750, 900], [900, 1050], [1050, 1200], [1200, 1350], [1350, 1500],
  [1500, 1650], [1650, 1800], [1800, 2000], [2000, 2200], [2200, 2500], [2500, 3500]];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bands = BANDS.map(() => []);

function valid(row) {
  try {
    const c = new Chess(row.FEN);
    for (const m of row.Moves.split(' ')) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    return true;
  } catch { return false; }
}

for (let i = 0; i < PAGES; i++) {
  const offset = 1000 + i * 100000;
  let res;
  for (let tries = 0; tries < 5; tries++) {
    res = await fetch(`${API}&offset=${offset}&length=100`);
    if (res.ok) break;
    await sleep(3000 * (tries + 1));
  }
  if (!res.ok) { console.warn(`skipped offset ${offset}: HTTP ${res.status}`); continue; }
  for (const { row } of (await res.json()).rows) {
    if (row.Popularity < 80 || row.NbPlays < 100 || row.RatingDeviation > 110) continue;
    const b = BANDS.findIndex(([lo, hi]) => row.Rating >= lo && row.Rating < hi);
    if (bands[b].length < PER_BAND && valid(row)) {
      bands[b].push([row.PuzzleId, row.FEN, row.Moves, row.Rating, row.Themes.join(' ')]);
    }
  }
  await sleep(250);
}

const all = bands.flat().sort((a, b) => a[3] - b[3]);
await writeFile(new URL('../data/puzzles.json', import.meta.url), '[\n' + all.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n');
console.log(`${all.length} puzzles; per band: ${bands.map((b) => b.length).join(' ')}`);
