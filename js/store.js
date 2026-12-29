// Everything Dumbo remembers lives in this browser's localStorage.

const KEY = 'dumbo:';

export const DEFAULTS = {
  // Pieces
  finish: 'wood', whitePiece: '#e3c08a', blackPiece: '#3a2015', shape: 'staunton', flatIcons: false,
  // Board
  boardFinish: 'wood', lightSquare: '#b98a55', darkSquare: '#663b22', frame: '#1f120b', trim: '#b8924a',
  // Interface
  theme: 'brass', bg: '#000000', text: '#f4ead5', accent: '#e0b354', accent2: '#a9753f', textSize: 100,
  // Behaviour
  view: '3d', quality: 'high', speed: 220, sound: true, coords: true, dots: true, lastMove: true, autoQueen: false,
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
  ...read('profile', {}),
};
export const saveProfile = () => write('profile', profile);

const MAX_GAMES = 200;
export const games = read('games', []);
export function saveGame(g) {
  const i = games.findIndex((x) => x.id === g.id);
  if (i >= 0) games[i] = g; else games.unshift(g);
  games.length = Math.min(games.length, MAX_GAMES);
  write('games', games);
}
export function deleteGame(id) {
  const i = games.findIndex((x) => x.id === id);
  if (i >= 0) games.splice(i, 1);
  write('games', games);
}

export const loadCurrent = () => read('current', null);
export const saveCurrent = (g) => write('current', g);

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
