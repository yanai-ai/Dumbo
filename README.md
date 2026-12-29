# Dumbo https://yanai-ai.github.io/Dumbo/

A chess app that runs entirely in the browser. Play a bot rated anywhere from 100 to 2000, or one that adapts to you, on a 3D board you can restyle.

There is no build step, no account and no server code. Your games and settings stay in your browser.

## Run it

The app has to be served over `http://`. Opening `index.html` from disk will not work, because browsers block modules and workers on `file://`.

With Node 18 or later:

```
node tools/serve.mjs
```

Or with Python:

```
python -m http.server 8123
```

Then open http://localhost:8123.

### Put it on GitHub Pages

1. Push these files to a repository.
2. Open Settings, then Pages.
3. Under "Build and deployment", deploy from a branch, choose `main` and `/ (root)`, and save.

All paths are relative, so it works from `username.github.io/repository`.

## What is in it

**Play.** Choose a rating from 100 to 2000 in steps of 50, or Adaptive. Six opponents have different styles. Clocks, hints, take-backs, draw offers and premoves are included.

**Game review.** After a game, Dumbo checks every move with Stockfish and shows:

- the rating each side played like, with accuracy
- how many moves were brilliant, great, best, excellent, good, book, inaccuracies, mistakes, misses and blunders
- why a move was good or bad, what was better, and how the punishment runs
- a graph of the game with its turning points
- a chance to replay your mistakes and find the better move

Games from chess.com, Lichess or anywhere else can be reviewed too: paste the PGN under More, Games and stats.

**Learn.** Short lessons you play on the board, from how the rook moves to basic checkmates.

**Puzzles.** 975 positions from real Lichess games, matched to your puzzle rating or filtered by theme. The ones you miss are kept for another try. There are two timed modes: three minutes, or as far as you get before three misses.

**Engine.** Stockfish analysis of any position, with several lines at once.

**More.** Saved games and stats, an opening explorer, a board editor, and two players on one device. You can save everything to a backup file and restore it in another browser.

**Appearance.** Nine piece materials (wood, polished and brushed metal, plastic, gloss lacquer, clear and frosted glass, marble, ceramic), two piece shapes, board materials, interface themes, and a colour picker for every part. Switch between 3D and 2D at any time. The 2D board has its own flat piece set, drawn for Dumbo, or can show pictures of your 3D set.

**Offline.** After the first visit Dumbo opens without a connection, and most browsers can install it as an app.

## Controls

| Action | How |
| --- | --- |
| Move | Drag a piece, or select it and then a marked square |
| Draw an arrow | Right-click and drag |
| Ring a square | Right-click it |
| Premove | Move a piece while the bot is thinking; right-click or select elsewhere to cancel |
| Castle | Move the king two squares, or onto the rook |
| Change arrow colour | Hold Shift (red), Ctrl (green) or Alt (blue) |
| Clear arrows | Left-click the board |
| Turn the 3D camera | Drag an empty part of the board |
| Step through moves | Left and right arrow keys; Home and End for the first and last move |
| Turn the board round | F |
| Play by keyboard | Tab to the board, arrow keys to choose a square, Enter to pick up and place |

## How the ratings work

The ratings are estimates, not official Elo.

The bot scores moves with a shallow Stockfish search, then adds noise and sometimes overlooks things, by an amount that depends on the rating. From about 1300 up, the levels were tuned against Stockfish's own strength limiter in fast games. That limiter does not go below 1320, so lower levels were spaced by playing the bot against itself.

"Played like" in the review comes from accuracy, fitted to games the bot played at known ratings, and blended with your current rating. Accuracy in a single game varies a lot, especially above 1500, so read it as a rough guide that can be several hundred points out.

You can repeat both measurements:

```
node tools/calibrate.mjs
node tools/fit-ratings.mjs
```

## Project layout

```
index.html        page shell
css/app.css       all styles
js/main.js        start-up and routing
js/sections/      one file per section
js/board/         shared board, 3D and 2D renderers, materials, looks
js/engine.js      Stockfish worker wrapper
js/bot.js         bot strength and personalities
js/review.js      move grading and rating estimate
js/pgn.js         reading games from other sites
sw.js             offline copy; raise VERSION after changing anything in vendor/
data/             lessons, openings, puzzles
tools/            local server, content check, calibration
vendor/           third-party code and fonts
```

`npm test` checks every lesson, opening and puzzle for illegal moves.

## Licence

Dumbo is released under the GNU General Public License, version 3 or later, because it ships with Stockfish. See [LICENSE](LICENSE).

| Included | Licence |
| --- | --- |
| [Stockfish](https://stockfishchess.org), through [Stockfish.js](https://github.com/nmrugg/stockfish.js) | GPL-3.0 |
| [three.js](https://threejs.org) | MIT |
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause |
| [Federo](https://fonts.google.com/specimen/Federo) and [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) | SIL Open Font License 1.1 |
| Puzzles from the [Lichess database](https://database.lichess.org) | CC0 |

Licence texts are next to each item in `vendor/`.
