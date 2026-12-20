import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js';

export const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (index 0 = a8, 63 = h1)
const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 27, 27, 10,  5,  5,
   0,  0,  0, 24, 24,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5, 10, 10,  5,  0,-10,
 -10,  5,  5, 10, 10,  5,  5,-10,
 -10,  0, 10, 10, 10, 10,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  5,  0,  0,  0,  0,  5,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0,
];

const PST_QUEEN = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const PST_KING_MID = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20,
];

const PST_KING_END = [
 -50,-40,-30,-20,-20,-30,-40,-50,
 -30,-20,-10,  0,  0,-10,-20,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-30,  0,  0,  0,  0,-30,-30,
 -50,-30,-30,-30,-30,-30,-30,-50,
];

function getPstBonus(type: PieceSymbol, color: Color, row: number, col: number, isEndgame: boolean): number {
  const idx = color === 'w' ? row * 8 + col : (7 - row) * 8 + col;
  switch (type) {
    case 'p': return PST_PAWN[idx];
    case 'n': return PST_KNIGHT[idx];
    case 'b': return PST_BISHOP[idx];
    case 'r': return PST_ROOK[idx];
    case 'q': return PST_QUEEN[idx];
    case 'k': return isEndgame ? PST_KING_END[idx] : PST_KING_MID[idx];
  }
}

/**
 * Evaluates board strictly from White's perspective (positive = White better).
 */
export function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -100000 : 100000;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let whiteMat = 0;
  let blackMat = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      if (piece.color === 'w') {
        whiteMat += PIECE_VALUE[piece.type];
        if (piece.type === 'b') whiteBishops++;
      } else {
        blackMat += PIECE_VALUE[piece.type];
        if (piece.type === 'b') blackBishops++;
      }
    }
  }

  const isEndgame = whiteMat + blackMat <= 2600;
  let score = 0;
  const whitePawnCols = new Array(8).fill(0);
  const blackPawnCols = new Array(8).fill(0);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const val = PIECE_VALUE[piece.type] + getPstBonus(piece.type, piece.color, r, c, isEndgame);
      if (piece.color === 'w') {
        score += val;
        if (piece.type === 'p') whitePawnCols[c]++;
      } else {
        score -= val;
        if (piece.type === 'p') blackPawnCols[c]++;
      }
    }
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  // Doubled pawns penalty
  for (let c = 0; c < 8; c++) {
    if (whitePawnCols[c] > 1) score -= 12 * (whitePawnCols[c] - 1);
    if (blackPawnCols[c] > 1) score += 12 * (blackPawnCols[c] - 1);
  }

  // Slight tempo bonus for side to move
  score += chess.turn() === 'w' ? 8 : -8;

  return score;
}

