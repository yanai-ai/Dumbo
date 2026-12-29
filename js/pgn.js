// Reading games from PGN text, for the engine board and imported games.
import { Chess } from '../vendor/chess/chess.js';
import { START } from './util.js';

/** The first game in the text: { start, sans, headers }. Throws when there is none. */
export function readPgn(text) {
  // Files can hold many games; each starts with a block of [headers].
  const one = text.trim().split(/\n\s*\n(?=\[Event\s)/)[0];
  const c = new Chess();
  c.loadPgn(one);
  const sans = c.history(), headers = c.getHeaders();
  if (!sans.length) throw new Error('No moves');
  return { start: headers.FEN || START, sans, headers };
}
