type WsMessage =
  | { type: 'lobby_update'; ts: number }
  | { type: 'room_update'; roomId: string; ts: number };

let sharedWs: WebSocket | null = null;
let currentPlayerId: string | null = null;
let currentRoomId: string | null = null;
let reconnectTimer: number | null = null;
let failedAttempts = 0;

const lobbyListeners = new Set<() => void>();
const roomListeners = new Map<string, Set<() => void>>();

function sendSafe(payload: unknown) {
  if (sharedWs && sharedWs.readyState === WebSocket.OPEN) {
    try {
      sharedWs.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }
}

function ensureSocket() {
  if (typeof window === 'undefined' || !('WebSocket' in window)) return;
  if (sharedWs && (sharedWs.readyState === WebSocket.OPEN || sharedWs.readyState === WebSocket.CONNECTING)) {
    return;
  }
  // Gracefully stop retrying on serverless hosts (e.g. Vercel) that don't terminate WS
  if (failedAttempts >= 3) return;

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${window.location.host}/ws`;

  try {
    const ws = new WebSocket(url);
    sharedWs = ws;

    ws.onopen = () => {
      failedAttempts = 0;
      if (currentPlayerId) sendSafe({ type: 'identify', playerId: currentPlayerId });
      if (currentRoomId) sendSafe({ type: 'watch_room', roomId: currentRoomId });
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as WsMessage;
        if (msg.type === 'lobby_update') {
          lobbyListeners.forEach((cb) => cb());
        } else if (msg.type === 'room_update' && msg.roomId) {
          const set = roomListeners.get(msg.roomId.toUpperCase());
          set?.forEach((cb) => cb());
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      sharedWs = null;
      failedAttempts++;
      if (failedAttempts < 3 && (lobbyListeners.size > 0 || roomListeners.size > 0)) {
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(ensureSocket, 2500 * failedAttempts);
      }
    };

    ws.onerror = () => {
      // onclose handles cleanup
    };
  } catch {
    failedAttempts++;
  }
}

export function subscribeLobbyUpdates(playerId: string, onUpdate: () => void): () => void {
  currentPlayerId = playerId;
  lobbyListeners.add(onUpdate);
  ensureSocket();
  sendSafe({ type: 'identify', playerId });
  return () => {
    lobbyListeners.delete(onUpdate);
  };
}

export function subscribeRoomUpdates(roomId: string, onUpdate: () => void): () => void {
  const code = roomId.toUpperCase();
  currentRoomId = code;
  let set = roomListeners.get(code);
  if (!set) {
    set = new Set();
    roomListeners.set(code, set);
  }
  set.add(onUpdate);
  ensureSocket();
  sendSafe({ type: 'watch_room', roomId: code });
  return () => {
    set?.delete(onUpdate);
    if (set && set.size === 0) {
      roomListeners.delete(code);
      if (currentRoomId === code) {
        currentRoomId = null;
        sendSafe({ type: 'watch_room', roomId: null });
      }
    }
  };
}
