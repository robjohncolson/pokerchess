import { Router, type Request, type Response } from 'express';
import { Chess } from 'chess.js';
import { v4 as uuidv4 } from 'uuid';
import {
  CHESS_ARCHETYPE_LIST,
  OPPONENT_NAMES_BY_CHESS_ARCHETYPE,
} from '../../../shared/archetypes.js';
import type {
  ChessArchetypeId,
  ChessGameState,
  ChessMoveRecord,
  OpponentEngine,
} from '../../../shared/types.js';
import {
  chooseArchetypeMove,
  detectOpponentThreats,
  evaluatePositionCp,
} from '../engines/chess/engine.js';
import { computeMaterialAndCaptures } from '../engines/chess/evaluator.js';
import {
  generateChessDebrief,
  getDeepSeekChessDecision,
} from '../services/deepseek.js';
import {
  recordArchetypeGuess,
  recordChessGameResult,
  recordChessIntentHint,
  recordChessMoveStats,
} from '../services/profileStore.js';
import { decryptState, encryptState } from '../services/stateCrypto.js';

export const chessRouter = Router();

const STATE_HEADER = 'x-pokerchess-state';

interface InternalChessGame {
  gameId: string;
  chess: Chess;
  heroColor: 'w' | 'b';
  archetype: ChessArchetypeId;
  mysteryMode: boolean;
  guessedArchetype?: ChessArchetypeId;
  guessCorrect?: boolean;
  engine: OpponentEngine;
  opponentName: string;
  moveHistory: ChessMoveRecord[];
  lastMove: { from: string; to: string } | null;
  opponentTableTalk: string | null;
  opponentTableTalkEngine?: OpponentEngine;
  tiltLevel: number;
  lastFallbackReason: string | null;
  recordedResult: boolean;
}

interface ChessGameSnapshot {
  gameId: string;
  fen: string;
  heroColor: 'w' | 'b';
  archetype: ChessArchetypeId;
  mysteryMode: boolean;
  guessedArchetype?: ChessArchetypeId;
  guessCorrect?: boolean;
  engine: OpponentEngine;
  opponentName: string;
  moveHistory: ChessMoveRecord[];
  lastMove: { from: string; to: string } | null;
  opponentTableTalk: string | null;
  opponentTableTalkEngine?: OpponentEngine;
  tiltLevel: number;
  lastFallbackReason: string | null;
  recordedResult: boolean;
}

function serializeChessGame(game: InternalChessGame): ChessGameSnapshot {
  const total = game.moveHistory.length;
  const keepRichFrom = Math.max(0, total - 16);
  const compactHistory: ChessMoveRecord[] = game.moveHistory.map((m, idx) => ({
    moveNumber: m.moveNumber,
    color: m.color,
    san: m.san,
    uci: m.uci,
    fen: '',
    evalCp: m.evalCp,
    source: m.source,
    ...(idx >= keepRichFrom
      ? {
          tableTalk: m.tableTalk,
          hiddenIntent: m.hiddenIntent,
          psychologicalRead: m.psychologicalRead,
          tags: m.tags,
        }
      : {}),
  }));

  return {
    gameId: game.gameId,
    fen: game.chess.fen(),
    heroColor: game.heroColor,
    archetype: game.archetype,
    mysteryMode: game.mysteryMode,
    guessedArchetype: game.guessedArchetype,
    guessCorrect: game.guessCorrect,
    engine: game.engine,
    opponentName: game.opponentName,
    moveHistory: compactHistory,
    lastMove: game.lastMove,
    opponentTableTalk: game.opponentTableTalk,
    opponentTableTalkEngine: game.opponentTableTalkEngine,
    tiltLevel: game.tiltLevel,
    lastFallbackReason: game.lastFallbackReason,
    recordedResult: game.recordedResult,
  };
}

