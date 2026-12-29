// [ECO, name, moves, idea]
export const OPENINGS = [
  ['C50', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4', 'White aims the bishop at f7 and castles quickly.'],
  ['C53', 'Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', 'Both sides build slowly. White prepares d4 behind c3.'],
  ['C51', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3', 'White gives a pawn to win time and take the centre.'],
  ['C55', 'Two Knights Defence', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'Black attacks e4 at once and accepts sharp play.'],
  ['C57', 'Two Knights: Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7', 'White sacrifices a knight to drag the king into the open.'],
  ['C60', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5', 'White pressures the knight that guards e5.'],
  ['C65', 'Ruy Lopez: Berlin Defence', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'Solid for Black, often heading for an early endgame.'],
  ['C84', 'Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'A long manoeuvring game with chances on both wings.'],
  ['C44', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4', 'White opens the centre immediately.'],
  ['C47', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6', 'Natural development and a symmetrical, steady game.'],
  ['C42', 'Petrov Defence', 'e4 e5 Nf3 Nf6', 'Black counterattacks e4 and keeps things level.'],
  ['C41', 'Philidor Defence', 'e4 e5 Nf3 d6', 'Black holds e5 with a pawn and accepts less space.'],
  ['C30', "King's Gambit", 'e4 e5 f4', 'White offers a pawn to open the f-file.'],
  ['C25', 'Vienna Game', 'e4 e5 Nc3', 'White develops first and may push f4 next.'],
  ['C23', "Bishop's Opening", 'e4 e5 Bc4', 'White eyes f7 and stays flexible with the knight.'],
  ['C20', "King's Pawn Game: Wayward Queen", 'e4 e5 Qh5', 'A beginner attack on e5 and f7. Black defends with Nc6 and gains time.'],
  ['B20', 'Sicilian Defence', 'e4 c5', 'Black fights for d4 from the side and unbalances the game.'],
  ['B90', 'Sicilian: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Flexible and sharp. The a-pawn move keeps pieces off b5.'],
  ['B70', 'Sicilian: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Black’s bishop on g7 rakes the long diagonal.'],
  ['B33', 'Sicilian: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', 'Black takes space and lives with a hole on d5.'],
  ['B22', 'Sicilian: Alapin', 'e4 c5 c3', 'White prepares d4 and avoids the main lines.'],
  ['B21', 'Sicilian: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3', 'White gives a pawn for open lines and fast development.'],
  ['C00', 'French Defence', 'e4 e6 d4 d5', 'Solid for Black, though the light-squared bishop is shut in.'],
  ['C02', 'French: Advance', 'e4 e6 d4 d5 e5', 'White takes space. Black attacks the chain with c5.'],
  ['C15', 'French: Winawer', 'e4 e6 d4 d5 Nc3 Bb4', 'Black pins the knight and accepts doubled-edged play.'],
  ['B10', 'Caro-Kann Defence', 'e4 c6 d4 d5', 'As firm as the French, with the bishop free to come out.'],
  ['B12', 'Caro-Kann: Advance', 'e4 c6 d4 d5 e5 Bf5', 'White gains space and Black develops outside the chain.'],
  ['B18', 'Caro-Kann: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'Black develops cleanly and stays compact.'],
  ['B01', 'Scandinavian Defence', 'e4 d5 exd5 Qxd5 Nc3 Qa5', 'Black clears the centre at the cost of early queen moves.'],
  ['B02', 'Alekhine Defence', 'e4 Nf6', 'Black invites the pawns forward, then attacks them.'],
  ['B07', 'Pirc Defence', 'e4 d6 d4 Nf6 Nc3 g6', 'Black lets White build a centre and strikes later.'],
  ['D06', "Queen's Gambit", 'd4 d5 c4', 'White offers a wing pawn to loosen Black’s centre.'],
  ['D20', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4', 'Black takes, then gives the pawn back for easy development.'],
  ['D30', "Queen's Gambit Declined", 'd4 d5 c4 e6', 'Black keeps a strong point on d5.'],
  ['D10', 'Slav Defence', 'd4 d5 c4 c6', 'Black supports d5 without blocking the bishop.'],
  ['D02', 'London System', 'd4 d5 Nf3 Nf6 Bf4', 'A dependable setup White can use against almost anything.'],
  ['D08', 'Albin Countergambit', 'd4 d5 c4 e5', 'Black gives a pawn for a wedge on d4.'],
  ['E60', "King's Indian Defence", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'Black yields the centre and plans a kingside attack.'],
  ['D80', 'Grünfeld Defence', 'd4 Nf6 c4 g6 Nc3 d5', 'Black invites a big centre and then hits it.'],
  ['E20', 'Nimzo-Indian Defence', 'd4 Nf6 c4 e6 Nc3 Bb4', 'Black pins the knight to control e4.'],
  ['E12', "Queen's Indian Defence", 'd4 Nf6 c4 e6 Nf3 b6', 'Black’s bishop goes to b7 to watch e4.'],
  ['E00', 'Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2', 'White’s bishop presses along the long diagonal.'],
  ['A60', 'Modern Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6', 'Black plays for the queenside pawn majority.'],
  ['A57', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5', 'Black gives a pawn for lasting pressure on the a and b files.'],
  ['A80', 'Dutch Defence', 'd4 f5', 'Black claims e4 and aims at the kingside.'],
  ['A45', 'Trompowsky Attack', 'd4 Nf6 Bg5', 'White sidesteps theory by hitting the knight.'],
  ['A10', 'English Opening', 'c4', 'White controls d5 from the wing.'],
  ['A20', "English: King's English", 'c4 e5', 'A reversed Sicilian with an extra move for White.'],
  ['A04', 'Réti Opening', 'Nf3 d5 c4', 'White attacks the centre before occupying it.'],
  ['A02', "Bird's Opening", 'f4', 'White takes hold of e5.'],
  ['A00', "Fool's Mate", 'f3 e5 g4 Qh4#', 'The shortest checkmate there is. Keep the f and g pawns home.'],
];

const LINES = OPENINGS.map(([eco, name, moves, idea]) => ({ eco, name, moves: moves.split(' '), idea }));
export const openingList = LINES;

/** The most specific named opening these moves have passed through. */
export function findOpening(sans) {
  let best = null;
  for (const o of LINES) {
    if (o.moves.length <= sans.length && o.moves.every((m, i) => m === sans[i]) && (!best || o.moves.length > best.moves.length)) best = o;
  }
  return best;
}
export const openingName = (sans) => findOpening(sans)?.name || null;

/** Next moves known from this point → the openings each leads to. */
export function continuations(sans) {
  const next = new Map();
  for (const o of LINES) {
    if (o.moves.length > sans.length && sans.every((m, i) => m === o.moves[i])) {
      const m = o.moves[sans.length];
      if (!next.has(m)) next.set(m, []);
      next.get(m).push(o);
    }
  }
  return next;
}
