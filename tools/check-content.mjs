// Checks that every lesson, opening and puzzle is legal and that lesson answers
// are sound. Usage: node tools/check-content.mjs  (or: npm test)
import { readFile, readdir } from 'node:fs/promises';
import { Chess, validateFen } from '../vendor/chess/chess.js';
import { LESSONS } from '../data/lessons.js';
import { openingList } from '../data/openings.js';
import { Engine } from '../js/engine.js';
import { nodeWorker } from './node-engine.mjs';
import { fromUci, uci } from '../js/util.js';

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);
const engine = new Engine(nodeWorker);
let steps = 0;

for (const lesson of LESSONS.flatMap((g) => g.items)) {
  for (const [i, s] of lesson.steps.entries()) {
    const at = `lesson ${lesson.id}, step ${i + 1}`;
    steps++;
    const v = validateFen(s.fen);
    if (!v.ok) { fail(at, v.error); continue; }
    const c = new Chess(s.fen);
    if (s.kind === 'move') {
      const legal = c.moves();
      const usable = s.answers.filter((a) => legal.includes(a));
      if (!usable.length) { fail(at, `none of ${s.answers} is legal (legal: ${legal.join(' ')})`); continue; }
      // The taught move should be among the engine's best.
      const { lines } = await engine.analyze(s.fen, { depth: 14, multipv: Math.min(6, legal.length) });
      const cp = (l) => (l.mate != null ? Math.sign(l.mate) * 10000 - l.mate : l.cp);
      const mine = lines.find((l) => usable.some((a) => { const m = new Chess(s.fen).move(a); return uci(m) === l.pv[0]; }));
      if (!mine) fail(at, `answer is not in the top ${lines.length}; best is ${lines[0].pv[0]}`);
      else if (cp(lines[0]) - cp(mine) > 80) fail(at, `answer loses ${cp(lines[0]) - cp(mine)} centipawns against ${lines[0].pv[0]}`);
    }
    if (s.kind === 'mate') {
      const { lines } = await engine.analyze(s.fen, { depth: 22 });
      if (!(lines[0].mate > 0 || lines[0].cp > 400)) fail(at, `not clearly winning (${JSON.stringify(lines[0])})`);
    }
    if (s.kind === 'collect') {
      let from = s.piece;
      for (const to of s.targets) {
        if (!c.moves({ square: from, verbose: true }).some((m) => m.to === to)) { fail(at, `${from} cannot reach ${to} directly`); break; }
        const piece = c.remove(from);
        c.put(piece, to);
        from = to;
      }
    }
  }
}
for (const o of openingList) {
  const c = new Chess();
  try { for (const m of o.moves) { const r = c.move(m); if (r.san !== m) fail(o.name, `write ${m} as ${r.san}`); } } catch (e) { fail(o.name, e.message); }
}

const puzzles = JSON.parse(await readFile(new URL('../data/puzzles.json', import.meta.url)));
for (const [id, fen, moves] of puzzles) {
  try { const c = new Chess(fen); for (const m of moves.split(' ')) c.move(fromUci(m)); if (moves.split(' ').length % 2) fail(id, 'line should end on the solver’s move'); } catch (e) { fail(id, e.message); }
}

// The offline list must name every script, or the app would open half-loaded without a connection.
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
for (const dir of ['js', 'data']) {
  for (const f of await readdir(new URL(`../${dir}`, import.meta.url), { recursive: true })) {
    const path = `${dir}/${f.replaceAll('\\', '/')}`;
    if (/\.(js|json)$/.test(f) && !sw.includes(`'${path}'`)) fail('sw.js', `${path} is missing from FILES`);
  }
}

engine.quit();
console.log(`Checked ${steps} lesson steps, ${openingList.length} openings and ${puzzles.length} puzzles.`);
if (problems.length) { console.log(problems.join('\n')); process.exitCode = 1; } else console.log('No problems found.');
