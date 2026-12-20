import { Router, type Request } from 'express';
import { Chess } from 'chess.js';
import { v4 as uuidv4 } from 'uuid';
import type {
  ChessMoveRecord,
  LiveChallenge,
  LiveChatMessage,
  LiveChessPlayerRef,
  LiveChessRoomPublic,
  LiveLobbyState,
  LivePlayerStatus,
  LobbyPresence,
  OpenRoomListing,
  PokerActionType,
} from '../../../shared/types.js';
import { evaluatePositionCp } from '../engines/chess/engine.js';
import { computeMaterialAndCaptures } from '../engines/chess/evaluator.js';
import {
  applyLivePokerAction,
  createLivePokerRoomState,
  joinLivePokerSeat,
  leaveLivePokerSeat,
  startLivePokerHand,
  toPublicLivePokerRoom,
  type LivePokerRoomState,
} from '../engines/poker/multiplayerTable.js';
import { generateChessDebrief } from '../services/deepseek.js';
import { deleteDoc, getDoc, putDoc } from '../services/mpStore.js';
import {
  getNotifyConfig,
  maskNtfyTopic,
  saveNotifyConfig,
  sendLiveAlert,
} from '../services/notifier.js';
import { broadcastLobbyUpdate, broadcastRoomUpdate } from '../services/realtime.js';

export const liveRouter = Router();

const LOBBY_KEY = 'mp/lobby.json';
const PRESENCE_TTL_MS = 75_000;
const WAITING_ROOM_TTL_MS = 30 * 60 * 1000;
const ACTIVE_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 3 * 60 * 1000;

interface StoredLobby {
  players: Record<string, LobbyPresence>;
  rooms: Record<string, OpenRoomListing>;
  challenges?: Record<string, LiveChallenge>;
}

interface StoredLiveChessRoom {
  roomId: string;
  version: number;
  hostId: string;
  hostName: string;
  passcode?: string;
  status: LiveChessRoomPublic['status'];
  winnerColor: 'w' | 'b' | 'draw' | null;
  whitePlayer: LiveChessPlayerRef | null;
  blackPlayer: LiveChessPlayerRef | null;
  fen: string;
  lastMove: { from: string; to: string } | null;
  moveHistory: ChessMoveRecord[];
  chat: LiveChatMessage[];
  rematchVotes: string[];
  createdAt: number;
  updatedAt: number;
}

function chessRoomKey(roomId: string) {
  return `mp/chess/${roomId.toUpperCase()}.json`;
}

function pokerRoomKey(roomId: string) {
  return `mp/poker/${roomId.toUpperCase()}.json`;
}

function makeRoomCode(prefix: 'CH' | 'PK'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${suffix}`;
}

function getBaseOrigin(req: Request): string {
  const origin = req.header('origin');
  if (origin) return origin.replace(/\/+$/, '');
  const host = req.header('x-forwarded-host') || req.header('host');
  const proto = req.header('x-forwarded-proto') || 'https';
  return host ? `${proto}://${host}` : 'https://pokerchess-beta.vercel.app';
}

function cleanName(raw: unknown, fallback = 'Player'): string {
  const s = String(raw ?? '').trim().slice(0, 28);
  return s || fallback;
}

function samePlayerName(a?: string | null, b?: string | null): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

function rebindChessSeat(
  room: StoredLiveChessRoom,
  seat: 'w' | 'b',
  newPlayerId: string,
  newDisplayName: string
): void {
  const target = seat === 'w' ? room.whitePlayer : room.blackPlayer;
  if (!target) return;
  const oldId = target.playerId;
  target.playerId = newPlayerId;
  target.displayName = newDisplayName;
  if (room.hostId === oldId) {
    room.hostId = newPlayerId;
    room.hostName = newDisplayName;
  }
  room.rematchVotes = room.rematchVotes.map((id) => (id === oldId ? newPlayerId : id));
  room.version++;
  room.updatedAt = Date.now();
}

function pruneLobby(lobby: StoredLobby): StoredLobby {
  const now = Date.now();
  const players: Record<string, LobbyPresence> = {};
  for (const [id, p] of Object.entries(lobby.players ?? {})) {
    if (now - p.updatedAt < PRESENCE_TTL_MS) {
      players[id] = p;
    }
  }
  const rooms: Record<string, OpenRoomListing> = {};
  for (const [id, r] of Object.entries(lobby.rooms ?? {})) {
    const ttl = r.status === 'waiting' ? WAITING_ROOM_TTL_MS : ACTIVE_ROOM_TTL_MS;
    if (now - r.updatedAt < ttl) {
      rooms[id] = r;
    }
  }
  const challenges: Record<string, LiveChallenge> = {};
  for (const [id, c] of Object.entries(lobby.challenges ?? {})) {
    if (now - c.createdAt < CHALLENGE_TTL_MS) {
      challenges[id] = c;
    }
  }
  return { players, rooms, challenges };
}

function sanitizeNamedSlug(raw: unknown): string {
  const s = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
  return s;
}

function isFamilyNamedTable(code: string): 'chess' | 'poker' | null {
  if (code === 'FAMILY-CHESS') return 'chess';
  if (code === 'FAMILY-POKER') return 'poker';
  return null;
}