function deserializeChessGame(snapshot: ChessGameSnapshot): InternalChessGame {
  return {
    gameId: snapshot.gameId,
    chess: new Chess(snapshot.fen),
    heroColor: snapshot.heroColor,
    archetype: snapshot.archetype,
    mysteryMode: snapshot.mysteryMode,
    guessedArchetype: snapshot.guessedArchetype,
    guessCorrect: snapshot.guessCorrect,
    engine: snapshot.engine,
    opponentName: snapshot.opponentName,
    moveHistory: snapshot.moveHistory,
    lastMove: snapshot.lastMove,
    opponentTableTalk: snapshot.opponentTableTalk,
    opponentTableTalkEngine: snapshot.opponentTableTalkEngine,
    tiltLevel: snapshot.tiltLevel,
    lastFallbackReason: snapshot.lastFallbackReason,
    recordedResult: snapshot.recordedResult,
  };
}

const games = new Map<string, InternalChessGame>();

function resolveGame(req: Request): InternalChessGame | null {
  const id = req.params.id;
  const cached = games.get(id);
  if (cached) return cached;

  const bodyToken = (req.body as { _stateToken?: string } | undefined)?._stateToken;
  const token = bodyToken ?? req.header(STATE_HEADER);
  const snapshot = decryptState<ChessGameSnapshot>(token);
  if (snapshot && snapshot.gameId === id) {
    const hydrated = deserializeChessGame(snapshot);
    games.set(id, hydrated);
    return hydrated;
  }
  return null;
}

function sendGameState(
  res: Response,
  game: InternalChessGame,
  status: number,
  body: unknown
) {
  const _stateToken = encryptState(serializeChessGame(game));
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    res.status(status).json({ ...(body as Record<string, unknown>), _stateToken });
  } else {
    res.status(status).json(body);
  }
}

function getGameStatus(chess: Chess, heroColor: 'w' | 'b'): {
  status: ChessGameState['status'];
  winner: ChessGameState['winner'];
} {
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return { status: 'checkmate', winner: loser === heroColor ? 'opponent' : 'hero' };
  }
  if (chess.isStalemate()) return { status: 'stalemate', winner: 'draw' };
  if (chess.isDraw()) return { status: 'draw', winner: 'draw' };
  return { status: 'active', winner: null };
}

function toPublicGame(game: InternalChessGame): ChessGameState {
  const { status, winner } = getGameStatus(game.chess, game.heroColor);
  if (status !== 'active' && winner && !game.recordedResult) {
    game.recordedResult = true;
    recordChessGameResult({ engine: game.engine, result: winner });
  }

  const revealArch = !game.mysteryMode || status !== 'active' || game.guessCorrect !== undefined;
  const { capturedByHero, capturedByOpponent, materialDelta } = computeMaterialAndCaptures(
    game.chess,
    game.heroColor
  );

  const legalMoves =
    status === 'active' && game.chess.turn() === game.heroColor
      ? game.chess.moves({ verbose: true }).map((m) => ({
          from: m.from,
          to: m.to,
          san: m.san,
          promotion: m.promotion,
        }))
      : [];

  return {
    gameId: game.gameId,
    fen: game.chess.fen(),
    heroColor: game.heroColor,
    turn: game.chess.turn(),
    archetype: revealArch ? game.archetype : null,
    mysteryMode: game.mysteryMode,
    guessedArchetype: game.guessedArchetype,
    guessCorrect: game.guessCorrect,
    engine: game.engine,
    opponentName: game.mysteryMode && !revealArch ? 'Mystery Opponent' : game.opponentName,
    status,
    winner,
    inCheck: game.chess.inCheck(),
    evalCp: evaluatePositionCp(game.chess.fen()),
    moveHistory: game.moveHistory,
    lastMove: game.lastMove,
    legalMoves,
    capturedByHero,
    capturedByOpponent,
    materialDelta,
    opponentTableTalk: game.opponentTableTalk,
    opponentTableTalkEngine: game.opponentTableTalkEngine,
    tiltLevel: revealArch ? game.tiltLevel : null,
    lastFallbackReason: game.lastFallbackReason,
    revealedArchetype: status !== 'active' || game.guessCorrect !== undefined ? game.archetype : undefined,
  };
}

