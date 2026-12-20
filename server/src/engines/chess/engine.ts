import { Chess, type Move } from 'chess.js';
import type {
  ChessArchetypeId,
  ChessCandidateMove,
  ChessThreatHint,
} from '../../../../shared/types.js';
import { classifyMove, evaluateBoard, PIECE_VALUE } from './evaluator.js';

function scoreMoveForOrdering(move: Move): number {
  let score = 0;
  if (move.captured) {
    const victim = PIECE_VALUE[move.captured];
    const attacker = PIECE_VALUE[move.piece];
    score += 1000 + victim * 10 - attacker;
  }
  if (move.promotion) {
    score += 900 + PIECE_VALUE[move.promotion];
  }
  if (move.san.includes('+')) score += 120;
  if (move.san.includes('#')) score += 10000;
  return score;
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  deadline: number
): number {
  const isWhite = chess.turn() === 'w';
  const standPat = evaluateBoard(chess) * (isWhite ? 1 : -1);

  if (standPat >= beta) return beta;
  if (alpha < standPat) alpha = standPat;
  if (qDepth <= 0 || Date.now() > deadline) return standPat;

  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.captured || m.promotion)
    .sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));

  for (const move of captures) {
    chess.move(move);
    const score = -quiescence(chess, -beta, -alpha, qDepth - 1, deadline);
    chess.undo();

    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  deadline: number
): number {
  if (chess.isGameOver()) {
    const isWhite = chess.turn() === 'w';
    if (chess.isCheckmate()) return -100000 - depth; // prefer faster mates
    return isWhite ? 0 : 0;
  }
  if (depth <= 0 || Date.now() > deadline) {
    return quiescence(chess, alpha, beta, 3, deadline);
  }

  const moves = chess
    .moves({ verbose: true })
    .sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));

  let best = -Infinity;
  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, deadline);
    chess.undo();

    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

export function evaluatePositionCp(fen: string): number {
  const chess = new Chess(fen);
  return evaluateBoard(chess);
}

/**
 * Returns top N candidate moves sorted best-first for the side to move.
 * evalCp is reported from the side-to-move's perspective (higher = better for mover).
 */
export function getTopCandidates(
  fen: string,
  topN = 5,
  depth = 2,
  timeBudgetMs = 280
): ChessCandidateMove[] {
  const chess = new Chess(fen);
  const legal = chess
    .moves({ verbose: true })
    .sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));

  if (legal.length === 0) return [];

  const deadline = Date.now() + timeBudgetMs;
  const scored: { move: Move; evalCp: number; tags: string[]; summary: string }[] = [];

  for (const move of legal) {
    chess.move(move);
    const childScore =
      chess.isCheckmate()
        ? 100000
        : -negamax(chess, Math.max(0, depth - 1), -200000, 200000, deadline);
    const meta = classifyMove(chess, move, childScore, childScore);
    chess.undo();

    scored.push({
      move,
      evalCp: childScore,
      tags: meta.tags,
      summary: meta.summary,
    });
  }

  scored.sort((a, b) => b.evalCp - a.evalCp);
  const bestEval = scored[0].evalCp;

  return scored.slice(0, topN).map((item) => {
    chess.move(item.move);
    const refined = classifyMove(chess, item.move, bestEval, item.evalCp);
    chess.undo();
    return {
      san: item.move.san,
      uci: `${item.move.from}${item.move.to}${item.move.promotion ?? ''}`,
      from: item.move.from,
      to: item.move.to,
      promotion: item.move.promotion,
      evalCp: item.evalCp,
      tags: refined.tags,
      summary: refined.summary,
    };
  });
}

function archetypeWeight(tags: string[], archetype: ChessArchetypeId, tiltLevel: number): number {
  const has = (t: string) => tags.includes(t);
  const tilted = tiltLevel >= 45;

  switch (archetype) {
    case 'attacker':
      return (has('attacking') ? 45 : 0) + (has('tactical') ? 32 : 0) + (has('gambit') ? 28 : 0) - (has('simplifying') ? 25 : 0);
    case 'fortress':
      return (has('solid') ? 36 : 0) + (has('prophylactic') ? 42 : 0) + (has('simplifying') ? 30 : 0) - (has('gambit') ? 60 : 0);
    case 'swindler':
      return (has('trap') ? 55 : 0) + (has('tactical') ? 35 : 0) + (has('gambit') ? 18 : 0);
    case 'bully':
      return (has('bully_space') ? 50 : 0) + (has('attacking') ? 28 : 0) + (has('developing') ? 12 : 0);
    case 'tilter':
      if (tilted) {
        return (has('gambit') ? 60 : 0) + (has('attacking') ? 48 : 0) + (has('tactical') ? 30 : 0) - (has('solid') ? 20 : 0);
      }
      return (has('solid') ? 22 : 0) + (has('developing') ? 22 : 0);
  }
}

