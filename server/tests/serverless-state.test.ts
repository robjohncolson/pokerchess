import { describe, expect, it } from 'vitest';
import {
  __testHelperInspectAiCards,
  PokerTableSession,
  type PokerSessionSnapshot,
} from '../src/engines/poker/table';
import { decryptState, encryptState } from '../src/services/stateCrypto';
import apiApp from '../../api/index';

describe('serverless stateless session persistence', () => {
  it('encrypts, decrypts, and rehydrates PokerTableSession cleanly', async () => {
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

  it('exports a valid Express app handler from api/index.ts', () => {
    expect(typeof apiApp).toBe('function');
  });
});
