import type {
  CardCode,
  ChessArchetypeId,
  ChessGameState,
  ChessThreatHint,
  DealMode,
  DebriefReport,
  HealthStatus,
  LiveChallenge,
  LiveChessRoomPublic,
  LiveLobbyState,
  LivePlayerStatus,
  LivePokerRoomPublic,
  OpponentEngine,
  PokerActionType,
  PokerArchetypeId,
  PokerTableState,
  UserProfile,
} from '../../shared/types';

const TOKEN_STORAGE_KEY = 'pokerchess_tokens';
const PLAYER_ID_KEY = 'pokerchess_player_id';
const DISPLAY_NAME_KEY = 'pokerchess_display_name';

export function getOrCreatePlayerId(): string {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `p_${Date.now()}`;
  }
}

export function getStoredDisplayName(): string {
  try {
    return localStorage.getItem(DISPLAY_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredDisplayName(name: string) {
  try {
    localStorage.setItem(DISPLAY_NAME_KEY, name.trim().slice(0, 28));
  } catch {
    // ignore
  }
}

function loadTokens(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveToken(id: string | undefined, token: string | null | undefined) {
  if (!id || !token) return;
  try {
    const map = loadTokens();
    map[id] = token;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function getToken(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return loadTokens()[id];
}

async function request<T>(url: string, init?: RequestInit, stateId?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  let body = init?.body;
  const method = (init?.method ?? 'GET').toUpperCase();
  const token = getToken(stateId);

  if (method === 'POST' && token) {
    let parsedBody: Record<string, unknown> = {};
    if (typeof body === 'string' && body.trim().length > 0) {
      try {
        parsedBody = JSON.parse(body) as Record<string, unknown>;
      } catch {
        parsedBody = {};
      }
    }
    body = JSON.stringify({ ...parsedBody, _stateToken: token });
  }

  const res = await fetch(url, {
    ...init,
    method,
    headers,
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as {
      _stateToken?: string;
      sessionId?: string;
      gameId?: string;
      state?: { sessionId?: string; gameId?: string };
    };
    if (typeof obj._stateToken === 'string') {
      const id =
        obj.sessionId ?? obj.gameId ?? obj.state?.sessionId ?? obj.state?.gameId ?? stateId;
      saveToken(id, obj._stateToken);
      delete obj._stateToken;
    }
  }

  return data as T;
}

export const api = {
  getHealth: () => request<HealthStatus>('/api/health'),
  testDeepSeek: () =>
    request<{ ok: boolean; latencyMs: number; model: string; message: string }>(
      '/api/health/test-deepseek',
      { method: 'POST' }
    ),

  getProfile: () => request<UserProfile>('/api/profile'),
  resetProfile: () => request<UserProfile>('/api/profile/reset', { method: 'POST' }),

  createPokerSession: (opts: {
    dealMode: DealMode;
    numPlayers: number;
    engine: OpponentEngine;
    mysteryMode: boolean;
    archetypes?: PokerArchetypeId[];
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
  }) =>
    request<PokerTableState>('/api/poker/sessions', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  getPokerSession: (id: string) =>
    request<PokerTableState>(`/api/poker/sessions/${id}`, undefined, id),

  newPokerHand: (id: string) =>
    request<PokerTableState>(`/api/poker/sessions/${id}/new-hand`, { method: 'POST' }, id),

  submitPhysicalCards: (id: string, payload: { cards?: CardCode[]; text?: string }) =>
    request<PokerTableState>(
      `/api/poker/sessions/${id}/physical-cards`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      id
    ),

  submitPokerAction: (id: string, action: PokerActionType, amount?: number) =>
    request<PokerTableState>(
      `/api/poker/sessions/${id}/action`,
      {
        method: 'POST',
        body: JSON.stringify({ action, amount }),
      },
      id
    ),

  guessPokerArchetype: (id: string, seatIndex: number, archetype: PokerArchetypeId) =>
    request<{ result: { correct: boolean; actual: PokerArchetypeId }; state: PokerTableState }>(
      `/api/poker/sessions/${id}/guess-archetype`,
      {
        method: 'POST',
        body: JSON.stringify({ seatIndex, archetype }),
      },
      id
    ),

  getPokerDebrief: (id: string, useDeepSeek: boolean) =>
    request<DebriefReport>(
      `/api/poker/sessions/${id}/debrief`,
      {
        method: 'POST',
        body: JSON.stringify({ useDeepSeek }),
      },
      id
    ),

  createChessGame: (opts: {
    heroColor: 'w' | 'b';
    archetype?: ChessArchetypeId;
    engine: OpponentEngine;
    mysteryMode: boolean;
  }) =>
    request<ChessGameState>('/api/chess/games', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  getChessGame: (id: string) =>
    request<ChessGameState>(`/api/chess/games/${id}`, undefined, id),

  submitChessMove: (id: string, from: string, to: string, promotion?: string) =>
    request<ChessGameState>(
      `/api/chess/games/${id}/move`,
      {
        method: 'POST',
        body: JSON.stringify({ from, to, promotion }),
      },
      id
    ),

  getChessIntentHint: (id: string) =>
    request<ChessThreatHint>(
      `/api/chess/games/${id}/intent-hint`,
      { method: 'POST' },
      id
    ),

  guessChessArchetype: (id: string, archetype: ChessArchetypeId) =>
    request<{ result: { correct: boolean; actual: ChessArchetypeId }; state: ChessGameState }>(
      `/api/chess/games/${id}/guess-archetype`,
      {
        method: 'POST',
        body: JSON.stringify({ archetype }),
      },
      id
    ),

  getChessDebrief: (id: string, useDeepSeek: boolean) =>
    request<DebriefReport>(
      `/api/chess/games/${id}/debrief`,
      {
        method: 'POST',
        body: JSON.stringify({ useDeepSeek }),
      },
      id
    ),

  // --- Live Human-vs-Human Matchmaking ---
  getLiveLobby: () => request<LiveLobbyState>('/api/live/lobby'),

  sendLiveHeartbeat: (opts: {
    playerId: string;
    displayName: string;
    status: LivePlayerStatus;
    note?: string;
  }) =>
    request<LiveLobbyState>('/api/live/heartbeat', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  saveLiveNotifyConfig: (opts: { ntfyTopic?: string; webhookUrl?: string }) =>
    request<{ notifyConfigured: boolean; ntfyTopicMasked?: string; hasWebhook?: boolean }>(
      '/api/live/notify/config',
      {
        method: 'POST',
        body: JSON.stringify(opts),
      }
    ),

  testLiveNotify: () =>
    request<{ ok: boolean; sentTo: string[]; error?: string }>('/api/live/notify/test', {
      method: 'POST',
    }),

  getLiveRoomMeta: (roomId: string) =>
    request<{
      roomId: string;
      gameType: 'chess' | 'poker';
      hostName: string;
      hasPasscode: boolean;
      status: string;
      isNamedTable?: boolean;
      seatedPlayers?: string[];
      isFull?: boolean;
    }>(`/api/live/rooms/${encodeURIComponent(roomId)}/meta`),

  quickMatchLive: (opts: {
    playerId: string;
    displayName: string;
    gameType: 'chess' | 'poker';
  }) =>
    request<{
      matched: boolean;
      gameType: 'chess' | 'poker';
      room: LiveChessRoomPublic | LivePokerRoomPublic;
    }>('/api/live/quick-match', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  openNamedRoom: (opts: {
    slug: string;
    gameType: 'chess' | 'poker';
    playerId: string;
    displayName: string;
  }) =>
    request<{
      gameType: 'chess' | 'poker';
      room: LiveChessRoomPublic | LivePokerRoomPublic;
    }>('/api/live/named-room', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  sendLiveChallenge: (opts: {
    fromPlayerId: string;
    fromName: string;
    toPlayerId: string;
    gameType: 'chess' | 'poker';
  }) =>
    request<{
      challenge: LiveChallenge;
      gameType: 'chess' | 'poker';
      room: LiveChessRoomPublic | LivePokerRoomPublic;
    }>('/api/live/challenge', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  dismissLiveChallenge: (id: string) =>
    request<{ ok: boolean }>(`/api/live/challenge/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
    }),

  createLiveChessRoom: (opts: {
    playerId: string;
    displayName: string;
    hostColor: 'w' | 'b' | 'random';
    passcode?: string;
  }) =>
    request<LiveChessRoomPublic>('/api/live/chess/rooms', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  getLiveChessRoom: (roomId: string, playerId: string) =>
    request<LiveChessRoomPublic>(
      `/api/live/chess/rooms/${encodeURIComponent(roomId)}?playerId=${encodeURIComponent(playerId)}`
    ),

  joinLiveChessRoom: (roomId: string, opts: { playerId: string; displayName: string; passcode?: string }) =>
    request<LiveChessRoomPublic>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  submitLiveChessMove: (roomId: string, opts: { playerId: string; from: string; to: string; promotion?: string }) =>
    request<LiveChessRoomPublic>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/move`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  sendLiveChessChat: (roomId: string, opts: { playerId: string; displayName: string; text: string }) =>
    request<LiveChessRoomPublic>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/chat`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  cancelLiveChessRoom: (roomId: string, playerId: string) =>
    request<{ ok: boolean; removed: string }>(
      `/api/live/chess/rooms/${encodeURIComponent(roomId)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ playerId }),
      }
    ),

  resignLiveChess: (roomId: string, playerId: string) =>
    request<LiveChessRoomPublic>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/resign`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }),

  rematchLiveChess: (roomId: string, playerId: string) =>
    request<LiveChessRoomPublic>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/rematch`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }),

  getLiveChessDebrief: (roomId: string, playerId: string, useDeepSeek: boolean) =>
    request<DebriefReport>(`/api/live/chess/rooms/${encodeURIComponent(roomId)}/debrief`, {
      method: 'POST',
      body: JSON.stringify({ playerId, useDeepSeek }),
    }),

  createLivePokerRoom: (opts: {
    playerId: string;
    displayName: string;
    maxPlayers: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
    passcode?: string;
  }) =>
    request<LivePokerRoomPublic>('/api/live/poker/rooms', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  getLivePokerRoom: (roomId: string, playerId: string) =>
    request<LivePokerRoomPublic>(
      `/api/live/poker/rooms/${encodeURIComponent(roomId)}?playerId=${encodeURIComponent(playerId)}`
    ),

  joinLivePokerRoom: (roomId: string, opts: { playerId: string; displayName: string; passcode?: string }) =>
    request<LivePokerRoomPublic>(`/api/live/poker/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  startLivePokerHand: (roomId: string, playerId: string) =>
    request<LivePokerRoomPublic>(`/api/live/poker/rooms/${encodeURIComponent(roomId)}/start`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }),

  submitLivePokerAction: (roomId: string, opts: { playerId: string; action: PokerActionType; amount?: number }) =>
    request<LivePokerRoomPublic>(`/api/live/poker/rooms/${encodeURIComponent(roomId)}/action`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  sendLivePokerChat: (roomId: string, opts: { playerId: string; displayName: string; text: string }) =>
    request<LivePokerRoomPublic>(`/api/live/poker/rooms/${encodeURIComponent(roomId)}/chat`, {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  leaveLivePokerRoom: (roomId: string, playerId: string) =>
    request<LivePokerRoomPublic>(`/api/live/poker/rooms/${encodeURIComponent(roomId)}/leave`, {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }),
};