export function classifyMove(
  chessAfter: Chess,
  move: Move,
  bestEvalSideToMove: number,
  moveEvalSideToMove: number
): { tags: string[]; summary: string } {
  const tags: string[] = [];
  const oppColor = chessAfter.turn(); // opponent moves next
  const moverColor = move.color;
  const targetRank = parseInt(move.to[1], 10);
  const isAdvancing = moverColor === 'w' ? targetRank >= 5 : targetRank <= 4;

  if (move.san.includes('#')) {
    tags.push('attacking', 'tactical');
    return { tags, summary: 'Delivers immediate checkmate.' };
  }

  if (move.san.includes('+')) {
    tags.push('attacking', 'tactical');
  }
  if (move.captured) {
    tags.push('tactical');
    if (move.piece === 'q' || move.captured === 'q') {
      tags.push('simplifying');
    }
  }
  if (move.flags.includes('k') || move.flags.includes('q')) {
    tags.push('prophylactic', 'solid');
  }

  // Space-gaining pawn push
  if (move.piece === 'p' && isAdvancing && !move.captured) {
    tags.push('bully_space', 'attacking');
  }

  // Look at threats created by this move (checks / captures available if opponent passes)
  const attackSquares = countDirectThreats(chessAfter, moverColor);
  if (attackSquares >= 2) {
    tags.push('trap', 'attacking');
  }

  // Sacrifice / gambit check: gave up material compared to eval expectation
  const evalDrop = bestEvalSideToMove - moveEvalSideToMove;
  if (evalDrop > 30 && evalDrop < 170 && (move.captured || isAdvancing || move.san.includes('+'))) {
    tags.push('gambit');
  }

  // Retreats & quiet defensive moves
  if (!move.captured && !move.san.includes('+') && !isAdvancing && !move.flags.includes('k') && !move.flags.includes('q')) {
    tags.push('solid', 'prophylactic');
  }

  // Minor piece development
  if ((move.piece === 'n' || move.piece === 'b') && !move.captured) {
    const fromRank = parseInt(move.from[1], 10);
    if ((moverColor === 'w' && fromRank === 1) || (moverColor === 'b' && fromRank === 8)) {
      tags.push('developing');
    }
  }

  if (tags.length === 0) tags.push('solid');

  // Remove duplicates
  const uniqueTags = [...new Set(tags)];
  let summary = `Plays ${move.san}`;
  if (move.san.includes('+')) {
    summary = `Forces response with check (${move.san}).`;
  } else if (move.captured === 'q') {
    summary = `Trades or wins the queen (${move.san}).`;
  } else if (move.captured) {
    summary = `Captures material on ${move.to} (${move.san}).`;
  } else if (move.flags.includes('k') || move.flags.includes('q')) {
    summary = `Secures the king and connects rooks (${move.san}).`;
  } else if (uniqueTags.includes('trap')) {
    summary = `Creates multi-piece tactical pressure from ${move.to} (${move.san}).`;
  } else if (uniqueTags.includes('bully_space')) {
    summary = `Claims space and cramps ${oppColor === 'w' ? 'White' : 'Black'}'s camp.`;
  } else if (uniqueTags.includes('developing')) {
    summary = `Brings a minor piece into active play on ${move.to}.`;
  } else {
    summary = `Maintains structure and guards key squares (${move.san}).`;
  }

  return { tags: uniqueTags, summary };
}

function countDirectThreats(chessAfter: Chess, attackerColor: Color): number {
  const fenParts = chessAfter.fen().split(' ');
  // Flip side to move to see what the attacker now attacks directly
  if (fenParts[1] !== attackerColor) {
    fenParts[1] = attackerColor;
    fenParts[3] = '-'; // clear en passant
    try {
      const test = new Chess(fenParts.join(' '));
      const moves = test.moves({ verbose: true });
      const threatenedTargets = new Set<string>();
      for (const m of moves) {
        if (m.captured && (m.captured === 'q' || m.captured === 'r' || m.captured === 'b' || m.captured === 'n')) {
          threatenedTargets.add(m.to);
        }
      }
      return threatenedTargets.size;
    } catch {
      return 0;
    }
  }
  return 0;
}

export function computeMaterialAndCaptures(chess: Chess, heroColor: 'w' | 'b') {
  const starting: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const currentW: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const currentB: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.color === 'w') currentW[p.type]++;
      else currentB[p.type]++;
    }
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  let whitePoints = 0;
  let blackPoints = 0;

  for (const sym of order) {
    const missingB = Math.max(0, starting[sym] - currentB[sym]);
    const missingW = Math.max(0, starting[sym] - currentW[sym]);
    for (let i = 0; i < missingB; i++) capturedByWhite.push(sym);
    for (let i = 0; i < missingW; i++) capturedByBlack.push(sym);
    whitePoints += currentW[sym] * Math.round(PIECE_VALUE[sym] / 100);
    blackPoints += currentB[sym] * Math.round(PIECE_VALUE[sym] / 100);
  }

  const materialDelta = heroColor === 'w' ? whitePoints - blackPoints : blackPoints - whitePoints;
  return {
    capturedByHero: heroColor === 'w' ? capturedByWhite : capturedByBlack,
    capturedByOpponent: heroColor === 'w' ? capturedByBlack : capturedByWhite,
    materialDelta,
  };
}