async function performOpponentMove(game: InternalChessGame) {
  if (game.chess.isGameOver() || game.chess.turn() === game.heroColor) return;

  const fenBefore = game.chess.fen();
  const algoDecision = chooseArchetypeMove(fenBefore, game.archetype, game.tiltLevel);
  let chosen = algoDecision.candidate;
  let tableTalk = algoDecision.tableTalk;
  let hiddenIntent = algoDecision.hiddenIntent;
  let psychologicalRead: string | undefined;
  let source: 'algorithm' | 'deepseek' = 'algorithm';

  const { materialDelta } = computeMaterialAndCaptures(game.chess, game.heroColor);

  if (game.engine === 'deepseek') {
    const dsRes = await getDeepSeekChessDecision({
      opponentName: game.opponentName,
      archetype: game.archetype,
      tiltLevel: game.tiltLevel,
      fen: fenBefore,
      heroColor: game.heroColor,
      recentSan: game.moveHistory.map((m) => m.san),
      candidates: algoDecision.candidates,
      materialDeltaForOpponent: -materialDelta,
    });
    if (dsRes.ok) {
      chosen = dsRes.candidate;
      tableTalk = dsRes.tableTalk;
      hiddenIntent = dsRes.hiddenIntent;
      psychologicalRead = dsRes.psychologicalRead;
      source = 'deepseek';
      game.lastFallbackReason = null;
    } else {
      game.lastFallbackReason = dsRes.fallbackReason;
    }
  }

  const move = game.chess.move({
    from: chosen.from,
    to: chosen.to,
    promotion: chosen.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
  });

  if (move) {
    game.lastMove = { from: move.from, to: move.to };
    if (tableTalk) {
      game.opponentTableTalk = tableTalk;
      game.opponentTableTalkEngine = source;
    }
    const moveNumber = Math.floor(game.moveHistory.length / 2) + 1;
    game.moveHistory.push({
      moveNumber,
      color: move.color,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      fen: game.chess.fen(),
      evalCp: evaluatePositionCp(game.chess.fen()),
      tableTalk,
      hiddenIntent,
      psychologicalRead,
      tags: chosen.tags,
      source,
    });
  }
}

chessRouter.post('/games', async (req, res) => {
  try {
    const heroColor: 'w' | 'b' = req.body?.heroColor === 'b' ? 'b' : 'w';
    const mysteryMode = Boolean(req.body?.mysteryMode);
    const engine: OpponentEngine = req.body?.engine === 'deepseek' ? 'deepseek' : 'algorithm';
    const requestedArch = req.body?.archetype as ChessArchetypeId | undefined;
    const archetype: ChessArchetypeId =
      mysteryMode || !requestedArch || !CHESS_ARCHETYPE_LIST.includes(requestedArch)
        ? CHESS_ARCHETYPE_LIST[Math.floor(Math.random() * CHESS_ARCHETYPE_LIST.length)]
        : requestedArch;

    const game: InternalChessGame = {
      gameId: uuidv4(),
      chess: new Chess(),
      heroColor,
      archetype,
      mysteryMode,
      engine,
      opponentName: OPPONENT_NAMES_BY_CHESS_ARCHETYPE[archetype],
      moveHistory: [],
      lastMove: null,
      opponentTableTalk: mysteryMode
        ? 'Care to figure out who you’re facing?'
        : 'Ready when you are.',
      opponentTableTalkEngine: 'algorithm',
      tiltLevel: 12,
      lastFallbackReason: null,
      recordedResult: false,
    };

    games.set(game.gameId, game);

    if (heroColor === 'b') {
      await performOpponentMove(game);
    }

    sendGameState(res, game, 201, toPublicGame(game));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create chess game.' });
  }
});

chessRouter.get('/games/:id', (req, res) => {
  const game = resolveGame(req);
  if (!game) return res.status(404).json({ error: 'Chess game not found.' });
  sendGameState(res, game, 200, toPublicGame(game));
});

