import { describe, expect, it } from 'vitest';
import {
  __testHelperInspectAiCards,
  PokerTableSession,
  type PokerSessionSnapshot,
} from '../src/engines/poker/table';
import { decryptState, encryptState } from '../src/services/stateCrypto';
import apiApp from '../../api/index';

describe('serverless stateless session persistence', () => {
  it('compresses, encrypts, decrypts, and rehydrates PokerTableSession cleanly', async () => {
    const session = new PokerTableSession({
      dealMode: 'physical',
      numPlayers: 2,
      engine: 'algorithm',
      archetypes: ['trapper'],
      mysteryMode: true,
    });
    await session.submitPhysicalCards(['As', 'Kh']);
    const beforeState = session.getPublicState();
    const beforeAi = __testHelperInspectAiCards(session);

    const token = encryptState(session.serialize());
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(20);

    // Tampered token must fail cleanly
    expect(decryptState(token.slice(0, -4) + 'AAAA')).toBeNull();

    const snapshot = decryptState<PokerSessionSnapshot>(token);
    expect(snapshot).not.toBeNull();
    const hydrated = PokerTableSession.deserialize(snapshot!);
    const afterState = hydrated.getPublicState();
    const afterAi = __testHelperInspectAiCards(hydrated);

    expect(afterState.sessionId).toBe(beforeState.sessionId);
    expect(afterState.pot).toBe(beforeState.pot);
    expect(afterState.phase).toBe(beforeState.phase);
    expect(afterState.players[0].holeCards).toEqual(['As', 'Kh']);
    expect(afterState.players[1].mysteryHidden).toBe(true);
    expect(afterAi).toEqual(beforeAi);
  });

  it('keeps a 120-move compacted chess snapshot token well under 3000 chars', () => {
    const moveHistory = Array.from({ length: 120 }, (_, i) => ({
      moveNumber: Math.floor(i / 2) + 1,
      color: i % 2 === 0 ? 'w' : 'b',
      san: i % 2 === 0 ? 'Nf3' : 'Nf6',
      uci: i % 2 === 0 ? 'g1f3' : 'g8f6',
      fen: '',
      evalCp: (i % 5) * 10,
      source: i % 2 === 0 ? 'hero' : 'algorithm',
      ...(i >= 104
        ? {
            tableTalk: 'Keeping pressure on the center.',
            hiddenIntent: 'Prepare central break.',
            tags: ['solid', 'developing'],
          }
        : {}),
    }));

    const snapshot = {
      gameId: '206f3194-0d65-4c7f-92ff-adf04663d9ac',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      heroColor: 'w',
      archetype: 'attacker',
      mysteryMode: false,
      engine: 'deepseek',
      opponentName: 'Mikhail "The Storm"',
      moveHistory,
      lastMove: { from: 'g8', to: 'f6' },
      opponentTableTalk: 'Keeping pressure on the center.',
      opponentTableTalkEngine: 'deepseek',
      tiltLevel: 12,
      lastFallbackReason: null,
      recordedResult: false,
    };

    const token = encryptState(snapshot);
    expect(token.length).toBeLessThan(3000);
    const roundTripped = decryptState<typeof snapshot>(token);
    expect(roundTripped?.moveHistory).toHaveLength(120);
  });

  it('exports a valid Express app handler from api/index.ts', () => {
    expect(typeof apiApp).toBe('function');
  });
});