const ALGO_CHESS_TALK: Record<ChessArchetypeId, string[]> = {
  attacker: [
    'Keep defending. The storm is coming.',
    'Time to open lines toward your king.',
    'Initiative wins more games than spreadsheets.',
  ],
  fortress: [
    'No rush. I’m happy to wait for an error.',
    'Solid first. Your turn to find a plan.',
    'Go ahead, try to break this.',
  ],
  swindler: [
    'Careful — not every gift is free.',
    'Interesting square, isn’t it?',
    'Let’s see how closely you check threats.',
  ],
  bully: [
    'Running out of breathing room yet?',
    'Taking more space. Try to stop it.',
    'Your pieces look a little cramped.',
  ],
  tilter: [
    'Alright, I’m done playing passively.',
    'Fine. Let’s complicate everything.',
    'No chance I’m letting you grind me down.',
  ],
};

export interface ArchetypeChessDecision {
  candidate: ChessCandidateMove;
  candidates: ChessCandidateMove[];
  tableTalk?: string;
  hiddenIntent: string;
}

export function chooseArchetypeMove(
  fen: string,
  archetype: ChessArchetypeId,
  tiltLevel: number
): ArchetypeChessDecision {
  const candidates = getTopCandidates(fen, 5, 2, 280);
  if (candidates.length === 0) {
    throw new Error('No legal moves available.');
  }

  const bestEval = candidates[0].evalCp;
  // Never blunder mate if mate is available
  if (bestEval >= 90000) {
    return {
      candidate: candidates[0],
      candidates,
      tableTalk: 'Checkmate line spotted.',
      hiddenIntent: candidates[0].summary,
    };
  }

  // Tolerance window: wider when tilted
  const maxDropCp = archetype === 'tilter' && tiltLevel >= 45 ? 190 : 120;
  const eligible = candidates.filter((c) => bestEval - c.evalCp <= maxDropCp);
  const pool = eligible.length > 0 ? eligible : [candidates[0]];

  let bestPicked = pool[0];
  let bestScore = -Infinity;
  for (const c of pool) {
    const jitter = Math.random() * 14;
    const personalityScore = c.evalCp + archetypeWeight(c.tags, archetype, tiltLevel) + jitter;
    if (personalityScore > bestScore) {
      bestScore = personalityScore;
      bestPicked = c;
    }
  }

  const talkPool = ALGO_CHESS_TALK[archetype];
  const talkProb = archetype === 'tilter' && tiltLevel >= 45 ? 0.55 : 0.28;
  const tableTalk = Math.random() < talkProb
    ? talkPool[Math.floor(Math.random() * talkPool.length)]
    : undefined;

  return {
    candidate: bestPicked,
    candidates,
    tableTalk,
    hiddenIntent: `${bestPicked.summary} [${bestPicked.tags.join(', ')}]`,
  };
}

/**
 * Generates an interpersonal threat / prophylaxis radar for Hero's turn.
 */
export function detectOpponentThreats(fen: string): ChessThreatHint {
  const chess = new Chess(fen);
  const heroColor = chess.turn();
  const oppColor = heroColor === 'w' ? 'b' : 'w';

  if (chess.isCheck()) {
    return {
      dangerLevel: 'critical',
      headline: 'You are in check!',
      threats: ['Your king is directly under attack — resolve the check before any plan.'],
      prophylaxisPrompt: 'Can you block or capture while keeping your back-rank and key pieces defended?',
    };
  }

  // Swap turn to inspect what the opponent would threaten if Hero made a passive move
  const parts = fen.split(' ');
  parts[1] = oppColor;
  parts[3] = '-';

  const threats: string[] = [];
  let maxDanger = 0;

  try {
    const hyp = new Chess(parts.join(' '));
    const oppMoves = hyp.moves({ verbose: true });

    for (const m of oppMoves) {
      if (m.san.includes('#')) {
        threats.push(`Immediate mate threat: ${m.san}`);
        maxDanger = Math.max(maxDanger, 3);
      } else if (m.captured && (m.captured === 'q' || m.captured === 'r')) {
        const name = m.captured === 'q' ? 'Queen' : 'Rook';
        threats.push(`Your ${name} on ${m.to} is attacked by ${m.san}`);
        maxDanger = Math.max(maxDanger, m.captured === 'q' ? 3 : 2);
      } else if (m.captured && (m.captured === 'b' || m.captured === 'n')) {
        const name = m.captured === 'b' ? 'Bishop' : 'Knight';
        threats.push(`Tactical target: ${name} on ${m.to} (${m.san})`);
        maxDanger = Math.max(maxDanger, 1);
      }
    }
  } catch {
    // Ignore illegal pseudo-FEN if opponent king was attacked
  }

  const uniqueThreats = [...new Set(threats)].slice(0, 4);
  const dangerLevel: ChessThreatHint['dangerLevel'] =
    maxDanger >= 3 ? 'high' : maxDanger === 2 ? 'medium' : uniqueThreats.length > 0 ? 'medium' : 'low';

  if (uniqueThreats.length === 0) {
    return {
      dangerLevel: 'low',
      headline: 'No immediate forcing capture threats',
      threats: ['Your opponent has no immediate queen/rook/mate shot right now.'],
      prophylaxisPrompt: 'Look one move ahead: what square or piece would they love to jump to next?',
    };
  }

  return {
    dangerLevel,
    headline:
      dangerLevel === 'high'
        ? 'High tactical pressure detected'
        : 'Active threats on the board',
    threats: uniqueThreats,
    prophylaxisPrompt:
      'Before pursuing your own idea, ask: does your move defend, escape, or counter-attack these targets?',
  };
}
