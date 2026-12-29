// Everything Dumbo remembers lives in this browser's localStorage.

const KEY = 'dumbo:';

export const DEFAULTS = {
  // Pieces
  finish: 'wood', whitePiece: '#e3c08a', blackPiece: '#3a2015', shape: 'staunton',
  // 2D board: the drawn set and plain squares, or pictures of the 3D ones
  pieces2d: 'flat', flatWhite: '#f7ecd6', flatBlack: '#57504a', texture2d: false,
  // Board
  boardFinish: 'wood', lightSquare: '#b98a55', darkSquare: '#663b22', frame: '#1f120b', trim: '#b8924a',
  // Interface
  theme: 'brass', bg: '#000000', text: '#f4ead5', accent: '#e0b354', accent2: '#a9753f', textSize: 100,
  // Behaviour
  view: '3d', quality: 'high', speed: 220, sound: true, coords: true, dots: true, lastMove: true, autoQueen: false, premoves: true,
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(KEY + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(KEY + key, JSON.stringify(value)); return true; } catch { return false; }
}

const saved = read('settings', {});
export const settings = Object.fromEntries(Object.entries(DEFAULTS)
  .map(([k, v]) => [k, typeof saved[k] === typeof v ? saved[k] : v]));

const listeners = new Set();
export const onSettings = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setSettings(patch) {
  Object.assign(settings, patch);
  write('settings', settings);
  for (const fn of listeners) fn(patch);
}

export const profile = {
  rating: 500, ratedGames: 0, seeded: false,
  puzzleRating: 700, puzzlesSolved: 0, puzzlesTried: 0, bestStreak: 0,
  lessons: {}, setup: {},
  // What the puzzle page remembers between visits, and the best timed runs.
  puzzles: { seen: [], missed: [], theme: '', level: 'auto', streak: 0 }, runs: {},
  ...read('profile', {}),
};
export const saveProfile = () => write('profile', profile);

const MAX_GAMES = 200;
export const games = read('games', []);
export function saveGame(g) {
  const i = games.findIndex((x) => x.id === g.id);
  if (i >= 0) games[i] = g; else games.unshift(g);
  games.length = Math.min(games.length, MAX_GAMES);
  // Reviews take most of the room and can be made again, so the oldest go first.
  for (let k = games.length - 1; !write('games', games); k--) {
    if (k < 1) return false;
    if (games[k] !== g) delete games[k].review;
  }
  return true;
}
export function deleteGame(id) {
  const i = games.findIndex((x) => x.id === id);
  if (i >= 0) games.splice(i, 1);
  write('games', games);
}

export const loadCurrent = () => read('current', null);
export const saveCurrent = (g) => write('current', g);

export const loadSavedAnalysis = () => read('analysis', null);
export const saveAnalysis = (a) => write('analysis', a);

const PARTS = { settings: 'object', profile: 'object', games: 'array', current: 'object', analysis: 'object' };
/** Everything Dumbo has saved, as text for a backup file. */
export function exportAll() {
  const data = Object.fromEntries(Object.keys(PARTS).map((k) => [k, read(k, null)]).filter(([, v]) => v));
  return JSON.stringify({ app: 'dumbo', version: 1, saved: new Date().toISOString(), data });
}
/** Replaces everything with a backup. Throws when the file is not one. The page must reload afterwards. */
export function importAll(text, gameOk) {
  const file = JSON.parse(text);
  if (file?.app !== 'dumbo' || !file.data || typeof file.data !== 'object') throw new Error('Not a Dumbo backup');
  const parts = Object.entries(PARTS).filter(([k, kind]) => file.data[k] && (Array.isArray(file.data[k]) ? 'array' : typeof file.data[k]) === kind);
  if (!parts.length) throw new Error('Empty backup');
  const before = Object.fromEntries(Object.keys(PARTS).map((k) => [k, localStorage.getItem(KEY + k)]));
  clearAll();
  const saved = parts.every(([k]) => write(k, k === 'games' ? file.data.games.filter(gameOk) : file.data[k]));
  if (saved) return;
  for (const [k, v] of Object.entries(before)) if (v != null) localStorage.setItem(KEY + k, v);
  throw new Error('Not enough room');
}

export function clearAll() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k);
}

/** Moves the player's estimated rating after a result (1, 0.5 or 0). Returns the change. */
export function updateRating(botRating, score) {
  const expected = 1 / (1 + 10 ** ((botRating - profile.rating) / 400));
  const k = profile.ratedGames < 8 ? 96 : 40;
  const before = profile.rating;
  profile.rating = Math.round(Math.min(2400, Math.max(100, before + k * (score - expected))));
  profile.ratedGames++;
  profile.seeded = true;
  saveProfile();
  return profile.rating - before;
}