export async function cleanupDisconnectedPlayer(playerId: string): Promise<void> {
  if (!playerId) return;
  const lobby = await loadLobby();
  let changed = false;

  if (lobby.players[playerId]) {
    delete lobby.players[playerId];
    changed = true;
  }

  for (const [id, r] of Object.entries(lobby.rooms)) {
    if (r.status === 'waiting' && r.playerCount <= 1) {
      if (r.gameType === 'chess') {
        const cr = await getDoc<StoredLiveChessRoom>(chessRoomKey(id));
        if (cr && cr.hostId === playerId && cr.status === 'waiting') {
          await deleteDoc(chessRoomKey(id));
          delete lobby.rooms[id];
          changed = true;
        }
      } else {
        const pr = await getDoc<LivePokerRoomState>(pokerRoomKey(id));
        if (pr && pr.hostId === playerId && pr.seats.length <= 1 && pr.phase === 'waiting') {
          await deleteDoc(pokerRoomKey(id));
          delete lobby.rooms[id];
          changed = true;
        }
      }
    }
  }

  for (const [cid, c] of Object.entries(lobby.challenges ?? {})) {
    if (c.fromPlayerId === playerId) {
      delete lobby.challenges![cid];
      changed = true;
    }
  }

  if (changed) {
    await saveLobby(lobby);
    broadcastLobbyUpdate();
  }
}

async function removeLobbyRoom(roomId: string): Promise<void> {
  const lobby = await loadLobby();
  delete lobby.rooms[roomId.toUpperCase()];
  await saveLobby(lobby);
  broadcastLobbyUpdate();
}

async function loadLobby(): Promise<StoredLobby> {
  const raw = await getDoc<StoredLobby>(LOBBY_KEY);
  return pruneLobby(raw ?? { players: {}, rooms: {}, challenges: {} });
}

async function saveLobby(lobby: StoredLobby): Promise<void> {
  await putDoc(LOBBY_KEY, pruneLobby(lobby));
}

async function upsertLobbyRoom(listing: OpenRoomListing): Promise<void> {
  const lobby = await loadLobby();
  lobby.rooms[listing.roomId] = listing;
  await saveLobby(lobby);
  broadcastLobbyUpdate();
}

function toPublicChessRoom(
  room: StoredLiveChessRoom,
  viewerPlayerId: string
): LiveChessRoomPublic {
  const chess = new Chess(room.fen);
  let yourColor: 'w' | 'b' | 'spectator' = 'spectator';
  if (room.whitePlayer?.playerId === viewerPlayerId) yourColor = 'w';
  else if (room.blackPlayer?.playerId === viewerPlayerId) yourColor = 'b';

  const heroColorForMat = yourColor === 'b' ? 'b' : 'w';
  const mat = computeMaterialAndCaptures(chess, heroColorForMat);
  const capturedByWhite = heroColorForMat === 'w' ? mat.capturedByHero : mat.capturedByOpponent;
  const capturedByBlack = heroColorForMat === 'w' ? mat.capturedByOpponent : mat.capturedByHero;

  const legalMoves =
    room.status === 'active' &&
    yourColor !== 'spectator' &&
    chess.turn() === yourColor
      ? chess.moves({ verbose: true }).map((m) => ({
          from: m.from,
          to: m.to,
          san: m.san,
          promotion: m.promotion,
        }))
      : [];

  return {
    roomId: room.roomId,
    version: room.version,
    hostId: room.hostId,
    hostName: room.hostName,
    hasPasscode: Boolean(room.passcode),
    status: room.status,
    winnerColor: room.winnerColor,
    whitePlayer: room.whitePlayer,
    blackPlayer: room.blackPlayer,
    yourColor,
    fen: room.fen,
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    evalCp: evaluatePositionCp(room.fen),
    lastMove: room.lastMove,
    legalMoves,
    moveHistory: room.moveHistory.slice(-120),
    capturedByWhite,
    capturedByBlack,
    materialDeltaForYou: yourColor === 'spectator' ? 0 : mat.materialDelta,
    chat: room.chat.slice(-40),
    rematchVotes: room.rematchVotes,
    updatedAt: room.updatedAt,
  };
}

// --- Lobby & Presence ---

liveRouter.get('/lobby', async (_req, res) => {
  try {
    const [lobby, notifyCfg] = await Promise.all([loadLobby(), getNotifyConfig()]);
    const onlinePlayers = Object.values(lobby.players).sort((a, b) => b.updatedAt - a.updatedAt);
    const openRooms = Object.values(lobby.rooms).sort((a, b) => b.updatedAt - a.updatedAt);
    const challenges = Object.values(lobby.challenges ?? {}).sort((a, b) => b.createdAt - a.createdAt);
    const state: LiveLobbyState = {
      onlinePlayers,
      openRooms,
      challenges,
      notifyConfigured: Boolean(notifyCfg.ntfyTopic || notifyCfg.webhookUrl),
      ntfyTopicMasked: maskNtfyTopic(notifyCfg.ntfyTopic),
      hasWebhook: Boolean(notifyCfg.webhookUrl),
    };
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load lobby.' });
  }
});

