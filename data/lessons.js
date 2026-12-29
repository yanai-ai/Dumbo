// Lesson steps come in four kinds:
//   read     text only, optionally with arrows and marks
//   collect  move one piece onto every target square; captures allowed
//   move     play one of the listed moves (SAN)
//   mate     win the position by checkmate against Stockfish
// tools/check-content.mjs verifies every position and answer.

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const LESSONS = [
  {
    group: 'The basics', items: [
      { id: 'rook', title: 'The rook', steps: [
        { kind: 'read', fen: '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1', arrows: ['d4d8', 'd4d1', 'd4a4', 'd4h4'], text: 'A rook moves any distance along a rank or a file, as long as nothing is in the way.' },
        { kind: 'collect', fen: '7k/8/8/8/8/8/8/R3K3 w - - 0 1', piece: 'a1', targets: ['a7', 'f7', 'f3'], text: 'Bring the rook to each marked square.' }] },
      { id: 'bishop', title: 'The bishop', steps: [
        { kind: 'read', fen: '4k3/8/8/8/3B4/8/8/4K3 w - - 0 1', arrows: ['d4a7', 'd4h8', 'd4a1', 'd4g1'], text: 'A bishop moves any distance diagonally. It never leaves the colour it starts on.' },
        { kind: 'collect', fen: '6k1/8/8/8/8/8/8/2B1K3 w - - 0 1', piece: 'c1', targets: ['f4', 'b8', 'a7'], text: 'Bring the bishop to each marked square.' }] },
      { id: 'queen', title: 'The queen', steps: [
        { kind: 'read', fen: '1k6/8/8/8/3Q4/8/8/2K5 w - - 0 1', arrows: ['d4d8', 'd4h4', 'd4a4', 'd4h8', 'd4a1', 'd4g1', 'd4a7', 'd4d1'], text: 'The queen moves like a rook and a bishop combined. She is the strongest piece, so bring her out with care.' },
        { kind: 'collect', fen: '8/8/8/8/8/k7/8/3QK3 w - - 0 1', piece: 'd1', targets: ['d5', 'g8', 'g2'], text: 'Bring the queen to each marked square. Three moves are enough.' }] },
      { id: 'knight', title: 'The knight', steps: [
        { kind: 'read', fen: '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', arrows: ['d4e6'], marks: ['b5', 'c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3'], text: 'A knight goes two squares one way and one to the side. It is the only piece that can jump over others.' },
        { kind: 'collect', fen: '7k/8/8/8/8/8/PPP5/1N2K3 w - - 0 1', piece: 'b1', targets: ['c3', 'd5', 'f4'], text: 'Jump the knight out to each marked square.' }] },
      { id: 'king', title: 'The king and check', steps: [
        { kind: 'read', fen: '7k/8/8/8/3K4/8/8/8 w - - 0 1', arrows: ['d4d5', 'd4e5', 'd4e4', 'd4e3', 'd4d3', 'd4c3', 'd4c4', 'd4c5'], text: 'The king moves one square in any direction. He may never step onto a square the other side attacks.' },
        { kind: 'move', fen: '4r2k/8/8/8/8/8/3P1P2/3QKB2 w - - 0 1', answers: ['Be2', 'Qe2'], text: 'Your king is in check from the rook. Block the file with a piece.', why: 'Moving away, blocking and capturing the attacker are the three ways out of check. Your king has no safe square here.' },
        { kind: 'move', fen: '4r1k1/8/8/7B/8/8/3P1P2/3QKR2 w - - 0 1', answers: ['Bxe8'], text: 'In check again. This time, remove the attacker.', why: 'Capturing the checking piece wins a rook as well.' }] },
      { id: 'pawn', title: 'Pawns and promotion', steps: [
        { kind: 'read', fen: '4k3/8/8/3p1p2/4P3/8/P7/4K3 w - - 0 1', arrows: ['a2a3', 'a2a4', 'e4d5', 'e4f5'], text: 'Pawns go straight ahead: one square, or two from their first position. They capture one square diagonally forward.' },
        { kind: 'move', fen: '8/3P1k2/8/8/8/8/8/4K3 w - - 0 1', answers: ['d8=Q', 'd8=Q+'], text: 'A pawn that reaches the last rank becomes another piece. Promote to a queen.', why: 'A queen is nearly always the right choice.' },
        { kind: 'move', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', answers: ['exd6'], text: 'Black just pushed the d-pawn two squares, landing beside yours. Capture it en passant, as if it had moved only one.', why: 'This is allowed only on the very next move.' }] },
      { id: 'castling', title: 'Castling', steps: [
        { kind: 'read', fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', arrows: ['e1g1', 'e1c1'], text: 'Once per game the king may move two squares towards a rook, and the rook hops to his other side. Neither may have moved before, and the king may not castle out of, through or into check.' },
        { kind: 'move', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', answers: ['O-O'], text: 'Castle on the kingside: move the king two squares to the right.', why: 'Your king is tucked away and your rook joins the game.' }] },
      { id: 'mate', title: 'Checkmate', steps: [
        { kind: 'read', fen: '4R1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', marks: ['g8'], arrows: ['e8g8'], text: 'Checkmate ends the game: the king is attacked and nothing can save him. Here his own pawns block the way out.' },
        { kind: 'move', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', answers: ['Ra8#'], text: 'Give checkmate on the back rank.', why: 'The rook covers the whole rank and the pawns trap their king.' },
        { kind: 'move', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', answers: ['Qxf7#'], text: 'Queen and bishop both aim at f7. Finish it.', why: 'This is the scholar’s mate. The bishop protects the queen, so the king cannot take her.' }] },
      { id: 'value', title: 'What pieces are worth', steps: [
        { kind: 'read', fen: START, text: 'As a guide: a pawn is worth 1, a knight or bishop 3, a rook 5 and a queen 9. Compare what you give with what you get before every capture.' },
        { kind: 'move', fen: '6k1/5ppp/8/3r4/8/2N5/5PPP/6K1 w - - 0 1', answers: ['Nxd5'], text: 'Something has been left undefended. Take it.', why: 'A free rook. Checking for loose pieces before each move wins more games than any opening.' },
        { kind: 'move', fen: '6k1/5ppp/1n2p3/3p4/8/1R6/5PPP/3R2K1 w - - 0 1', answers: ['Rxb6'], text: 'You can capture the knight or the pawn. One of them is protected. Take the other.', why: 'The knight was free. Taking the pawn would have cost a rook, because the pawn on e6 guards it.' }] },
    ],
  },
  {
    group: 'Tactics', items: [
      { id: 'fork', title: 'The fork', steps: [
        { kind: 'read', fen: '4k3/8/3N4/1r6/8/8/5PPP/6K1 b - - 0 1', arrows: ['d6e8', 'd6b5'], text: 'A fork attacks two things at once. The opponent can only save one.' },
        { kind: 'move', fen: 'r3k3/ppp2ppp/8/3N4/8/8/PPP2PPP/4K3 w - - 0 1', answers: ['Nxc7+'], text: 'Find the knight move that attacks the king and a rook together.', why: 'The king must move, and then the knight takes the rook on a8.' },
        { kind: 'move', fen: '4k3/pp3ppp/8/2n1b3/8/8/PP1P1PPP/3QK3 w - - 0 1', answers: ['d4'], text: 'Pawns can fork too. Attack both black pieces.', why: 'Whichever piece moves, the other falls to the pawn, and the queen backs it up.' }] },
      { id: 'pin', title: 'The pin', steps: [
        { kind: 'read', fen: '4k3/8/2n5/1B6/8/8/5PPP/6K1 b - - 0 1', arrows: ['b5e8'], marks: ['c6'], text: 'A pinned piece cannot move without exposing something more valuable behind it. This knight is stuck in front of its king.' },
        { kind: 'move', fen: '4k3/ppp2ppp/8/4q3/8/8/PPP2PPP/R4K2 w - - 0 1', answers: ['Re1'], text: 'Pin the queen to her king.', why: 'She cannot leave the file. The best Black can do is give her up for the rook.' }] },
      { id: 'skewer', title: 'The skewer', steps: [
        { kind: 'read', fen: '4q3/8/8/4k3/8/8/6P1/4R1K1 b - - 0 1', arrows: ['e1e8'], text: 'A skewer is a pin turned round: the more valuable piece is in front and has to step aside.' },
        { kind: 'move', fen: '4q3/8/8/4k3/8/8/6P1/R5K1 w - - 0 1', answers: ['Re1+'], text: 'Skewer the king and queen along the e-file.', why: 'The king has to step off the file, and then the rook takes the queen.' }] },
      { id: 'discovered', title: 'The discovered attack', steps: [
        { kind: 'read', fen: '4k3/8/8/4N3/8/8/8/4R1K1 w - - 0 1', arrows: ['e1e8'], marks: ['e5'], text: 'Move one piece and the piece behind it opens fire. When the target is the king, it is a discovered check.' },
        { kind: 'move', fen: '3qk3/pp3ppp/8/4N3/8/8/PP3PPP/4R1K1 w - - 0 1', answers: ['Nc6+'], text: 'Move the knight so that it uncovers a check and attacks the queen at the same time.', why: 'The rook gives the check, so Black has no time to take the knight or save the queen.' }] },
      { id: 'backrank', title: 'The back rank', steps: [
        { kind: 'move', fen: '3r2k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1', answers: ['Qxd8#'], text: 'Black’s back rank is guarded once and attacked twice. Break through.', why: 'The rook stands behind the queen, so nothing can recapture.' },
        { kind: 'move', fen: '6k1/5ppp/8/8/8/8/r4PPP/3R2K1 w - - 0 1', answers: ['Rd8#'], text: 'Both back ranks are weak, and it is your move.', why: 'In your own games, a quiet pawn move such as h3 gives the king an escape square.' }] },
    ],
  },
  {
    group: 'Endgames', items: [
      { id: 'two-rooks', title: 'Two rooks: the ladder', steps: [
        { kind: 'read', fen: '8/8/8/3k4/R7/1R6/8/6K1 w - - 0 1', arrows: ['b3b5'], marks: ['b5'], text: 'One rook fences the king in while the other gives check a rank further on. Take turns until he runs out of board.' },
        { kind: 'mate', fen: '8/8/8/3k4/R7/1R6/8/6K1 w - - 0 1', text: 'Checkmate with the two rooks. If the king comes near one, slide it to the far side of the same rank.' }] },
      { id: 'kq', title: 'King and queen', steps: [
        { kind: 'read', fen: '8/8/8/4k3/8/3Q4/8/4K3 w - - 0 1', text: 'Use the queen to shrink the king’s space, then walk your own king up to help. Take care not to leave him without a legal move when he is not in check: that is stalemate, a draw.' },
        { kind: 'mate', fen: '8/8/8/4k3/8/3Q4/8/4K3 w - - 0 1', text: 'Checkmate with king and queen.' }] },
      { id: 'kr', title: 'King and rook', steps: [
        { kind: 'read', fen: '8/8/8/4k3/8/4K3/8/R7 w - - 0 1', text: 'The rook cuts the king off and your king takes squares away. When the kings face each other with one square between, a rook check drives him back.' },
        { kind: 'mate', fen: '8/8/8/4k3/8/4K3/8/R7 w - - 0 1', text: 'Checkmate with king and rook. You have fifty moves.' }] },
      { id: 'kp', title: 'King and pawn', steps: [
        { kind: 'read', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', arrows: ['e6d6', 'e6f6'], text: 'Lead with the king, not the pawn. With your king on the sixth rank in front of the pawn, you win whoever is to move.' },
        { kind: 'mate', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', text: 'Promote the pawn and give checkmate.' }] },
    ],
  },
];
