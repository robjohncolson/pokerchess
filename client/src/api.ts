import type {
  CardCode,
  ChessArchetypeId,
  ChessGameState,
  ChessThreatHint,
  DealMode,
  DebriefReport,
  HealthStatus,
  OpponentEngine,
  PokerActionType,
  PokerArchetypeId,
  PokerTableState,
  UserProfile,
} from '../../shared/types';

const TOKEN_STORAGE_KEY = 'pokerchess_tokens';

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
};
