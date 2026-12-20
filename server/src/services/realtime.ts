import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

interface TrackedClient {
  ws: WebSocket;
  playerId?: string;
  roomId?: string;
}

const clients = new Set<TrackedClient>();
let wss: WebSocketServer | null = null;

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send failures on closing sockets
    }
  }
}

export function attachRealtimeServer(
  server: http.Server,
  onPlayerDisconnect?: (playerId: string) => void
) {
  if (wss) return wss;

  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const client: TrackedClient = { ws };
    clients.add(client);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          playerId?: string;
          roomId?: string | null;
        };
        if (msg.type === 'identify' && typeof msg.playerId === 'string') {
          client.playerId = msg.playerId.trim();
        } else if (msg.type === 'watch_room') {
          client.roomId = msg.roomId ? msg.roomId.trim().toUpperCase() : undefined;
        }
      } catch {
        // ignore malformed client frames
      }
    });

    ws.on('close', () => {
      const disconnectedId = client.playerId;
      clients.delete(client);
      if (disconnectedId && onPlayerDisconnect) {
        const stillConnected = [...clients].some((c) => c.playerId === disconnectedId);
        if (!stillConnected) {
          onPlayerDisconnect(disconnectedId);
        }
      }
    });

    ws.on('error', () => {
      clients.delete(client);
    });
  });

  return wss;
}

export function broadcastLobbyUpdate() {
  for (const c of clients) {
    safeSend(c.ws, { type: 'lobby_update', ts: Date.now() });
  }
}

export function broadcastRoomUpdate(roomId: string) {
  const code = roomId.toUpperCase();
  for (const c of clients) {
    if (c.roomId === code) {
      safeSend(c.ws, { type: 'room_update', roomId: code, ts: Date.now() });
    }
  }
}
