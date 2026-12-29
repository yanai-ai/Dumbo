// Dumbo's own flat piece set, drawn in a 100×100 box. Turned parts are written as
// the right half of an outline and mirrored, which also gives the hard-edged
// shadow for free: it is the strip between the outline and a narrower copy.
import { svg } from '../util.js';

/** Colours to start from: [name, white, black]. */
export const FLAT_PRESETS = [
  ['Ivory and charcoal', '#f7ecd6', '#57504a'],
  ['Brass and black', '#e8c069', '#37302f'],
  ['White and black', '#ffffff', '#3b3b3f'],
  ['Cream and oxblood', '#f4e6c8', '#7a2c2c'],
  ['Silver and navy', '#e3e8ee', '#33466b'],
];

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => { const [x, y] = [channels(a), channels(b)]; return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = (hex) => { const [r, g, b] = channels(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

const n = (v) => +v.toFixed(2);
/** Half outline [[x, y], [x1, y1, x2, y2, x, y], …] → points running back the other way. */
function reversed(half) {
  const ends = half.map((s) => s.slice(-2)), out = [];
  for (let i = half.length - 1; i > 0; i--) {
    const s = half[i], to = ends[i - 1];
    out.push(s.length === 6 ? [s[2], s[3], s[0], s[1], ...to] : to);
  }
  return out;
}
const scaled = (segs, k) => segs.map((s) => s.map((v, i) => (i % 2 ? v : v * k)));
const draw = (segs) => segs.map((s) => (s.length === 6 ? 'C' : 'L') + s.map((v, i) => n(i % 2 ? v : 50 + v)).join(' ')).join('');
const outline = (half) => `M${n(50 + half[0][0])} ${half[0][1]}${draw(half.slice(1))}${draw(scaled([half.at(-1), ...reversed(half)], -1))}Z`;
const strip = (half, k, side = 1) => `M${n(50 + side * half[0][0])} ${half[0][1]}${draw(scaled(half.slice(1), side))}${draw(scaled([half.at(-1).slice(-2), ...reversed(half)], k * side))}Z`;

const box = (w, top, bottom, r = 3) => [[0, top], [w - r, top], [w - r / 3, top, w, top + r / 3, w, top + r], [w, bottom - r], [w, bottom - r / 3, w - r / 3, bottom, w - r, bottom], [0, bottom]];
const disc = (r, y) => [[0, y - r], [r * 0.552, y - r, r, y - r * 0.552, r, y], [r, y + r * 0.552, r * 0.552, y + r, 0, y + r]];
/** Collars and plinths: k keeps their shadow edge in line with the body's. */
const ring = (w, top, bottom, k, r) => Object.assign(box(w, top, bottom, r), { k });
const plinth = (w) => ring(w, 80, 92, 0.32, 4);

// Every part is a half outline, drawn from back to front.
const PARTS = {
  p: [[[0, 52], [7, 52], [8, 64, 13, 73, 21, 82], [0, 82]], plinth(25), disc(14.5, 34.5), ring(15.5, 48.5, 55.5, 0.36)],
  r: [[[0, 40], [15, 40], [15, 56, 17, 69, 24, 82], [0, 82]], plinth(29), ring(18, 37, 45, 0.38)],
  b: [[[0, 58], [8, 58], [9, 68, 14, 75, 22, 82], [0, 82]], plinth(27), disc(5, 13), [[0, 17], [10, 24, 20, 35, 19, 45], [18, 52, 14, 56, 10, 58], [0, 58]], ring(16, 56, 63, 0.4)],
  q: [[[0, 60], [14, 60], [14, 69, 18, 76, 26, 82], [0, 82]], plinth(31), ring(20, 57, 64, 0.36)],
  k: [[[0, 60], [14, 60], [14, 69, 18, 76, 26, 82], [0, 82]], plinth(31), [[0, 32], [9, 23, 30, 24, 29, 39], [28, 48, 21, 53, 17, 60], [0, 60]], ring(20, 57, 64, 0.36)],
  n: [plinth(29)],
};
// Shapes that are not turned: [outline, shadow, highlight for dark pieces].
const EXTRA = {
  r: ['M25 18h13v7h6.5v-7h11v7h6.5v-7h13v14c0 4-2 6-5 7H30c-3-1-5-3-5-7Z', 'M62 18h13v14c0 4-2 6-5 7H59c3-4 3-8 3-14Z', 'M25 18h5v14c0 4 1 6 3 7h-3c-3-1-5-3-5-7Z'],
  q: ['M32 60C29 49 24 39 19 31L34 42 35.5 23 45 39 50 18 55 39 64.5 23 66 42 81 31C76 39 71 49 68 60Z', 'M59 60C61 50 63 38 64.5 23L66 42 81 31C76 39 71 49 68 60Z', 'M32 60C29 49 24 39 19 31L25 35.500C30 43 34 51 37 60Z'],
  k: ['M45.5 6h9v6h6v8h-6v9h-9v-9h-6v-8h6Z', 'M51.5 6h3v6h6v8h-6v9h-3Z', ''],
  n: ['M73 82C75 75 75 70 74 64.5L80.5 62C80.5 54 78.5 49 74 45.5L79 43C77.5 35.5 74 31 68 28L71 24.5C66.5 20 61 17.5 55 17L51.5 6 43 16.5C35.5 19 31.5 25 29.5 32.5C27.5 39.5 20.5 44.5 16.5 50.5C12 57 14 65.5 20.5 66.5C26 67.5 28.5 63.5 33 62.5C39 61.5 43.5 60 47 55.5C48 65 32 68 29 82Z',
    'M73 82C75 75 75 70 74 64.5L80.5 62C80.5 54 78.5 49 74 45.5L79 43C77.5 35.5 74 31 68 28L71 24.5C66.5 20 61 17.5 55 17C62 26 65 37 63.5 48C62 60 58 70 59 82Z',
    'M43 16.5C35.5 19 31.5 25 29.5 32.5C27.5 39.5 20.5 44.5 16.5 50.5L20 53C24 47 31 42 33 34C35 27 38 22 45 19.5Z'],
};
const MARKS = { n: 'M20.5 55.5l1.2 .8M37.5 32.500l3 1.200', b: 'M61.5 27.5 51 41.5' };
const GROOVES = { k: 'M24.5 47.5C40 43 60 43 75.5 47.5', n: 'M47 55.5C51 51.500 52 47 50.5 42.5' };
const BALLS = [[19, 28], [35, 20], [50, 14], [65, 20], [81, 28]];

/** Puts the set's colours in CSS variables, so every piece on the page follows them. */
export function applyFlat(s) {
  const root = document.documentElement.style, darkPage = lum(s.bg) < 0.45;
  for (const [c, fill] of [['w', s.flatWhite], ['b', s.flatBlack]]) {
    const light = lum(fill) > 0.55, line = mix(fill, light ? '#2a1808' : '#000000', light ? 0.8 : 0.74);
    const vars = { fill, line, shade: mix(fill, line, light ? 0.24 : 0.4), shine: light ? fill : mix(fill, '#ffffff', 0.28), mark: light ? line : mix(fill, '#fff6e4', 0.75),
      // Outline for pieces that sit on the page instead of on a square.
      rim: darkPage && !light ? mix(fill, '#fff0d6', 0.62) : line };
    for (const [k, v] of Object.entries(vars)) root.setProperty(`--${c}-${k}`, v);
  }
  root.setProperty('--sq-light', s.lightSquare);
  root.setProperty('--sq-dark', s.darkSquare);
}
export const FLAT_KEYS = ['flatWhite', 'flatBlack', 'lightSquare', 'darkSquare', 'bg'];

/** One piece as an inline SVG. Its colours come from applyFlat. */
export function flatPiece([side, type]) {
  const v = (k) => `var(--${side}-${k})`, kids = [];
  const fill = (d, k) => d && kids.push(svg('path', { d, style: `fill:${v(k)}` }));
  const stroke = (d, k, w) => d && kids.push(svg('path', { d, class: k === 'line' ? 'ln' : null, style: `fill:none;stroke:${v(k)};stroke-width:${w};stroke-linejoin:round;stroke-linecap:round` }));
  const part = (d, shade, shine) => { fill(d, 'fill'); fill(shade, 'shade'); fill(shine, 'shine'); stroke(d, 'line', 3.6); };
  const extra = () => EXTRA[type] && part(...EXTRA[type]);
  if (type === 'k' || type === 'q') extra();
  for (const half of PARTS[type]) part(outline(half), strip(half, half.k || 0.42), strip(half, half.k ? 0.86 : 0.74, -1));
  if (type === 'r' || type === 'n') extra();
  if (type === 'q') for (const [cx, cy] of BALLS) kids.push(svg('circle', { cx, cy, r: 4.8, style: `fill:${v('fill')};stroke:${v('line')};stroke-width:3.2` }));
  stroke(GROOVES[type], 'line', 3.2);
  stroke(MARKS[type], 'mark', 3.6);
  return svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, ...kids);
}