chessRouter.post('/games/:id/move', async (req, res) => {
  const game = resolveGame(req);
  if (!game) return res.status(404).json({ error: 'Chess game not found.' });
  if (game.chess.isGameOver()) {
    return res.status(400).json({ error: 'Game is already over.' });
  }
  if (game.chess.turn() !== game.heroColor) {
    return res.status(400).json({ error: 'It is not your turn.' });
  }

  try {
    const from = String(req.body?.from ?? '');
    const to = String(req.body?.to ?? '');
    const promotion = req.body?.promotion ? String(req.body.promotion) : undefined;
    const prevMaterial = computeMaterialAndCaptures(game.chess, game.heroColor).materialDelta;

    const move = game.chess.move({
      from,
      to,
      promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined,
    });
    if (!move) {
      return res.status(400).json({ error: `Illegal move: ${from} -> ${to}` });
    }

    game.lastMove = { from: move.from, to: move.to };
    const moveNumber = Math.floor(game.moveHistory.length / 2) + 1;
    game.moveHistory.push({
      moveNumber,
      color: move.color,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      fen: game.chess.fen(),
      evalCp: evaluatePositionCp(game.chess.fen()),
      source: 'hero',
    });

    recordChessMoveStats({
      isCaptureOrCheck: Boolean(move.captured || move.san.includes('+')),
    });

    const nextMaterial = computeMaterialAndCaptures(game.chess, game.heroColor).materialDelta;
    if (game.archetype === 'tilter') {
      if (nextMaterial > prevMaterial) {
        game.tiltLevel = Math.min(100, game.tiltLevel + 24);
      } else if (move.san.includes('+')) {
        game.tiltLevel = Math.min(100, game.tiltLevel + 10);
      } else {
        game.tiltLevel = Math.max(5, game.tiltLevel - 3);
      }
    }

    await performOpponentMove(game);
    sendGameState(res, game, 200, toPublicGame(game));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid chess move.' });
  }
});

const handleIntentHint = (req: Request, res: Response) => {
  const game = resolveGame(req);
  if (!game) return res.status(404).json({ error: 'Chess game not found.' });
  recordChessIntentHint();
  const hint = detectOpponentThreats(game.chess.fen());
  res.json(hint);
};

chessRouter.get('/games/:id/intent-hint', handleIntentHint);
chessRouter.post('/games/:id/intent-hint', handleIntentHint);

chessRouter.post('/games/:id/guess-archetype', (req, res) => {
  const game = resolveGame(req);
  if (!game) return res.status(404).json({ error: 'Chess game not found.' });
  const guess = String(req.body?.archetype ?? '') as ChessArchetypeId;
  if (!CHESS_ARCHETYPE_LIST.includes(guess)) {
    return res.status(400).json({ error: 'Invalid chess archetype.' });
  }
  const correct = game.archetype === guess;
  game.guessedArchetype = guess;
  game.guessCorrect = correct;
  recordArchetypeGuess(correct);
  sendGameState(res, game, 200, {
    result: { correct, actual: game.archetype },
    state: toPublicGame(game),
  });
});

chessRouter.post('/games/:id/debrief', async (req, res) => {
  const game = resolveGame(req);
  if (!game) return res.status(404).json({ error: 'Chess game not found.' });
  const preferDeepSeek = Boolean(req.body?.useDeepSeek ?? game.engine === 'deepseek');
  const { status, winner } = getGameStatus(game.chess, game.heroColor);
  const { materialDelta } = computeMaterialAndCaptures(game.chess, game.heroColor);

  const report = await generateChessDebrief({
    opponentName: game.opponentName,
    archetype: game.archetype,
    tiltLevel: game.tiltLevel,
    heroColor: game.heroColor,
    status,
    winner,
    recentMoves: game.moveHistory.map((m) => ({
      color: m.color,
      san: m.san,
      hiddenIntent: m.hiddenIntent,
      tags: m.tags,
    })),
    materialDelta,
    preferDeepSeek,
  });
  res.json(report);
});
