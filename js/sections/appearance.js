// Appearance: every look and behaviour setting, previewed live on the board.
import { settings, setSettings, DEFAULTS } from '../store.js';
import { h, icon, choice, toggle } from '../util.js';
import { tabs } from '../ui.js';
import { contrast } from '../theme.js';
import { FINISHES, PIECE_PRESETS, BOARD_PRESETS, SHAPES, THEMES } from '../board/looks.js';

let host, close, tab = 'pieces';

function color(label, key, extra) {
  return h('label.color', h('input', { type: 'color', value: settings[key], oninput: (e) => { setSettings({ [key]: e.target.value }); extra?.(); } }), label);
}
const pressed = (on) => ({ 'aria-pressed': String(on) });

function swatches(rows, isOn, onpick, cls = '') {
  return h(`div.swatches${cls}`, rows.map((r) => h('button', { ...pressed(isOn(r)), onclick: () => { onpick(r); render(); } },
    h('span', { style: { display: 'flex' } }, r.colors.map((c) => h('i', { style: { background: c } }))), r.name)));
}

let previewRun = {};
/** A white and a black knight per finish, rendered by the same materials the board uses. */
function finishGrid() {
  const mine = (previewRun = {});
  const grid = h('div.finishes', Object.entries(FINISHES).map(([id, label]) => {
    const p = PIECE_PRESETS[id][0];
    return h('button', { ...pressed(settings.finish === id), 'data-finish': id, onclick: () => { setSettings({ finish: id, whitePiece: p[1], blackPiece: p[2] }); render(); } }, h('span.pair', h('span.ph'), h('span.ph')), label);
  }));
  (async () => {
    try {
      const { pieceImage } = await import('../board/board3d.js');
      for (const b of grid.children) {
        await new Promise((r) => setTimeout(r));
        if (mine !== previewRun) return;
        const id = b.dataset.finish, key = id + settings.shape;
        const srcs = (finishGrid.cache[key] ||= PIECE_PRESETS[id][0].slice(1).map((color) => pieceImage({ finish: id, color, shape: settings.shape, type: 'n', size: 152 })));
        b.firstChild.replaceChildren(...srcs.map((src) => h('img', { src, alt: '' })));
      }
    } catch { /* Labels alone are enough without WebGL. */ }
  })();
  return grid;
}
finishGrid.cache = {};

