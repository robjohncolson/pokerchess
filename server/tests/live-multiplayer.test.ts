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

  it('pairs quick-match players, supports permanent FAMILY-CHESS link, and direct challenges', async () => {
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
      const get = async (url: string) => {
        const res = await fetch(`${srv.baseUrl}${url}`);
        return { status: res.status, data: await res.json() };
      };

      // Quick Match: first player creates waiting room, second joins immediately
      const q1 = await post('/api/live/quick-match', {
        playerId: 'alice',
        displayName: 'Alice',
        gameType: 'chess',
      });
      expect(q1.status).toBe(201);
      expect(q1.data.matched).toBe(false);

      const q2 = await post('/api/live/quick-match', {
        playerId: 'bob',
        displayName: 'Bob',
        gameType: 'chess',
      });
      expect(q2.status).toBe(200);
      expect(q2.data.matched).toBe(true);
      expect(q2.data.room.roomId).toBe(q1.data.room.roomId);
      expect(q2.data.room.status).toBe('active');

      // Permanent Family Table: both land on the exact same FAMILY-CHESS board
      const fMeta = await get('/api/live/rooms/FAMILY-CHESS/meta');
      expect(fMeta.status).toBe(200);
      expect(fMeta.data.isNamedTable).toBe(true);

      const f1 = await post('/api/live/named-room', {
        slug: 'FAMILY-CHESS',
        gameType: 'chess',
        playerId: 'rob',
        displayName: 'Robert',
      });
      expect(f1.status).toBe(201);
      const f2 = await post('/api/live/named-room', {
        slug: 'FAMILY-CHESS',
        gameType: 'chess',
        playerId: 'dad',
        displayName: 'Dad',
      });
      expect(f2.status).toBe(200);
      expect(f2.data.room.roomId).toBe('FAMILY-CHESS');
      expect(f2.data.room.status).toBe('active');

      // Direct Challenge appears in lobby and can be dismissed
      const ch = await post('/api/live/challenge', {
        fromPlayerId: 'rob',
        fromName: 'Robert',
        toPlayerId: 'dad',
        gameType: 'chess',
      });
      expect(ch.status).toBe(201);

      const lob1 = await get('/api/live/lobby');
      expect(lob1.data.challenges.some((c: { id: string }) => c.id === ch.data.challenge.id)).toBe(true);

      await post(`/api/live/challenge/${ch.data.challenge.id}/dismiss`, {});
      const lob2 = await get('/api/live/lobby');
      expect(lob2.data.challenges.some((c: { id: string }) => c.id === ch.data.challenge.id)).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it('allows multi-device seat resume by matching player name in full Chess, FAMILY-CHESS, and mid-hand Poker', async () => {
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
      const get = async (url: string) => {
        const res = await fetch(`${srv.baseUrl}${url}`);
        return { status: res.status, data: await res.json() };
      };

      // Full 2-player Chess room: Robert (White) vs Dad (Black)
      const created = await post('/api/live/chess/rooms', {
        playerId: 'rob-laptop',
        displayName: 'Robert',
        hostColor: 'w',
      });
      const roomId = created.data.roomId;
      await post(`/api/live/chess/rooms/${roomId}/join`, {
        playerId: 'dad-ipad',
        displayName: 'Dad',
      });

      const meta = await get(`/api/live/rooms/${roomId}/meta`);
      expect(meta.status).toBe(200);
      expect(meta.data.isFull).toBe(true);
      expect(meta.data.seatedPlayers).toEqual(['Robert', 'Dad']);

      // Unrelated name still gets 409
      const stranger = await post(`/api/live/chess/rooms/${roomId}/join`, {
        playerId: 'stranger-id',
        displayName: 'Stranger',
      });
      expect(stranger.status).toBe(409);

      // Robert opens on his phone with case-insensitive name match -> takes over White seat & host
      const resume = await post(`/api/live/chess/rooms/${roomId}/join`, {
        playerId: 'rob-phone',
        displayName: 'robert',
      });
      expect(resume.status).toBe(200);
      expect(resume.data.yourColor).toBe('w');
      expect(resume.data.hostId).toBe('rob-phone');

      // Robert's phone can immediately play e2 -> e4
      const move = await post(`/api/live/chess/rooms/${roomId}/move`, {
        playerId: 'rob-phone',
        from: 'e2',
        to: 'e4',
      });
      expect(move.status).toBe(200);
      expect(move.data.moveHistory).toHaveLength(1);

      // Same works on permanent FAMILY-CHESS board
      await post('/api/live/named-room', {
        slug: 'FAMILY-CHESS',
        gameType: 'chess',
        playerId: 'rob-laptop',
        displayName: 'Robert',
      });
      await post('/api/live/named-room', {
        slug: 'FAMILY-CHESS',
        gameType: 'chess',
        playerId: 'dad-ipad',
        displayName: 'Dad',
      });
      const fResume = await post('/api/live/named-room', {
        slug: 'FAMILY-CHESS',
        gameType: 'chess',
        playerId: 'dad-phone',
        displayName: '  dad ',
      });
      expect(fResume.status).toBe(200);
      expect(fResume.data.room.yourColor).not.toBe('spectator');
      expect(
        fResume.data.room.whitePlayer?.playerId === 'dad-phone' ||
          fResume.data.room.blackPlayer?.playerId === 'dad-phone'
      ).toBe(true);
    } finally {
      await srv.close();
    }

    // Full 2-player Poker table mid-hand
    const pRoom = createLivePokerRoomState({
      roomId: 'PKRES',
      hostId: 'rob-laptop',
      hostName: 'Robert',
      maxPlayers: 2,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 500,
    });
    joinLivePokerSeat(pRoom, 'dad-ipad', 'Dad');
    startLivePokerHand(pRoom);

    const originalCards = [...pRoom.seats[0].holeCards];
    const originalStack = pRoom.seats[0].stack;

    // Unrelated player is rejected when table is full
    expect(() => joinLivePokerSeat(pRoom, 'stranger-id', 'Stranger')).toThrow(/full/i);

    // Robert joins from his phone by name -> keeps seat, host, stack, and exact private hole cards
    joinLivePokerSeat(pRoom, 'rob-phone', 'robert');
    expect(pRoom.seats).toHaveLength(2);
    expect(pRoom.hostId).toBe('rob-phone');
    expect(pRoom.seats[0].playerId).toBe('rob-phone');
    expect(pRoom.seats[0].stack).toBe(originalStack);
    expect(pRoom.seats[0].holeCards).toEqual(originalCards);

    const phoneView = toPublicLivePokerRoom(pRoom, 'rob-phone');
    expect(phoneView.yourSeatIndex).toBe(0);
    expect(phoneView.seats[0].holeCards).toHaveLength(2);
    expect(phoneView.seats[1].holeCards).toBeNull();
  });
});