liveRouter.post('/heartbeat', async (req, res) => {
  try {
    const playerId = String(req.body?.playerId ?? '').trim();
    if (!playerId) return res.status(400).json({ error: 'playerId is required.' });
    const displayName = cleanName(req.body?.displayName, 'Guest');
    const status = String(req.body?.status ?? 'browsing') as LivePlayerStatus;
    const validStatuses: LivePlayerStatus[] = ['browsing', 'open_chess', 'open_poker', 'in_game'];
    const safeStatus: LivePlayerStatus = validStatuses.includes(status) ? status : 'browsing';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 80) : undefined;

    const lobby = await loadLobby();
    const prev = lobby.players[playerId];
    lobby.players[playerId] = {
      playerId,
      displayName,
      status: safeStatus,
      note: note || undefined,
      updatedAt: Date.now(),
    };
    await saveLobby(lobby);

    // Send phone/webhook alert only when transitioning INTO open_chess or open_poker
    const becameOpen =
      (safeStatus === 'open_chess' || safeStatus === 'open_poker') &&
      prev?.status !== safeStatus;
    if (becameOpen) {
      const origin = getBaseOrigin(req);
      const gameLabel = safeStatus === 'open_chess' ? 'Chess' : 'Poker';
      await sendLiveAlert({
        title: `${displayName} is open for ${gameLabel}!`,
        message: note ? `"${note}"` : `Jump into the PokerChess lobby to play live.`,
        joinUrl: `${origin}/?tab=live`,
      });
    }

    const notifyCfg = await getNotifyConfig();
    broadcastLobbyUpdate();
    res.json({
      onlinePlayers: Object.values(lobby.players).sort((a, b) => b.updatedAt - a.updatedAt),
      openRooms: Object.values(lobby.rooms).sort((a, b) => b.updatedAt - a.updatedAt),
      challenges: Object.values(lobby.challenges ?? {}).sort((a, b) => b.createdAt - a.createdAt),
      notifyConfigured: Boolean(notifyCfg.ntfyTopic || notifyCfg.webhookUrl),
      ntfyTopicMasked: maskNtfyTopic(notifyCfg.ntfyTopic),
      hasWebhook: Boolean(notifyCfg.webhookUrl),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Heartbeat failed.' });
  }
});

liveRouter.post('/notify/config', async (req, res) => {
  try {
    const saved = await saveNotifyConfig({
      ntfyTopic: typeof req.body?.ntfyTopic === 'string' ? req.body.ntfyTopic : undefined,
      webhookUrl: typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl : undefined,
    });
    res.json({
      notifyConfigured: Boolean(saved.ntfyTopic || saved.webhookUrl),
      ntfyTopicMasked: maskNtfyTopic(saved.ntfyTopic),
      hasWebhook: Boolean(saved.webhookUrl),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save notification settings.' });
  }
});

liveRouter.post('/notify/test', async (req, res) => {
  const origin = getBaseOrigin(req);
  const result = await sendLiveAlert({
    title: 'PokerChess Test Ping',
    message: 'Live player alerts are working!',
    joinUrl: `${origin}/?tab=live`,
    force: true,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

liveRouter.get('/rooms/:roomId/meta', async (req, res) => {
  const code = req.params.roomId.toUpperCase();
  const chessRoom = await getDoc<StoredLiveChessRoom>(chessRoomKey(code));
  if (chessRoom) {
    const seatedPlayers = [chessRoom.whitePlayer?.displayName, chessRoom.blackPlayer?.displayName].filter(
      (n): n is string => Boolean(n)
    );
    return res.json({
      roomId: chessRoom.roomId,
      gameType: 'chess',
      hostName: chessRoom.hostName,
      hasPasscode: Boolean(chessRoom.passcode),
      status: chessRoom.status,
      isNamedTable: Boolean(isFamilyNamedTable(code)),
      seatedPlayers,
      isFull: Boolean(chessRoom.whitePlayer && chessRoom.blackPlayer),
    });
  }
  const pokerRoom = await getDoc<LivePokerRoomState>(pokerRoomKey(code));
  if (pokerRoom) {
    return res.json({
      roomId: pokerRoom.roomId,
      gameType: 'poker',
      hostName: pokerRoom.hostName,
      hasPasscode: Boolean(pokerRoom.passcode),
      status: pokerRoom.status,
      isNamedTable: Boolean(isFamilyNamedTable(code)),
      seatedPlayers: pokerRoom.seats.map((s) => s.displayName),
      isFull: pokerRoom.seats.length >= pokerRoom.maxPlayers,
    });
  }
  const namedType = isFamilyNamedTable(code);
  if (namedType) {
    return res.json({
      roomId: code,
      gameType: namedType,
      hostName: 'Family Table',
      hasPasscode: false,
      status: 'waiting',
      isNamedTable: true,
      seatedPlayers: [],
      isFull: false,
    });
  }
  return res.status(404).json({ error: `Room "${code}" not found.` });
});

// --- 1-Tap Dead-Easy Matchmaking ---

async function createChessRoomInternal(opts: {
  roomId: string;
  hostId: string;
  hostName: string;
  hostColor?: 'w' | 'b' | 'random';
  passcode?: string;
}): Promise<StoredLiveChessRoom> {
  const hostColor: 'w' | 'b' =
    opts.hostColor === 'w' ? 'w' : opts.hostColor === 'b' ? 'b' : Math.random() < 0.5 ? 'w' : 'b';
  const now = Date.now();
  const room: StoredLiveChessRoom = {
    roomId: opts.roomId,
    version: 1,
    hostId: opts.hostId,
    hostName: opts.hostName,
    passcode: opts.passcode,
    status: 'waiting',
    winnerColor: null,
    whitePlayer: hostColor === 'w' ? { playerId: opts.hostId, displayName: opts.hostName } : null,
    blackPlayer: hostColor === 'b' ? { playerId: opts.hostId, displayName: opts.hostName } : null,
    fen: new Chess().fen(),
    lastMove: null,
    moveHistory: [],
    chat: [],
    rematchVotes: [],
    createdAt: now,
    updatedAt: now,
  };
  await putDoc(chessRoomKey(room.roomId), room);
  await upsertLobbyRoom({
    roomId: room.roomId,
    gameType: 'chess',
    hostName: room.hostName,
    hasPasscode: Boolean(room.passcode),
    playerCount: 1,
    maxPlayers: 2,
    status: 'waiting',
    createdAt: now,
    updatedAt: now,
  });
  return room;
}

liveRouter.post('/quick-match', async (req, res) => {
  try {
    const playerId = String(req.body?.playerId ?? '').trim();
    if (!playerId) return res.status(400).json({ error: 'playerId is required.' });
    const displayName = cleanName(req.body?.displayName, 'Player');
    const gameType: 'chess' | 'poker' = req.body?.gameType === 'poker' ? 'poker' : 'chess';
    const lobby = await loadLobby();

    const candidates = Object.values(lobby.rooms)
      .filter((r) => r.gameType === gameType && !r.hasPasscode && r.status === 'waiting')
      .sort((a, b) => a.createdAt - b.createdAt);

    if (gameType === 'chess') {
      for (const c of candidates) {
        const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(c.roomId));
        if (!room || room.status !== 'waiting') continue;
        if (room.whitePlayer?.playerId === playerId || room.blackPlayer?.playerId === playerId) {
          return res.json({ matched: false, gameType: 'chess', room: toPublicChessRoom(room, playerId) });
        }
        if (!room.whitePlayer) room.whitePlayer = { playerId, displayName };
        else if (!room.blackPlayer) room.blackPlayer = { playerId, displayName };
        else continue;
        room.status = 'active';
        room.version++;
        room.updatedAt = Date.now();
        await putDoc(chessRoomKey(room.roomId), room);
        await upsertLobbyRoom({
          roomId: room.roomId,
          gameType: 'chess',
          hostName: room.hostName,
          hasPasscode: false,
          playerCount: 2,
          maxPlayers: 2,
          status: 'active',
          createdAt: room.createdAt,
          updatedAt: room.updatedAt,
        });
        broadcastRoomUpdate(room.roomId);
        return res.json({ matched: true, gameType: 'chess', room: toPublicChessRoom(room, playerId) });
      }

      const fresh = await createChessRoomInternal({
        roomId: makeRoomCode('CH'),
        hostId: playerId,
        hostName: displayName,
      });
      const origin = getBaseOrigin(req);
      await sendLiveAlert({
        title: `${displayName} is waiting for live Chess`,
        message: `Tap to join room ${fresh.roomId} immediately.`,
        joinUrl: `${origin}/?join=${fresh.roomId}`,
      });
      return res.status(201).json({ matched: false, gameType: 'chess', room: toPublicChessRoom(fresh, playerId) });
    }

    // Poker quick-match
    for (const c of candidates) {
      const room = await getDoc<LivePokerRoomState>(pokerRoomKey(c.roomId));
      if (!room || room.seats.length >= room.maxPlayers) continue;
      const already = room.seats.some((s) => s.playerId === playerId);
      if (already) {
        return res.json({ matched: false, gameType: 'poker', room: toPublicLivePokerRoom(room, playerId) });
      }
      joinLivePokerSeat(room, playerId, displayName);
      await putDoc(pokerRoomKey(room.roomId), room);
      await upsertLobbyRoom({
        roomId: room.roomId,
        gameType: 'poker',
        hostName: room.hostName,
        hasPasscode: false,
        playerCount: room.seats.length,
        maxPlayers: room.maxPlayers,
        status: room.phase === 'waiting' ? 'waiting' : 'active',
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      });
      broadcastRoomUpdate(room.roomId);
      return res.json({ matched: true, gameType: 'poker', room: toPublicLivePokerRoom(room, playerId) });
    }

    const freshPoker = createLivePokerRoomState({
      roomId: makeRoomCode('PK'),
      hostId: playerId,
      hostName: displayName,
      maxPlayers: 4,
    });
    await putDoc(pokerRoomKey(freshPoker.roomId), freshPoker);
    await upsertLobbyRoom({
      roomId: freshPoker.roomId,
      gameType: 'poker',
      hostName: displayName,
      hasPasscode: false,
      playerCount: 1,
      maxPlayers: 4,
      status: 'waiting',
      createdAt: freshPoker.createdAt,
      updatedAt: freshPoker.updatedAt,
    });
    const origin = getBaseOrigin(req);
    await sendLiveAlert({
      title: `${displayName} opened a live Poker table`,
      message: `Tap to join table ${freshPoker.roomId}.`,
      joinUrl: `${origin}/?join=${freshPoker.roomId}`,
    });
    return res.status(201).json({ matched: false, gameType: 'poker', room: toPublicLivePokerRoom(freshPoker, playerId) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Quick match failed.' });
  }
});

liveRouter.post('/named-room', async (req, res) => {
  try {
    const playerId = String(req.body?.playerId ?? '').trim();
    if (!playerId) return res.status(400).json({ error: 'playerId is required.' });
    const displayName = cleanName(req.body?.displayName, 'Friend');
    const slug = sanitizeNamedSlug(req.body?.slug);
    if (slug.length < 3) return res.status(400).json({ error: 'Invalid table name.' });
    const inferred = isFamilyNamedTable(slug);
    const gameType: 'chess' | 'poker' =
      inferred ?? (req.body?.gameType === 'poker' ? 'poker' : 'chess');

    if (gameType === 'chess') {
      let room = await getDoc<StoredLiveChessRoom>(chessRoomKey(slug));
      const isFinished =
        room &&
        room.status !== 'waiting' &&
        room.status !== 'active';
      const alreadyIn =
        room &&
        (room.whitePlayer?.playerId === playerId || room.blackPlayer?.playerId === playerId);
      const matchesWhite = samePlayerName(room?.whitePlayer?.displayName, displayName);
      const matchesBlack = samePlayerName(room?.blackPlayer?.displayName, displayName);
      const matchesSeated = alreadyIn || matchesWhite || matchesBlack;

      if (!room || (isFinished && !matchesSeated)) {
        room = await createChessRoomInternal({
          roomId: slug,
          hostId: playerId,
          hostName: displayName,
        });
        const origin = getBaseOrigin(req);
        await sendLiveAlert({
          title: `${displayName} opened ${slug}!`,
          message: 'Tap to sit down at the family Chess board.',
          joinUrl: `${origin}/?join=${slug}`,
        });
        return res.status(201).json({ gameType: 'chess', room: toPublicChessRoom(room, playerId) });
      }

      if (!alreadyIn) {
        let changed = false;
        if (matchesWhite) {
          rebindChessSeat(room, 'w', playerId, displayName);
          changed = true;
        } else if (matchesBlack) {
          rebindChessSeat(room, 'b', playerId, displayName);
          changed = true;
        } else if (!room.whitePlayer) {
          room.whitePlayer = { playerId, displayName };
          room.version++;
          room.updatedAt = Date.now();
          changed = true;
        } else if (!room.blackPlayer) {
          room.blackPlayer = { playerId, displayName };
          room.version++;
          room.updatedAt = Date.now();
          changed = true;
        }
        if (changed) {
          if (room.whitePlayer && room.blackPlayer && room.status === 'waiting') {
            room.status = 'active';
          }
          await putDoc(chessRoomKey(slug), room);
          await upsertLobbyRoom({
            roomId: slug,
            gameType: 'chess',
            hostName: room.hostName,
            hasPasscode: false,
            playerCount: (room.whitePlayer ? 1 : 0) + (room.blackPlayer ? 1 : 0),
            maxPlayers: 2,
            status: room.status === 'waiting' ? 'waiting' : 'active',
            createdAt: room.createdAt,
            updatedAt: room.updatedAt,
          });
          broadcastRoomUpdate(slug);
        }
      }
      return res.json({ gameType: 'chess', room: toPublicChessRoom(room, playerId) });
    }

    // Named Poker table
    let room = await getDoc<LivePokerRoomState>(pokerRoomKey(slug));
    if (!room) {
      room = createLivePokerRoomState({
        roomId: slug,
        hostId: playerId,
        hostName: displayName,
        maxPlayers: 6,
      });
      await putDoc(pokerRoomKey(slug), room);
      await upsertLobbyRoom({
        roomId: slug,
        gameType: 'poker',
        hostName: displayName,
        hasPasscode: false,
        playerCount: 1,
        maxPlayers: 6,
        status: 'waiting',
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      });
      const origin = getBaseOrigin(req);
      await sendLiveAlert({
        title: `${displayName} opened ${slug}!`,
        message: 'Tap to take a seat at the family Poker table.',
        joinUrl: `${origin}/?join=${slug}`,
      });
      return res.status(201).json({ gameType: 'poker', room: toPublicLivePokerRoom(room, playerId) });
    }

    joinLivePokerSeat(room, playerId, displayName);
    await putDoc(pokerRoomKey(slug), room);
    await upsertLobbyRoom({
      roomId: slug,
      gameType: 'poker',
      hostName: room.hostName,
      hasPasscode: false,
      playerCount: room.seats.length,
      maxPlayers: room.maxPlayers,
      status: room.phase === 'waiting' ? 'waiting' : 'active',
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
    broadcastRoomUpdate(slug);
    return res.json({ gameType: 'poker', room: toPublicLivePokerRoom(room, playerId) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not open named room.' });
  }
});

liveRouter.post('/challenge', async (req, res) => {
  try {
    const fromPlayerId = String(req.body?.fromPlayerId ?? '').trim();
    const toPlayerId = String(req.body?.toPlayerId ?? '').trim();
    const fromName = cleanName(req.body?.fromName, 'Friend');
    const gameType: 'chess' | 'poker' = req.body?.gameType === 'poker' ? 'poker' : 'chess';
    if (!fromPlayerId || !toPlayerId) {
      return res.status(400).json({ error: 'fromPlayerId and toPlayerId are required.' });
    }

    let roomPublic: unknown;
    let roomId: string;
    if (gameType === 'chess') {
      roomId = makeRoomCode('CH');
      const room = await createChessRoomInternal({
        roomId,
        hostId: fromPlayerId,
        hostName: fromName,
      });
      roomPublic = toPublicChessRoom(room, fromPlayerId);
    } else {
      roomId = makeRoomCode('PK');
      const room = createLivePokerRoomState({
        roomId,
        hostId: fromPlayerId,
        hostName: fromName,
        maxPlayers: 4,
      });
      await putDoc(pokerRoomKey(roomId), room);
      await upsertLobbyRoom({
        roomId,
        gameType: 'poker',
        hostName: fromName,
        hasPasscode: false,
        playerCount: 1,
        maxPlayers: 4,
        status: 'waiting',
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      });
      roomPublic = toPublicLivePokerRoom(room, fromPlayerId);
    }

    const challenge: LiveChallenge = {
      id: uuidv4(),
      fromPlayerId,
      fromName,
      toPlayerId,
      gameType,
      roomId,
      createdAt: Date.now(),
    };
    const lobby = await loadLobby();
    lobby.challenges = lobby.challenges ?? {};
    lobby.challenges[challenge.id] = challenge;
    await saveLobby(lobby);
    broadcastLobbyUpdate();

    const origin = getBaseOrigin(req);
    await sendLiveAlert({
      title: `${fromName} challenged you to ${gameType === 'chess' ? 'Chess' : 'Poker'}!`,
      message: `Tap to accept and play right away.`,
      joinUrl: `${origin}/?join=${roomId}`,
    });

    res.status(201).json({ challenge, gameType, room: roomPublic });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send challenge.' });
  }
});

liveRouter.post('/challenge/:id/dismiss', async (req, res) => {
  const lobby = await loadLobby();
  if (lobby.challenges?.[req.params.id]) {
    delete lobby.challenges[req.params.id];
    await saveLobby(lobby);
    broadcastLobbyUpdate();
  }
  res.json({ ok: true });
});

// --- Live Chess (1v1) ---

liveRouter.post('/chess/rooms', async (req, res) => {
  try {
    const hostId = String(req.body?.playerId ?? '').trim();
    if (!hostId) return res.status(400).json({ error: 'playerId is required.' });
    const hostName = cleanName(req.body?.displayName, 'Host');
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() || undefined : undefined;
    const requestedColor = String(req.body?.hostColor ?? 'random');
    const hostColor: 'w' | 'b' =
      requestedColor === 'w' ? 'w' : requestedColor === 'b' ? 'b' : Math.random() < 0.5 ? 'w' : 'b';

    const roomId = makeRoomCode('CH');
    const now = Date.now();
    const room: StoredLiveChessRoom = {
      roomId,
      version: 1,
      hostId,
      hostName,
      passcode,
      status: 'waiting',
      winnerColor: null,
      whitePlayer: hostColor === 'w' ? { playerId: hostId, displayName: hostName } : null,
      blackPlayer: hostColor === 'b' ? { playerId: hostId, displayName: hostName } : null,
      fen: new Chess().fen(),
      lastMove: null,
      moveHistory: [],
      chat: [],
      rematchVotes: [],
      createdAt: now,
      updatedAt: now,
    };

    await putDoc(chessRoomKey(roomId), room);
    await upsertLobbyRoom({
      roomId,
      gameType: 'chess',
      hostName,
      hasPasscode: Boolean(passcode),
      playerCount: 1,
      maxPlayers: 2,
      status: 'waiting',
      createdAt: now,
      updatedAt: now,
    });

    const origin = getBaseOrigin(req);
    await sendLiveAlert({
      title: `${hostName} opened a live Chess game`,
      message: `Room ${roomId} — click to join and play.`,
      joinUrl: `${origin}/?join=${roomId}`,
    });

    res.status(201).json(toPublicChessRoom(room, hostId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create live chess room.' });
  }
});

liveRouter.get('/chess/rooms/:roomId', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });
  const playerId = String(req.query.playerId ?? '');
  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/join', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });

  const playerId = String(req.body?.playerId ?? '').trim();
  const displayName = cleanName(req.body?.displayName, 'Challenger');
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

  if (!playerId) return res.status(400).json({ error: 'playerId is required.' });

  const alreadyIn =
    room.whitePlayer?.playerId === playerId || room.blackPlayer?.playerId === playerId;
  if (!alreadyIn) {
    if (room.passcode && room.passcode !== passcode) {
      return res.status(403).json({ error: 'Incorrect room passcode.' });
    }
    if (samePlayerName(room.whitePlayer?.displayName, displayName)) {
      rebindChessSeat(room, 'w', playerId, displayName);
    } else if (samePlayerName(room.blackPlayer?.displayName, displayName)) {
      rebindChessSeat(room, 'b', playerId, displayName);
    } else if (!room.whitePlayer) {
      room.whitePlayer = { playerId, displayName };
      room.version++;
      room.updatedAt = Date.now();
    } else if (!room.blackPlayer) {
      room.blackPlayer = { playerId, displayName };
      room.version++;
      room.updatedAt = Date.now();
    } else {
      return res.status(409).json({
        error:
          'This chess room already has two players. Enter one of their names to take over their seat on this device.',
      });
    }
    if (room.whitePlayer && room.blackPlayer && room.status === 'waiting') {
      room.status = 'active';
    }
    await putDoc(chessRoomKey(room.roomId), room);

    const count = (room.whitePlayer ? 1 : 0) + (room.blackPlayer ? 1 : 0);
    await upsertLobbyRoom({
      roomId: room.roomId,
      gameType: 'chess',
      hostName: room.hostName,
      hasPasscode: Boolean(room.passcode),
      playerCount: count,
      maxPlayers: 2,
      status: room.status === 'waiting' ? 'waiting' : 'active',
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
    broadcastRoomUpdate(room.roomId);
  }

  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/move', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });
  if (room.status !== 'active') return res.status(400).json({ error: 'Game is not currently active.' });

  const playerId = String(req.body?.playerId ?? '').trim();
  const from = String(req.body?.from ?? '');
  const to = String(req.body?.to ?? '');
  const promotion = req.body?.promotion ? String(req.body.promotion) : undefined;

  const chess = new Chess(room.fen);
  const expectedPlayer =
    chess.turn() === 'w' ? room.whitePlayer?.playerId : room.blackPlayer?.playerId;
  if (!expectedPlayer || expectedPlayer !== playerId) {
    return res.status(403).json({ error: 'It is not your turn.' });
  }

  const move = chess.move({
    from,
    to,
    promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined,
  });
  if (!move) {
    return res.status(400).json({ error: `Illegal move: ${from} -> ${to}` });
  }

  room.fen = chess.fen();
  room.lastMove = { from: move.from, to: move.to };
  const moveNumber = Math.floor(room.moveHistory.length / 2) + 1;
  room.moveHistory.push({
    moveNumber,
    color: move.color,
    san: move.san,
    uci: `${move.from}${move.to}${move.promotion ?? ''}`,
    fen: '',
    evalCp: evaluatePositionCp(room.fen),
    source: 'hero',
  });

  if (chess.isCheckmate()) {
    room.status = 'checkmate';
    room.winnerColor = move.color;
  } else if (chess.isStalemate()) {
    room.status = 'stalemate';
    room.winnerColor = 'draw';
  } else if (chess.isDraw()) {
    room.status = 'draw';
    room.winnerColor = 'draw';
  }

  room.version++;
  room.updatedAt = Date.now();
  await putDoc(chessRoomKey(room.roomId), room);
  broadcastRoomUpdate(room.roomId);
  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/chat', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });

  const playerId = String(req.body?.playerId ?? '').trim();
  const displayName = cleanName(req.body?.displayName, 'Player');
  const text = String(req.body?.text ?? '').trim().slice(0, 240);
  if (!text) return res.status(400).json({ error: 'Message cannot be empty.' });

  room.chat.push({
    id: uuidv4(),
    senderId: playerId,
    senderName: displayName,
    text,
    createdAt: Date.now(),
  });
  room.chat = room.chat.slice(-40);
  room.version++;
  room.updatedAt = Date.now();
  await putDoc(chessRoomKey(room.roomId), room);
  broadcastRoomUpdate(room.roomId);
  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/cancel', async (req, res) => {
  const code = req.params.roomId.toUpperCase();
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(code));
  const playerId = String(req.body?.playerId ?? '').trim();

  if (room && room.hostId !== playerId) {
    return res.status(403).json({ error: 'Only the host can cancel this room.' });
  }
  if (room) {
    await deleteDoc(chessRoomKey(code));
  }
  await removeLobbyRoom(code);
  res.json({ ok: true, removed: code });
});

liveRouter.post('/chess/rooms/:roomId/resign', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();

  if (room.status === 'active') {
    if (room.whitePlayer?.playerId === playerId) {
      room.status = 'resigned';
      room.winnerColor = 'b';
    } else if (room.blackPlayer?.playerId === playerId) {
      room.status = 'resigned';
      room.winnerColor = 'w';
    } else {
      return res.status(403).json({ error: 'Only seated players can resign.' });
    }
    room.version++;
    room.updatedAt = Date.now();
    await putDoc(chessRoomKey(room.roomId), room);
    broadcastRoomUpdate(room.roomId);
  }
  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/rematch', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();

  const isPlayer =
    room.whitePlayer?.playerId === playerId || room.blackPlayer?.playerId === playerId;
  if (!isPlayer) return res.status(403).json({ error: 'Only seated players can request a rematch.' });

  if (!room.rematchVotes.includes(playerId)) {
    room.rematchVotes.push(playerId);
  }

  const bothReady =
    room.whitePlayer &&
    room.blackPlayer &&
    room.rematchVotes.includes(room.whitePlayer.playerId) &&
    room.rematchVotes.includes(room.blackPlayer.playerId);

  if (bothReady) {
    const oldWhite = room.whitePlayer;
    room.whitePlayer = room.blackPlayer;
    room.blackPlayer = oldWhite;
    room.fen = new Chess().fen();
    room.lastMove = null;
    room.moveHistory = [];
    room.status = 'active';
    room.winnerColor = null;
    room.rematchVotes = [];
  }

  room.version++;
  room.updatedAt = Date.now();
  await putDoc(chessRoomKey(room.roomId), room);
  broadcastRoomUpdate(room.roomId);
  res.json(toPublicChessRoom(room, playerId));
});

liveRouter.post('/chess/rooms/:roomId/debrief', async (req, res) => {
  const room = await getDoc<StoredLiveChessRoom>(chessRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Chess room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();
  const heroColor: 'w' | 'b' = room.blackPlayer?.playerId === playerId ? 'b' : 'w';
  const opponentName =
    heroColor === 'w'
      ? room.blackPlayer?.displayName ?? 'Opponent'
      : room.whitePlayer?.displayName ?? 'Opponent';
  const chess = new Chess(room.fen);
  const { materialDelta } = computeMaterialAndCaptures(chess, heroColor);
  const winner =
    room.winnerColor === 'draw'
      ? 'draw'
      : room.winnerColor === heroColor
      ? 'hero'
      : room.winnerColor
      ? 'opponent'
      : null;

  const report = await generateChessDebrief({
    opponentName,
    archetype: 'fortress',
    tiltLevel: 15,
    heroColor,
    status: room.status,
    winner,
    recentMoves: room.moveHistory.map((m) => ({ color: m.color, san: m.san })),
    materialDelta,
    preferDeepSeek: Boolean(req.body?.useDeepSeek),
  });
  res.json(report);
});

// --- Live Poker (2-6 human players, Digital Deck) ---

liveRouter.post('/poker/rooms', async (req, res) => {
  try {
    const hostId = String(req.body?.playerId ?? '').trim();
    if (!hostId) return res.status(400).json({ error: 'playerId is required.' });
    const hostName = cleanName(req.body?.displayName, 'Host');
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() || undefined : undefined;
    const maxPlayers = Math.max(2, Math.min(6, Number(req.body?.maxPlayers ?? 4)));
    const smallBlind = Number(req.body?.smallBlind ?? 10);
    const bigBlind = Number(req.body?.bigBlind ?? 20);
    const startingStack = Number(req.body?.startingStack ?? 1000);

    const roomId = makeRoomCode('PK');
    const room = createLivePokerRoomState({
      roomId,
      hostId,
      hostName,
      passcode,
      maxPlayers,
      smallBlind,
      bigBlind,
      startingStack,
    });

    await putDoc(pokerRoomKey(roomId), room);
    await upsertLobbyRoom({
      roomId,
      gameType: 'poker',
      hostName,
      hasPasscode: Boolean(passcode),
      playerCount: 1,
      maxPlayers,
      status: 'waiting',
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });

    const origin = getBaseOrigin(req);
    await sendLiveAlert({
      title: `${hostName} opened a live Poker table`,
      message: `Room ${roomId} (${maxPlayers}-max NLHE) — click to take a seat.`,
      joinUrl: `${origin}/?join=${roomId}`,
    });

    res.status(201).json(toPublicLivePokerRoom(room, hostId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create poker room.' });
  }
});

liveRouter.get('/poker/rooms/:roomId', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });
  const playerId = String(req.query.playerId ?? '');
  res.json(toPublicLivePokerRoom(room, playerId));
});

liveRouter.post('/poker/rooms/:roomId/join', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });

  const playerId = String(req.body?.playerId ?? '').trim();
  const displayName = cleanName(req.body?.displayName, 'Player');
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

  if (!playerId) return res.status(400).json({ error: 'playerId is required.' });
  const alreadySeated = room.seats.some((s) => s.playerId === playerId);
  if (!alreadySeated && room.passcode && room.passcode !== passcode) {
    return res.status(403).json({ error: 'Incorrect table passcode.' });
  }

  try {
    joinLivePokerSeat(room, playerId, displayName);
    await putDoc(pokerRoomKey(room.roomId), room);
    await upsertLobbyRoom({
      roomId: room.roomId,
      gameType: 'poker',
      hostName: room.hostName,
      hasPasscode: Boolean(room.passcode),
      playerCount: room.seats.length,
      maxPlayers: room.maxPlayers,
      status: room.phase === 'waiting' ? 'waiting' : 'active',
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
    broadcastRoomUpdate(room.roomId);
    res.json(toPublicLivePokerRoom(room, playerId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to join poker room.' });
  }
});

liveRouter.post('/poker/rooms/:roomId/start', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();

  try {
    startLivePokerHand(room);
    await putDoc(pokerRoomKey(room.roomId), room);
    await upsertLobbyRoom({
      roomId: room.roomId,
      gameType: 'poker',
      hostName: room.hostName,
      hasPasscode: Boolean(room.passcode),
      playerCount: room.seats.length,
      maxPlayers: room.maxPlayers,
      status: 'active',
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
    broadcastRoomUpdate(room.roomId);
    res.json(toPublicLivePokerRoom(room, playerId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not deal hand.' });
  }
});

liveRouter.post('/poker/rooms/:roomId/action', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();
  const action = String(req.body?.action ?? '') as PokerActionType;
  const amount = req.body?.amount !== undefined ? Number(req.body.amount) : undefined;

  try {
    applyLivePokerAction(room, playerId, action, amount);
    await putDoc(pokerRoomKey(room.roomId), room);
    broadcastRoomUpdate(room.roomId);
    res.json(toPublicLivePokerRoom(room, playerId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid action.' });
  }
});

liveRouter.post('/poker/rooms/:roomId/chat', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();
  const displayName = cleanName(req.body?.displayName, 'Player');
  const text = String(req.body?.text ?? '').trim().slice(0, 240);
  if (!text) return res.status(400).json({ error: 'Message cannot be empty.' });

  room.chat.push({
    id: uuidv4(),
    senderId: playerId,
    senderName: displayName,
    text,
    createdAt: Date.now(),
  });
  room.chat = room.chat.slice(-30);
  room.version++;
  room.updatedAt = Date.now();
  await putDoc(pokerRoomKey(room.roomId), room);
  broadcastRoomUpdate(room.roomId);
  res.json(toPublicLivePokerRoom(room, playerId));
});

liveRouter.post('/poker/rooms/:roomId/leave', async (req, res) => {
  const room = await getDoc<LivePokerRoomState>(pokerRoomKey(req.params.roomId));
  if (!room) return res.status(404).json({ error: 'Poker room not found.' });
  const playerId = String(req.body?.playerId ?? '').trim();

  leaveLivePokerSeat(room, playerId);
  if (room.seats.length === 0) {
    await deleteDoc(pokerRoomKey(room.roomId));
    await removeLobbyRoom(room.roomId);
    return res.json({ ok: true, removed: room.roomId });
  }
  await putDoc(pokerRoomKey(room.roomId), room);
  await upsertLobbyRoom({
    roomId: room.roomId,
    gameType: 'poker',
    hostName: room.hostName,
    hasPasscode: Boolean(room.passcode),
    playerCount: room.seats.length,
    maxPlayers: room.maxPlayers,
    status: room.phase === 'waiting' ? 'waiting' : 'active',
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  });
  broadcastRoomUpdate(room.roomId);
  res.json(toPublicLivePokerRoom(room, playerId));
});
