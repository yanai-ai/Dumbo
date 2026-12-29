// Learn: short interactive lessons played out on the main board.
import { Chess } from '../../vendor/chess/chess.js';
import { LESSONS } from '../../data/lessons.js';
import { profile, saveProfile, settings } from '../store.js';
import { h, legalMap, tryMove, sleep } from '../util.js';
import { backLink } from '../ui.js';
import { analysisEngine } from '../engine.js';
import { sounds } from '../sound.js';

const ALL = LESSONS.flatMap((g) => g.items);
let panel, stage, lesson, index, ticket = {};

function renderList() {
  stage.board.orient('w');
  stage.board.set({});
  const nextUp = ALL.find((l) => !profile.lessons[l.id]);
  const done = ALL.filter((l) => profile.lessons[l.id]).length;
  panel.replaceChildren(h('div.scroll',
    h('div.stack', h('h1', 'Learn'), h('p.muted', done ? `${done} of ${ALL.length} lessons finished.` : 'Short lessons you play on the board. Start with the rook, or jump to what you need.')),
    LESSONS.map((g) => h('section', h('h2', g.group),
      h('ul.list', { style: { 'margin-top': '6px' } }, g.items.map((l) => h('li', h('a', { href: `#/learn/${l.id}` },
        h('strong', l.title), profile.lessons[l.id] ? h('span.end.done', 'Finished') : l === nextUp ? h('span.end', 'Next') : null))))))),
  nextUp && h('div.foot', h('a.btn.primary', { href: `#/learn/${nextUp.id}` }, done ? `Continue: ${nextUp.title}` : 'Start the first lesson')));
}

const pairs = (a = []) => a.map((s) => ({ from: s.slice(0, 2), to: s.slice(2, 4) }));

function startStep() {
  const mine = (ticket = {}), s = lesson.steps[index];
  const c = new Chess(s.fen);
  const live = () => mine === ticket;
  if (s.kind === 'read') {
    stage.board.set({ fen: s.fen, check: c.inCheck(), arrows: pairs(s.arrows), marks: (s.marks || []).map((sq) => ({ sq, color: settings.accent, ring: true })) });
    return draw('', null, true);
  }
  if (s.kind === 'move') {
    const ask = () => stage.board.set({ fen: s.fen, check: c.inCheck(), legal: legalMap(c), onMove });
    const onMove = async (move) => {
      const t = new Chess(s.fen), m = tryMove(t, move);
      if (!m) return;
      if (s.answers.includes(m.san)) {
        stage.board.set({ fen: t.fen(), last: [m.from, m.to], check: t.inCheck(), sound: true });
        sounds.good();
        return draw('good', s.why, true);
      }
      stage.board.set({ fen: t.fen(), last: [m.from, m.to], marks: [{ sq: m.to, color: '#d23b22' }] });
      sounds.bad();
      draw('bad', `${m.san} is legal, but it is not the move we need here. Try again.`);
      await sleep(850);
      if (live()) ask();
    };
    ask();
    return draw('');
  }
  if (s.kind === 'collect') {
    let at = s.piece, left = [...s.targets], count = 0;
    const ask = (last, sound) => {
      const all = legalMap(c);
      stage.board.set({ fen: c.fen(), last, legal: new Map(all.has(at) ? [[at, all.get(at)]] : []), onMove, sound, marks: left.map((sq) => ({ sq, color: settings.accent, ring: true })) });
    };
    const onMove = ({ from, to }) => {
      const piece = c.remove(from);
      c.put(piece, to);
      at = to;
      count++;
      const hit = left.includes(to);
      left = left.filter((x) => x !== to);
      if (!left.length) {
        stage.board.set({ fen: c.fen(), last: [from, to], sound: true });
        sounds.good();
        return draw('good', count <= s.targets.length ? 'Done in the fewest moves.' : `Done in ${count} moves. It is possible in ${s.targets.length}.`, true);
      }
      ask([from, to], true);
      draw(hit ? 'good' : '', hit ? `${left.length} to go.` : null);
    };
    ask();
    return draw('');
  }
  if (s.kind === 'mate') {
    const me = c.turn();
    const ask = (last, sound) => stage.board.set({ fen: c.fen(), last, check: c.inCheck(), legal: legalMap(c), onMove, sound });
    const over = () => {
      if (c.isCheckmate()) { sounds.good(); draw('good', 'Checkmate.', true); return true; }
      if (c.isDraw() || c.isGameOver()) {
        sounds.bad();
        draw('bad', c.isStalemate() ? 'Stalemate: the king is not in check but has no legal move, so it is a draw. Try again.' : 'That is a draw. Try again.');
        return true;
      }
      return false;
    };
    const onMove = async (move) => {
      const m = tryMove(c, move);
      if (!m) return;
      stage.board.set({ fen: c.fen(), last: [m.from, m.to], check: c.inCheck(), sound: true });
      if (over()) return;
      draw('', 'Stockfish is defending.');
      try {
        const [{ best }] = await Promise.all([analysisEngine().analyze(c.fen(), { depth: 12, movetime: 400 }), sleep(settings.speed + 250)]);
        if (!live()) return;
        const r = tryMove(c, best);
        ask([r.from, r.to], true);
        if (!over()) draw('', c.turn() === me ? 'Your move.' : null);
      } catch { if (live()) draw('bad', 'Stockfish could not load, so this exercise cannot run. Serve the folder over http:// and reload.'); }
    };
    ask();
    return draw('');
  }
}

function draw(kind, note, done = false) {
  const s = lesson.steps[index], last = index === lesson.steps.length - 1;
  const nextLesson = ALL[ALL.indexOf(lesson) + 1];
  const finish = () => { profile.lessons[lesson.id] = true; saveProfile(); };
  if (done && last) finish();
  const step = (d) => { index += d; startStep(); };
  panel.replaceChildren(
    h('div.scroll', backLink('#/learn', 'All lessons'), h('h1', lesson.title),
      h('div.steps', { role: 'img', 'aria-label': `Step ${index + 1} of ${lesson.steps.length}` }, lesson.steps.map((_, i) => h(i <= index ? 'i.on' : 'i'))),
      h('p', { style: { 'font-size': 'var(--t-l)', 'line-height': 1.4 } }, s.text),
      note && h('div.feedback' + (kind ? `.${kind}` : ''), { role: 'status' }, h('p', note))),
    h('div.foot',
      index > 0 && h('button.btn', { onclick: () => step(-1) }, 'Back'),
      s.kind !== 'read' && h('button.btn', { onclick: startStep }, 'Start over'),
      done && !last && h('button.btn.primary', { onclick: () => step(1) }, 'Continue'),
      done && last && (nextLesson ? h('a.btn.primary', { href: `#/learn/${nextLesson.id}` }, `Next: ${nextLesson.title}`) : h('a.btn.primary', { href: '#/puzzles' }, 'Practise with puzzles'))));
  if (note) stage.board.say(note);
  // Reading steps keep the reader at the text; solved ones move on.
  if (done && note) panel.querySelector('.primary')?.focus({ preventScroll: true });
}

export const learn = {
  title: 'Learn',
  enter(p, s, [id]) {
    panel = p;
    stage = s;
    lesson = ALL.find((l) => l.id === id);
    if (!lesson) return renderList();
    index = 0;
    stage.board.orient('w');
    startStep();
  },
  leave() { ticket = {}; analysisEngine().stop(); },
};
