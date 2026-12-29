// Starts the app: applies the theme, creates the shared board and routes
// #/section/… addresses to the matching section module.
import { settings, setSettings, onSettings } from './store.js';
import { Board } from './board/board.js';
import { h, icon, winPct, formatScore, toast } from './util.js';
import { applyTheme } from './theme.js';
import { focusKept } from './ui.js';
import { appearance } from './sections/appearance.js';
import { play } from './sections/play.js';
import { learn } from './sections/learn.js';
import { puzzles } from './sections/puzzles.js';
import { engine } from './sections/engine.js';
import { more } from './sections/more.js';

const $ = (id) => document.getElementById(id);
const sections = { play, learn, puzzles, engine, more };

applyTheme();
onSettings((p) => { if (['bg', 'text', 'accent', 'accent2', 'textSize'].some((k) => k in p)) applyTheme(); });

const board = new Board($('board'));
const evalbar = $('evalbar');
/** What sections can do to the left side of the screen. */
const stage = {
  board,
  strips(top, bottom) {
    $('strip-top').replaceChildren(...[top].flat().filter(Boolean));
    $('strip-bottom').replaceChildren(...[bottom].flat().filter(Boolean));
  },
  /** Called when the board is turned; the section in view may set it. */
  onFlip: null,
  showEval(on) { evalbar.hidden = !on; },
  setEval(score) {
    evalbar.classList.toggle('turned', board.side === 'b');
    evalbar.firstElementChild.style.height = `${score.mate === 0 ? (score.winner === 'w' ? 100 : 0) : winPct(score)}%`;
    evalbar.setAttribute('aria-label', score.mate === 0 ? 'Checkmate' : `Evaluation ${formatScore(score)}`);
  },
};

const viewBtn = h('button.icon-btn', { onclick: () => setSettings({ view: board.is3d ? '2d' : '3d' }) });
const camBtn = h('button.icon-btn', { title: 'Reset camera', 'aria-label': 'Reset camera', onclick: () => board.view?.resetCamera() }, icon('camera'));
$('stage-tools').append(viewBtn, camBtn, h('button.icon-btn', { title: 'Flip board', 'aria-label': 'Flip board', onclick: () => board.flip() }, icon('flip')));
board.onOrient = (side) => { evalbar.classList.toggle('turned', side === 'b'); stage.onFlip?.(); };
addEventListener('keydown', (e) => { if (e.key === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input,select,textarea')) board.flip(); });
board.onViewChange = (is3d) => {
  viewBtn.textContent = is3d ? '2D' : '3D';
  viewBtn.setAttribute('aria-label', is3d ? 'Switch to 2D board' : 'Switch to 3D board');
  viewBtn.title = viewBtn.getAttribute('aria-label');
  camBtn.hidden = !is3d;
  if (!is3d && settings.view === '3d') toast('3D graphics are not available right now, so this is the 2D board.');
};

let current;
function route() {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/').map((s) => { try { return decodeURIComponent(s); } catch { return ''; } });
  const section = sections[name] || play;
  openAppearance(false);
  current?.leave?.();
  stage.onFlip = null;
  board.cursor = null;
  current = section;
  stage.strips();
  stage.showEval(false);
  for (const a of document.querySelectorAll('.top [data-section]')) {
    if (sections[a.dataset.section] === section) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.body.dataset.section = section.title.toLowerCase();
  document.title = `${section.title} – Dumbo chess`;
  const panel = $('panel');
  scrollTo(0, 0);
  section.enter(panel, stage, sections[name] ? args.filter(Boolean) : []);
}
addEventListener('hashchange', route);

const drawer = $('appearance'), drawerBtn = $('appearance-btn');
function openAppearance(open) {
  drawer.hidden = !open;
  $('panel').hidden = open;
  drawerBtn.setAttribute('aria-expanded', String(open));
  if (!open) return drawer.replaceChildren();
  appearance.render(drawer, closeAppearance);
  const title = drawer.querySelector('h1');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
function closeAppearance() { openAppearance(false); drawerBtn.focus(); }
drawerBtn.addEventListener('click', () => openAppearance(drawer.hidden));
drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAppearance(); });
document.querySelector('.brand').addEventListener('click', () => openAppearance(false));
// Sections redraw by replacing a panel's content; keep the keyboard's place when they do.
for (const el of [$('panel'), drawer]) {
  const swap = el.replaceChildren.bind(el);
  el.replaceChildren = (...kids) => focusKept(el, () => swap(...kids));
}
document.querySelector('.top nav').addEventListener('click', () => openAppearance(false));

Promise.all([document.fonts.load('20px Federo'), document.fonts.load('800 20px "Schibsted Grotesk"')]).finally(() => {
  board.setView(settings.view, true);
});
route();

// Offline copy. Skipped on localhost, where it would only get in the way of editing; add ?offline to try it.
if ('serviceWorker' in navigator && (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.search === '?offline')) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('No offline copy:', err));
}
