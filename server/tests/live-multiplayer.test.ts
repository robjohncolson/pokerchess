import { beforeEach, describe, expect, it } from 'vitest';
import request from 'node:http';
import { app } from '../src/app.js';
import { __clearMemoryStoreForTests } from '../src/services/mpStore.js';
import {
  applyLivePokerAction,
  createLivePokerRoomState,
  joinLivePokerSeat,
  startLivePokerHand,
  toPublicLivePokerRoom,
} from '../src/engines/poker/multiplayerTable.js';

function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = request.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

describe('live multiplayer poker & chess matchmaking', () => {
  beforeEach(() => {
    __clearMemoryStoreForTests();
  });

  it('redacts opponent hole cards until showdown and awards pot cleanly in live poker', () => {
    const room = createLivePokerRoomState({
      roomId: 'PKTEST',
      hostId: 'p1',
      hostName: 'Robert',
      maxPlayers: 2,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 500,
    });
    joinLivePokerSeat(room, 'p2', 'Dad');
    startLivePokerHand(room);

    const viewP1 = toPublicLivePokerRoom(room, 'p1');
    const viewP2 = toPublicLivePokerRoom(room, 'p2');

    // Each player sees only their own hole cards
    expect(viewP1.seats[0].holeCards).toHaveLength(2);
    expect(viewP1.seats[1].holeCards).toBeNull();
    expect(viewP2.seats[1].holeCards).toHaveLength(2);
    expect(viewP2.seats[0].holeCards).toBeNull();

    // Heads-Up: dealer (p1) acts first preflop
    expect(viewP1.actionSeat).toBe(0);
    expect(() => applyLivePokerAction(room, 'p2', 'call')).toThrow(/not your turn/i);

    // Both call/check down all streets to showdown
    applyLivePokerAction(room, 'p1', 'call');
    applyLivePokerAction(room, 'p2', 'check'); // -> flop
    expect(room.phase).toBe('flop');
    applyLivePokerAction(room, 'p2', 'check');
    applyLivePokerAction(room, 'p1', 'check'); // -> turn
    expect(room.phase).toBe('turn');
    applyLivePokerAction(room, 'p2', 'check');
    applyLivePokerAction(room, 'p1', 'check'); // -> river
    expect(room.phase).toBe('river');
    applyLivePokerAction(room, 'p2', 'check');
    applyLivePokerAction(room, 'p1', 'check'); // -> showdown

    expect(room.phase).toBe('showdown');
    expect(room.showdown?.winners.length).toBeGreaterThanOrEqual(1);
    const totalChips = room.seats.reduce((sum, s) => sum + s.stack, 0);
    expect(totalChips).toBe(1000);
    const sdView = toPublicLivePokerRoom(room, 'p1');
    expect(sdView.seats[1].holeCards).toHaveLength(2);
  });

  it('handles full live lobby heartbeat, chess room passcode, moves, chat, and rematch swap', async () => {
    const srv = await startTestServer();
    try {
      const post = async (url: string, body: unknown) => {
        const res = await fetch(`${srv.baseUrl}${url}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { status: res.status, data: await res.json() };
      };

      // Presence heartbeat
      const hb = await post('/api/live/heartbeat', {
        playerId: 'dad-id',
        displayName: 'Dad',
        status: 'open_chess',
        note: 'Ready to play!',
      });
      expect(hb.status).toBe(200);
      expect(hb.data.onlinePlayers.some((p: { displayName: string }) => p.displayName === 'Dad')).toBe(true);

      // Host creates locked chess room playing White
      const created = await post('/api/live/chess/rooms', {
        playerId: 'rob-id',
        displayName: 'Robert',
        hostColor: 'w',
        passcode: '1234',
      });
      expect(created.status).toBe(201);
      const roomId = created.data.roomId;

      // Wrong passcode rejected
      const badJoin = await post(`/api/live/chess/rooms/${roomId}/join`, {
        playerId: 'dad-id',
        displayName: 'Dad',
        passcode: 'wrong',
      });
      expect(badJoin.status).toBe(403);

      // Correct passcode joins and activates game
      const goodJoin = await post(`/api/live/chess/rooms/${roomId}/join`, {
        playerId: 'dad-id',
        displayName: 'Dad',
        passcode: '1234',
      });
      expect(goodJoin.status).toBe(200);
      expect(goodJoin.data.status).toBe('active');
      expect(goodJoin.data.yourColor).toBe('b');

      // Black cannot move out of turn
      const oot = await post(`/api/live/chess/rooms/${roomId}/move`, {
        playerId: 'dad-id',
        from: 'e7',
        to: 'e5',
      });
      expect(oot.status).toBe(403);

      // White plays e2->e4, Black plays e7->e5
      const m1 = await post(`/api/live/chess/rooms/${roomId}/move`, {
        playerId: 'rob-id',
        from: 'e2',
        to: 'e4',
      });
      expect(m1.status).toBe(200);
      const m2 = await post(`/api/live/chess/rooms/${roomId}/move`, {
        playerId: 'dad-id',
        from: 'e7',
        to: 'e5',
      });
      expect(m2.status).toBe(200);
      expect(m2.data.moveHistory).toHaveLength(2);

      // Chat works
      const ch = await post(`/api/live/chess/rooms/${roomId}/chat`, {
        playerId: 'dad-id',
        displayName: 'Dad',
        text: 'Good opening!',
      });
      expect(ch.status).toBe(200);
      expect(ch.data.chat[0].text).toBe('Good opening!');

      // Rematch swaps colors once both vote
      await post(`/api/live/chess/rooms/${roomId}/rematch`, { playerId: 'rob-id' });
      const rem = await post(`/api/live/chess/rooms/${roomId}/rematch`, { playerId: 'dad-id' });
      expect(rem.data.yourColor).toBe('w'); // Dad swapped from Black to White!
      expect(rem.data.moveHistory).toHaveLength(0);
    } finally {
      await srv.close();
    }
  });
});