const pages = {
  pieces: () => [
    h('section.stack', h('h3', 'Material'), finishGrid()),
    h('section.stack', h('h3', 'Colours'),
      swatches(PIECE_PRESETS[settings.finish].map(([name, w, b]) => ({ name, colors: [w, b] })),
        (r) => r.colors[0] === settings.whitePiece && r.colors[1] === settings.blackPiece,
        (r) => setSettings({ whitePiece: r.colors[0], blackPiece: r.colors[1] }), '.round'),
      h('div.colors', color('White pieces', 'whitePiece'), color('Black pieces', 'blackPiece'))),
    choice({ label: 'Shape', options: Object.entries(SHAPES), value: settings.shape, onchange: (shape) => { setSettings({ shape }); render(); } }),
    toggle({ label: 'Simple icons in 2D', note: 'Flat outlines in place of pictures of the set', value: settings.flatIcons, onchange: (flatIcons) => setSettings({ flatIcons }) }),
  ],
  board: () => [
    h('section.stack', h('h3', 'Presets'),
      swatches(BOARD_PRESETS.map(([name, boardFinish, l, d, f, t]) => ({ name, colors: [l, d, f, t], set: { boardFinish, lightSquare: l, darkSquare: d, frame: f, trim: t } })),
        (r) => Object.entries(r.set).every(([k, v]) => settings[k] === v), (r) => setSettings(r.set))),
    choice({ label: 'Material', options: Object.entries(FINISHES).filter(([id]) => id !== 'glass'), value: settings.boardFinish, onchange: (boardFinish) => { setSettings({ boardFinish }); render(); } }),
    h('section.stack', h('h3', 'Colours'), h('div.colors', color('Light squares', 'lightSquare'), color('Dark squares', 'darkSquare'), color('Frame', 'frame'), color('Inlay and letters', 'trim'))),
    toggle({ label: 'Show coordinates', value: settings.coords, onchange: (coords) => setSettings({ coords }) }),
  ],
  interface: () => {
    const warn = h('p', { role: 'status' });
    const check = () => {
      const r = Math.min(contrast(settings.text, settings.bg), contrast(settings.accent, settings.bg));
      warn.textContent = r < 3 ? 'These colours are close together, so some text will be hard to read.' : '';
    };
    check();
    const custom = () => { settings.theme = 'custom'; check(); };
    return [
      h('section.stack', h('h3', 'Colour scheme'),
        swatches(THEMES.map(([id, name, bg, text, accent, accent2]) => ({ id, name, colors: [bg, text, accent, accent2], set: { theme: id, bg, text, accent, accent2 } })),
          (r) => ['bg', 'text', 'accent', 'accent2'].every((k) => settings[k] === r.set[k]), (r) => setSettings(r.set))),
      h('section.stack', h('h3', 'Your own colours'),
        h('div.colors', color('Background', 'bg', custom), color('Text', 'text', custom), color('Highlight', 'accent', custom), color('Second highlight', 'accent2', custom)), warn),
      h('label.field', h('span', 'Text size'), h('input', { type: 'range', min: 85, max: 130, step: 5, value: String(settings.textSize), oninput: (e) => setSettings({ textSize: +e.target.value }) })),
    ];
  },
  playing: () => [
    choice({ label: 'Board view', options: [['3d', '3D'], ['2d', '2D']], value: settings.view, onchange: (view) => setSettings({ view }) }),
    choice({ label: '3D detail', options: [['high', 'Full'], ['low', 'Reduced']], value: settings.quality, onchange: (quality) => setSettings({ quality }) }),
    h('p.muted', { style: { 'margin-top': '-16px' } }, 'Reduced turns off shadows and refraction. Try it if the board feels slow.'),
    choice({ label: 'Piece movement', options: [[0, 'Instant'], [140, 'Fast'], [220, 'Normal'], [420, 'Slow']], value: settings.speed, onchange: (speed) => setSettings({ speed }) }),
    h('div', toggle({ label: 'Sounds', value: settings.sound, onchange: (sound) => setSettings({ sound }) }),
      toggle({ label: 'Show legal moves', value: settings.dots, onchange: (dots) => setSettings({ dots }) }),
      toggle({ label: 'Highlight the last move', value: settings.lastMove, onchange: (lastMove) => setSettings({ lastMove }) }),
      toggle({ label: 'Always promote to a queen', value: settings.autoQueen, onchange: (autoQueen) => setSettings({ autoQueen }) })),
  ],
};

function render(focusTab) {
  const scroll = host.querySelector('.scroll')?.scrollTop || 0;
  const same = host.dataset.tab === tab;
  host.dataset.tab = tab;
  const body = h('div.scroll',
    h('div.row.between', h('h1', 'Appearance'), h('button.icon-btn', { 'aria-label': 'Close appearance', title: 'Close', onclick: close }, icon('close'))),
    tabs([['pieces', 'Pieces'], ['board', 'Board'], ['interface', 'Interface'], ['playing', 'Playing']], tab, (t, viaKey) => { tab = t; render(viaKey); }),
    ...pages[tab]());
  host.replaceChildren(body, h('div.foot', h('button.btn.primary', { onclick: close }, 'Done'),
    h('button.btn', { onclick: () => { setSettings({ ...DEFAULTS }); render(); } }, 'Reset to default')));
  if (same) body.scrollTop = scroll;
  if (focusTab) host.querySelector('[role=tab][aria-selected=true]').focus();
}

export const appearance = {
  render(el, onclose) {
    host = el;
    close = onclose;
    render();
  },
};
